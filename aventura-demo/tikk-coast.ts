import { Group, Mesh, MeshBasicMaterial, RingGeometry, DoubleSide, OctahedronGeometry } from 'three';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';

const ID = 'tikk-coast-run';
const LIMIT = 240;
const HANDOFF_SECONDS = .8;
const GUIDE_RADIUS = 32;
type Guide = 'new' | 'marked' | 'seen';
const STOPS = [
  { id: 'waffle_hut', name: 'El comedor', task: 'Recoge las fotos en el comedor.' },
  { id: 'store_gellhorn', name: 'El almacén', task: 'Lleva el sobre al almacén del puerto.' },
  { id: 'gas_station', name: 'La estación', task: 'Deja el último paquete en la estación.' },
] as const;

class CoastRun implements GameSystem {
  private readonly marker = new Group();
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly ring = new RingGeometry(2.5, 2.69, 48);
  private readonly beacon = new OctahedronGeometry(.32);
  private readonly material = new MeshBasicMaterial({ color: 0x7effdb, side: DoubleSide, transparent: true, opacity: .9 });
  private readonly gem = new Mesh(this.beacon, this.material);
  private readonly panel = document.createElement('aside');
  private readonly label = document.createElement('div');
  private readonly handoffBar = document.createElement('progress');
  private readonly guideActions = document.createElement('div');
  private readonly mapButton = document.createElement('button');
  private readonly skipButton = document.createElement('button');
  private guide: Guide = 'new';
  private target: V3 | null = null;
  private previousWaypoint: V3 | null = null;
  private stop = -1;
  private time = 0;
  private handoff = 0;
  private record: number | null = null;
  private message = 'J · Empezar Encargo de la Costa';
  private enabled = false;

  constructor(private readonly game: Game) {}

  init(): void {
    const g = this.game;
    if (!g.systems.has('player') || !g.systems.has('world') || !g.navigation || !g.ui) return;
    if (STOPS.some((s) => !g.world.landmarks.byId(s.id))) return;
    this.enabled = true;
    const ring = new Mesh(this.ring, this.material);
    ring.rotation.x = -Math.PI / 2;
    this.gem.position.y = 1.7;
    this.marker.add(ring, this.gem);
    this.marker.name = ID;
    this.marker.visible = false;
    g.worldRoot.add(this.marker);
    this.panel.id = 'tikk-coast-run';
    this.panel.setAttribute('aria-label', 'Encargo de la Costa');
    this.handoffBar.max = HANDOFF_SECONDS;
    this.handoffBar.hidden = true;
    this.handoffBar.setAttribute('aria-label', 'Progreso de la entrega');
    this.handoffBar.style.cssText = 'width:100%;height:8px;margin-top:6px;accent-color:#7effdb';
    this.panel.append(this.label, this.guideActions, this.handoffBar);
    this.guideActions.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:9px';
    this.guideActions.append(this.mapButton, this.skipButton);
    for (const button of [this.mapButton, this.skipButton]) {
      button.type = 'button';
      button.style.cssText = 'min-height:44px;padding:7px 12px;border:1px solid #3c6d6f;border-radius:6px;background:#122f39;color:#e5fff7;font:700 12px system-ui;cursor:pointer;touch-action:manipulation;pointer-events:auto';
    }
    this.skipButton.textContent = 'Ahora no';
    this.mapButton.addEventListener('click', () => this.useGuide());
    this.skipButton.addEventListener('click', () => {
      if (!this.canAct() || this.guide !== 'new') return;
      this.guide = 'seen';
      g.save.save();
    });
    this.draw('idle', this.message);
    this.panel.hidden = true;
    document.getElementById('ui')?.append(this.panel);
  }

  update(): void {
    if (!this.enabled) return;
    const g = this.game;
    const player = g.player;
    const menu = document.getElementById('tikk-touch-actions');
    const dispatch = document.getElementById('tikk-dispatch');
    const paused = Boolean(g.ui?.isModal || g.missions?.active);
    this.panel.hidden = paused || Boolean(menu && !menu.hidden) || Boolean(dispatch && !dispatch.hidden);
    if (paused) {
      // Menus pause the clock. A campaign mission takes precedence over this side job.
      if (this.target && g.missions?.active) this.finish(false, 'Encargo interrumpido.');
      return;
    }
    if (g.input.isBlocked || !player.isAlive) {
      if (this.target && !player.isAlive) this.finish(false, 'Encargo interrumpido.');
      return;
    }
    if (this.target && g.input.wasPressed('KeyX') && this.canAct()) {
      g.input.consume('KeyX');
      this.finish(false, 'Saliste del encargo.');
    } else if (g.input.wasPressed('KeyJ') && this.canAct()) {
      if (this.target) g.navigation?.setWaypoint(this.target);
      else this.startRun();
    }
    const target = this.target;
    const inDeliveryZone = target && !g.state.interior
      && Math.hypot(player.position.x - target.x, player.position.z - target.z) < 3.1
      && Math.abs(player.position.y - target.y) < 2.5;
    const parkingAtTarget = player.isMounted && Boolean(inDeliveryZone);
    const handingOff = !player.isMounted && Boolean(inDeliveryZone) && !g.ui?.dialogue.active;
    this.handoff = handingOff ? this.handoff + g.time.realDt : 0;
    if (target) {
      // Change shape as well as color: a driver reached the ring, but has to walk the handoff.
      const color = parkingAtTarget ? 0xffce86 : 0x7effdb;
      if (this.material.color.getHex() !== color) this.material.color.setHex(color);
      this.gem.scale.set(parkingAtTarget ? 1.35 : 1, parkingAtTarget ? .52 : 1, parkingAtTarget ? 1.35 : 1);
      this.time += g.time.realDt;
      if (!this.reduceMotion.matches) {
        this.gem.position.y = 1.7 + Math.sin(this.time * 3.2) * .24;
        this.gem.rotation.y = this.time;
      }
      this.marker.visible = !g.state.interior;
      if (this.time > LIMIT) this.finish(false, 'Se acabó el tiempo.');
      else if (handingOff && this.handoff >= HANDOFF_SECONDS) {
        if (this.stop === STOPS.length - 1) this.finish(true, '¡Entrega completa!');
        else this.goTo(this.stop + 1);
      }
    }
    this.handoffBar.hidden = !this.target || this.handoff <= 0;
    this.handoffBar.value = Math.min(HANDOFF_SECONDS, this.handoff);
    const routeHint = document.documentElement.classList.contains('tikk-touch-mode') ? 'Acciones: retomar GPS o salir' : 'J: mostrar ruta · X: salir';
    const text = this.target
      ? `${this.stop + 1}/${STOPS.length} · ${parkingAtTarget ? 'Estaciona y baja del auto' : this.handoff > 0 ? 'Quédate en el círculo para confirmar' : STOPS[this.stop].task} · ${format(LIMIT - this.time)} · ${routeHint}`
      : this.message + (this.record === null ? '' : ' · Récord ' + format(this.record));
    if (!this.target && this.canAct() && this.guide === 'new') {
      if (g.input.pointerLocked) this.draw('idle', 'Primer encargo: recoge las fotos en el Comedor El Faro. J para iniciar.');
      else this.draw('new', '¿Por dónde empezar? Marca el Comedor El Faro. Todavía no corre el tiempo.');
    } else if (!this.target && this.canAct() && this.nearFirstStop()) {
      this.draw(g.input.pointerLocked ? 'idle' : 'near', 'Encargo de la Costa · Recoge las fotos en el comedor. J para iniciar.');
    } else if (!this.target && this.guide === 'marked') {
      const canRestore = this.canRestoreGuidePin();
      this.draw(canRestore ? 'restore' : 'idle', canRestore
        ? 'El Comedor El Faro sigue pendiente. Volver a marcarlo no inicia el tiempo.'
        : 'Ve al Comedor El Faro. El tiempo empieza cuando aceptas el encargo.');
    } else {
      this.draw('idle', text);
    }
  }

  /** The title can leave the pointer free for the first optional objective. */
  get hasNewPlayerGuide(): boolean {
    return this.enabled && this.guide === 'new';
  }

  private canAct(): boolean {
    const g = this.game;
    return this.enabled && g.player.isAlive && !g.state.interior && !g.input.isBlocked
      && !g.ui?.isModal && !g.ui?.dialogue.active && !g.missions?.active
      && !g.state.blips.some((b) => b.id === 'tikk-driving-run');
  }

  private spot(index: number): V3 {
    const g = this.game;
    const { door, doorHeading } = g.world.landmarks.byId(STOPS[index].id)!;
    // Move off the door collider so reaching the point doesn't enter an interior.
    const x = door.x + Math.sin(doorHeading) * 2.2;
    const z = door.z + Math.cos(doorHeading) * 2.2;
    return { x, y: g.physics.groundHeightAt(x, z) ?? door.y, z };
  }

  private nearFirstStop(): boolean {
    const door = this.game.world.landmarks.byId(STOPS[0].id)!.door;
    const p = this.game.player.position;
    return Math.hypot(p.x - door.x, p.z - door.z) < GUIDE_RADIUS;
  }

  private canRestoreGuidePin(): boolean {
    const g = this.game;
    return this.guide === 'marked' && this.canAct() && !this.nearFirstStop()
      && !g.input.pointerLocked && !!g.navigation && !g.navigation.waypoint;
  }

  private useGuide(): void {
    if (!this.canAct() || this.target) return;
    if (this.guide === 'new') {
      this.game.navigation?.setWaypoint(this.spot(0));
      this.guide = 'marked';
      this.game.save.save();
    } else if (this.nearFirstStop()) {
      this.startRun();
    } else if (this.canRestoreGuidePin()) {
      this.game.navigation?.setWaypoint(this.spot(0));
      this.game.save.save();
    }
  }

  private startRun(): void {
    const g = this.game;
    const waypoint = g.navigation?.waypoint;
    const first = this.spot(0);
    const wasGuideMark = this.guide === 'marked' && waypoint && Math.hypot(waypoint.x - first.x, waypoint.z - first.z) < .01;
    this.previousWaypoint = waypoint && !wasGuideMark ? { ...waypoint } : null;
    if (this.guide !== 'seen') {
      this.guide = 'seen';
      g.save.save();
    }
    this.time = 0;
    this.goTo(0);
  }

  private draw(mode: 'new' | 'near' | 'restore' | 'idle', text: string): void {
    if (this.label.textContent !== text) this.label.textContent = text;
    const show = mode !== 'idle';
    if (this.panel.dataset.mode === mode) return;
    this.panel.dataset.mode = mode;
    this.guideActions.hidden = !show;
    this.guideActions.style.display = show ? 'flex' : 'none';
    this.skipButton.hidden = mode !== 'new';
    this.mapButton.textContent = mode === 'new' ? 'Marcar el comedor'
      : mode === 'restore' ? 'Volver a marcar el comedor' : 'Iniciar encargo';
    this.panel.style.cssText = 'position:absolute;background:#091624eb;color:#f0fffc;border-left:3px solid #7effdb;padding:9px 13px;border-radius:5px;font:600 12px/1.45 system-ui;box-sizing:border-box;'
      + (show
        ? 'inset:clamp(70px,18vh,132px) auto auto 50% !important;transform:translateX(-50%);z-index:23;width:min(calc(100vw - 24px),clamp(266px,calc(30vh + 106px),322px));max-width:none !important;pointer-events:none;'
        : 'right:12px;bottom:18px;z-index:4;max-width:min(42vw,295px);pointer-events:none;');
  }

  private goTo(index: number): void {
    const g = this.game;
    const waypoint = g.navigation?.waypoint;
    // A cleared route can mean GPS detected arrival at the previous stop.
    const follow = !this.target || !waypoint ||
      (waypoint.x === this.target.x && waypoint.z === this.target.z);
    const stop = STOPS[index];
    this.target = this.spot(index);
    const { x, y, z } = this.target;
    this.stop = index;
    this.handoff = 0;
    this.marker.position.set(x, y + .06, z);
    this.marker.visible = true;
    g.navigation?.addBlip({ id: ID, kind: 'objective', position: this.target, label: stop.name });
    if (follow) g.navigation?.setWaypoint(this.target);
  }

  private finish(passed: boolean, result: string): void {
    const g = this.game;
    const waypoint = g.navigation?.waypoint;
    if (!waypoint || (waypoint.x === this.target?.x && waypoint.z === this.target?.z)) {
      g.navigation?.setWaypoint(this.previousWaypoint);
    }
    this.previousWaypoint = null;
    this.target = null;
    this.stop = -1;
    this.handoff = 0;
    this.marker.visible = false;
    g.navigation?.removeBlip(ID);
    this.message = result + ' · J para repetir';
    if (passed) {
      this.record = this.record === null ? this.time : Math.min(this.record, this.time);
      g.economy?.add(150, 'mission');
      g.save.save();
    }
    g.ui?.notify(passed ? result + '  +$150' : result, passed ? 'money' : 'warning');
  }

  serialize(): unknown { return { record: this.record, guide: this.guide }; }
  deserialize(data: unknown): void {
    const saved = typeof data === 'object' && data ? data as { record?: unknown; guide?: unknown } : null;
    const value = saved ? saved.record : data;
    this.record = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= LIMIT ? value : null;
    const guide = saved?.guide;
    this.guide = guide === 'new' || guide === 'marked' || guide === 'seen' ? guide : this.record === null ? 'new' : 'seen';
  }

  dispose(): void {
    this.game.navigation?.removeBlip(ID);
    this.marker.removeFromParent();
    this.panel.remove();
    this.ring.dispose();
    this.beacon.dispose();
    this.material.dispose();
  }
}

function format(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

export default { id: 'tikk-coast', priority: PRIORITY.ui + 1, create: (game) => new CoastRun(game) } satisfies SystemModule;
