import type { Game } from './core/Game';
const SNAPSHOT_URL = 'https://raw.githubusercontent.com/kulhunter/tikk.cl/main/world-server/state/world.json';
const WORKER_URL = 'https://tikk-world.dan-tagle.workers.dev';
type WorldState = { day:number; minute:number; npcs:Array<{id:string;name:string;activity?:string}>; events?:Array<{text?:string}>; stats?:{llmDecisionsLastRun?:number;llmLastRunAt?:number} };
function clock(minute:number):string { const m=((minute%1440)+1440)%1440; return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'); }
function panel():HTMLDivElement {
 let el=document.getElementById('tikk-autonomous-world') as HTMLDivElement|null;
 if(el)return el;
 el=document.createElement('div'); el.id='tikk-autonomous-world';
 Object.assign(el.style,{position:'fixed',top:'14px',left:'14px',zIndex:'99999',maxWidth:'min(310px, calc(100vw - 28px))',padding:'11px 14px',border:'1px solid rgba(224,194,135,.55)',borderRadius:'10px',background:'rgba(8,13,18,.84)',color:'#f3ead8',font:'700 11px/1.5 Inter,system-ui,sans-serif',letterSpacing:'.04em',boxShadow:'0 8px 30px rgba(0,0,0,.3)',pointerEvents:'none',backdropFilter:'blur(10px)'});
 el.innerHTML='<div style="color:#e8c98d;letter-spacing:.14em">DAN · MUNDO AUTÓNOMO</div><div data-meta>Conectando con la memoria del mundo…</div><div data-event style="opacity:.72;font-weight:500;margin-top:3px"></div>';
 document.body.appendChild(el); return el;
}
function render(state:WorldState,source:string):void {
 const el=panel(); const meta=el.querySelector('[data-meta]'); const event=el.querySelector('[data-event]');
 const active=state.npcs.filter(n=>/trabaj|constru|recolect|cultiv/i.test(n.activity||'')).length;
 const llmFresh=typeof state.stats?.llmLastRunAt==='number'&&Date.now()-state.stats.llmLastRunAt<30*60*1000,llmCount=llmFresh?(state.stats?.llmDecisionsLastRun||0):0;
 if(meta)meta.textContent=source+' · DÍA '+state.day+' · '+clock(state.minute)+' · '+state.npcs.length+' HABITANTES · '+active+' ACTIVOS · LLM '+llmCount+'/'+state.npcs.length;
 if(event)event.textContent=state.events?.[state.events.length-1]?.text||'La comunidad continúa con su vida.';
 (window as unknown as {__TIKK_WORLD_STATE__?:WorldState}).__TIKK_WORLD_STATE__=state;
 window.dispatchEvent(new CustomEvent('tikk-world-state',{detail:state}));
}
async function fetchState(url:string,source:string):Promise<boolean>{
 try{const response=await fetch(url+(url.includes('?')?'&':'?')+'t='+Date.now(),{cache:'no-store'});if(!response.ok)return false;const state=await response.json() as WorldState;if(!Array.isArray(state.npcs)||typeof state.minute!=='number')return false;render(state,source);return true;}catch(error){console.warn('[DAN world] snapshot unavailable:',error);return false;}
}
export async function installTikkWorldState(game:Game):Promise<void>{
 void game; panel();
 const refresh=async()=>{if(await fetchState(SNAPSHOT_URL,'GITHUB'))return;await fetchState(WORKER_URL+'/api/world','WORKER');};
 await refresh(); window.setInterval(()=>{void refresh();},30000);
 console.info('[DAN world] autonomous GitHub state bridge ready');
}