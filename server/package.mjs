import {build} from 'vite'
import {mkdtemp,readFile,writeFile,mkdir,copyFile,cp,rm} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {titles} from './commerce.js'
const out=resolve('private-packages')
await mkdir(out,{recursive:true})
for(const [id,title] of Object.entries(titles)){
 const root=await mkdtemp(join(tmpdir(),'tikk-'))
 try{
  const save=async(name,data)=>writeFile(join(root,name),data)
  await mkdir(join(root,'src'));await mkdir(join(root,'server'))
  for(const f of ['server/index.mjs','server/adapter.mjs','src/engine.js','src/arcade.js','index.html','Iniciar.command','Iniciar.cmd']){
   let s=await readFile(f,'utf8')
   if(f==='server/index.mjs')s=s.replace("if(b.game&& !Object.hasOwn(games,b.game))","if((b.game||'caribe')!=='"+id+"')").replace("if(url.pathname==='/api/state')","if(url.pathname==='/api/me')return json(res,200,{channel:''});if(url.pathname==='/api/state')").replaceAll('NEXO','Tikk')
   if(f.startsWith('Iniciar'))s=s.replaceAll('game=carrera','game='+id).replace('npm ci && npm run build || exit 1','').replace('call npm ci || (pause & exit /b 1)','').replace('call npm run build || (pause & exit /b 1)','').replace('npm start','node server/index.mjs')
   await save(f,s)
  }
  await save('package.json',JSON.stringify({private:true,type:'module',scripts:{start:'node server/index.mjs'}}))
  for(const dep of ['ws','@tokioapp/connector'])await cp('node_modules/'+dep,join(root,'node_modules',dep),{recursive:true})
  await copyFile('node_modules/three/LICENSE',join(root,'LICENSE-Three.txt'))
  const entry=id==='caribe'?'main':'studio'
  await save('src/start.js',"import './"+entry+".js'")
  for(const f of (id==='caribe'?['main.js','style.css','world3d.js']:['studio.js','studio.css','draw.js'])){
   let s=await readFile('src/'+f,'utf8')
   if(f==='studio.js')s=s.replace("game=q.get('game')","game='"+id+"'").replace(/<header>.*?<\/header>/,'<header><b>Tikk · '+title+' · Edición local</b></header>')
   if(f==='main.js')s=s.replace(/<a href="\?game=carrera".*?<\/a>/,'<span>Edición local</span>')
   await save('src/'+f,s)
  }
  await build({configFile:false,root,base:'./',logLevel:'error',resolve:{alias:{three:resolve('node_modules/three/build/three.module.js')}}})
  await save('LEEME.txt',title+' · Tikk.cl\n\nDescomprime la carpeta completa. Instala Node.js 24 o superior desde https://nodejs.org/.\nMac: desde Terminal en la carpeta, ejecuta bash Iniciar.command\nWindows: abre Iniciar.cmd\nOtros sistemas: ejecuta node server/index.mjs\nAbre http://127.0.0.1:8787/?game='+id+' y selecciona TikTok LIVE. Captura la ventana vertical en LIVE Studio, inicia tu directo y conecta tu usuario. Cierra con Ctrl+C.\n\nEste juego funciona en tu computador sin suscripción ni acceso a Tikk. Incluye el servidor local, el juego y las dependencias. Requiere internet para recibir eventos de TikTok mediante un conector no oficial. Cambios en TikTok pueden afectar la conexión. La instalación, operación y mantenimiento quedan a tu cargo. Guarda una copia de este ZIP y evita compartir la carpeta data con información de participantes.\n')
  const file=join(out,id+'.zip')
  await rm(file,{force:true})
  execFileSync('zip',['-q','-r',file,'dist','node_modules','server','src','index.html','Iniciar.command','Iniciar.cmd','package.json','LEEME.txt','LICENSE-Three.txt'],{cwd:root})
  execFileSync('unzip',['-tq',file])
  console.log('ZIP verificado',id)
 }finally{await rm(root,{recursive:true,force:true})}
}
