import {
  AdditiveBlending, DataTexture, LinearFilter, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, RGBAFormat, Vector3,
} from 'three';
import { Config } from '../../core/Config';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import { Vehicle } from '../../entities/Vehicle';
import { Groups, type RaycastHit } from '../../physics/Physics';

const REACH = 15;
const WIDTH = 9;
const LIGHT_PATHS = [-.65, 0, .65] as const;
const SOLID_SCENERY = { groups: Groups.STATIC };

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

class PlayerHeadlights implements GameSystem {
  private readonly geometry = new PlaneGeometry(WIDTH, REACH).rotateX(-Math.PI / 2);
  private readonly material = new MeshBasicMaterial({
    color: 0xffe5b5, depthTest: true, depthWrite: false, fog: true,
    transparent: true, blending: AdditiveBlending, opacity: .49,
  });
  private readonly wash = new Mesh(this.geometry, this.material);
  private mask?: DataTexture;
  private car: Vehicle | null = null;
  private height: number | null = null;
  private reach = REACH;
  private readonly rayOrigin = new Vector3();
  private readonly rayDirection = new Vector3();
  private readonly rayHit: RaycastHit = {
    entity: null, point: new Vector3(), normal: new Vector3(), toi: 0, collider: null!,
  };
  private nextSample = 0;

  constructor(private readonly game: Game) {}

  init(): void {
    if (this.game.params.get('headlights') === 'off') return;
    this.wash.name = 'tikk-player-headlights';
    this.wash.visible = false;
    this.game.worldRoot.add(this.wash);
  }

  update(): void {
    const g = this.game;
    if (!this.wash.parent) return;
    const car = g.vehicles?.playerVehicle;
    if (!(car instanceof Vehicle) || !car.state.lightsOn || car.state.wrecked || !car.isAlive ||
        !car.state.grounded || g.state.interior !== null || (g.world?.night01 ?? 0) < .25) {
      this.wash.visible = false;
      this.car = null;
      return;
    }
    const heading = car.heading, dx = Math.sin(heading), dz = Math.cos(heading);
    const p = car.position, nose = car.length / 2 + .15;
    if (this.car !== car || g.time.realElapsed >= this.nextSample) {
      this.car = car;
      this.nextSample = g.time.realElapsed + .10;
      // A ground decal does not cast shadows. Conservatively end the wash at the
      // first static obstruction in either lamp path, without adding a draw call.
      this.reach = REACH;
      this.rayDirection.set(dx, 0, dz);
      for (const offset of LIGHT_PATHS) {
        this.rayOrigin.set(p.x + dx * nose + dz * offset, p.y + .42, p.z + dz * nose - dx * offset);
        const hit = g.physics.raycastInto(this.rayHit, this.rayOrigin, this.rayDirection, REACH, SOLID_SCENERY);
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
    if (this.height === null || this.reach < .8) { this.wash.visible = false; return; }
    if (!this.mask) {
      this.material.alphaMap = this.mask = beamMask();
      this.material.needsUpdate = true;
    }
    this.wash.scale.z = this.reach / REACH;
    this.wash.position.set(p.x + dx * (nose + this.reach / 2), this.height + Config.world.roadSurfaceY + .028,
      p.z + dz * (nose + this.reach / 2));
    this.wash.rotation.y = heading;
    this.wash.visible = true;
  }

  dispose(): void {
    this.wash.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.mask?.dispose();
  }
}

export default { id: 'tikk-player-headlights', priority: PRIORITY.ui + 7, create: (g: Game) => new PlayerHeadlights(g) } satisfies SystemModule;
