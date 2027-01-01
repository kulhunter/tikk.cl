import { BoxGeometry, CanvasTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type { Game } from '../../core/Game';
import { portStaffStatus } from '../../tikk-world-state';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';

type Artwork = 'cerro' | 'darsena' | 'marea';
type Site = { id: string; marker: string; art: Artwork; normal: 'east' | 'north'; span: number; width: number; height: number; y: number };

// On second faces (never an entrance). Dimensions are meters. The verified base
// landmark boxes already own collision; paint/plaques project only centimeters.
const SITES: readonly Site[] = [
  { id: 'mural-cerro-y-puerto', marker: 'waffle_hut', art: 'cerro', normal: 'east', span: .32, width: 8.6, height: 3.25, y: 2.43 },
  { id: 'placa-la-darsena', marker: 'store_gellhorn', art: 'darsena', normal: 'north', span: .55, width: 5.4, height: 1.65, y: 2.48 },
  { id: 'placa-km-13', marker: 'gas_station', art: 'marea', normal: 'east', span: .27, width: 4.5, height: 1.5, y: 2.41 },
];
const REVEAL = 155;
const CULL = 240;
const CANVAS_WIDTH = 768;
const CANVAS_HEIGHT = 288;
const METAL = '#4b5050';
const INK = '#153b43';
const PAINT = '#ece1bf';

type Draw = CanvasRenderingContext2D;
type StaffStatus = ReturnType<typeof portStaffStatus>;
type Entry = { site: Site; panel: Group; material?: MeshStandardMaterial; texture?: CanvasTexture; staffStatus?: StaffStatus; stamp?: { x: number; y: number; background: ImageData } };

function block(c: Draw, x: number, y: number, w: number, h: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function path(c: Draw, ps: readonly (readonly [number, number])[], color: string): void {
  c.beginPath();
  ps.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

function text(c: Draw, value: string, x: number, y: number, font: string, color: string): void {
  c.font = font;
  c.fillStyle = color;
  c.fillText(value, x, y);
}

function arch(c: Draw, cx: number, cy: number, r: number, color: string): void {
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}

function house(c: Draw, x: number, y: number, w: number, h: number, color: string, tier: number): void {
  const roof = ['#472d37', '#1f3b48', '#493d34'][tier % 3];
  block(c, x + 3, y + 5, w, h, '#314550');
  block(c, x, y, w, h, color);
  path(c, [[x - 3, y + 2], [x + w * .48, y - 13], [x + w + 5, y + 2]], roof);
  block(c, x, y + h - 4, w, 4, '#453738');
  c.save();
  c.globalAlpha = .15;
  for (let i = 3; i < w; i += 5) block(c, x + i, y + 3, 1, h - 9, '#1a313d');
  c.restore();
  const panes = w > 51 ? 2 : 1;
  for (let i = 0; i < panes; i++) {
    const wx = x + w * (i + 1) / (panes + 1) - 6;
    block(c, wx - 2, y + 10, 15, 15, '#ffedc4');
    block(c, wx, y + 12, 11, 11, '#294855');
    block(c, wx + 5, y + 12, 1, 11, '#d1c1a7');
    block(c, wx, y + 17, 11, 1, '#bead95');
  }
}

function mural(c: Draw): void {
  // Original vector-painted skyline. No borrowed murals, logos, coats of arms or photos.
  block(c, 0, 0, 768, 288, '#e7b57f');
  arch(c, 585, 94, 54, '#f9d390');
  path(c, [[0, 142], [83, 108], [174, 121], [259, 98], [341, 123], [411, 88], [470, 116], [536, 132], [654, 113], [768, 151], [768, 220], [0, 220]], '#5e776f');
  path(c, [[0, 127], [72, 92], [165, 102], [208, 133], [290, 154], [345, 155], [432, 146], [511, 180], [0, 235]], '#a25a49');
  path(c, [[0, 160], [100, 135], [165, 143], [224, 166], [279, 192], [439, 180], [556, 220], [0, 235]], '#859376');
  const houses: [number, number, number, number, string][] = [
    [19, 116, 59, 35, '#d3a33c'], [65, 103, 44, 48, '#b37058'], [108, 116, 55, 41, '#609995'],
    [154, 133, 45, 39, '#d6b776'], [196, 146, 55, 33, '#b55440'], [239, 162, 60, 31, '#769e96'],
    [28, 151, 59, 44, '#a35749'], [80, 146, 53, 53, '#d5bc63'], [130, 159, 65, 51, '#479b91'],
    [186, 170, 55, 40, '#bf6f58'], [235, 184, 51, 36, '#ddad55'], [281, 183, 60, 38, '#747da0'],
  ];
  houses.forEach((h, i) => house(c, ...h, i));
  path(c, [[0, 212], [120, 202], [179, 225], [307, 215], [392, 202], [482, 227], [556, 212], [657, 182], [768, 192], [768, 288], [0, 288]], '#3d7876');
  path(c, [[0, 248], [78, 231], [143, 238], [190, 251], [263, 242], [336, 231], [368, 235], [438, 253], [493, 253], [566, 230], [656, 230], [768, 218], [768, 288], [0, 288]], '#355c69');
  c.strokeStyle = '#a4cba5';
  c.lineWidth = 1.5;
  for (const [i, yy] of [222, 245, 266].entries()) {
    c.beginPath();
    for (let x = 0; x <= 768; x += 6) {
      const y = yy + Math.sin(x / 35 + i) * 4 + Math.sin(x / 77) * 6;
      if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
  }
  // Original freighter/small lighthouse silhouettes.
  path(c, [[479, 222], [601, 220], [585, 237], [502, 240]], '#4f4648');
  block(c, 505, 199, 31, 20, '#d4bf9d');
  block(c, 506, 205, 28, 3, '#5d584e');
  block(c, 565, 190, 6, 30, '#524a49');
  path(c, [[568, 191], [591, 194], [570, 201]], '#d57a56');
  path(c, [[700, 220], [769, 207], [769, 243], [716, 247]], '#3c4b49');
  path(c, [[726, 221], [730, 164], [743, 164], [748, 222]], '#ece1bf');
  block(c, 725, 153, 22, 13, '#664747');
  path(c, [[722, 154], [736, 140], [750, 154]], '#4d4347');
  block(c, 731, 156, 8, 5, '#f4d196');
  for (const [bx, by] of [[548, 82], [628, 112], [648, 125]]) {
    c.beginPath();
    c.moveTo(bx, by);
    c.quadraticCurveTo(bx + 6, by - 5, bx + 10, by + 1);
    c.quadraticCurveTo(bx + 13, by - 3, bx + 18, by - 1);
    c.strokeStyle = '#636155';
    c.stroke();
  }
  text(c, 'CERRO Y PUERTO', 32, 55, 'bold 42px Georgia, serif', INK);
  text(c, 'PASEO DEL FARO  /  TIKK', 34, 78, 'bold 15px system-ui, sans-serif', '#4e4944');
}

function plaque(c: Draw, art: Exclude<Artwork, 'cerro'>): void {
  const dock = art === 'darsena';
  const base = dock ? '#344d50' : '#305b63';
  const accent = dock ? '#b18a46' : '#da8b4c';
  block(c, 0, 0, 768, 288, '#454b4d');
  block(c, 12, 12, 744, 264, base);
  c.strokeStyle = '#c4b488';
  c.lineWidth = 2;
  c.strokeRect(22, 22, 724, 244);
  block(c, 35, 35, 698, 36, base);
  text(c, dock ? 'PASEO COSTERO  /  SECTOR PONIENTE' : 'PASEO COSTERO  /  SECTOR ORIENTE', 48, 63, 'bold 19px system-ui, sans-serif', PAINT);
  text(c, dock ? 'LA DÁRSENA' : 'ESTACIÓN MAREA', 45, 143, 'bold 66px Georgia, serif', PAINT);
  block(c, 46, 170, 676, 3, accent);
  text(c, dock ? 'ALMACÉN  ·  PATIO DE CARGA' : 'PARADERO  ·  RUTA COSTERA', 48, 218, 'bold 21px system-ui, sans-serif', PAINT);
  text(c, dock ? 'MUELLE 02' : 'KM 13', 49, 247, 'bold 17px system-ui, sans-serif', '#ccb97e');
  const x = 676, y = 212;
  if (dock) {
    path(c, [[x - 27, y - 7], [x + 2, y - 7], [x + 2, y - 22], [x + 29, y], [x + 2, y + 22], [x + 2, y + 7], [x - 27, y + 7]], '#ead7a5');
  } else {
    c.strokeStyle = '#ead7a5'; c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, 24, 0, Math.PI * 2); c.stroke();
    path(c, [[x, y - 18], [x + 7, y + 11], [x, y + 6], [x - 7, y + 11]], '#ead7a5');
  }
}

function worn(c: Draw, art: Artwork): void {
  // Grain is fine and deterministic across occasional staffing repaints.
  for (let i = 0; i < 2050; i++) {
    const v = ((i * 16127) ^ (i * i * 127)) >>> 0;
    const x = v % 768, y = (v >>> 9) % 288;
    block(c, x, y, 1 + (v % 3), 1, (v & 1) ? '#edce8b22' : '#151b2526');
  }
  if (art === 'cerro') {
    c.strokeStyle = '#422d3529';
    c.lineWidth = 1.5;
    for (let py = 24; py < 288; py += 19) {
      c.beginPath();
      c.moveTo(0, py);
      c.lineTo(768, py);
      c.stroke();
      for (let x = (py % 2 ? 32 : 4); x < 768; x += 60) {
        c.beginPath();
        c.moveTo(x, py - 19);
        c.lineTo(x, py);
        c.stroke();
      }
    }
    c.strokeStyle = '#313f414d';
    c.lineWidth = 3.2;
    c.strokeRect(2, 2, 764, 284);
  } else {
    for (const x of [16, 752]) for (const y of [15, 273]) {
      arch(c, x, y, 5, '#302f2b');
      arch(c, x - 1, y - 1, 2, '#c7b693');
    }
  }
}

class PortSignage implements GameSystem {
  private readonly root = new Group();
  private readonly face = new PlaneGeometry(1, 1);
  private readonly rim = new BoxGeometry(1, 1, 1);
  private readonly trim = new MeshStandardMaterial({ color: METAL, roughness: .74, metalness: .24 });
  private readonly entries: Entry[] = [];
  private active = false;
  private mobile = false;
  private nextStaffCheck = 0;

  constructor(private readonly game: Game) {}

  init(): void {
    const g = this.game;
    if (g.params.get('port') === 'classic' || g.params.get('signage') === 'off'
      || !g.systems.has('world') || !g.systems.has('player')) return;
    this.root.name = 'tikk-port-signage';
    this.mobile = matchMedia('(pointer: coarse)').matches;
    for (const site of SITES) {
      const place = g.world.landmarks.byId(site.marker);
      if (!place) continue;
      const isEast = site.normal === 'east';
      const faceWidth = isEast ? place.footprint.d : place.footprint.w;
      const offset = (site.span - .5) * faceWidth;
      if (Math.abs(offset) + site.width / 2 > faceWidth / 2 - .1 || site.y + site.height / 2 > place.footprint.h - .1) continue;
      if (isEast ? Math.sin(place.doorHeading) > .5 : Math.cos(place.doorHeading) < -.5) continue;
      const panel = new Group();
      panel.name = site.id;
      panel.rotation.y = isEast ? Math.PI / 2 : Math.PI;
      panel.position.set(
        place.position.x + (isEast ? place.footprint.w / 2 + .017 : -offset),
        place.position.y + site.y,
        place.position.z + (isEast ? -offset : -place.footprint.d / 2 - .017),
      );
      panel.visible = false;
      this.entries.push({ site, panel });
      this.root.add(panel);
    }
    g.worldRoot.add(this.root);
    this.active = true;
  }

  update(): void {
    if (!this.active) return;
    const g = this.game, p = g.player.position;
    const poll = g.time.realElapsed >= this.nextStaffCheck;
    if (poll) this.nextStaffCheck = g.time.realElapsed + .5;
    for (const entry of this.entries) {
      const { panel } = entry, d = Math.hypot(p.x - panel.position.x, p.z - panel.position.z);
      if (!entry.material && d < REVEAL && !g.ui?.isModal && !g.state.interior) this.paint(entry);
      panel.visible = !!entry.material && d < CULL;
      if (entry.material && panel.visible) {
        entry.material.emissiveIntensity = .07 + .35 * g.world.night01;
        if (poll && d < REVEAL) {
          const status = portStaffStatus(g, entry.site.marker);
          if (entry.staffStatus !== status && entry.texture) this.refreshStaff(entry, status);
        }
      }
    }
  }

  private paint(entry: Entry): void {
    const { site, panel } = entry;
    const canvas = document.createElement('canvas');
    canvas.width = this.mobile ? 512 : CANVAS_WIDTH;
    canvas.height = this.mobile ? 192 : CANVAS_HEIGHT;
    const c = canvas.getContext('2d');
    if (!c) return;
    const sx = canvas.width / CANVAS_WIDTH, sy = canvas.height / CANVAS_HEIGHT;
    c.scale(sx, sy);
    if (site.art === 'cerro') mural(c); else plaque(c, site.art);
    worn(c, site.art);
    const [x, y] = this.staffPosition(entry);
    const px = Math.floor(x * sx), py = Math.floor(y * sy);
    entry.stamp = { x: px, y: py, background: c.getImageData(px, py, Math.ceil((x + 230) * sx) - px, Math.ceil((y + 30) * sy) - py) };
    this.paintStaff(c, entry, portStaffStatus(this.game, site.marker));
    const texture = entry.texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = Math.min(this.game.renderer.capabilities.getMaxAnisotropy(), this.mobile ? 2 : 4);
    const material = entry.material = new MeshStandardMaterial({
      map: texture, metalness: site.art === 'cerro' ? 0 : .18,
      roughness: site.art === 'cerro' ? .95 : .59,
      emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: .07,
    });
    if (site.art !== 'cerro') {
      const trim = new Mesh(this.rim, this.trim);
      trim.scale.set(site.width + .09, site.height + .09, .047);
      trim.position.z = .028;
      panel.add(trim);
    }
    const sign = new Mesh(this.face, material);
    sign.name = 'painted-face';
    sign.position.z = site.art === 'cerro' ? .014 : .054;
    sign.scale.set(site.width, site.height, 1);
    panel.add(sign);
  }

  private staffPosition(entry: Entry): [number, number] {
    return entry.site.art === 'cerro' ? [510, 24] : [342, 228];
  }

  private paintStaff(c: Draw, entry: Entry, status: StaffStatus): void {
    entry.staffStatus = status;
    entry.panel.userData.staffStatus = status;
    entry.panel.userData.staffed = status === null ? null : status === 'at-post';
    if (status === null) return;
    const [x, y] = this.staffPosition(entry);
    block(c, x, y, 230, 30, '#18333a');
    arch(c, x + 14, y + 15, 4.5, status === 'at-post' ? '#b9d69e' : status === 'on-way' ? '#99d7e6' : '#d6ae77');
    c.font = 'bold 20px system-ui, sans-serif';
    c.fillStyle = PAINT;
    c.fillText(status === 'at-post' ? 'EN SU PUESTO' : status === 'on-way' ? 'EN CAMINO AL PUESTO' : 'FUERA DEL PUESTO', x + 26, y + 22, 193);
  }

  private refreshStaff(entry: Entry, status: StaffStatus): void {
    const texture = entry.texture;
    const c = (texture?.image as HTMLCanvasElement | undefined)?.getContext('2d');
    const stamp = entry.stamp;
    if (!c || !texture || !stamp) return;
    c.putImageData(stamp.background, stamp.x, stamp.y);
    this.paintStaff(c, entry, status);
    texture.needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const entry of this.entries) {
      entry.texture?.dispose();
      entry.material?.dispose();
    }
    this.face.dispose(); this.rim.dispose(); this.trim.dispose();
  }
}

export default { id: 'tikk-port-signage', priority: PRIORITY.ui + 5, create: (g: Game) => new PortSignage(g) } satisfies SystemModule;
