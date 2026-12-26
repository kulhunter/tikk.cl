import { Box3, Group, LoadingManager, Mesh, Vector3, type Material, type Object3D, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import basisJS from 'three/addons/libs/basis/basis_transcoder.js?url';
import basisWasm from 'three/addons/libs/basis/basis_transcoder.wasm?url';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { Game } from '../../core/Game';
import { PRIORITY, type GameSystem, type SystemModule } from '../../core/System';
import { Groups } from '../../physics/Physics';

const MODELS = {
  stack: { slug: 'container-stack-20-ft-three-high', close: 1 },
  mast: { slug: 'container-yard-floodlight-mast', close: 0 },
  pallet: { slug: 'wrapped-pallet-load', close: 0 },
} as const;
type Kind = keyof typeof MODELS;
type Site = { marker: string; kind: Kind; x: number; z: number; quarterTurns: number };

// Surveyed on the pinned world's road graph and static collision. Validate the
// entire model footprint again before adding anything, so seed/map changes fail closed.
const SITES: Site[] = [
  { marker: 'store_gellhorn', kind: 'stack', x: -616, z: -511, quarterTurns: 1 },
  { marker: 'store_gellhorn', kind: 'stack', x: -624, z: -511, quarterTurns: 1 },
  { marker: 'store_gellhorn', kind: 'mast', x: -620, z: -503, quarterTurns: 0 },
  { marker: 'store_gellhorn', kind: 'pallet', x: -616, z: -516, quarterTurns: 1 },
  { marker: 'store_gellhorn', kind: 'pallet', x: -614.5, z: -516, quarterTurns: 1 },
  { marker: 'store_gellhorn', kind: 'pallet', x: -584, z: -499, quarterTurns: 1 },
  { marker: 'gas_station', kind: 'pallet', x: 175, z: -644, quarterTurns: 1 },
  { marker: 'waffle_hut', kind: 'pallet', x: -185, z: -418, quarterTurns: 3 },
];

type Road = { ax: number; az: number; dx: number; dz: number; half: number };
const ASSET_CULL = 230;
const LOAD_RADIUS = 125;

class PortCargo implements GameSystem {
  private readonly root = new Group();
  private readonly groups = new Map<string, Group>();
  private readonly models = new Map<Kind, Promise<Group | null>>();
  private readonly colliders: Collider[] = [];
  private readonly geometries = new Set<Mesh['geometry']>();
  private readonly materials = new Set<Material>();
  private readonly textures = new Set<Texture>();
  private readonly roads: Road[] = [];
  private readonly started = new Set<string>();
  private loader?: GLTFLoader;
  private ktx2?: KTX2Loader;
  private sources?: URL;
  private mounted = false;
  private released = false;
  private mobile = false;

  constructor(private readonly game: Game) {}

  init(): void {
    const g = this.game;
    if (g.params.get('port') === 'classic' || g.params.get('cargo') === 'off'
      || !g.systems.has('world') || !g.systems.has('player')) return;
    this.sources = new URL('tikk-assets/port-cargo/', document.baseURI);
    this.mobile = (matchMedia('(pointer: coarse)').matches || g.params.get('cargo') === 'lite')
      && g.params.get('cargo') !== 'full';
    this.root.name = 'tikk-port-cargo';
    for (const site of SITES) if (!this.groups.has(site.marker)) {
      const group = new Group();
      group.name = 'tikk-port-cargo:' + site.marker;
      group.visible = false;
      this.root.add(group);
      this.groups.set(site.marker, group);
    }
    const graph = g.world.roadGraph;
    for (const edge of graph.edges) {
      const a = graph.nodes[edge.a].position, b = graph.nodes[edge.b].position;
      const dx = b.x - a.x, dz = b.z - a.z;
      if (dx * dx + dz * dz > 1) this.roads.push({ ax: a.x, az: a.z, dx, dz, half: edge.width / 2 });
    }
    g.worldRoot.add(this.root);
    this.mounted = true;
  }

  update(): void {
    if (!this.mounted || this.released) return;
    const g = this.game, p = g.player.position;
    for (const [marker, group] of this.groups) {
      const place = g.world.landmarks.byId(marker);
      if (!place) continue;
      const distance = Math.hypot(p.x - place.door.x, p.z - place.door.z);
      group.visible = distance < ASSET_CULL;
      if (distance < LOAD_RADIUS && !g.ui?.isModal && !g.state.interior && !this.started.has(marker)) {
        this.started.add(marker);
        void this.populate(marker, group);
      }
    }
  }

  private getLoader(): GLTFLoader {
    if (this.loader) return this.loader;
    // Vite emits these imports from the pinned Three installation. The loader
    // fetches them only on the first model, entirely from the game's origin.
    const decoderFiles = new LoadingManager();
    decoderFiles.setURLModifier((url) => {
      if (url.endsWith('/basis_transcoder.js') || url === 'basis_transcoder.js') return basisJS;
      if (url.endsWith('/basis_transcoder.wasm') || url === 'basis_transcoder.wasm') return basisWasm;
      return url;
    });
    this.ktx2 = new KTX2Loader(decoderFiles).setWorkerLimit(this.mobile ? 1 : 2).detectSupport(this.game.renderer);
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(this.ktx2);
    return this.loader;
  }

  private load(kind: Kind): Promise<Group | null> {
    const loaded = this.models.get(kind);
    if (loaded) return loaded;
    const model = MODELS[kind], lod = this.mobile ? 2 : model.close;
    const url = new URL(`${model.slug}-lod${lod}.glb`, this.sources!);
    const pending = this.getLoader().loadAsync(url.href).then((data) => {
      data.scene.traverse((object: Object3D) => {
        const mesh = object as Mesh;
        if (!mesh.isMesh) return;
        this.geometries.add(mesh.geometry);
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          this.materials.add(m);
          for (const value of Object.values(m) as Texture[]) if (value?.isTexture) this.textures.add(value);
        }
        mesh.castShadow = false;
        mesh.receiveShadow = !this.mobile;
      });
      if (this.released) {
        this.disposeAssets();
        return null;
      }
      return data.scene;
    }).catch((error: unknown) => {
      console.warn('[tikk-port-cargo] modelo local no disponible:', model.slug, error);
      return null;
    });
    this.models.set(kind, pending);
    return pending;
  }

  private async populate(marker: string, group: Group): Promise<void> {
    for (const site of SITES.filter((candidate) => candidate.marker === marker)) {
      const source = await this.load(site.kind);
      if (this.released) return;
      if (!source) continue;
      const placed = source.clone(true);
      const yaw = site.quarterTurns * Math.PI / 2;
      placed.rotation.y = yaw;
      placed.position.set(site.x, 0, site.z);
      placed.updateMatrixWorld(true);
      const aabb = new Box3().setFromObject(placed);
      const size = aabb.getSize(new Vector3()), center = aabb.getCenter(new Vector3());
      const base = this.safeGround(aabb);
      if (base === null || size.y <= 0 || !Number.isFinite(size.y)) continue;
      placed.position.y = base - aabb.min.y + .02;
      placed.name = 'tikk-cargo-' + site.kind;
      group.add(placed);
      // Mast remains a thin post the player can walk around, not a 31 m invisible
      // exclusion box. Stacks and pallets have coarse static collision at ground level.
      const height = site.kind === 'mast' ? 2.8 : size.y;
      const halfW = site.kind === 'mast' ? .31 : Math.max(.15, size.x / 2 - .04);
      const halfD = site.kind === 'mast' ? .31 : Math.max(.15, size.z / 2 - .04);
      this.colliders.push(this.game.physics.addStaticCuboid(
        { x: center.x, y: base + .02 + height / 2, z: center.z },
        { x: halfW, y: height / 2, z: halfD },
        { entity: this.game.world.city.entities.metalProp, groups: Groups.STATIC | Groups.BULLET_BLOCKER },
      ));
      placed.userData.collision = true;
    }
  }

  private safeGround(box: Box3): number | null {
    const g = this.game, { min, max } = box;
    const x = (min.x + max.x) / 2, z = (min.z + max.z) / 2;
    const base = g.physics.groundHeightAt(x, z);
    if (base === null || Math.abs(base) > .24) return null;
    for (const px of [min.x - .15, x, max.x + .15]) for (const pz of [min.z - .15, z, max.z + .15]) {
      const floor = g.physics.groundHeightAt(px, pz);
      if (floor === null || Math.abs(floor - base) > .13 || g.world.isInWater({ x: px, y: floor, z: pz })) return null;
      for (const road of this.roads) {
        const { ax, az, dx, dz, half } = road;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
        const minimum = half + 4.7; // lanes, sidewalk, and a narrow pedestrian buffer
        if (Math.abs(px - ax - t * dx) < minimum && Math.hypot(px - ax - t * dx, pz - az - t * dz) < minimum) return null;
      }
    }
    return base;
  }

  private disposeAssets(): void {
    for (const texture of this.textures) texture.dispose();
    for (const material of this.materials) material.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    this.textures.clear();
    this.materials.clear();
    this.geometries.clear();
  }

  dispose(): void {
    this.released = true;
    for (const collider of this.colliders) this.game.physics.removeCollider(collider);
    this.root.removeFromParent();
    this.disposeAssets();
    this.ktx2?.dispose();
  }
}

export default {
  id: 'tikk-port-cargo',
  priority: PRIORITY.ui + 4,
  create: (g: Game) => new PortCargo(g),
} satisfies SystemModule;
