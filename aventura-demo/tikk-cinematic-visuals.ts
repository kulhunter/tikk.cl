import { Mesh, MeshStandardMaterial, NoColorSpace, PCFSoftShadowMap, RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import type { Game } from './core/Game';

const PACKS = {
  facade: 'https://ambientcg.com/get?file=Facade021A_1K-JPG.zip',
  asphalt: 'https://ambientcg.com/get?file=Asphalt033_1K-JPG.zip',
  concrete: 'https://ambientcg.com/get?file=Concrete034_1K-JPG.zip',
  ground: 'https://ambientcg.com/get?file=Ground037_1K-JPG.zip',
} as const;
type Maps = { color: string; normal: string; roughness: string };
const readyFlag = () => (window as unknown as { __TIKK_PBR_READY__?: boolean | 'loading' });

async function unpackMaps(id: keyof typeof PACKS): Promise<Maps> {
  const [{ unzipSync }, response] = await Promise.all([
    import('fflate'),
    fetch(PACKS[id], { mode: 'cors', cache: 'force-cache' }),
  ]);
  if (!response.ok) throw new Error(id + ' PBR HTTP ' + response.status);
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  const names = Object.keys(files);
  const find = (suffix: string) => names.find((name) => name.endsWith(suffix));
  const color = find('_Color.jpg');
  const normal = find('_NormalGL.jpg') || find('_Normal.jpg');
  const roughness = find('_Roughness.jpg');
  if (!color || !normal || !roughness) throw new Error(id + ' PBR package missing maps');
  const urls = [color, normal, roughness].map((name) => {
    const bytes = new Uint8Array(files[name]);
    return URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: 'image/jpeg' }));
  });
  return { color: urls[0], normal: urls[1], roughness: urls[2] };
}

async function makeMaterial(loader: TextureLoader, id: keyof typeof PACKS, repeat: number, roughness = 1): Promise<MeshStandardMaterial> {
  const urls = await unpackMaps(id);
  const [map, normalMap, roughnessMap] = await Promise.all([urls.color, urls.normal, urls.roughness].map((url) => loader.loadAsync(url)));
  Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
  for (const texture of [map, normalMap, roughnessMap]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(repeat, repeat);
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }
  map.colorSpace = SRGBColorSpace;
  normalMap.colorSpace = NoColorSpace;
  roughnessMap.colorSpace = NoColorSpace;
  return new MeshStandardMaterial({ map, normalMap, roughnessMap, roughness, metalness: 0.02, vertexColors: true });
}

export async function installTikkCinematicVisuals(game: Game): Promise<void> {
  readyFlag().__TIKK_PBR_READY__ = 'loading';
  try {
    const loader = new TextureLoader();
    const [facade, asphalt, concrete, ground] = await Promise.all([
      makeMaterial(loader, 'facade', 1, 0.88),
      makeMaterial(loader, 'asphalt', 1, 0.96),
      makeMaterial(loader, 'concrete', 1, 0.94),
      makeMaterial(loader, 'ground', 2, 1),
    ]);
    const materials = { walls: facade, deco: facade, asphalt, concrete, ground };
    let changed = 0;
    game.worldRoot.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const name = mesh.name.toLowerCase();
      if (name.endsWith(':walls') || name.endsWith(':deco')) { mesh.material = materials.walls; changed++; }
      else if (name.includes('road') || name.includes('street') || name.includes('asphalt')) { mesh.material = materials.asphalt; changed++; }
      else if (name.endsWith(':concrete')) { mesh.material = materials.concrete; changed++; }
      else if (name.endsWith(':grass') || name.includes('terrain')) { mesh.material = materials.ground; changed++; }
    });
    const renderer = game.renderer;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = SRGBColorSpace;
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    console.info('[DAN visuals] CC0 photogrammetry PBR surfaces applied', { meshes: changed, maxAnisotropy });
    readyFlag().__TIKK_PBR_READY__ = true;
  } catch (error) {
    readyFlag().__TIKK_PBR_READY__ = false;
    console.warn('[DAN visuals] PBR pack unavailable; retaining LEONIDA materials', error);
  }
}