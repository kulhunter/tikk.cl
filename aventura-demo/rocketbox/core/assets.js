import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const ROOT = new URL('tikk-assets/rocketbox/', window.location.href);
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

export function loadGLTF(path) {
  const asset = new URL(path, ROOT);
  if (asset.origin !== ROOT.origin || !asset.pathname.startsWith(ROOT.pathname)) {
    return Promise.reject(new Error('Rocketbox asset must be local to the deployed pack: ' + path));
  }
  const url = asset.href;
  if (!cache.has(url)) {
    cache.set(url, loader.loadAsync(url).catch(error => {
      cache.delete(url);
      throw error;
    }));
  }
  return cache.get(url);
}
