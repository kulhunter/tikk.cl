import {
  BoxGeometry, BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, LineBasicMaterial,
  LineSegments, Mesh, MeshStandardMaterial, PlaneGeometry, SpotLight, SRGBColorSpace,
} from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import { Groups } from '../../physics/Physics';

const AREA = { x: -621.6, z: -509.4, width: 20.2, depth: 18.8 };
const GATE_X = -612.0;
const GATE_CENTER = -507.2;
const GATE_SPAN = 9.55;
const CLOSE_RADIUS = 115;
const YARD_HEIGHT = 0.07;
type Rect = { x: number; z: number; halfX: number; halfZ: number };
type Color = string | CanvasGradient;

function ink(c: CanvasRenderingContext2D, fill: Color, x: number, y: number, w: number, h: number): void {
  c.fillStyle = fill;
  c.fillRect(x, y, w, h);
}

function rand(i: number): number {
  let n = Math.imul(i ^ 0x4a9431e1, 0x5bd1e995);
  n = Math.imul(n ^ (n >>> 24), 0x5bd1e995);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

function makeTexture(paint: (c: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  if (!c) return undefined;
  paint(c, w, h);
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace;
  return result;
}

function apron(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.scale(w / 1024, h / 1024);
  const sections = 6, side = 1024 / sections;
  for (let z = 0; z < sections; z++) for (let x = 0; x < sections; x++) {
    const g = 91 + Math.round(rand(71 + z * 81 + x * 37) * 19);
    ink(c, `rgb(${g},${g + 2},${g + 3})`, x * side, z * side, side, side);
  }
  for (let i = 0; i < 15600; i++) {
    const x = rand(i * 2 + 22001) * 1024, y = rand(i * 2 + 22002) * 1024;
    const shade = i % 3 === 0 ? '#1f222d28' : i % 2 === 0 ? '#dbd8c826' : '#434a4a1b';
    ink(c, shade, x, y, 1 + rand(i + 10) * 3, 1.2);
  }
  for (let i = 0; i < 53; i++) {
    const x = rand(i + 101) * 1024, y = rand(i + 137) * 1024;
    const r = 7 + rand(i + 71) * 57;
    const g = c.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, i % 2 ? '#1f221e48' : '#232b3346');
    g.addColorStop(1, '#333a3500');
    ink(c, g, x - r, y - r, 2 * r, 2 * r);
  }
  for (let s = 1; s <= sections; s++) {
    ink(c, '#bec2b638', s * side - 2.0, 0, 1.3, 1024);
    ink(c, '#252b3188', s * side, 0, 1.45, 1024);
    ink(c, '#bec2b638', 0, s * side - 2.1, 1024, 1.3);
    ink(c, '#252b3188', 0, s * side, 1024, 1.45);
  }
  c.strokeStyle = '#28292888';
  c.lineWidth = 3.5;
  for (let i = 0; i < 10; i++) {
    const x = rand(290 + i) * 824, y = rand(320 + i) * 824;
    c.beginPath(); c.moveTo(x, y);
    for (let j = 1; j < 7; j++) c.lineTo(x + j * 15 + rand(i + j) * 13, y + j * 10 + rand(i * 8 + j) * 15);
    c.stroke();
  }
  c.save();
  c.translate(765, 595);
  c.rotate(Math.PI / 2);
  c.font = '900 112px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillStyle = '#e3d4a596';
  c.fillText('02', 0, 50);
  c.restore();
  c.strokeStyle = '#d6aa59ab';
  c.lineWidth = 5.5;
  c.setLineDash([44, 14]);
  c.strokeRect(45, 45, 934, 934);
  c.strokeStyle = '#e9ba599c';
  c.setLineDash([]);
  c.lineWidth = 4;
  c.strokeRect(49, 94, 594, 770);
  c.strokeRect(385, 94, 220, 770);
  for (let i = 0; i < 8; i++) {
    c.beginPath();
    c.moveTo(907 + i * 12, 372);
    c.lineTo(963 + i * 6, 565);
    c.stroke();
  }
}

function plate(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.scale(w / 512, h / 112);
  ink(c, '#222e31', 0, 0, 512, 112);
  ink(c, '#8b723a', 4, 95, 504, 8);
  ink(c, '#39484c', 8, 8, 496, 80);
  ink(c, '#c59a56', 18, 22, 56, 56);
  c.fillStyle = '#29383b';
  c.font = '900 32px system-ui, sans-serif';
  c.fillText('02', 25, 61);
  c.fillStyle = '#edddba';
  c.font = '800 29px system-ui, sans-serif';
  c.fillText('PATIO LA DÁRSENA', 91, 53);
  c.font = '600 13px system-ui, sans-serif';
  c.fillStyle = '#c9ba95';
  c.fillText('ACCESO DE CARGA  /  ALTURA LIBRE 4,70 m', 92, 74, 294);
  for (let i = 0; i < 660; i++) ink(c, '#d6cfb050', rand(i + 180) * 512, rand(i + 77) * 112, 1.5, 1);
}

const REVIEW_STAMP = { x: 391, y: 55, w: 103, h: 26 };

function paintReviewStamp(c: CanvasRenderingContext2D): void {
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  const { x, y, w, h } = REVIEW_STAMP;
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  ink(c, '#284840', x, y, w, h);
  c.font = '850 15px system-ui, sans-serif';
  c.fillStyle = '#ceffd7';
  c.fillText('REVISADO', x + 8, y + 18, 87);
  c.restore();
}

class PortYard implements GameSystem {
  private readonly root = new Group();
  private readonly boxG = new BoxGeometry(1, 1, 1);
  private readonly planeG = new PlaneGeometry(1, 1);
  private readonly wireG = new BufferGeometry();
  private readonly wireM = new LineBasicMaterial({ color: '#464d51' });
  private readonly mats: MeshStandardMaterial[] = [];
  private readonly maps: CanvasTexture[] = [];
  private readonly colliders: Collider[] = [];
  private readonly lamp = new SpotLight('#ffd490', 0, 19, Math.PI * .34, .52, 1.7);
  private emissive?: MeshStandardMaterial;
  private sign?: MeshStandardMaterial;
  private reviewed = false;
  private unstamped?: ImageData;
  private present = false;
  private built = false;
  private readyToBuild = false;

  constructor(private readonly game: Game) {}

  init(): void {
    if (!this.game.systems.has('world') || !this.game.systems.has('player')
      || this.game.params.get('port') === 'classic' || this.game.params.get('yard') === 'off'
      || this.game.params.get('cargo') === 'off') return;
    if (!this.game.world.landmarks.byId('store_gellhorn')) return;
    this.root.name = 'tikk-port-yard';
    this.root.visible = false;
    this.game.worldRoot.add(this.root);
    this.present = true;
  }

  update(): void {
    if (!this.present) return;
    const g = this.game, p = g.player.position;
    const d = Math.hypot(p.x - AREA.x, p.z - AREA.z);
    if (!this.readyToBuild && d < CLOSE_RADIUS && !g.ui?.isModal && !g.state.interior) {
      this.readyToBuild = true;
      this.build();
    }
    this.root.visible = this.built && d < 170 && !g.state.interior;
    if (!this.root.visible) return;
    const dusk = g.world.night01;
    this.lamp.intensity = 175 * dusk;
    if (this.emissive) this.emissive.emissiveIntensity = .08 + dusk * 2.35;
    if (this.sign) this.sign.emissiveIntensity = .10 + dusk * .43;
    const inspection = g.systems.get<GameSystem & { readonly complete?: boolean }>('tikk-yard-inspection');
    const reviewed = inspection?.complete === true;
    const map = this.sign?.map;
    const canvas = map?.image as HTMLCanvasElement | undefined;
    if (reviewed !== this.reviewed && map && canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const { x, y, w, h } = REVIEW_STAMP;
        this.unstamped ??= ctx.getImageData(x, y, w, h);
        if (reviewed) paintReviewStamp(ctx);
        else ctx.putImageData(this.unstamped, x, y);
        map.needsUpdate = true;
        this.reviewed = reviewed;
      }
    }
  }

  private separated(bounds: Rect, pad: number): boolean {
    const g = this.game, graph = g.world.roadGraph;
    for (const px of [-bounds.halfX, 0, bounds.halfX]) for (const pz of [-bounds.halfZ, 0, bounds.halfZ]) {
      const x = bounds.x + px, z = bounds.z + pz;
      if (g.world.isInWater({ x, y: 0, z })) return false;
      for (const edge of graph.edges) {
        const a = graph.nodes[edge.a].position, b = graph.nodes[edge.b].position;
        const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
        if (len2 < .1) continue;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
        if (Math.hypot(x - a.x - t * dx, z - a.z - t * dz) < edge.width / 2 + pad) return false;
      }
    }
    return true;
  }

  private floor(x: number, z: number): boolean {
    const floor = this.game.physics.groundHeightAt(x, z);
    return floor != null && floor >= -.15 && floor <= .20;
  }

  private mat(color: string, roughness: number, metalness = 0): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ color, roughness, metalness });
    this.mats.push(material);
    return material;
  }

  private box(name: string, mat: MeshStandardMaterial, x: number, y: number, z: number, w: number, h: number, d: number): Mesh {
    const mesh = new Mesh(this.boxG, mat);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    this.root.add(mesh);
    return mesh;
  }

  private solid(x: number, y: number, z: number, w: number, h: number, d: number): void {
    this.colliders.push(this.game.physics.addStaticCuboid(
      { x, y, z }, { x: w / 2, y: h / 2, z: d / 2 },
      { entity: this.game.world.city.entities.metalProp, groups: Groups.STATIC | Groups.BULLET_BLOCKER },
    ));
  }

  private build(): void {
    const pad = { x: AREA.x, z: AREA.z, halfX: AREA.width / 2, halfZ: AREA.depth / 2 };
    if (!this.separated(pad, 3.6)) return;
    const posts = [GATE_CENTER - GATE_SPAN / 2, GATE_CENTER + GATE_SPAN / 2];
    // The engineered entrance remains open and lies beyond the existing sidewalk.
    if (posts.some((z) => !this.floor(GATE_X, z) || !this.separated({ x: GATE_X, z, halfX: .30, halfZ: .30 }, 4.05))) return;
    const metal = this.mat('#3c4e53', .69, .5);
    const timber = this.mat('#816447', .96);
    const teal = this.mat('#437177', .63, .4);
    const concrete = this.mat('#787b78', .93);
    const yellow = this.mat('#ae8446', .78, .17);
    const c = this.mat('#ffffff', .89);
    const map = makeTexture(apron, 1024, 512);
    if (map) { c.map = map; this.maps.push(map); }
    const slab = new Mesh(this.planeG, c);
    slab.name = 'yard-apron';
    slab.rotation.x = -Math.PI / 2;
    slab.position.set(AREA.x, YARD_HEIGHT, AREA.z);
    slab.scale.set(AREA.width, AREA.depth, 1);
    slab.receiveShadow = true;
    this.root.add(slab);

    for (const z of posts) {
      this.box('yard-footing', concrete, GATE_X, .18, z, .72, .36, .72);
      this.box('yard-gate-post', teal, GATE_X, 2.55, z, .29, 4.93, .29);
      for (let i = 0; i < 3; i++) this.box('yard-reflector', yellow, GATE_X + .05, .53 + i * .29, z, .25, .10, .299);
      this.solid(GATE_X, 2.52, z, .30, 5.02, .30);
    }
    this.box('yard-gate-header', metal, GATE_X, 5.21, GATE_CENTER, .28, .5, GATE_SPAN + .52);
    this.solid(GATE_X, 5.21, GATE_CENTER, .28, .5, GATE_SPAN + .52);
    this.box('yard-gate-number-case', teal, GATE_X + .14, 5.22, GATE_CENTER, .11, .99, 5.03);
    const sign = this.sign = this.mat('#ffffff', .68, .16);
    const signMap = makeTexture(plate, 512, 112);
    if (signMap) {
      sign.map = signMap;
      sign.emissiveMap = signMap;
      sign.emissive.set('#fff4db');
      this.maps.push(signMap);
    }
    const number = new Mesh(this.planeG, sign);
    number.name = 'yard-entrance-plate';
    number.rotation.y = Math.PI / 2;
    number.position.set(GATE_X + .203, 5.22, GATE_CENTER);
    number.scale.set(4.92, .90, 1);
    this.root.add(number);

    const wires: number[] = [];
    const addFence = (x1: number, z1: number, x2: number, z2: number) => {
      const mid = { x: (x1 + x2) / 2, z: (z1 + z2) / 2 };
      if (!this.floor(x1, z1) || !this.floor(mid.x, mid.z) || !this.floor(x2, z2)) return;
      if (!this.separated({ ...mid, halfX: Math.abs(x1 - x2) / 2 + .06, halfZ: Math.abs(z1 - z2) / 2 + .06 }, 3.9)) return;
      const dx = x2 - x1, dz = z2 - z1, length = Math.hypot(dx, dz);
      const panels = Math.ceil(length / 2.8);
      for (let i = 0; i <= panels; i++) {
        const t = i / panels;
        this.box('yard-fence-post', metal, x1 + dx * t, 1.02, z1 + dz * t, .085, 2.04, .085);
      }
      for (const y of [.20, 1.99]) this.box('yard-fence-rail', metal, mid.x, y, mid.z, Math.abs(dx) + .05, .065, Math.abs(dz) + .05);
      const wireBottom = .24, wireHeight = 1.69;
      for (const slope of [-1, 1]) for (let off = -wireHeight; off < length + wireHeight; off += .25) {
        const lo = Math.max(0, slope > 0 ? -off : off - length);
        const hi = Math.min(wireHeight, slope > 0 ? length - off : off);
        if (hi <= lo) continue;
        const a = (off + slope * lo) / length, b = (off + slope * hi) / length;
        wires.push(x1 + dx * a, wireBottom + lo, z1 + dz * a, x1 + dx * b, wireBottom + hi, z1 + dz * b);
      }
      this.solid(mid.x, 1.00, mid.z, Math.abs(dx) + .08, 2, Math.abs(dz) + .08);
    };
    addFence(GATE_X, -518.3, GATE_X, posts[0]);
    addFence(GATE_X, posts[1], GATE_X, -501.2);
    addFence(-629.7, -518.3, GATE_X, -518.3);
    if (wires.length) {
      this.wireG.setAttribute('position', new Float32BufferAttribute(wires, 3));
      const mesh = new LineSegments(this.wireG, this.wireM);
      mesh.name = 'yard-chainlink';
      this.root.add(mesh);
    }

    // A two-step loading stand off the marked inspection lane.
    const standZ = -504.35;
    const treads = [{ x: -614.75, top: .21 }, { x: -615.80, top: .42 }];
    if (treads.every(({ x }) => this.floor(x, standZ) &&
      this.separated({ x, z: standZ, halfX: .525, halfZ: .57 }, 4.05))) {
      for (const [i, { x, top }] of treads.entries()) {
        this.box('yard-loading-step:' + i, timber, x, top / 2, standZ, 1.05, top, 1.14);
        this.solid(x, top / 2, standZ, 1.05, top, 1.14);
      }
    }

    const glow = this.emissive = this.mat('#f4d4a1', .36);
    glow.emissive.set('#ffd395');
    for (const z of [GATE_CENTER - 3.35, GATE_CENTER + 3.35]) {
      this.box('yard-lamp-case', metal, GATE_X - .43, 4.96, z, .43, .16, .42);
      this.box('yard-lamp-lens', glow, GATE_X - .43, 4.86, z, .36, .028, .32);
    }
    this.lamp.name = 'yard-night-light';
    this.lamp.position.set(GATE_X - .74, 5.09, GATE_CENTER);
    this.lamp.target.position.set(GATE_X - 9.5, .12, GATE_CENTER);
    this.root.add(this.lamp, this.lamp.target);
    this.built = true;
  }

  dispose(): void {
    for (const collider of this.colliders) this.game.physics.removeCollider(collider);
    this.root.removeFromParent();
    this.boxG.dispose(); this.planeG.dispose(); this.wireG.dispose(); this.wireM.dispose();
    this.lamp.dispose();
    for (const map of this.maps) map.dispose();
    for (const mat of this.mats) mat.dispose();
  }
}

export default { id: 'tikk-port-yard', priority: PRIORITY.ui + 6, create: (game: Game) => new PortYard(game) } satisfies SystemModule;
