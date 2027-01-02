import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DynamicDrawUsage, Fog, Group, InstancedMesh,
  LineBasicMaterial, LinearFilter, LineSegments, MathUtils, MeshBasicMaterial, Object3D, PlaneGeometry,
  RGBAFormat,
} from 'three';
import { tikkRoadWetness } from '../../tikk-weather-state';
import { Config } from '../../core/Config';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';

const PORT = ['waffle_hut', 'store_gellhorn', 'gas_station'];
const SPREAD = 125;
const CAP = 24;
const DROP_COUNT = 160;
const DRIPS_PER_ROOF = 7;
const RIPPLE_EDGES = 8;
const RIPPLE_SECONDS = .36;
const RAIN_SIZE = 15;
const DAY_HAZE = new Color('#aebbc2');
const NIGHT_HAZE = new Color('#304a65');
const SKY_SHEEN = new Color('#8aa2b1');
const NIGHT_SHEEN = new Color('#304356');

type Roof = { x: number; z: number; y: number; ux: number; uz: number; vx: number; vz: number; lipY: number; lipX: number; lipZ: number; spanX: number; spanZ: number; groundY?: number };


function random(i: number): number {
  const n = Math.sin(i * 77.351 + 94.223) * 43758.5453;
  return n - Math.floor(n);
}

export function coastalWeather(hour: number): { drizzle: number; damp: number } {
  const h = ((hour % 24) + 24) % 24;
  const morning = MathUtils.clamp((h - 5) / 1.5, 0, 1) * MathUtils.clamp((9.4 - h) / 2, 0, 1);
  const evening = MathUtils.clamp((h - 17.8) / 1.4, 0, 1) * MathUtils.clamp((21 - h) / 1.5, 0, 1);
  const dampMorning = MathUtils.clamp((h - 4) / 2, 0, 1) * MathUtils.clamp((12 - h) / 3.5, 0, 1);
  const dampEvening = MathUtils.clamp((h - 17.3) / 1.8, 0, 1) * MathUtils.clamp((24 - h) / 3, 0, 1);
  return {
    drizzle: Math.max(morning * .76, evening * .56),
    damp: Math.max(dampMorning, dampEvening * .9),
  };
}

function wetMask(): DataTexture {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + .5) / size * 2 - 1, v = (y + .5) / size * 2 - 1;
      const angle = Math.atan2(v, u);
      const edge = .80 + Math.sin(angle * 3 + .9) * .075 + Math.cos(angle * 7) * .04;
      const coverage = 1 - MathUtils.smoothstep(Math.hypot(u, v), edge - .17, edge);
      const sheen = .65 + .24 * Math.cos(u * 3 - v * 2) + .11 * Math.sin(v * 11 + u * 8);
      const offset = 4 * (x + size * y);
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = Math.round(115 + 115 * sheen);
      pixels[offset + 3] = Math.round(255 * coverage);
    }
  }
  const texture = new DataTexture(pixels, size, size, RGBAFormat);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

class PortAtmosphere implements GameSystem {
  private readonly root = new Group();
  private readonly coastFog = new Fog('#aebbc2', 45, 410);
  private readonly tint = new Color();
  private readonly roofs: Roof[] = [];
  private readonly nearbyRoofs: Roof[] = [];
  private readonly puddleGround: { x: number; y: number; z: number; fx: number; fz: number; width: number; length: number }[] = [];
  private ripple: { x: number; y: number; z: number; left: number } | null = null;
  private readonly centers: { x: number; z: number }[] = [];
  private readonly puddleGeometry = new PlaneGeometry(1, 1);
  private mask?: DataTexture;
  private readonly puddleMaterial = new MeshBasicMaterial({
    color: SKY_SHEEN, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    forceSinglePass: true,
  });
  private readonly puddles = new InstancedMesh(this.puddleGeometry, this.puddleMaterial, CAP);
  private readonly dropData = new Float32Array(DROP_COUNT * 3);
  private readonly segments = new Float32Array((DROP_COUNT + PORT.length * DRIPS_PER_ROOF + RIPPLE_EDGES) * 6);
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly rainGeometry = new BufferGeometry();
  private readonly rainMaterial = new LineBasicMaterial({ color: '#a4bdcc', transparent: true, depthWrite: false });
  private readonly rain = new LineSegments(this.rainGeometry, this.rainMaterial);
  private planted = false;
  private initialized = false;
  private shelterStatus: HTMLDivElement | null = null;
  private local = 0;
  private rainOriginX = 0;
  private rainOriginY = Number.NaN;
  private rainOriginZ = 0;

  constructor(private readonly game: Game) {}

  init(): void {
    const g = this.game;
    if (g.params.get('port') === 'classic' || g.params.get('weather') === 'off'
      || !g.systems.has('world') || !g.systems.has('player')) return;
    for (const id of PORT) {
      const place = g.world.landmarks.byId(id);
      if (place) this.centers.push(place.door);
      const mesh = g.worldRoot.getObjectByName(`tikk-port-awning:${id}`);
      if (mesh) {
        // Existing flat, horizontal roof. Use its real rendered dimensions and rotation.
        mesh.updateWorldMatrix(true, false);
        const e = mesh.matrixWorld.elements;
        const w2 = e[0] * e[0] + e[2] * e[2], d2 = e[8] * e[8] + e[10] * e[10];
        this.roofs.push({ x: e[12], z: e[14], y: e[13] + Math.abs(e[5]) * .5,
          ux: e[0] / w2, uz: e[2] / w2, vx: e[8] / d2, vz: e[10] / d2,
          lipY: e[13] - Math.abs(e[5]) * .5, lipX: e[12] + e[8] * .57, lipZ: e[14] + e[10] * .57,
          spanX: e[0], spanZ: e[2] });
      }
    }
    if (!this.centers.length) return;
    this.root.name = 'tikk-port-atmosphere';
    this.root.visible = false;
    this.puddles.name = 'tikk-port-puddles';
    this.rain.name = 'tikk-port-drizzle';
    this.mask = wetMask();
    this.puddleMaterial.map = this.mask;
    this.puddles.count = 0;
    this.rain.frustumCulled = false;
    const position = new BufferAttribute(this.segments, 3);
    position.setUsage(DynamicDrawUsage);
    this.rainGeometry.setAttribute('position', position);
    for (let i = 0; i < this.dropData.length; i++) this.dropData[i] = random(i + 41);
    this.root.add(this.puddles, this.rain);
    g.worldRoot.add(this.root);
    const ui = document.getElementById('ui');
    if (ui && this.roofs.length) {
      const status = document.createElement('div');
      status.id = 'tikk-port-shelter';
      status.className = 'tikk-port-shelter';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-atomic', 'true');
      ui.append(status);
      this.shelterStatus = status;
    }
    this.initialized = true;
  }

  private coastCoverage(p: { x: number; z: number }): number {
    let distance = Infinity;
    for (const spot of this.centers) distance = Math.min(distance, Math.hypot(p.x - spot.x, p.z - spot.z));
    return 1 - MathUtils.smoothstep(distance, SPREAD * .58, SPREAD);
  }

  private underAwning(p: { x: number; y: number; z: number }): boolean {
    return this.roofs.some(roof => {
      const dx = p.x - roof.x, dz = p.z - roof.z;
      return p.y >= roof.lipY - 3.2 && p.y + 1.6 < roof.lipY &&
        Math.abs(dx * roof.ux + dz * roof.uz) < .5 && Math.abs(dx * roof.vx + dz * roof.vz) < .5;
    });
  }

  exposedToDrizzle(p: { x: number; y: number; z: number }): boolean {
    if (!this.initialized || this.game.ui?.isModal || this.game.state.interior) return false;
    const drizzle = this.game.params.get('weather') === 'wet' ? 1 : coastalWeather(this.game.time.hour).drizzle;
    return drizzle > .25 && this.coastCoverage(p) * drizzle > .25 && !this.underAwning(p);
  }

  update(dt: number): void {
    if (!this.initialized) return;
    const g = this.game, world = g.world, day = world.dayNight;
    const p = g.player.position;
    const nearby = this.coastCoverage(p);
    const outside = !g.ui?.isModal && !g.state.interior && world.dayNight.fog != null && g.worldRoot.visible;
    const target = outside ? nearby : 0;
    this.local = outside ? MathUtils.damp(this.local, target, 2.8, Math.min(dt, .1)) : 0;
    const { drizzle, damp } = g.params.get('weather') === 'wet' ? { drizzle: 1, damp: 1 } : coastalWeather(g.time.hour);
    const amount = this.local * damp;
    const drops = this.local * drizzle;
    if (this.shelterStatus) {
      const sheltered = outside && amount > .015 && drops > .08 && g.player.isAlive && !g.player.isMounted &&
        this.underAwning(p);
      const label = sheltered ? 'Bajo techo · A salvo de la llovizna' : '';
      if (this.shelterStatus.textContent !== label) this.shelterStatus.textContent = label;
    }
    tikkRoadWetness(g).value = amount;
    this.root.visible = amount > .015;
    if (!this.root.visible) {
      this.rainOriginY = Number.NaN;
      this.ripple = null;
      if (g.scene.fog === this.coastFog) g.scene.fog = day.fog;
      return;
    }
    if (!this.planted) this.plantPuddles();
    const haze = amount * (.40 + .46 * drizzle);
    this.tint.copy(DAY_HAZE).lerp(NIGHT_HAZE, world.night01);
    this.coastFog.color.copy(day.fog.color).lerp(this.tint, haze);
    this.coastFog.near = MathUtils.lerp(day.fog.near, 42, haze);
    this.coastFog.far = MathUtils.lerp(day.fog.far, 395, haze);
    if (g.scene.fog === day.fog || g.scene.fog === this.coastFog) g.scene.fog = this.coastFog;

    this.puddleMaterial.color.copy(SKY_SHEEN).lerp(NIGHT_SHEEN, world.night01);
    this.puddleMaterial.opacity = .52 * amount;
    // Keep damp surfaces, fog and shelter feedback without close-camera motion.
    this.rain.visible = drops > .08 && !this.reduceMotion.matches;
    if (this.rain.visible) {
      this.stepRipple(dt);
      this.moveRain(dt, drops);
    } else {
      this.rainOriginY = Number.NaN;
      this.ripple = null;
    }
  }

  private stepRipple(dt: number): void {
    const player = this.game.player, p = player.position, v = player.velocity;
    if (!player.isAlive || player.isMounted) { this.ripple = null; return; }
    if (this.ripple) {
      this.ripple.left = Math.max(0, this.ripple.left - dt);
      if (this.ripple.left > 0) return;
      this.ripple = null;
    }
    if (Math.hypot(v.x, v.z) < .55 || Math.abs(v.y) > 1.55) return;
    for (const water of this.puddleGround) {
      const dx = p.x - water.x, dz = p.z - water.z;
      if (Math.abs(p.y - water.y) > .18 || Math.abs(dx) > 2.25 || Math.abs(dz) > 2.25) continue;
      const across = (dx * water.fz - dz * water.fx) / water.width;
      const along = (dx * water.fx + dz * water.fz) / water.length;
      if (across * across + along * along > .78) continue;
      this.ripple = { x: p.x, y: water.y + Config.world.roadSurfaceY + .03, z: p.z, left: RIPPLE_SECONDS };
      return;
    }
  }

  private plantPuddles(): void {
    // Called once from the frame loop, after the world's static physics has stepped.
    this.planted = true;
    const { world, physics } = this.game, graph = world.roadGraph;
    const dummy = new Object3D();
    let count = 0;
    for (const [section, spot] of this.centers.entries()) {
      const lane = graph.nearestLanePoint({ ...spot, y: 0 });
      if (!lane || lane.edge.isHighway) continue;
      const forward = lane.direction, rightX = -forward.z, rightZ = forward.x;
      for (let k = 0; k < 10 && count < CAP; k++) {
        const i = k + section * 31, along = -54 + k * 12 + random(i) * 3;
        const side = (random(i + 27) - .5) * 1.16;
        const x = lane.point.x + forward.x * along + rightX * side;
        const z = lane.point.z + forward.z * along + rightZ * side;
        const candidate = graph.nearestLanePoint({ x, y: 0, z });
        if (!candidate || candidate.edge.id !== lane.edge.id || Math.hypot(candidate.point.x - x, candidate.point.z - z) > .85) continue;
        const y = physics.groundHeightAt(x, z, 1.6, 2.1);
        if (y === null || Math.abs(y) > .10 || world.isInWater({ x, y, z })) continue;
        // Long/low puddles in lane direction; they do not alter drive friction or collision.
        dummy.position.set(x, y + Config.world.roadSurfaceY + .005, z);
        dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(forward.x, forward.z));
        const width = .54 + random(i + 6) * .54, length = 1.4 + random(i + 20) * 2.8;
        dummy.scale.set(width, length, 1);
        this.puddleGround.push({ x, y, z, fx: forward.x, fz: forward.z, width: width / 2, length: length / 2 });
        dummy.updateMatrix();
        this.puddles.setMatrixAt(count++, dummy.matrix);
      }
    }
    this.puddles.count = count;
    this.puddles.instanceMatrix.needsUpdate = true;
    this.puddles.computeBoundingSphere();
  }

  private moveRain(delta: number, intensity: number): void {
    const c = this.game.viewCamera.position;
    const dt = MathUtils.clamp(delta, 0, .08);
    const spanHeight = 7;
    // Keep nearby drops in world space when Dan jumps or the camera enters a car.
    // Large cuts and the first visible frame re-seed the volume around the camera.
    const rise = (c.y - this.rainOriginY) / spanHeight;
    const dy = Math.abs(rise) < 1 ? rise : 0;
    this.rainOriginY = c.y;
    let dx = (c.x - this.rainOriginX) / RAIN_SIZE, dz = (c.z - this.rainOriginZ) / RAIN_SIZE;
    if (Math.abs(dx) > 1) dx = 0;
    if (Math.abs(dz) > 1) dz = 0;
    this.rainOriginX = c.x;
    this.rainOriginZ = c.z;
    const roofs = this.nearbyRoofs;
    roofs.length = 0;
    for (const roof of this.roofs) {
      if (Math.abs(roof.x - c.x) < RAIN_SIZE / 2 + 5 && Math.abs(roof.z - c.z) < RAIN_SIZE / 2 + 5) roofs.push(roof);
    }
    const target = Math.round(intensity * DROP_COUNT);
    let count = 0;
    for (let i = 0; i < DROP_COUNT; i++) {
      const d = i * 3;
      const rx = this.dropData[d] + dt * .13 - dx;
      const ry = this.dropData[d + 1] - dt * (1 + .26 * (i % 3)) - dy;
      const rz = this.dropData[d + 2] - dt * .048 - dz;
      this.dropData[d] = rx - Math.floor(rx);
      this.dropData[d + 1] = ry - Math.floor(ry);
      this.dropData[d + 2] = rz - Math.floor(rz);
      if (i >= target) continue;
      const x = c.x + (this.dropData[d] - .5) * RAIN_SIZE;
      const y = c.y - 1.1 + this.dropData[d + 1] * spanHeight;
      const z = c.z + (this.dropData[d + 2] - .5) * RAIN_SIZE;
      const length = .20 + (i % 5) * .042;
      let clip = 0;
      for (const roof of roofs) {
        if (y >= roof.y) continue;
        const t = (roof.y - y) / length;
        const ax = x - .055 * t - roof.x, az = z + .021 * t - roof.z;
        if (Math.abs(ax * roof.ux + az * roof.uz) < .5 && Math.abs(ax * roof.vx + az * roof.vz) < .5) {
          clip = Math.max(clip, t);
        }
      }
      if (clip >= 1) continue;
      const j = count++ * 6;
      this.segments[j] = x - .055 * clip;
      this.segments[j + 1] = y + length * clip;
      this.segments[j + 2] = z + .021 * clip;
      this.segments[j + 3] = x - .055;
      this.segments[j + 4] = y + length;
      this.segments[j + 5] = z + .021;
    }
    // Runoff falls just beyond the street-facing edge, not under the sheltered area.
    // Keep it in the original rain draw call.
    if (intensity > .25) {
      const elapsed = this.game.time.realElapsed;
      for (const roof of roofs) {
        if (Math.hypot(roof.lipX - c.x, roof.lipZ - c.z) > 9) continue;
        const ground = roof.groundY ??= this.game.physics.groundHeightAt(roof.lipX, roof.lipZ, roof.lipY - .12, 8)
          ?? roof.lipY - 1.8;
        const impact = Math.min(ground + .018, roof.lipY - .2);
        const outward = Math.hypot(roof.vx, roof.vz) || 1;
        for (let i = 0; i < DRIPS_PER_ROOF; i++) {
          const u = ((i + .5) / DRIPS_PER_ROOF - .5) * .9;
          const phase = (elapsed * (1.18 + i * .06) + random(i + 201)) % 1;
          const x = roof.lipX + u * roof.spanX, z = roof.lipZ + u * roof.spanZ;
          const fall = Math.min(1, phase / .92);
          const y = MathUtils.lerp(roof.lipY, impact, fall * fall);
          // Reuse this streak's segment for its brief splash; no extra points or draw.
          const splash = phase >= .92 ? .06 + (phase - .92) * 1.75 : 0;
          const j = count++ * 6;
          this.segments[j] = x;
          this.segments[j + 1] = y;
          this.segments[j + 2] = z;
          this.segments[j + 3] = x + splash * roof.vx / outward;
          this.segments[j + 4] = splash ? impact : Math.min(roof.lipY, y + .13);
          this.segments[j + 5] = z + splash * roof.vz / outward;
        }
      }
    }
    if (this.ripple) {
      const { x, y, z, left } = this.ripple;
      const radius = MathUtils.lerp(.06, .23, 1 - left / RIPPLE_SECONDS);
      for (let i = 0; i < RIPPLE_EDGES; i++) {
        const a = i * Math.PI * 2 / RIPPLE_EDGES, b = (i + 1) * Math.PI * 2 / RIPPLE_EDGES;
        const j = count++ * 6;
        this.segments[j] = x + radius * Math.cos(a);
        this.segments[j + 1] = y;
        this.segments[j + 2] = z + radius * Math.sin(a);
        this.segments[j + 3] = x + radius * Math.cos(b);
        this.segments[j + 4] = y;
        this.segments[j + 5] = z + radius * Math.sin(b);
      }
    }
    this.rainMaterial.opacity = .48 * intensity;
    this.rainGeometry.setDrawRange(0, count * 2);
    this.rainGeometry.getAttribute('position').needsUpdate = true;
  }

  dispose(): void {
    const g = this.game;
    tikkRoadWetness(g).value = 0;
    if (g.scene.fog === this.coastFog) g.scene.fog = g.systems.has('world') ? g.world.dayNight.fog : null;
    this.shelterStatus?.remove();
    this.root.removeFromParent();
    this.puddles.dispose();
    this.mask?.dispose();
    this.puddleGeometry.dispose();
    this.puddleMaterial.dispose();
    this.rainGeometry.dispose();
    this.rainMaterial.dispose();
  }
}

export default {
  id: 'tikk-port-atmosphere',
  priority: PRIORITY.ui + 3,
  create: (g: Game) => new PortAtmosphere(g),
} satisfies SystemModule;
