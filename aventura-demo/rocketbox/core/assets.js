import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
const ROOT=new URL('tikk-assets/rocketbox/',window.location.href).href;
const loader=new GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);
const cache=new Map();
export function loadGLTF(path){
 const url=/^(https?:)?\//.test(path)?path:ROOT+path;
 if(!cache.has(url))cache.set(url,loader.loadAsync(url).catch(error=>{cache.delete(url);throw error;}));
 return cache.get(url);
}
