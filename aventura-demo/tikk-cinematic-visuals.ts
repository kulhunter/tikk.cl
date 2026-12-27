import { tikkRoadWetness } from './tikk-weather-state';
import { LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, NoColorSpace, PCFSoftShadowMap, PMREMGenerator, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, type WebGLRenderTarget } from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import type { Material, Texture } from 'three';
import type { Game } from './core/Game';
import { addGateStreetHardware, applyStreetDetail, loadStreetAlbedo } from './tikk-street-detail';

const PBR_ROOT = new URL('tikk-assets/pbr/', window.location.href);
type Maps = { normal: Texture; roughness: Texture | null };
type PbrKind = 'facade' | 'asphalt' | 'concrete' | 'ground';
const readyFlag = () => (window as unknown as { __TIKK_PBR_READY__?: boolean | 'loading' });

async function loadMaps(loader: TextureLoader, id: PbrKind, anisotropy: number, roughnessMaps: boolean): Promise<Maps> {
  const [normal, roughness] = await Promise.all([
    loader.loadAsync(new URL(id + '-normal.jpg', PBR_ROOT).href),
    roughnessMaps ? loader.loadAsync(new URL(id + '-roughness.jpg', PBR_ROOT).href) : null,
  ]);
  for (const texture of [normal, roughness]) {
    if (!texture) continue;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(1, 1);
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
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

// Modulate the mainland's existing grass color, not the industrial island or swamp.
function applyMainlandTurf(material: MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'tikk-mainland-turf-v1';
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 tikkTurfXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n tikkTurfXZ = (modelMatrix * vec4(position, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 tikkTurfXZ;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Broad dry/green variation with no additional texture fetches or tile seams.
        float smallPatch = sin(dot(tikkTurfXZ, vec2(.29, .16)));
        float broadPatch = sin(dot(tikkTurfXZ, vec2(-.045, .083)) + smallPatch * .42);
        float mottling = sin(dot(tikkTurfXZ, vec2(.11, -.18)));
        float dry = smoothstep(-.75, .82, broadPatch * .64 + mottling * .24 + smallPatch * .12);
        diffuseColor.rgb *= mix(vec3(.79, .86, .83), vec3(1.13, 1.035, .83), dry);
      `);
  };
  material.needsUpdate = true;
}

export async function installTikkCinematicVisuals(game: Game): Promise<void> {
  readyFlag().__TIKK_PBR_READY__ = 'loading';
  try {
    const loader = new TextureLoader();
    // Preserve the same framebuffer budget. Mobile trades the roughness texture
    // sample for sharper oblique normal detail; low mode stays at 1× filtering.
    const roughnessMaps = game.quality.name === 'desktop';
    const anisotropy = Math.min(game.renderer.capabilities.getMaxAnisotropy() || 1,
      game.quality.name === 'balanced' ? 4 : game.quality.anisotropy);
    const load = (kind: PbrKind) => loadMaps(loader, kind, anisotropy, roughnessMaps);
    const [facade, asphalt, concrete, ground] = await Promise.all([
      load('facade'), load('asphalt'), load('concrete'), load('ground'),
    ]);
    // Detail loads in parallel after baseline maps. If either optional albedo
    // fails, keep the original pavement maps and gameplay available.
    let streetAssets: [Texture, Texture] | undefined;
    if (game.params.get('street') !== 'classic') {
      try {
        streetAssets = await Promise.all([
          loadStreetAlbedo(loader, PBR_ROOT, game.quality.anisotropy, 'asphalt'),
          loadStreetAlbedo(loader, PBR_ROOT, game.quality.anisotropy, 'concrete'),
        ]);
      } catch (error) { console.warn('[DAN visuals] Optional street albedo unavailable', error); }
    }
    const facadeMaterials = new Set<Material>();
    const cache = new WeakMap<Material, Map<PbrKind | 'turf', Material>>();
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
      } else if (name.startsWith('chunk:') && name.endsWith(':glass') && streetAssets) {
        const original = mesh.material as MeshStandardMaterial;
        if (original.isMeshStandardMaterial && !facadeMaterials.has(original)) {
          applyStreetDetail(original, 'glass');
          facadeMaterials.add(original);
        }
        return;
      } else if (name.startsWith('roads:') && name !== 'roads:dirt') {
        kind = 'asphalt'; maps = asphalt; strength = 0.38;
      } else if (name.startsWith('chunk:') && name.endsWith(':concrete')) {
        kind = 'concrete'; maps = concrete; strength = 0.42;
      } else if (name.startsWith('ground:')) {
        kind = 'ground'; maps = ground; strength = 0.3;
      }
      if (!kind || !maps) return;
      const cacheKind = kind === 'ground' && name === 'ground:mainland' ? 'turf' : kind;
      const original = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const upgraded = original.map((material) => {
        if (kind === 'facade' && streetAssets) {
          // CityMaterials.setNight also owns this material; preserve that live reference.
          if (!facadeMaterials.has(material) && applyMaps(material, maps!, strength)) {
            applyStreetDetail(material as MeshStandardMaterial, 'facade');
            facadeMaterials.add(material);
          }
          return material;
        }
        let byKind = cache.get(material);
        if (!byKind) { byKind = new Map(); cache.set(material, byKind); }
        let clone = byKind.get(cacheKind);
        if (!clone) {
          // Walls and deco use one PBR set. Keep their shared material so the
          // day/night system still controls the actual windows on screen.
          // Other layers can use the same material with different PBR sets.
          clone = kind === 'facade' ? material : material.clone();
          if (!applyMaps(clone, maps!, strength)) return material;
          if (streetAssets && (kind === 'asphalt' || kind === 'concrete')) {
            applyStreetDetail(clone as MeshStandardMaterial, kind === 'asphalt' ? 'road' : 'concrete', streetAssets[kind === 'asphalt' ? 0 : 1], kind === 'asphalt' ? tikkRoadWetness(game) : undefined);
          }
          if (cacheKind === 'turf') applyMainlandTurf(clone as MeshStandardMaterial);
          byKind.set(cacheKind, clone);
        }
        return clone;
      });
      mesh.material = Array.isArray(mesh.material) ? upgraded : upgraded[0];
      changed++;
    });
    if (streetAssets) addGateStreetHardware(game);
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
