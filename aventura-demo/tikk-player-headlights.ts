import {
  AdditiveBlending, DataTexture, LinearFilter, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, RGBAFormat, Vector3,
} from 'three';
import { Config } from '../../core/Config';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import { Vehicle } from '../../entities/Vehicle';
import { Groups, type RaycastHit, type RaycastOptions } from '../../physics/Physics';

const REACH = 15;
const WIDTH = 9;
const REVERSE_REACH = 5.5;
const REVERSE_WIDTH = 5.4;
const LIGHT_PATHS = [-.65, 0, .65] as const;
const POSE_RESAMPLE_DISTANCE2 = 1.65 ** 2;
const POSE_RESAMPLE_DIRECTION = Math.cos(.16);

/** One softly tapered, two-lobed wash, generated once without loading a texture. */
function beamMask(): DataTexture {
  const width = 64, length = 96;
  const pixels = new Uint8Array(width * length * 4);
  for (let j = 0; j < length; j++) {
    const t = 1 - (j + .5) / length;
    for (let i = 0; i < width; i++) {
      const x = ((i + .5) / width - .5) * WIDTH;
      const spread = .65 + 2.65 * t;
      const left = Math.max(0, 1 - Math.abs(x - .65) / spread);
      const right = Math.max(0, 1 - Math.abs(x + .65) / spread);
      const fade = MathUtils.smoothstep(t, .03, .18) * (1 - MathUtils.smoothstep(t, .24, .84));
      const value = Math.round(255 * Math.min(1, left * left + right * right) * fade);
      const at = (j * width + i) * 4;
      pixels[at] = pixels[at + 1] = pixels[at + 2] = value;
      pixels[at + 3] = 255;
    }
  }
  const texture = new DataTexture(pixels, width, length, RGBAFormat);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

class PavementWash {
  private readonly geometry: PlaneGeometry;
  private readonly material: MeshBasicMaterial;
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private car: Vehicle | null = null;
  private height: number | null = null;
  private reach = 0;
  private readonly sampledPosition = new Vector3();
  private readonly rayOrigin = new Vector3();
  private readonly rayDirection = new Vector3();
  private readonly rayHit: RaycastHit = {
    entity: null, point: new Vector3(), normal: new Vector3(), toi: 0, collider: null!,
  };
  private readonly obstructions: RaycastOptions = { groups: Groups.STATIC | Groups.VEHICLE };
  private nextSample = 0;

  constructor(width: number, private readonly range: number, color: number, opacity: number, name: string) {
    this.geometry = new PlaneGeometry(width, range).rotateX(-Math.PI / 2);
    this.material = new MeshBasicMaterial({
      color, depthTest: true, depthWrite: false, fog: true,
      transparent: true, blending: AdditiveBlending, opacity,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.name = name;
    this.mesh.visible = false;
  }

  hide(): void {
    this.mesh.visible = false;
    this.car = null;
  }

  update(g: Game, car: Vehicle, reverse: boolean, mask: () => DataTexture): void {
    const heading = car.heading + (reverse ? Math.PI : 0), dx = Math.sin(heading), dz = Math.cos(heading);
    const p = car.position, nose = car.length / 2 + .15;
    const driftX = p.x - this.sampledPosition.x, driftZ = p.z - this.sampledPosition.z;
    const moved = driftX * driftX + driftZ * driftZ > POSE_RESAMPLE_DISTANCE2 ||
      Math.abs(p.y - this.sampledPosition.y) > .45;
    const turned = dx * this.rayDirection.x + dz * this.rayDirection.z < POSE_RESAMPLE_DIRECTION;
    // Avoid inheriting an old obstruction or elevation on a sharp turn/jump in pose.
    // Slow straight motion keeps the ordinary 10 Hz cadence.
    if (this.car !== car || moved || turned || g.time.realElapsed >= this.nextSample) {
      this.car = car;
      this.sampledPosition.copy(p);
      this.nextSample = g.time.realElapsed + .10;
      // A ground decal does not cast shadows. Conservatively end the wash at the
      // first solid obstruction in any lamp path, without adding a draw call.
      this.reach = this.range;
      this.obstructions.exclude = car.body ?? undefined;
      this.rayDirection.set(dx, 0, dz);
      for (const offset of LIGHT_PATHS) {
        this.rayOrigin.set(p.x + dx * nose + dz * offset, p.y + .42, p.z + dz * nose - dx * offset);
        const hit = g.physics.raycastInto(this.rayHit, this.rayOrigin, this.rayDirection, this.range, this.obstructions);
        if (hit) this.reach = Math.max(0, Math.min(this.reach, hit.toi - .12));
      }
      const y0 = g.physics.groundHeightAt(p.x + dx * nose, p.z + dz * nose, p.y + .9, 2.4);
      const middle = nose + this.reach / 2, end = nose + this.reach;
      const y1 = g.physics.groundHeightAt(p.x + dx * middle, p.z + dz * middle, p.y + .9, 2.4);
      const y2 = g.physics.groundHeightAt(p.x + dx * end, p.z + dz * end, p.y + .9, 2.4);
      // If the footprint crosses a grade change, drop the cosmetic wash rather than float it.
      this.height = y0 === null || y1 === null || y2 === null || Math.max(y0, y1, y2) - Math.min(y0, y1, y2) > .12
        ? null : Math.min(y0, y1, y2);
    }
    if (this.height === null || this.reach < .8) { this.mesh.visible = false; return; }
    if (!this.material.alphaMap) {
      this.material.alphaMap = mask();
      this.material.needsUpdate = true;
    }
    this.mesh.scale.z = this.reach / this.range;
    this.mesh.position.set(p.x + dx * (nose + this.reach / 2), this.height + Config.world.roadSurfaceY + .028,
      p.z + dz * (nose + this.reach / 2));
    this.mesh.rotation.y = heading;
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

class PlayerHeadlights implements GameSystem {
  private readonly front = new PavementWash(WIDTH, REACH, 0xffe5b5, .49, 'tikk-player-headlights');
  private readonly reverse = new PavementWash(REVERSE_WIDTH, REVERSE_REACH, 0xdce8ff, .34, 'tikk-player-reverse-wash');
  private mask?: DataTexture;
  private readonly getMask = () => this.mask ??= beamMask();

  constructor(private readonly game: Game) {}

  init(): void {
    if (this.game.params.get('headlights') === 'off') return;
    this.game.worldRoot.add(this.front.mesh, this.reverse.mesh);
  }

  update(): void {
    const g = this.game;
    if (!this.front.mesh.parent) return;
    const car = g.vehicles?.playerVehicle;
    if (!(car instanceof Vehicle) || car.state.wrecked || !car.isAlive || !car.state.grounded ||
        g.state.interior !== null || (g.world?.night01 ?? 0) < .25) {
      this.front.hide();
      this.reverse.hide();
      return;
    }
    if (car.state.lightsOn) this.front.update(g, car, false, this.getMask);
    else this.front.hide();
    // Match actual reverse motion, not the pedal (which also brakes).
    if (car.state.forwardSpeed < -.35) this.reverse.update(g, car, true, this.getMask);
    else this.reverse.hide();
  }

  dispose(): void {
    this.front.dispose();
    this.reverse.dispose();
    this.mask?.dispose();
  }
}

export default { id: 'tikk-player-headlights', priority: PRIORITY.ui + 7, create: (g: Game) => new PlayerHeadlights(g) } satisfies SystemModule;
