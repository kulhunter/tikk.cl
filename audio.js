// Procedural 8-bit sound effects inspired by the user's Ludum Bar Web Audio engine.
// Tikk uses a fresh original melody; no external audio files or copyrighted theme recordings.
let TikkAudioContext=null,TikkMusicTimer=null,TikkMusicOn=false,TikkMuted=false,TikkNote=0;
const REGALITOS_MELODY=[392,523,587,659,587,523,440,392,330,392,440,523,494,440,392,330,349,440,523,587,523,440,392,349,294,349,392,440,392,349,330,294];
const REGALITOS_BASS=[196,196,220,220,174,174,196,196,165,165,196,196,147,147,165,165];
function TikkCtx(){if(!TikkAudioContext){const C=window.AudioContext||window.webkitAudioContext;if(C)TikkAudioContext=new C()}if(TikkAudioContext&&TikkAudioContext.state==='suspended')TikkAudioContext.resume();return TikkAudioContext}
function TikkTone(freq,duration,wave='square',volume=.035,delay=0){const ctx=TikkCtx();if(!ctx||TikkMuted)return;const osc=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime+delay;osc.type=wave;osc.frequency.setValueAtTime(freq,now);gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(volume,now+.008);gain.gain.exponentialRampToValueAtTime(.0001,now+duration);osc.connect(gain);gain.connect(ctx.destination);osc.start(now);osc.stop(now+duration+.02)}
function playSFX(name='click'){if(TikkMuted)return;const sounds={click:[[740,.045]],select:[[520,.05]],coin:[[988,.07],[1318,.11]],success:[[523,.09],[659,.09],[784,.2]],reveal:[[392,.07],[587,.12]],jump:[[330,.06],[660,.1]],levelup:[[440,.09],[554,.09],[659,.09],[880,.22]]};(sounds[name]||sounds.click).forEach((n,i)=>TikkTone(n[0],n[1],'square',.045,i*.055))}
function startTikkMusic(){const ctx=TikkCtx();if(!ctx||TikkMusicOn)return;TikkMusicOn=true;TikkNote=0;TikkMusicTimer=setInterval(()=>{if(!TikkMusicOn||TikkMuted)return;const c=TikkCtx(),i=TikkNote%REGALITOS_MELODY.length,now=c.currentTime;TikkTone(REGALITOS_MELODY[i],.13,'square',.018);TikkTone(REGALITOS_BASS[i%REGALITOS_BASS.length],.16,'triangle',.025);TikkNote++},180);updateTikkAudioButton()}
function stopTikkMusic(){TikkMusicOn=false;if(TikkMusicTimer){clearInterval(TikkMusicTimer);TikkMusicTimer=null}updateTikkAudioButton()}
function toggleTikkMusic(){if(TikkMusicOn)stopTikkMusic();else{TikkMuted=false;startTikkMusic();playSFX('success')}updateTikkAudioButton()}
function updateTikkAudioButton(){const b=document.getElementById('audioToggle');if(!b)return;b.textContent=TikkMusicOn?'♫ Música ON':'♫ Música OFF';b.setAttribute('aria-pressed',String(TikkMusicOn))}
function mountAudioToggle(){let b=document.getElementById('audioToggle');if(!b){b=document.createElement('button');b.id='audioToggle';b.className='audio-toggle';b.type='button';b.addEventListener('click',toggleTikkMusic);document.body.appendChild(b)}updateTikkAudioButton()}
document.addEventListener('DOMContentLoaded',()=>{mountAudioToggle();document.addEventListener('click',e=>{if(e.target.closest('button'))playSFX('click')})});
window.mountAudioToggle=mountAudioToggle;
window.setTikkMusic=toggleTikkMusic;
window.playSFX=playSFX;
