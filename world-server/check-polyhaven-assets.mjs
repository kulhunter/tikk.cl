const assets=["rock_09","rock_face_01","boulder_01"];
function findModelFile(node,depth=0){
  if(!node||depth>8)return null;
  if(Array.isArray(node)){for(const item of node){const found=findModelFile(item,depth+1);if(found)return found;}return null;}
  if(typeof node!=="object")return null;
  if(typeof node.url==="string"&&(node.url.toLowerCase().endsWith(".glb")||node.url.toLowerCase().endsWith(".gltf")))return node;
  for(const key of ["gltf","1k","2k","glb","gltf2"]){if(node[key]){const found=findModelFile(node[key],depth+1);if(found)return found;}}
  for(const [key,value] of Object.entries(node)){if(!["gltf","1k","2k","glb","gltf2"].includes(key)){const found=findModelFile(value,depth+1);if(found)return found;}}
  return null;
}
for(const slug of assets){
  const response=await fetch("https://api.polyhaven.com/files/"+slug,{headers:{"User-Agent":"Tikk Aventura/1.0 (https://tikk.cl/aventura-demo/; CC0 asset CI validation)"}});
  if(!response.ok)throw new Error(slug+" API HTTP "+response.status);
  const tree=await response.json(),model=findModelFile(tree.gltf||tree);
  if(!model)throw new Error(slug+" has no glTF/glb file. keys="+Object.keys(tree).join(","));
  if(!model.include)throw new Error(slug+" manifest is missing glTF dependencies");
  const gltfResponse=await fetch(model.url);
  if(!gltfResponse.ok)throw new Error(slug+" glTF HTTP "+gltfResponse.status);
  const gltf=await gltfResponse.json();
  const refs=[...(gltf.buffers||[]),...(gltf.images||[])].map(item=>item.uri).filter(Boolean);
  const missing=refs.filter(uri=>!uri.startsWith("http://")&&!uri.startsWith("https://")&&!model.include[uri]);
  if(missing.length)throw new Error(slug+" missing dependency URLs: "+missing.join(", "));
  console.log(slug,model.size||"size unknown",model.url,"dependencies",refs.length);
}
