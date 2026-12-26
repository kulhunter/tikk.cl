import { Mesh, MeshStandardMaterial, NoColorSpace, PCFSoftShadowMap, PMREMGenerator, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, type WebGLRenderTarget } from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import type { Material, Texture } from 'three';
import type { Game } from './core/Game';

const PBR_ROOT = new URL('tikk-assets/pbr/', window.location.href);
type Maps = { normal: Texture; roughness: Texture };
type PbrKind = 'facade' | 'asphalt' | 'concrete' | 'ground';
const readyFlag = () => (window as unknown as { __TIKK_PBR_READY__?: boolean | 'loading' });

async function loadMaps(loader: TextureLoader, id: PbrKind, anisotropy: number): Promise<Maps> {
  const [normal, roughness] = await Promise.all([
    loader.loadAsync(new URL(id + '-normal.jpg', PBR_ROOT).href),
    loader.loadAsync(new URL(id + '-roughness.jpg', PBR_ROOT).href),
  ]);
  for (const texture of [normal, roughness]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(1, 1);
    texture.anisotropy = anisotropy;
    texture.colorSpace = NoColorSpace;
    texture.needsUpdate = true;
  }
  return { normal, roughness };
}

let environmentTarget: WebGLRenderTarget | null = null;

async function applyUrbanEnvironment(game: Game): Promise<void> {
  const loader = new RGBELoader();
  const hdr = await loader.loadAsync(new URL('urban_street_01_1k.hdr', PBR_ROOT).href);
  const generator = new PMREMGenerator(game.renderer);
  generator.compileEquirectangularShader();
  try {
    const target = generator.fromEquirectangular(hdr);
    environmentTarget?.dispose();
    environmentTarget = target;
    game.scene.environment = target.texture;
    game.scene.environmentIntensity = 0.48;
    console.info('[DAN visuals] Poly Haven CC0 urban HDRI environment ready');
  } finally {
    hdr.dispose();
    generator.dispose();
  }
}

function applyMaps(material: Material, maps: Maps, strength: number): boolean {
  const standard = material as MeshStandardMaterial;
  if (!standard.isMeshStandardMaterial) return false;
  // Preserve LEONIDA's window/emissive atlases and road markings. PBR maps add
  // real surface relief and roughness without replacing the existing base colour.
  standard.normalMap = maps.normal;
  standard.roughnessMap = maps.roughness;
  standard.normalScale = new Vector2(strength, strength);
  standard.roughness = 0.96;
  standard.needsUpdate = true;
  return true;
}

export async function installTikkCinematicVisuals(game: Game): Promise<void> {
  readyFlag().__TIKK_PBR_READY__ = 'loading';
  try {
    const loader = new TextureLoader();
    const [facade, asphalt, concrete, ground] = await Promise.all([
      loadMaps(loader, 'facade', game.quality.anisotropy),
      loadMaps(loader, 'asphalt', game.quality.anisotropy),
      loadMaps(loader, 'concrete', game.quality.anisotropy),
      loadMaps(loader, 'ground', game.quality.anisotropy),
    ]);
    const cache = new WeakMap<Material, Map<PbrKind, Material>>();
    let changed = 0;
    let inspected = 0;
    game.worldRoot.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      inspected++;
      const name = mesh.name.toLowerCase();
      let kind: PbrKind | null = null;
      let maps: Maps | null = null;
      let strength = 0.55;
      if (name.startsWith('chunk:') && (name.endsWith(':walls') || name.endsWith(':deco'))) {
        kind = 'facade'; maps = facade; strength = 0.48;
      } else if (name.startsWith('roads:')) {
        kind = 'asphalt'; maps = asphalt; strength = 0.38;
      } else if (name.startsWith('chunk:') && name.endsWith(':concrete')) {
        kind = 'concrete'; maps = concrete; strength = 0.42;
      } else if (name.startsWith('ground:')) {
        kind = 'ground'; maps = ground; strength = 0.3;
      }
      if (!kind || !maps) return;
      const original = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const upgraded = original.map((material) => {
        let byKind = cache.get(material);
        if (!byKind) { byKind = new Map(); cache.set(material, byKind); }
        let clone = byKind.get(kind!);
        if (!clone) {
          clone = material.clone();
          if (!applyMaps(clone, maps!, strength)) return material;
          byKind.set(kind!, clone);
        }
        return clone;
      });
      mesh.material = Array.isArray(mesh.material) ? upgraded : upgraded[0];
      changed++;
    });
    try { if (game.quality.environment) await applyUrbanEnvironment(game); }
    catch (error) { console.warn('[DAN visuals] HDRI unavailable; keeping existing scene lighting', error); }
    const renderer = game.renderer;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = SRGBColorSpace;
    console.info('[DAN visuals] CC0 PBR normal + roughness maps applied', { meshes: changed, inspected });
    readyFlag().__TIKK_PBR_READY__ = true;
  } catch (error) {
    readyFlag().__TIKK_PBR_READY__ = false;
    console.warn('[DAN visuals] PBR maps unavailable; retaining LEONIDA materials', error);
  }
}
