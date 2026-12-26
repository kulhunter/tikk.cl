import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const output = join(process.cwd(), 'public', 'tikk-assets', 'pbr');
mkdirSync(output, { recursive: true });
const packs = [
  ['facade', 'https://ambientcg.com/get?file=Facade021A_1K-JPG.zip'],
  ['asphalt', 'https://ambientcg.com/get?file=Asphalt033_1K-JPG.zip'],
  ['concrete', 'https://ambientcg.com/get?file=Concrete034_1K-JPG.zip'],
  ['ground', 'https://ambientcg.com/get?file=Ground037_1K-JPG.zip'],
];
const manifest = [];
async function fetchWithRetry(url,label){
  let lastError;
  for(let attempt=1;attempt<=6;attempt++){
    try{
      const response=await fetch(url,{redirect:'follow',signal:AbortSignal.timeout(90000)});
      if(!response.ok)throw new Error(label+': HTTP '+response.status);
      return response;
    }catch(error){
      lastError=error;
      console.warn('[PBR] '+label+' attempt '+attempt+'/6 failed: '+error.message);
      if(attempt<6)await new Promise(resolve=>setTimeout(resolve,Math.min(30000,2500*2**(attempt-1))));
    }
  }
  throw new Error(label+': all retries failed: '+lastError?.message);
}
for (const [id, url] of packs) {
  const response = await fetchWithRetry(url,id);
  const zipPath = join('/tmp', 'tikk-' + id + '.zip');
  writeFileSync(zipPath, Buffer.from(await response.arrayBuffer()));
  const files = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
  const find = (suffix) => files.find((name) => name.toLowerCase().endsWith(suffix.toLowerCase()));
  const normal = find('_NormalGL.jpg') || find('_Normal.jpg');
  const roughness = find('_Roughness.jpg');
  if (!normal || !roughness) throw new Error(id + ': ZIP is missing normal/roughness maps. Files: ' + files.slice(0, 20).join(', '));
  for (const [kind, name] of [['normal', normal], ['roughness', roughness]]) {
    const bytes = execFileSync('unzip', ['-p', zipPath, name], { encoding: 'buffer', maxBuffer: 32 * 1024 * 1024 });
    writeFileSync(join(output, id + '-' + kind + '.jpg'), bytes);
  }
  manifest.push({ id, source: url, license: 'CC0-1.0', maps: [id + '-normal.jpg', id + '-roughness.jpg'] });
  rmSync(zipPath, { force: true });
  console.log('[PBR] installed ' + id + ' maps from ambientCG');
}
const hdriUrl = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/urban_street_01_1k.hdr';
const hdriResponse = await fetchWithRetry(hdriUrl,'Poly Haven HDRI');
writeFileSync(join(output, 'urban_street_01_1k.hdr'), Buffer.from(await hdriResponse.arrayBuffer()));
manifest.push({ id: 'urban_street_01', source: hdriUrl, license: 'CC0-1.0', maps: ['urban_street_01_1k.hdr'] });
writeFileSync(join(output, 'manifest.json'), JSON.stringify({ license: 'CC0-1.0', source: 'ambientCG', assets: manifest }, null, 2) + '\n');
console.log('[PBR] all four CC0 material sets ready in public/tikk-assets/pbr');
