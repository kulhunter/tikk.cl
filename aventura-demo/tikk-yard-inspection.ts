import { BoxGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Shape, ShapeGeometry, Vector3 } from 'three';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';

import { Groups, type RaycastHit } from '../../physics/Physics';

const ID = 'tikk-yard-inspection';
const KEY = 'KeyK';
const STATIONS = [
  { name: 'Portón', verb: 'Revisar portón', x: -609.5, y: 0, z: -507.2 },
  { name: 'Carril de carga', verb: 'Revisar carril', x: -616, y: 0, z: -507.2 },
  { name: 'Salida interior', verb: 'Confirmar salida despejada', x: -624, y: 0, z: -507.2 },
] as const;

class YardInspection implements GameSystem {
  private readonly group = new Group();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly foot = new MeshStandardMaterial({ color: 0x122b34, roughness: .8 });
  private readonly amber = new MeshStandardMaterial({ color: 0xffdb6e, emissive: 0xe68920, emissiveIntensity: .9 });
  private readonly green = new MeshStandardMaterial({ color: 0x7beccb, emissive: 0x318467, emissiveIntensity: .6 });
  private readonly markers: Group[] = [];
  private readonly trailPaint = new MeshBasicMaterial({ color: 0xffdb6e, side: DoubleSide,
    transparent: true, opacity: .76, depthWrite: false });
  private readonly trailGroup = new Group();
  private readonly trails: Mesh<ShapeGeometry, MeshBasicMaterial>[] = [];
  private readonly reachOrigin = new Vector3();
  private readonly reachDirection = new Vector3();
  private readonly reachHit: RaycastHit = { entity: null, point: new Vector3(), normal: new Vector3(), toi: 0,
    collider: null as unknown as RaycastHit['collider'] };
  private readonly reachOptions = { groups: Groups.STATIC };
  private readonly approachHint = document.createElement('div');
  private next = 0;
  private mounted = false;

  constructor(private readonly game: Game) {}

  init(): void {
    const g = this.game;
    if (g.params.get('port') === 'classic' || g.params.get('yard') === 'off' ||
        !g.systems.has('world') || !g.systems.has('player') || !g.ui ||
        !g.world.landmarks.byId('store_gellhorn')) return;
    this.mounted = true;
    this.approachHint.id = 'tikk-yard-approach-hint';
    this.approachHint.setAttribute('role', 'status');
    this.approachHint.setAttribute('aria-atomic', 'true');
    this.approachHint.style.cssText = 'position:absolute;left:50%;top:31%;transform:translateX(-50%);width:max-content;max-width:86vw;color:#fff4dd;background:#17282eeb;border-radius:5px;text-align:center;font:600 12px/1.4 system-ui;pointer-events:none';
    document.getElementById('ui')?.append(this.approachHint);
    this.group.name = ID;
    for (const [i, station] of STATIONS.entries()) {
      const marker = new Group();
      marker.name = 'yard-checkpoint-' + (i + 1);
      marker.position.set(station.x, .13, station.z);
      const base = new Mesh(this.box, this.foot);
      base.scale.set(.45, .15, .45);
      const stem = new Mesh(this.box, this.foot);
      stem.position.y = .43;
      stem.scale.set(.10, .78, .10);
      const lamp = new Mesh(this.box, this.amber);
      lamp.name = 'yard-checkpoint-cap';
      marker.add(base, stem, lamp);
      this.markers.push(marker);
      this.group.add(marker);
    }
    this.trailGroup.name = 'tikk-yard-footpath';
    // Brief, low ground chevrons connect the checked post to the next,
    // without adding colliders, a new route destination, or a line through buildings.
    for (let i = 1; i < STATIONS.length; i++) {
      const from = STATIONS[i - 1], to = STATIONS[i];
      const signs = [.36, .53, .70].map(fraction => {
        const x = from.x + (to.x - from.x) * fraction;
        const z = from.z + (to.z - from.z) * fraction;
        const arrow = new Shape();
        arrow.moveTo(x - .36, z);
        arrow.lineTo(x + .14, z - .37);
        arrow.lineTo(x + .32, z - .24);
        arrow.lineTo(x - .02, z);
        arrow.lineTo(x + .32, z + .24);
        arrow.lineTo(x + .14, z + .37);
        arrow.closePath();
        return arrow;
      });
      const path = new Mesh(new ShapeGeometry(signs), this.trailPaint);
      path.name = 'tikk-yard-leg-' + i;
      path.rotation.x = Math.PI / 2;
      path.position.y = .055;
      this.trailGroup.add(path);
      this.trails.push(path);
    }
    g.worldRoot.add(this.group, this.trailGroup);
    this.sync();
  }

  update(): void {
    if (!this.mounted) return;
    const g = this.game;
    const p = g.player.position;
    const entry = STATIONS[0];
    this.group.visible = !g.state.interior && Math.hypot(p.x - entry.x, p.z - entry.z) < 115;
    const busy = Boolean(g.missions?.active || g.state.blips.some(b => b.id === 'tikk-driving-run' || b.id === 'tikk-coast-run'));
    // A timed job takes priority: don't lead Dan to a checkpoint he can't inspect.
    // Keep checked posts and saved progress; only suspend the active guidance.
    this.trailGroup.visible = !busy && this.group.visible && !g.player.isMounted && g.player.isAlive && Math.abs(p.y - entry.y) < 2.7;
    const activeMarker = this.markers[this.next];
    if (activeMarker) activeMarker.visible = !busy;
    const s = STATIONS[this.next];
    const nearby = s && !busy && this.group.visible && Math.hypot(p.x - s.x, p.z - s.z) <= 2.05 &&
      Math.abs(p.y - s.y) <= .85 && g.player.isAlive && !g.player.isMounted &&
      !g.input.isBlocked && !g.ui?.isModal && !g.ui?.dialogue.active;
    const reachable = Boolean(nearby && s && this.canReachPost(p, s));
    const explanation = nearby && !reachable ? 'Rodea el obstáculo para llegar al punto por el paso peatonal.' : '';
    if (this.approachHint.textContent !== explanation) {
      this.approachHint.textContent = explanation;
      this.approachHint.style.padding = explanation ? '7px 11px' : '0';
    }
    if (!reachable || !s) {
      g.ui?.clearPrompt(KEY);
      return;
    }
    g.ui?.prompt(KEY, `${this.next + 1}/3 · ${s.verb}`);
    if (!g.input.wasPressed(KEY)) return;
    this.next++;
    g.ui?.clearPrompt(KEY);
    this.sync();
    if (this.next === STATIONS.length) {
      g.economy?.add(90, 'mission');
      g.ui?.notify('Patio revisado · puesto listo para el turno', 'money');
    } else {
      g.ui?.notify(`${this.next}/3 · Sigue al punto: ${STATIONS[this.next].name}.`);
    }
    g.save.save();
  }

  private canReachPost(p: { x: number; y: number; z: number }, s: (typeof STATIONS)[number]): boolean {
    // A torso-height line ignores curbs/low steps while separating walls and fences.
    this.reachOrigin.set(p.x, p.y + .80, p.z);
    this.reachDirection.set(s.x - p.x, 0, s.z - p.z);
    const length = this.reachDirection.length();
    return length < .01 || !this.game.physics.raycastInto(this.reachHit, this.reachOrigin,
      this.reachDirection.multiplyScalar(1 / length), length, this.reachOptions);
  }

  get complete(): boolean { return this.next === STATIONS.length; }

  serialize(): unknown { return { inspected: this.next }; }

  deserialize(raw: unknown): void {
    const n = (raw as { inspected?: unknown } | null)?.inspected;
    this.next = typeof n === 'number' && Number.isInteger(n) ? Math.min(STATIONS.length, Math.max(0, n)) : 0;
    this.sync();
  }

  private sync(): void {
    if (!this.mounted) return;
    this.trails.forEach((trail, i) => { trail.visible = i === this.next - 1; });
    this.markers.forEach((m, i) => {
      m.visible = i <= this.next;
      const complete = i < this.next;
      const cap = m.children[2] as Mesh;
      cap.material = complete ? this.green : this.amber;
      // Shape as well as color distinguishes the next point from checked points.
      // Keep the base of each cap on the same stem, using the existing mesh.
      cap.position.y = complete ? .87 : 1.075;
      cap.scale.set(complete ? .43 : .27, complete ? .10 : .51, complete ? .36 : .27);
    });
    const g = this.game;
    g.navigation?.removeBlip(ID);
    const s = STATIONS[this.next];
    if (s) g.navigation?.addBlip({
      id: ID, kind: 'contact', position: s,
      label: `Ronda del patio · ${this.next + 1}/3 · ${s.name}`,
    });
  }

  dispose(): void {
    if (!this.mounted) return;
    this.game.navigation?.removeBlip(ID);
    this.game.ui?.clearPrompt(KEY);
    this.approachHint.remove();
    this.group.removeFromParent();
    this.trailGroup.removeFromParent();
    for (const trail of this.trails) trail.geometry.dispose();
    this.trailPaint.dispose();
    this.box.dispose();
    this.foot.dispose();
    this.amber.dispose();
    this.green.dispose();
  }
}

export default { id: ID, priority: PRIORITY.ui + 5, create: game => new YardInspection(game) } satisfies SystemModule;
