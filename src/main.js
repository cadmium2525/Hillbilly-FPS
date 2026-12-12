import { Simulation } from './simulation.js';
import { Controls } from './input.js';
import { Soundscape } from './audio.js';
import { Hud, modes, elapsed } from './hud.js';
import { drawIcons, icon } from './icons.js';
import { setupApp } from './install.js';
import { drawFieldMap } from './field-map.js';

const $=id=>document.getElementById(id);
const canvas=$('world'), modal=$('modal');
const audio=new Soundscape(), hud=new Hud(audio);
const options={comfort:true,shade:true,fov:65,sensitivity:80,large:false,audio:true,quality:'auto'};
const storageKey='doinaka-fps-v1';
let best=0;
try {
  const saved=JSON.parse(localStorage.getItem(storageKey))||{};
  for(const key of ['comfort','shade','large','audio']) if(typeof saved[key]==='boolean')options[key]=saved[key];
  if(['auto','low','high'].includes(saved.quality)) options.quality=saved.quality;
  for(const key of ['fov','sensitivity']) {
    if(Number.isFinite(saved[key])) options[key]=Math.max(+$(key).min,Math.min(+$(key).max,saved[key]));
  }
  if(Number.isSafeInteger(saved.best)&&saved.best>0)best=saved.best;
} catch { /* Storage can be disabled in a private window. */ }

const controls=new Controls(canvas,options,pause);
let scene=null, match=null, state='home', page='', last=0, frameId=0;
function save(){
  try { localStorage.setItem(storageKey,JSON.stringify({...options,best})); } catch {}
}
function refresh(){
  $('best').textContent=best;
  for(const [key,value] of Object.entries(options)){
    if(typeof value==='boolean')$(key).checked=value;
    else $(key).value=value;
  }
  document.querySelector('output[for="fov"]').textContent=options.fov+'°';
  document.querySelector('output[for="sensitivity"]').textContent=options.sensitivity+'%';
  $('quick').setAttribute('aria-pressed',options.comfort);
  $('quick').querySelector('strong').textContent=options.comfort?'ON':'OFF';
  $('sound').setAttribute('aria-pressed',options.audio);
  $('sound').innerHTML=icon(options.audio?'sound':'mute');
}
function change(key,value){
  options[key]=value;
  if(key==='comfort')options.shade=value;
  if(key==='audio')audio.enable(value);
  save();refresh();
}
drawIcons();refresh();
for(const key of Object.keys(options)){
  const el=$(key);
  el.addEventListener('input',()=>change(key,el.type==='checkbox'?el.checked:el.type==='range'?+el.value:el.value));
}
$('quick').onclick=()=>change('comfort',!options.comfort);
$('sound').onclick=()=>{change('audio',!options.audio);audio.play('select');};
$('fullscreen').hidden=!document.fullscreenEnabled;
setupApp();
$('fullscreen').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{$('fullscreen').hidden=true;}
};

function showPage(id){
  page=id;
  modal.classList.toggle('withMap',page==='paused');
  for(const section of modal.querySelectorAll('section'))section.hidden=section.id!==page;
  $('back').hidden=page==='result'||page==='error';
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
  if(page==='paused') $('resume').focus();
}
function dismiss(){
  page='';
  if(modal.open)modal.close();
}
function back(){
  if(page==='paused')return resume();
  if(page==='result'||page==='error')return home();
  if(state==='paused')showPage('paused');
  else dismiss();
}
modal.addEventListener('cancel',e=>{e.preventDefault();back();});
$('back').onclick=back;
for(const el of document.querySelectorAll('[data-back]'))el.onclick=back;
for(const el of document.querySelectorAll('[data-home]'))el.onclick=home;
for(const el of document.querySelectorAll('[data-open]'))el.onclick=()=>showPage(el.dataset.open);

function stop(){
  cancelAnimationFrame(frameId);
  controls.enabled=false;
  controls.reset();
  if(document.pointerLockElement===canvas)document.exitPointerLock();
  audio.active(false);
}
function home(){
  state='home';stop();dismiss();
  match=null;
  $('hud').hidden=canvas.hidden=$('loading').hidden=true;
  $('home').hidden=false;
  refresh();
}
function pause(){
  if(state!=='playing')return;
  state='paused';stop();
  drawFieldMap($('fieldMap'),match.player);
  $('matchInfo').textContent=modes[match.mode]+'　'+elapsed(match.time)+'　撃破 '+match.player.kills+'人';
  showPage('paused');
}
function run(){
  state='playing';
  controls.reset();
  controls.enabled=true;
  audio.active(true);
  last=performance.now();
  frameId=requestAnimationFrame(frame);
  if(document.hidden)pause();
}
function resume(){
  if(state!=='paused') return;
  dismiss();
  audio.enable(options.audio);
  controls.lock();
  run();
}
function failure(message){
  state='error';stop();
  $('loading').hidden=true;
  $('home').hidden=false;
  $('hud').hidden=canvas.hidden=true;
  $('errorMessage').textContent=message;
  showPage('error');
}
function finish(){
  state='result';stop();
  const p=match.player,endless=match.mode==='endless';
  const record=endless&&p.kills>best;
  if(record){best=p.kills;save();}
  if(match.won||record)audio.play('win');
  $('resultTitle').textContent=endless?(record?'自己ベスト更新！':'エンドレス戦 終了'):(match.won?'勝利！':'敗北');
  $('resultText').textContent=elapsed(match.time)+'　撃破 '+p.kills+'人　アウト '+p.deaths+'回';
  $('record').textContent=endless?'最高記録　'+best+'人':'青緑 '+match.scores[0]+'  対  '+match.scores[1]+' オレンジ';
  $('shareStatus').textContent='';
  showPage('result');
}
async function share(copyOnly=false){
  const team=match.mode==='team';
  const label=team?'チーム戦 '+(match.won?'勝利！':'敗北'):'エンドレス戦';
  const text='ど田舎FPS ｜ '+label+' '+match.player.kills+'人撃破！\n'+$('record').textContent+' #ど田舎FPS';
  const url=location.protocol==='https:'?location.origin+location.pathname:'';
  const message=text+(url?'\n'+url:'');
  $('shareStatus').textContent='';
  if(!copyOnly && navigator.share){
    try{
      // Some share targets discard the text when a separate URL is supplied.
      await navigator.share({text:message});
      return;
    }catch(e){if(e.name==='AbortError')return;}
  }
  try{
    await navigator.clipboard.writeText(message);
    $('shareStatus').textContent='記録をコピーしました。SNSに貼り付けられます。';
  }catch{
    $('shareStatus').textContent=message;
    const range=document.createRange();range.selectNodeContents($('shareStatus'));
    getSelection().removeAllRanges();getSelection().addRange(range);
  }
}
function frame(now){
  if(state!=='playing')return;
  try{
    const dt=Math.min(.1,Math.max(.001,(now-last)/1000));last=now;
    const input=controls.read(dt,match.player);
    const events=match.step(dt,input);
    scene.render(match,options,dt,events);
    hud.update(match,events,options,controls.turning);
    if(match.over)finish();
    else frameId=requestAnimationFrame(frame);
  } catch(e){
    console.error(e);failure('描画が停止しました。設定で画質を「軽量」にしてお試しください。');
  }
}
async function start(mode){
  if(state!=='home'&&state!=='result')return;
  state='loading';dismiss();
  $('home').hidden=$('hud').hidden=true;
  $('loading').hidden=false;
  $('loadHint').textContent=controls.touch?'横向きがおすすめです。右側をスワイプして視点を動かします。':'WASD で移動　マウスで視点操作　Esc で一時停止';
  audio.enable(options.audio);audio.play('select');
  canvas.hidden=false;
  controls.lock();
  const low=options.quality==='low'||(options.quality==='auto'&&(controls.touch||navigator.hardwareConcurrency<=4));
  try{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const {Field}=await import('./renderer.js');
    scene ??= new Field(canvas);
    await scene.prepare(low);
    if(state!=='loading')return;
    scene.resize();scene.reset();
    match=new Simulation(mode,Date.now());
    scene.render(match,options,0,[]);
    controls.setTouch(controls.touch);
    hud.start(match,controls.touch);
    hud.update(match,[],options,false);
    $('loading').hidden=true;$('hud').hidden=false;
    run();
  }catch(e){
    console.error(e);
    scene?.dispose();scene=null;
    failure('3Dの読み込みに失敗しました。WebGL 2 対応ブラウザで、ページを再読み込みしてください。');
  }
}
for(const btn of document.querySelectorAll('[data-mode]')){
  btn.addEventListener('pointerdown',e=>controls.setTouch(e.pointerType!=='mouse'));
  btn.onclick=()=>start(btn.dataset.mode);
}
$('pause').onclick=pause;
$('resume').onclick=resume;
$('again').onclick=()=>start(match.mode);
$('share').onclick=()=>share();
$('copyScore').onclick=()=>share(true);
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
window.addEventListener('resize',()=>{
  scene?.resize();
  if(state==='paused'||state==='result')scene.render(match,options,0,[]);
});
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();
  if(state==='playing'||state==='loading')pause();
  if(state!=='home')failure('3D描画が一時的に停止しました。復旧後、画質を「軽量」にして再開してください。');
});
canvas.addEventListener('webglcontextrestored',()=>{scene?.dispose();scene=null;});
