import { GOAL } from './simulation.js';
import { LIMIT, inCanal } from './map.js';

const $=id=>document.getElementById(id);
const put=(id,value)=>{const el=$(id);if(el.textContent!==String(value))el.textContent=value;};
export const modes={team:'チーム戦',endless:'エンドレス戦',practice:'練習モード'};
export function elapsed(seconds) {
  const s=Math.floor(seconds);
  return Math.floor(s/60)+'分'+String(s%60).padStart(2,'0')+'秒';
}

export class Hud {
  constructor(audio){this.audio=audio;}
  start(sim,touch){
    this.noticeEnd=this.hurtEnd=this.hitEnd=this.bearingEnd=0;
    this.reloading=false;
    this.moving=0;
    this.paint=-1;
    this.hidden=false;
    put('goal',sim.mode==='team'?GOAL+'人先取':modes[sim.mode]+'　撃破');
    put('orangeScore','');
    this.notice(sim,sim.mode==='practice'?'練習中　敵は撃ち返しません':sim.mode==='endless'?'1人で挑戦　アウトで終了':'青緑チーム　オレンジの選手を狙おう',2.8);
    if(touch && sim.mode==='practice') this.notice(sim,'左で移動　右をスワイプして照準を合わせよう',4);
  }
  notice(sim,text,duration=1.4) {
    this.noticeEnd=sim.time+duration;put('notice',text);
  }
  update(sim,events,options,turning) {
    const p=sim.player,t=sim.time;
    const sound=this.audio;
    for(const e of events) {
      const self=e.source===0;
      if(e.type==='shot'){
        if(self)sound.play('shot');
        else {
          const dx=e.x-p.x,dz=e.z-p.z,d=Math.hypot(dx,dz);
          if(d<32)sound.play('shot',.32/(1+d*.12),(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw))/Math.max(1,d));
        }
      }
      if(e.type==='hit' && self){
        this.hitEnd=t+.14;sound.play('hit');
        const victim=sim.actors[e.target];
        if(victim.alive)this.notice(sim,'ヒット　'+victim.paint+'%',.65);
      }
      if(e.type==='hit'&&e.target===0){
        this.hurtEnd=t+.21;
        this.bearingEnd=t+.95;
        const from=sim.actors[e.source];
        this.angle=Math.atan2(from.x-p.x,p.z-from.z);
        sound.play('hurt');
      }
      if(e.type==='out'&&self){this.notice(sim,'撃破！　通算 '+p.kills+'人');sound.play('out');}
      if(e.type==='out'&&e.target===0)sound.play('loss');
      if(e.type==='message')this.notice(sim,e.text,1.7);
      if(e.type==='spawn'&&self)this.notice(sim,'復帰！',1);
    }
    if(t>=this.noticeEnd) put('notice','');
    if(p.reload && !this.reloading)sound.play('reload');
    if(p.hidden && !this.hidden)sound.play('hide');
    this.reloading=p.reload>0;this.hidden=p.hidden;
    const status=p.disguised?'農家に擬態中':p.prone?(inCanal(p.x,p.z)?'用水路に伏せています':'伏せています'):'';
    const stealth=p.hidden?'隠れています':status&&p.exposed?'発見されやすい状態':'';
    const spotted=p.disguised && !p.hidden && !p.exposed;
    const edge=Math.max(Math.abs(p.x),Math.abs(p.z))>LIMIT-.68;
    $('state').classList.toggle('spotted',spotted);
    put('state',!p.alive?'':spotted?'擬態を見破られています':edge?'フィールドの端です':
      p.protection>0?'保護中　発射で解除':[status,stealth].filter(Boolean).join('　/　'));
    $('prone').classList.toggle('active',p.prone);
    $('disguise').classList.toggle('active',p.disguised);
    $('reload').classList.toggle('active',this.reloading);
    put('blueScore',sim.mode==='team'?sim.scores[0]:p.kills);
    if(sim.mode==='team')put('orangeScore',sim.scores[1]);
    $('respawning').hidden=p.alive||sim.over;
    if(!p.alive)put('respawning','アウト　復帰まで '+Math.ceil(p.respawn)+' 秒');
    if(this.paint!==p.paint) {
      this.paint=p.paint;
      put('paintValue',p.paint+'%');
      $('meter').style.setProperty('--level',p.paint+'%');
      $('fillLevel').setAttribute('y',68*(1-p.paint/100));
      $('paintValue').classList.toggle('hot',p.paint>=80);
    }
    put('ammoText',p.ammo);
    put('reloadText',p.reload?'補充中':'');
    if(p.speed>.18||turning)this.moving=t+.22;
    $('vignette').style.opacity=options.shade&&this.moving>t?'1':'0';
    $('bearing').hidden=!p.alive||t>=this.bearingEnd;
    if(!$('bearing').hidden)$('bearing').style.transform='translate(-50%,-50%) rotate('+(p.yaw+this.angle)+'rad)';
    $('reticle').classList.toggle('large',options.large);
    $('reticle').hidden=!p.alive;
    $('hitmark').style.opacity=t<this.hitEnd?'1':'0';
    $('damage').style.opacity=t<this.hurtEnd?(options.comfort?'.42':'1'):'0';
    sound.update(p,t);
  }
}
