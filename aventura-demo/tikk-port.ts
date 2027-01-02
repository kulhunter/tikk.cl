import {
  BoxGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  MathUtils, MeshStandardMaterial, PlaneGeometry, Shape, ShapeGeometry, SRGBColorSpace,
} from 'three';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { Config } from '../../core/Config';
import { portStaffAtPost, portStaffStatus } from '../../tikk-world-state';
import type { Blip } from '../../core/GameState';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';

const TOUR_REWARD = 60;
const READ_SHIFT = 'KeyU';
const ASK_WATER = 'KeyO';
const PENNANT_RANGE = 55;
const SHUTTER_RANGE = 46;
const SHUTTER_HEIGHT = 1.33;
const FAN_RANGE = 25;
const FAN_CRUISE = 8;

function harborPennantGeometry(): ShapeGeometry {
  const cloth = new Shape();
  cloth.moveTo(-.33, 0); cloth.lineTo(.33, 0);
  cloth.lineTo(.28, -.61); cloth.lineTo(0, -.43); cloth.lineTo(-.28, -.61);
  cloth.closePath();
  return new ShapeGeometry(cloth);
}
/** One mesh with a hub and three swept blades, all in the wall-facing plane. */
function harborFanGeometry(): ShapeGeometry {
  const hub = new Shape();
  hub.absarc(0, 0, .077, 0, Math.PI * 2, false);
  const parts = [hub];
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2 / 3);
    const blade = new Shape();
    for (const [j, [x, y]] of ([[.065, -.016], [.12, -.095], [.25, -.05], [.26, .014], [.074, .023]] as const).entries()) {
      const u = x * Math.cos(a) - y * Math.sin(a), v = x * Math.sin(a) + y * Math.cos(a);
      if (j === 0) blade.moveTo(u, v); else blade.lineTo(u, v);
    }
    blade.closePath();
    parts.push(blade);
  }
  return new ShapeGeometry(parts, 8);
}
const PLACES = [
  { id: 'waffle_hut', name: 'Comedor El Faro', line: 'CAFÉ · PAN CALIENTE', color: '#28716b', light: '#ffc988', finish: 'tile' },
  { id: 'store_gellhorn', name: 'Almacén La Dársena', line: 'ABARROTES · HIELO', color: '#954d32', light: '#ffcf94', finish: 'brick' },
  { id: 'gas_station', name: 'Estación Marea', line: 'SERVICIO · COSTA NORTE', color: '#344a6b', light: '#aeefff', finish: 'metal' },
] as const;
type Place = (typeof PLACES)[number];
type Spot = {
  data: Place; center: V3; door: V3; outwardX: number; outwardZ: number; pin: Blip; root: Group; lamp: MeshStandardMaterial;
  sign: MeshStandardMaterial; glass: MeshStandardMaterial; glow: MeshBasicMaterial; staffLight: number;
  pennant: Mesh; pennantPhase: number;
  fan: Mesh | null;
  fanSpeed: number;
  shutter: Mesh | null; shutterAmount: number; staffed: boolean | null;
  workLens: MeshStandardMaterial | null;
};

class Port implements GameSystem {
  private readonly root = new Group();
  private readonly cube = new BoxGeometry(1, 1, 1);
  private readonly quad = new PlaneGeometry(1, 1);
  private readonly pennantGeometry = harborPennantGeometry();
  private readonly fanGeometry = harborFanGeometry();
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly materials: (MeshStandardMaterial | MeshBasicMaterial)[] = [];
  private readonly textures: CanvasTexture[] = [];
  private readonly trimBatches: InstancedMesh[] = [];
  private readonly spots: Spot[] = [];
  private readonly seen = new Set<string>();
  private lastNight = -1;
  private staffCheckLeft = 0;
  private readonly staffedPlaces = new Set<string>();
  private label: HTMLDivElement | null = null;
  private discoveryStatus: HTMLDivElement | null = null;
  private visitText = '';
  private visitLeft = 0;
  private waterCooldown = 0;
  waterStatus: string | null = null;
  private mapPlaces: HTMLElement | null = null;
  private mapVisibility: MutationObserver | null = null;
  private mapFeedback: HTMLElement | null = null;
  private mapProgress: HTMLElement | null = null;
  private mapNext: HTMLButtonElement | null = null;
  private readonly mapVisits = new Map<string, HTMLElement>();
  private readonly mapStaff = new Map<string, HTMLElement>();
  private mapChoices: HTMLElement | null = null;
  private readonly mapDistances = new Map<string, HTMLElement>();
  private mapOpen = false;

  constructor(private readonly game: Game) {}

  init(): void {
    const g = this.game;
    if (g.params.get('port') === 'classic' || !g.systems.has('world') || !g.systems.has('player')) return;
    this.root.name = 'tikk-port-fronts';
    const shade = this.makeMat('#252d32', .67, .3);
    const pennantCloth = this.makeMat('#dc8862', .94, 0);
    pennantCloth.side = DoubleSide;
    const fanMat = this.makeMat('#b8abad', .74, .25);
    fanMat.emissive.set('#393131');
    const shutterMat = this.makeMat('#ffffff', .77, .28);
    shutterMat.map = this.makeTexture(16, 64, c => {
      // Narrow horizontal profiles on a reusable coastal metal finish.
      c.fillStyle = '#53636a';
      c.fillRect(0, 0, 16, 64);
      for (let i = 0; i < 64; i += 8) {
        c.fillStyle = '#677981';
        c.fillRect(0, i, 16, 2);
        c.fillStyle = '#37474f';
        c.fillRect(0, i + 6, 16, 2);
      }
    });
    const glowMap = this.makeTexture(96, 96, (c) => {
      const gradient = c.createRadialGradient(48, 48, 0, 48, 48, 48);
      gradient.addColorStop(0, 'rgba(255,255,255,.8)');
      gradient.addColorStop(.42, 'rgba(255,255,255,.27)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gradient;
      c.fillRect(0, 0, 96, 96);
    });
    for (const place of PLACES) {
      const l = g.world.landmarks.byId(place.id);
      if (!l) continue;
      const width = Math.abs(Math.sin(l.doorHeading)) > .5 ? l.footprint.d : l.footprint.w;
      const depth = Math.abs(Math.sin(l.doorHeading)) > .5 ? l.footprint.w : l.footprint.d;
      const nx = Math.sin(l.doorHeading), nz = Math.cos(l.doorHeading);
      const x = l.position.x + nx * depth / 2;
      const z = l.position.z + nz * depth / 2;
      const ground = Config.world.lotSurfaceY;
      const doorX = (l.door.x - x) * nz - (l.door.z - z) * nx;
      const facade = new Group();
      facade.name = `tikk-port-facade:${place.id}`;
      facade.position.set(x, ground, z);
      facade.rotation.y = l.doorHeading;
      this.root.add(facade);

      const frame = this.makeMat(place.color, .56, .2);
      const metal = this.makeMat('#959196', .38, .63);
      const lamp = this.makeMat('#d9ba93', .39, .12);
      lamp.emissive.set(place.light);
      const glass = this.makeMat('#536672', .23, .33);
      glass.emissive.set(place.light);
      // One low-resolution print on the existing glass: visible shop interiors without extra meshes.
      const silhouettes = this.windowPrint(place.finish);
      glass.map = glass.emissiveMap = silhouettes;
      const frontTexture = this.coating(place);
      const front = this.makeMat('#ffffff', place.finish === 'metal' ? .58 : .91, place.finish === 'metal' ? .31 : 0);
      front.map = frontTexture;
      const signTex = this.signage(place);
      const sign = this.makeMat('#ffffff', .67, .08);
      sign.map = signTex;
      sign.emissiveMap = signTex;
      sign.emissive.set('#ffffff');

      // Leave the real entrance unobstructed. These shells sit against the existing collision.
      const left = -width / 2 + .13, right = width / 2 - .13;
      for (const [lo, hi] of [[left, doorX - 1.37], [doorX + 1.37, right]]) {
        if (hi - lo < .18) continue;
        const face = new Mesh(this.quad, front);
        face.name = 'tikk-port-coating';
        face.position.set((lo + hi) / 2, l.footprint.h / 2, .112);
        face.scale.set(hi - lo, l.footprint.h - .12, 1);
        facade.add(face);
        this.box(facade, shade, (lo + hi) / 2, .27, .132, hi - lo, .44, .10);
        for (let cx = lo + 1.68; cx < hi - 1.28; cx += 3.22) {
          const y = 1.28;
          this.box(facade, frame, cx, y, .159, 2.67, 1.63, .10);
          this.box(facade, shade, cx, y, .216, 2.48, 1.47, .10);
          this.box(facade, glass, cx, y, .273, 2.34, 1.32, .045).name = 'tikk-port-window';
          this.box(facade, metal, cx, y, .300, .027, 1.32, .026);
          this.box(facade, metal, cx, y - .16, .300, 2.34, .024, .026);
          this.box(facade, shade, cx, y - .79, .272, 2.75, .088, .32);
        }
      }
      const signWidth = Math.min(8.8, width * .57);
      const signH = signWidth / 5.35;
      const signY = l.footprint.h - 1.26;
      this.box(facade, shade, 0, signY, .26, signWidth + .17, signH + .15, .19);
      const signFace = new Mesh(this.quad, sign);
      signFace.name = `tikk-port-sign:${place.id}`;
      signFace.position.set(0, signY, .362);
      signFace.scale.set(signWidth, signH, 1);
      facade.add(signFace);

      const awningWidth = place.finish === 'tile' ? 5.3 : 3.9;
      const awningX = Math.max(left + awningWidth / 2, Math.min(right - awningWidth / 2, doorX));
      this.box(facade, shade, awningX, 2.78, .77, awningWidth + .12, .13, 1.47).name = `tikk-port-awning:${place.id}`;
      this.box(facade, frame, awningX, 2.83, 1.46, awningWidth, .27, .12);
      const workLens = place.id === 'gas_station' ? this.makeMat('#719187', .46, .15) : null;
      workLens?.emissive.set('#b7fff3');
      for (const px of [-1.1, 1.1]) {
        const service = px > 0 ? workLens : null;
        this.box(facade, shade, awningX + px, 2.65, .94, service ? .61 : .46, .12, .31);
        const lens = this.box(facade, service ?? lamp, awningX + px, 2.576, .94,
          service ? .54 : .35, service ? .067 : .035, .21);
        if (service) lens.name = 'tikk-marea-work-lens';
      }
      const glow = new MeshBasicMaterial({
        color: new Color(place.light), map: glowMap, transparent: true, opacity: 0,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
      });
      this.materials.push(glow);
      const pool = new Mesh(this.quad, glow);
      pool.position.set(doorX, 1.62, .46);
      pool.scale.set(3.9, 2.55, 1);
      facade.add(pool);

      // A shared two-sided cloth shape hangs from the awning's outer lip, clear of the doorway.
      const pennant = new Mesh(this.pennantGeometry, pennantCloth);
      pennant.name = `tikk-port-pennant:${place.id}`;
      pennant.position.set(awningX + awningWidth / 2 - .45, 2.70, 1.51);
      pennant.visible = false;
      facade.add(pennant);
      // One street-facing service window rolls down when its post is unattended.
      const serviceWindow = facade.children.find(child => child.name === 'tikk-port-window');
      const shutter = serviceWindow ? new Mesh(this.quad, shutterMat) : null;
      if (shutter && serviceWindow) {
        shutter.name = `tikk-port-shutter:${place.id}`;
        shutter.position.set(serviceWindow.position.x, 1.945, .326);
        shutter.scale.set(2.36, .01, 1);
        shutter.visible = false;
        facade.add(shutter);
      }
      // El Faro's extractor turns only while the cook is at the service post.
      const fan = serviceWindow && place.id === 'waffle_hut' ? new Mesh(this.fanGeometry, fanMat) : null;
      if (fan && serviceWindow) {
        const x = serviceWindow.position.x, y = 2.29;
        this.box(facade, frame, x, y, .205, .68, .65, .18);
        this.box(facade, shade, x, y, .300, .58, .55, .028);
        fan.name = 'tikk-port-fan:waffle_hut';
        fan.position.set(x, y, .319);
        facade.add(fan);
      }
      this.batchFacadeTrim(facade);
      this.spots.push({
        pennant, pennantPhase: PLACES.indexOf(place) * 1.9,
        fan, fanSpeed: 0, shutter, shutterAmount: 0, staffed: null, workLens,
        data: place, center: { x, y: ground, z }, door: l.door, outwardX: nx, outwardZ: nz, root: facade, lamp, sign, glass, glow, staffLight: 0,
        pin: { id: 'tikk-port:' + l.id, kind: 'contact', position: { x: l.door.x + nx * 5, y: l.door.y, z: l.door.z + nz * 5 } },
      });
    }
    g.worldRoot.add(this.root);
    this.refreshMap();
    this.installMapPlaces();
    if (g.ui) {
      const label = document.createElement('div');
      label.id = 'tikk-port-discoveries';
      label.hidden = true;
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:absolute;left:50%;top:12%;transform:translateX(-50%);padding:10px 18px;color:#fff6e5;background:#122a34ed;border-top:2px solid #ffe1a5;border-radius:3px;text-align:center;font:600 13px/1.4 system-ui;max-width:min(80vw,380px);pointer-events:none';
      // Live regions must already exist in the accessibility tree when their text changes.
      // The transient visual banner can still use hidden without suppressing announcements.
      const status = document.createElement('div');
      status.id = 'tikk-port-discovery-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      status.setAttribute('aria-atomic', 'true');
      status.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;pointer-events:none';
      document.getElementById('ui')?.append(label, status);
      this.label = label;
      this.discoveryStatus = status;
    }
  }

  update(): void {
    if (!this.spots.length) return;
    const g = this.game;
    const p = g.player.position;
    const night = g.world.night01;
    const updateLight = Math.abs(this.lastNight - night) > .025;
    if (updateLight) this.lastNight = night;
    // Reuse the resident simulation, not a second schedule. Unknown staffing
    // deliberately keeps only the ordinary nighttime reflection.
    this.staffCheckLeft -= g.time.realDt;
    const checkStaff = this.staffCheckLeft <= 0;
    if (checkStaff) {
      this.staffCheckLeft = .32;
      if (this.mapOpen) {
        this.refreshMapRoute();
        if (this.mapChoices && !this.mapChoices.hidden) this.refreshMapStaff();
      }
    }
    const playing = !g.ui?.isModal && !g.input.isBlocked && !g.state.interior && g.player.isAlive;
    this.visitLeft = Math.max(0, this.visitLeft - g.time.realDt);
    this.waterCooldown = Math.max(0, this.waterCooldown - g.time.realDt);
    let rearApproach = false, streetParkingHint = false, waterAvailable = false;
    const mounted = g.player.isMounted;
    const canSuggestExit = mounted && Math.abs(g.state.vehicle?.speedKmh ?? Infinity) < 2 &&
      !g.ui?.dialogue.active && !g.missions?.active &&
      !g.state.blips.some(({ id }) => id === 'tikk-coast-run' || id === 'tikk-driving-run');
    this.waterStatus = null;
    let readable: Spot | null = null, readDistance = 3.5;
    for (const spot of this.spots) {
      // Skip exterior details out of sight instead of adding work for every city block.
      const distance = Math.hypot(p.x - spot.center.x, p.z - spot.center.z);
      spot.root.visible = distance < 260;
      spot.pennant.visible = !g.state.interior && distance < PENNANT_RANGE;
      if (spot.pennant.visible) {
        // Motion winds down at night and stays entirely static with Reduced Motion.
        if (this.reduceMotion.matches || g.ui?.isModal) {
          spot.pennant.rotation.set(-.08, 0, 0);
        } else {
          const sway = 1 - .4 * night;
          const phase = g.time.realElapsed * 2.3 + spot.pennantPhase;
          spot.pennant.rotation.set(-.08 + sway * (.23 * Math.sin(phase) + .07 * Math.sin(phase * 1.9)),
            0, sway * .12 * Math.sin(phase * .79));
        }
      }
      if (updateLight) {
        spot.lamp.emissiveIntensity = .08 + 2.45 * night;
        spot.sign.emissiveIntensity = .02 + .50 * night;
        spot.glow.opacity = .38 * night;
      }
      if (spot.root.visible) {
        if (checkStaff) {
          spot.staffed = portStaffAtPost(g, spot.data.id);
          if (night > .025 && spot.staffed === true) this.staffedPlaces.add(spot.data.id);
          else this.staffedPlaces.delete(spot.data.id);
        }
        const target = this.staffedPlaces.has(spot.data.id) ? night : 0;
        spot.staffLight = MathUtils.damp(spot.staffLight, target, 5.5, Math.min(.1, g.time.realDt));
        spot.glass.emissiveIntensity = .02 + .14 * night + 1.32 * spot.staffLight;
      } else {
        this.staffedPlaces.delete(spot.data.id);
        spot.staffLight = 0;
        spot.staffed = null;
      }
      // The cool work lens is separate from ordinary exterior lighting.
      // Do not suggest an attendant is present when the simulation has no answer.
      if (spot.workLens) {
        spot.workLens.emissiveIntensity = spot.root.visible && spot.staffed === true && !g.state.interior
          ? 2.8 * MathUtils.smoothstep(night, .25, .76) : 0;
      }
      if (spot.fan) {
        // The housing remains at a distance; skip blade draw/motion there.
        spot.fan.visible = spot.root.visible && !g.state.interior && distance < FAN_RANGE;
        if (this.reduceMotion.matches) {
          spot.fanSpeed = 0;
          if (spot.fan.visible) spot.fan.rotation.z = 0;
        } else if (!spot.fan.visible) {
          spot.fanSpeed = 0;
        } else if (!g.ui?.isModal) {
          // The extractor spins up and coasts to a stop as the cook comes and goes.
          const dt = MathUtils.clamp(g.time.realDt, 0, .05);
          const running = spot.staffed === true;
          const oldSpeed = spot.fanSpeed;
          spot.fanSpeed = running
            ? Math.min(FAN_CRUISE, oldSpeed + 14 * dt)
            : Math.max(0, oldSpeed - 10 * dt);
          spot.fan.rotation.z = (spot.fan.rotation.z + (oldSpeed + spot.fanSpeed) * .5 * dt) % (2 * Math.PI);
        }
      }
      if (spot.shutter) {
        const close = spot.staffed === false ? 1 : 0;
        // Far away, use the settled pose without animating it.
        spot.shutterAmount = distance >= SHUTTER_RANGE || this.reduceMotion.matches
          ? close : MathUtils.damp(spot.shutterAmount, close, 4.5, Math.min(.1, g.time.realDt));
        if (Math.abs(close - spot.shutterAmount) < .012) spot.shutterAmount = close;
        const height = SHUTTER_HEIGHT * spot.shutterAmount;
        spot.shutter.visible = height > .015;
        if (spot.shutter.visible) {
          spot.shutter.scale.y = height;
          spot.shutter.position.y = 1.945 - height / 2;
        }
      }
      if (!playing || (mounted && !canSuggestExit)) continue;
      const dx = p.x - spot.door.x, dz = p.z - spot.door.z;
      const near = Math.hypot(dx, dz), front = dx * spot.outwardX + dz * spot.outwardZ;
      if (mounted) {
        if (!this.seen.has(spot.data.id) && near < 9 && front >= .25 &&
            Math.abs(p.y - spot.door.y) <= 2.5) streetParkingHint = true;
        continue;
      }
      if (!g.ui?.dialogue.active && !g.missions?.active && near < readDistance &&
          Math.abs(p.y - spot.door.y) < 1.2 && front >= -.25) {
        readable = spot;
        readDistance = near;
      }
      if (spot.data.id === 'waffle_hut' && near <= 2.8 && front >= .25 &&
          Math.abs(p.y - spot.door.y) <= .85 && g.player.health < Config.player.maxHealth &&
          !g.ui?.dialogue.active && !g.missions?.active &&
          !g.state.blips.some(({ id }) => id === 'tikk-coast-run' || id === 'tikk-driving-run')) {
        if (spot.staffed === false) this.waterStatus = 'El Faro · No hay nadie en el mesón ahora.';
        else if (spot.staffed !== true) this.waterStatus = 'El Faro · Turno sin confirmar.';
        else if (this.waterCooldown > 0) this.waterStatus = this.waterWaitMessage();
        else waterAvailable = true;
      }
      if (this.seen.has(spot.data.id)) continue;
      if (Math.hypot(dx, dz) > 7 || Math.abs(p.y - spot.door.y) > 2.5) continue;
      // A visit is an approach to the street-facing entrance, not proximity through the building.
      if (dx * spot.outwardX + dz * spot.outwardZ < -.25) {
        rearApproach = true;
        continue;
      }
      this.seen.add(spot.data.id);
      this.refreshMap();
      this.visitText = `${spot.data.name} · ${this.seen.size}/${this.spots.length} lugares del puerto`;
      if (this.seen.size === this.spots.length) {
        this.visitText += ' · Recorrido completo';
        // The saved discoveries also guard against awarding the tour twice.
        if (g.economy) {
          g.economy.add(TOUR_REWARD, 'mission');
          this.visitText += ` · Bono del puerto +$${TOUR_REWARD}`;
        }
      }
      const next = this.closestUnvisited();
      if (next) this.visitText += ` · Siguiente sugerido: ${next.data.name}. Márcalo en el mapa.`;
      this.visitLeft = next ? 6.5 : 4.8;
      if (this.discoveryStatus) this.discoveryStatus.textContent = this.visitText;
      g.save.save();
    }
    if (waterAvailable) {
      g.ui?.prompt(ASK_WATER, 'Pedir agua en El Faro');
      if (g.input.wasPressed(ASK_WATER)) {
        g.input.consume(ASK_WATER);
        const recovery = Math.min(20, Config.player.maxHealth - g.player.health);
        g.player.heal(recovery);
        this.waterCooldown = 60;
        if (g.player.health < Config.player.maxHealth) this.waterStatus = this.waterWaitMessage();
        g.ui?.clearPrompt(ASK_WATER);
        g.ui?.notify('El Faro · Agua en el mesón · +' + Math.round(recovery) + ' salud');
      }
    } else g.ui?.clearPrompt(ASK_WATER);
    if (readable) {
      g.ui?.prompt(READ_SHIFT, 'Leer turno: ' + readable.data.name);
      if (g.input.wasPressed(READ_SHIFT)) {
        g.input.consume(READ_SHIFT);
        const phase = portStaffStatus(g, readable.data.id);
        const label = phase === 'at-post' ? 'En su puesto' : phase === 'on-way' ? 'En camino al puesto'
          : phase === 'away' ? 'Fuera del puesto' : 'Turno sin confirmar';
        g.ui?.notify(readable.data.name + ' · ' + label);
      }
    } else g.ui?.clearPrompt(READ_SHIFT);
    if (this.label) {
      // Explain why a nearby unvisited façade did not count, without making
      // another discovery announcement or displacing a just-earned reward.
      const text = this.visitLeft > 0 ? this.visitText
        : rearApproach ? 'La entrada está del lado de la calle.'
        : streetParkingHint
          ? document.documentElement.classList.contains('tikk-touch-mode')
            ? 'Pulsa Bajar y acércate a la entrada para registrar la visita.'
            : 'Pulsa F para bajar y acércate a la entrada para registrar la visita.'
          : '';
      this.label.hidden = !playing || !text;
      if (this.label.textContent !== text) this.label.textContent = text;
    }
  }

  private waterWaitMessage(): string {
    // This also feeds the mobile live status: coarse steps avoid announcing every second.
    const maxSeconds = Math.ceil(this.waterCooldown / 15) * 15;
    return `El Faro · Vuelve por agua en ${maxSeconds} s o menos.`;
  }

  get nextTourVenue(): string | null {
    return this.closestUnvisited()?.data.name ?? null;
  }

  private closestUnvisited(): Spot | null {
    const position = this.game.player.position;
    let closest: Spot | null = null, best = Infinity;
    for (const spot of this.spots) {
      if (this.seen.has(spot.data.id)) continue;
      const metres = Math.hypot(position.x - spot.door.x, position.z - spot.door.z);
      if (metres < best) { closest = spot; best = metres; }
    }
    return closest;
  }

  get tourRemaining(): number | null {
    if (!this.spots.length) return null;
    return this.spots.reduce((count, spot) => count + Number(!this.seen.has(spot.data.id)), 0);
  }

  serialize(): unknown { return [...this.seen]; }

  deserialize(data: unknown): void {
    this.seen.clear();
    if (Array.isArray(data)) {
      for (const id of data) if (typeof id === 'string' && PLACES.some((s) => s.id === id)) this.seen.add(id);
    }
    this.refreshMap();
  }

  dispose(): void {
    this.game.ui?.clearPrompt(READ_SHIFT);
    this.game.ui?.clearPrompt(ASK_WATER);
    for (const s of this.spots) this.game.navigation?.removeBlip(s.pin.id);
    this.root.removeFromParent();
    this.pennantGeometry.dispose();
    this.fanGeometry.dispose();
    this.label?.remove();
    this.discoveryStatus?.remove();
    this.mapVisibility?.disconnect();
    this.mapPlaces?.remove();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    for (const batch of this.trimBatches) batch.dispose();
    this.cube.dispose();
    this.quad.dispose();
  }

  /** Named destinations use the same physical fronts as the drawn port pins. */
  private installMapPlaces(): void {
    const map = document.querySelector<HTMLElement>('#ui .fullmap');
    if (!map || !this.spots.length || !this.game.navigation) return;
    const card = document.createElement('div');
    card.className = 'tikk-port-map-places';
    const summary = document.createElement('button');
    summary.type = 'button';
    summary.className = 'tikk-port-map-toggle';
    const title = document.createElement('span');
    title.textContent = 'Lugares del puerto';
    const progress = document.createElement('span');
    progress.id = 'tikk-port-map-progress';
    progress.className = 'tikk-port-map-progress';
    summary.append(title, progress);
    summary.setAttribute('aria-describedby', progress.id);
    this.mapProgress = progress;
    summary.setAttribute('aria-label', 'Lugares del puerto');
    const choices = document.createElement('div');
    choices.id = 'tikk-port-map-options';
    choices.className = 'tikk-port-map-options';
    this.mapChoices = choices;
    summary.setAttribute('aria-controls', choices.id);
    const show = (open: boolean): void => {
      summary.setAttribute('aria-expanded', String(open));
      choices.hidden = !open;
      if (open) {
        this.refreshMapStaff();
        this.refreshMapDistances();
      }
    };
    show(false);
    summary.addEventListener('click', () => show(choices.hidden));
    const feedback = document.createElement('span');
    feedback.setAttribute('role', 'status');
    feedback.className = 'tikk-port-map-feedback';
    const mark = (spot: Spot, button: HTMLButtonElement): void => {
      if (map.hidden || !this.game.navigation) return;
      this.game.navigation.setWaypoint({ ...spot.pin.position });
      this.game.audio.play('ui.map.pin');
      if (document.activeElement === button) summary.focus({ preventScroll: true });
      show(false);
      this.refreshMapRoute();
    };
    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = 'Marcar próximo lugar';
    next.addEventListener('click', () => {
      const closest = this.closestUnvisited();
      if (closest) mark(closest, next);
    });
    this.mapNext = next;
    choices.append(next);
    for (const spot of this.spots) {
      const button = document.createElement('button');
      button.type = 'button';
      const name = document.createElement('span');
      name.textContent = spot.data.name;
      const visit = document.createElement('small');
      visit.id = 'tikk-port-visit-' + spot.data.id;
      visit.className = 'tikk-port-map-visit';
      const staff = document.createElement('small');
      staff.id = 'tikk-port-staff-' + spot.data.id;
      staff.className = 'tikk-port-map-staff';
      const distance = document.createElement('span');
      distance.id = 'tikk-port-distance-' + spot.data.id;
      distance.className = 'tikk-port-map-distance';
      this.mapDistances.set(spot.data.id, distance);
      name.append(distance);
      button.append(name, visit, staff);
      button.setAttribute('aria-label', spot.data.name);
      button.setAttribute('aria-describedby', distance.id + ' ' + visit.id + ' ' + staff.id);
      this.mapVisits.set(spot.data.id, visit);
      this.mapStaff.set(spot.data.id, staff);
      button.addEventListener('click', () => mark(spot, button));
      choices.append(button);
    }
    card.append(summary, choices, feedback);
    map.append(card);
    this.mapPlaces = card;
    this.mapFeedback = feedback;
    this.mapVisibility = new MutationObserver(() => {
      this.mapOpen = !map.hidden;
      if (this.mapOpen) this.refreshMapRoute();
      else {
        show(false);
        feedback.textContent = '';
      }
    });
    this.mapVisibility.observe(map, { attributes: true, attributeFilter: ['hidden'] });
    this.mapOpen = !map.hidden;
    if (this.mapOpen) this.refreshMapRoute();
    this.refreshMapVisits();
  }

  /** The pin may have changed while the map was closed or after a manual map click. */
  private refreshMapRoute(): void {
    if (!this.mapFeedback) return;
    const waypoint = this.game.navigation?.waypoint;
    const place = waypoint && this.spots.find(({ pin }) =>
      pin.position.x === waypoint.x && pin.position.z === waypoint.z);
    const label = place ? 'GPS: ' + place.data.name : '';
    if (this.mapFeedback.textContent !== label) this.mapFeedback.textContent = label;
  }

  /** Distances are straight-line estimates, not road or walking distances. */
  private refreshMapDistances(): void {
    const position = this.game.player.position;
    for (const spot of this.spots) {
      const distance = this.mapDistances.get(spot.data.id);
      if (!distance) continue;
      const metres = Math.round(Math.hypot(position.x - spot.door.x, position.z - spot.door.z));
      const label = ' · ' + metres + ' m';
      if (distance.textContent !== label) distance.textContent = label;
      distance.title = 'Distancia en línea recta';
    }
  }

  /** Presence, not advertised hours. A resident outside simulation range is unknown. */
  private refreshMapStaff(): void {
    for (const [id, staff] of this.mapStaff) {
      const state = portStaffStatus(this.game, id);
      const label = state === null ? 'Turno sin confirmar'
        : state === 'at-post' ? 'Hay alguien de turno'
          : state === 'on-way' ? 'En camino al local' : 'Sin encargado en el local';
      if (staff.textContent === label) continue;
      staff.textContent = label;
      staff.classList.toggle('is-staffed', state === 'at-post');
    }
  }

  private refreshMapVisits(): void {
    if (this.mapNext) this.mapNext.hidden = this.spots.every(s => this.seen.has(s.data.id));
    if (this.mapProgress) this.mapProgress.textContent = `${this.seen.size}/${this.spots.length} visitados`;
    for (const [id, visit] of this.mapVisits) {
      const discovered = this.seen.has(id);
      visit.textContent = discovered ? '✓ Visitado' : 'Por descubrir';
      visit.classList.toggle('is-visited', discovered);
    }
  }

  private refreshMap(): void {
    this.refreshMapVisits();
    for (const s of this.spots) {
      this.game.navigation?.addBlip({
        ...s.pin,
        label: s.data.name + (this.seen.has(s.data.id) ? ' ✓' : ' · Por descubrir'),
      });
    }
  }

  private makeMat(color: string, roughness: number, metalness: number): MeshStandardMaterial {
    const mat = new MeshStandardMaterial({ color, roughness, metalness });
    this.materials.push(mat);
    return mat;
  }

  private makeTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    draw(canvas.getContext('2d')!);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    this.textures.push(texture);
    return texture;
  }

  /** Batch static opaque trim per material, keeping named rain/window anchors intact. */
  private batchFacadeTrim(facade: Group): void {
    const byMaterial = new Map<MeshStandardMaterial, Mesh[]>();
    for (const child of facade.children) {
      if (!(child instanceof Mesh) || child.geometry !== this.cube || child.name ||
          !(child.material instanceof MeshStandardMaterial) || child.material.transparent) continue;
      const list = byMaterial.get(child.material) ?? [];
      list.push(child);
      byMaterial.set(child.material, list);
    }
    for (const [material, parts] of byMaterial) {
      if (parts.length < 2) continue;
      const batch = new InstancedMesh(this.cube, material, parts.length);
      batch.name = 'tikk-port-trim-batch';
      parts.forEach((part, index) => {
        part.updateMatrix();
        batch.setMatrixAt(index, part.matrix);
      });
      batch.instanceMatrix.needsUpdate = true;
      batch.computeBoundingSphere();
      facade.remove(...parts);
      facade.add(batch);
      this.trimBatches.push(batch);
    }
  }

  private box(group: Group, mat: MeshStandardMaterial, x: number, y: number, z: number, w: number, h: number, d: number): Mesh {
    const mesh = new Mesh(this.cube, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    group.add(mesh);
    return mesh;
  }

  private windowPrint(finish: Place['finish']): CanvasTexture {
    const texture = this.makeTexture(128, 64, c => {
      const lit = c.createLinearGradient(0, 0, 0, 64);
      lit.addColorStop(0, '#d2dce2');
      lit.addColorStop(.42, '#f8f8f4');
      lit.addColorStop(1, '#c4ccd0');
      c.fillStyle = lit;
      c.fillRect(0, 0, 128, 64);
      c.fillStyle = '#768188';
      c.fillRect(0, 48, 128, 16);
      c.fillStyle = '#acb5b9';
      c.fillRect(0, 45, 128, 3);
      c.fillStyle = '#79838a';
      if (finish === 'tile') {
        // Pendant shades and mugs at the diner.
        for (const x of [27, 100]) {
          c.fillRect(x - 1, 0, 2, 12);
          c.beginPath(); c.moveTo(x - 4, 12); c.lineTo(x + 4, 12);
          c.lineTo(x + 10, 20); c.lineTo(x - 10, 20); c.closePath(); c.fill();
        }
        for (const x of [18, 42, 89]) {
          c.fillRect(x, 38, 10, 8);
          c.strokeStyle = '#79838a'; c.lineWidth = 2; c.strokeRect(x + 9, 39, 4, 4);
        }
      } else if (finish === 'brick') {
        // Stacked produce boxes and bottles in the grocer's display.
        for (const [x, y, w] of [[9, 36, 26], [19, 29, 18], [44, 36, 28], [93, 36, 26], [101, 28, 18]]) {
          c.fillStyle = '#79838a'; c.fillRect(x, y, w, 9);
          c.fillStyle = '#a3adb1'; c.fillRect(x + 2, y + 3, w - 4, 2);
        }
        for (const x of [46, 52, 58, 64]) {
          c.fillStyle = '#727d84'; c.fillRect(x, 30, 4, 6); c.fillRect(x + 1, 27, 2, 4);
        }
      } else {
        // Pegboard tools and a pump dial at the service station.
        c.fillStyle = '#a9b2b8'; c.fillRect(8, 14, 46, 26);
        c.fillStyle = '#77838b';
        c.fillRect(15, 20, 24, 3); c.fillRect(29, 24, 3, 12); c.fillRect(42, 21, 4, 15);
        c.beginPath(); c.arc(101, 31, 12, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#dbe0e0'; c.beginPath(); c.arc(101, 31, 8, Math.PI, 0); c.fill();
        c.strokeStyle = '#77838b'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(101, 31); c.lineTo(105, 27); c.stroke();
      }
    });
    texture.name = 'tikk-port-display:' + finish;
    return texture;
  }

  private coating(place: Place): CanvasTexture {
    return this.makeTexture(512, 128, (c) => {
      const palette = place.finish === 'brick' ? ['#946953', '#b08064', '#825947']
        : place.finish === 'tile' ? ['#bfba9e', '#afab93', '#ddd0ad']
        : ['#a7aab2', '#bdc0c6', '#989ca5'];
      c.fillStyle = place.finish === 'brick' ? '#706258' : '#817d73';
      c.fillRect(0, 0, 512, 128);
      const cells = place.finish === 'metal' ? 36 : 20;
      const rows = place.finish === 'metal' ? 1 : 12;
      const w = 512 / cells, h = 128 / rows;
      // Use stable, irregular color variation rather than repeating bands.
      let seed = 7241 + PLACES.indexOf(place) * 1777;
      const random = (): number => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let r = 0; r < rows; r++) {
        for (let k = -1; k < cells; k++) {
          const x = k * w + (place.finish === 'brick' && r % 2 ? w / 2 : 0);
          c.fillStyle = palette[Math.floor(random() * palette.length)];
          c.fillRect(x + 1, r * h + 1, w - 1.5, h - 1.5);
          c.fillStyle = 'rgba(255,255,255,.19)';
          c.fillRect(x + 1.5, r * h + 1.5, place.finish === 'metal' ? 2 : w - 3, place.finish === 'metal' ? h - 2 : 1);
        }
      }
      // Bake salt flecks and surface abrasions into the existing map.
      // Favor the lower courses, where splashback leaves marks.
      for (let i = 0; i < 700; i++) {
        const x = random() * 512;
        const y = i < 210 ? 73 + random() * 55 : random() * 128;
        c.fillStyle = i % 3 === 0 ? 'rgba(43,37,32,.20)' : 'rgba(232,221,189,.22)';
        c.fillRect(x, y, .6 + random() * 2.4, .6 + random() * (place.finish === 'metal' ? 5.5 : 1.4));
      }
      const weather = c.createLinearGradient(0, 0, 0, 128);
      weather.addColorStop(0, 'rgba(66,67,59,.29)');
      weather.addColorStop(.3, 'rgba(48,59,52,0)');
      weather.addColorStop(.76, 'rgba(48,59,52,.04)');
      weather.addColorStop(1, 'rgba(35,29,24,.55)');
      c.fillStyle = weather;
      c.fillRect(0, 0, 512, 128);
    });
  }

  private signage(place: Place): CanvasTexture {
    return this.makeTexture(768, 192, (c) => {
      c.fillStyle = '#15252d'; c.fillRect(0, 0, 768, 192);
      c.fillStyle = place.color; c.fillRect(17, 17, 734, 158);
      c.strokeStyle = '#edddbd'; c.lineWidth = 3; c.strokeRect(29, 29, 710, 134);
      // Each shop gets a silhouette legible from a moving car or a small screen:
      // a lighthouse, a crate, and a fuel pump. Paint into the same texture.
      c.fillStyle = '#15252d'; c.fillRect(39, 40, 120, 112);
      c.save();
      c.translate(99, 96);
      c.scale(.76, 1); // Recover a square icon on the wider sign face.
      c.strokeStyle = '#e8c981'; c.fillStyle = '#fff4d6';
      c.lineWidth = 5; c.lineJoin = 'round'; c.lineCap = 'round';
      const mark = (pts: readonly (readonly [number, number])[], fill = false): void => {
        c.beginPath();
        pts.forEach(([x, y], n) => n ? c.lineTo(x, y) : c.moveTo(x, y));
        if (fill) { c.closePath(); c.fill(); } else c.stroke();
      };
      if (place.finish === 'tile') {
        mark([[-18, 29], [-11, -16], [11, -16], [18, 29]], true);
        mark([[-14, -25], [0, -36], [14, -25], [-14, -25]]);
        mark([[-24, -19], [-43, -9]]);
        mark([[24, -19], [43, -9]]);
        mark([[-30, 36], [30, 36]]);
      } else if (place.finish === 'brick') {
        mark([[-38, -9], [-25, -25], [25, -25], [38, -9], [38, 23], [-38, 23], [-38, -9]]);
        mark([[-38, -9], [38, -9]]);
        mark([[-29, 17], [30, -3]]);
      } else {
        mark([[-28, 29], [-28, -33], [13, -33], [13, 29], [-28, 29]]);
        c.fillRect(-19, -24, 23, 16);
        mark([[13, -4], [26, -4], [26, 14], [36, 14], [36, -16], [28, -24]]);
        mark([[-36, 35], [20, 35]]);
      }
      c.restore();
      c.fillStyle = '#fff4d6'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'bold 57px Georgia, serif';
      c.fillText(place.name, 446, 82, 542);
      c.font = 'bold 22px system-ui, sans-serif';
      c.fillText(place.line, 446, 133, 542);
    });
  }
}

export default { id: 'tikk-port', priority: PRIORITY.ui + 2, create: (game) => new Port(game) } satisfies SystemModule;
