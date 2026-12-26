import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import path from 'node:path';
const REVISION='0710a1166a8f79f432afba62242cf22ea520d346';
const BASE='https://huggingface.co/datasets/harpreetsahota/grand-theft-gpu-assets/resolve/'+REVISION+'/';
const ROOT=path.resolve(process.cwd(),'public/tikk-assets/rocketbox');
const MODELS=["female-adult-01","wood-male-01","business-female-01","construction-male-01","female-adult-02","construction-male-02","medical-female-01","security-male-01","female-adult-03","male-adult-01","business-female-02","business-male-01","medical-female-02","delivery-male-01","chef-female-01","police-male-01","female-adult-04","construction-male-03","female-adult-05","male-adult-02","female-adult-06","male-adult-03","female-adult-07","male-adult-04"];
const MOTIONS=["m-idle-neutral-01","f-idle-neutral-01","m-idle-look-around-01","f-idle-look-around-01","m-gestic-talk-neutral-01","f-gestic-talk-neutral-01","m-gestic-listen-neutral-01","f-gestic-listen-neutral-01"];
const FILES=[...MODELS.map(id=>'rocketbox-avatars/objects/'+id+'/'+id+'.glb'),'quaternius-animations/universal-animation-library-1.glb',...MOTIONS.map(id=>'rocketbox-motions/objects/'+id+'/'+id+'.glb')];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const validGlb=bytes=>bytes.length>=12&&bytes.toString('ascii',0,4)==='glTF'&&bytes.readUInt32LE(8)===bytes.length;
await mkdir(ROOT,{recursive:true});
await writeFile(path.join(ROOT,'ready.json'),'{"available":false}\n');

async function download(file){
 const target=path.join(ROOT,file);await mkdir(path.dirname(target),{recursive:true});
 try{const old=await stat(target);if(old.size>1024&&validGlb(await readFile(target)))return {file,bytes:old.size,cached:true};}catch{}
 let last;
 for(let attempt=1;attempt<=5;attempt++){
  try{const response=await fetch(BASE+file+'?download=true',{signal:AbortSignal.timeout(120000)});
   if(!response.ok)throw new Error('HTTP '+response.status+' '+file);
   const bytes=Buffer.from(await response.arrayBuffer());if(!validGlb(bytes))throw new Error('Incomplete or invalid asset '+file);
   await writeFile(target,bytes);return {file,bytes:bytes.length,cached:false};
  }catch(error){last=error;if(attempt<5)await sleep(attempt*1800);}
 }
 throw last;
}
const queue=[...FILES],results=[];let cursor=0;
await Promise.all(Array.from({length:4},async()=>{while(cursor<queue.length){const file=queue[cursor++],result=await download(file);results.push(result);console.log((result.cached?'cached ':'downloaded ')+file+' '+result.bytes+' bytes');}}));
await writeFile(path.join(ROOT,'ready.json'),JSON.stringify({available:true,revision:REVISION,files:results.map(({file,bytes})=>({file,bytes}))})+'\n');
console.log('Rocketbox crowd assets ready: '+results.length+'/'+FILES.length+' files; '+Math.round(results.reduce((sum,x)=>sum+x.bytes,0)/1048576)+' MiB.');
