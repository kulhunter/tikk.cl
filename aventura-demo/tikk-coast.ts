import { Group, Mesh, MeshBasicMaterial, RingGeometry, DoubleSide, OctahedronGeometry } from 'three';
import type { V3 } from '../../core/entities';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';

const ID = 'tikk-coast-run';
const LIMIT = 240;
const STOPS = [
  { id: 'waffle_hut', name: 'El comedor', task: 'Recoge las fotos en el comedor.' },
  { id: 'store_gellhorn', name: 'El almacén', task: 'Lleva el sobre al almacén del puerto.' },
  { id: 'gas_station', name: 'La estación', task: 'Deja el último paquete en la estación.' },
] as const;

class CoastRun implements GameSystem {
  private readonly marker = new Group();
  private readonly ring = new RingGeometry(2.5, 2.69, 48);
  private readonly beacon = new OctahedronGeometry(.32);
  private readonly material = new MeshBasicMaterial({ color: 0x7effdb, side: DoubleSide, transparent: true, opacity: .9 });
  private readonly gem = new Mesh(this.beacon, this.material);
  private readonly panel = document.createElement('aside');
  private target: V3 | null = null;
  private previousWaypoint: V3 | null = null;
  private stop = -1;
  private time = 0;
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
    this.marker.add(ring, this.gem);
    this.marker.name = ID;
    this.marker.visible = false;
    g.worldRoot.add(this.marker);
    this.panel.id = 'tikk-coast-run';
    this.panel.setAttribute('aria-label', 'Encargo de la Costa');
    this.panel.style.cssText = 'position:absolute;right:12px;bottom:18px;z-index:4;max-width:min(42vw,295px);background:#091624eb;color:#f0fffc;border-left:3px solid #7effdb;padding:9px 13px;border-radius:5px;font:600 12px/1.45 system-ui;pointer-events:none;';
    this.panel.hidden = true;
    document.getElementById('ui')?.append(this.panel);
  }

  update(): void {
    if (!this.enabled) return;
    const g = this.game;
    const player = g.player;
    this.panel.hidden = Boolean(g.ui?.isModal || g.missions?.active);
    if (this.panel.hidden) {
      // Menus pause the clock. A campaign mission takes precedence over this side job.
      if (this.target && g.missions?.active) this.finish(false, 'Encargo interrumpido.');
      return;
    }
    if (g.input.isBlocked || !player.isAlive) {
      if (this.target && !player.isAlive) this.finish(false, 'Encargo interrumpido.');
      return;
    }
    if (g.input.wasPressed('KeyJ') && !g.state.interior && !g.state.blips.some((b) => b.id === 'tikk-driving-run')) {
      if (this.target) {
        g.navigation?.setWaypoint(this.target);
      } else {
        this.previousWaypoint = g.navigation?.waypoint ? { ...g.navigation.waypoint } : null;
        this.time = 0;
        this.goTo(0);
      }
    }
    const target = this.target;
    if (target) {
      this.time += g.time.realDt;
      this.gem.position.y = 1.7 + Math.sin(this.time * 3.2) * .24;
      this.gem.rotation.y = this.time;
      this.marker.visible = !g.state.interior;
      if (this.time > LIMIT) this.finish(false, 'Se acabó el tiempo.');
      else if (!g.state.interior && !player.isMounted && Math.hypot(player.position.x - target.x, player.position.z - target.z) < 3.1
        && Math.abs(player.position.y - target.y) < 2.5) {
        if (this.stop === STOPS.length - 1) this.finish(true, '¡Entrega completa!');
        else this.goTo(this.stop + 1);
      }
    }
    const text = this.target
      ? `${this.stop + 1}/${STOPS.length} · ${STOPS[this.stop].task} · ${format(LIMIT - this.time)} · J: mostrar ruta`
      : this.message + (this.record === null ? '' : ' · Récord ' + format(this.record));
    if (this.panel.textContent !== text) this.panel.textContent = text;
  }

  private goTo(index: number): void {
    const g = this.game;
    const waypoint = g.navigation?.waypoint;
    // On a later leg, keep a player-selected detour. A cleared route can
    // mean the GPS already detected arrival at the previous stop.
    const follow = !this.target || !waypoint ||
      (waypoint.x === this.target.x && waypoint.z === this.target.z);
    const stop = STOPS[index];
    const { door, doorHeading } = g.world.landmarks.byId(stop.id)!;
    // Move away from the door so finishing the checkpoint never opens an interior.
    const x = door.x + Math.sin(doorHeading) * 2.2;
    const z = door.z + Math.cos(doorHeading) * 2.2;
    const y = g.physics.groundHeightAt(x, z) ?? door.y;
    this.target = { x, y, z };
    this.stop = index;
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

  serialize(): unknown { return this.record; }
  deserialize(data: unknown): void {
    this.record = typeof data === 'number' && Number.isFinite(data) && data >= 0 && data <= LIMIT ? data : null;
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
