const byId=id=>document.getElementById(id);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
const actions={KeyC:'prone',KeyF:'disguise',KeyR:'reload'};
const motionKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space']);
export class Controls {
  constructor(canvas,options,pause) {
    this.canvas=canvas;
    this.options=options;
    this.keys=new Set();
    this.fingers=new Map();
    this.stick=byId('stick');
    this.touch=matchMedia('(pointer: coarse)').matches;
    this.reset();
    this.enabled=false;
    this.lastLock=false;
    document.addEventListener('pointerlockchange',()=>{
      const locked=document.pointerLockElement===canvas;
      const lost=this.lastLock&&!locked;
      this.lastLock=locked;
      if(this.enabled&&lost)pause();
    });
    window.addEventListener('keydown',e=>{
      if(!this.enabled || e.altKey || e.ctrlKey || e.metaKey)return;
      if(e.code==='Escape'||e.code==='KeyP'){
        // Do not let the same Escape key close the dialog this event opens.
        e.preventDefault();
        if(!e.repeat)pause();
        return;
      }
      if(actions[e.code] || motionKeys.has(e.code)) {
        e.preventDefault();
        if(!e.repeat&&actions[e.code])this.next[actions[e.code]]=true;
        this.keys.add(e.code);
      }
    });
    window.addEventListener('keyup',e=>this.keys.delete(e.code));
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    document.addEventListener('mousemove',e=>{
      if(this.enabled && document.pointerLockElement===canvas) this.look(e.movementX,e.movementY,false);
    });
    for(const surface of [canvas,this.stick,...document.querySelectorAll('#touch button')]) {
      // These controls use pointer events. Suppress Safari's native tap
      // gestures here without cancelling clicks on menus or the pause button.
      surface.addEventListener('touchend',e=>{
        if(e.cancelable)e.preventDefault();
      },{passive:false});
      surface.addEventListener('pointerdown',e=>{
        if(!this.enabled || e.button!==0)return;
        e.preventDefault();
        if(e.pointerType!=='mouse')this.setTouch(true);
        const id=surface.id;
        const p={id,x:e.clientX,y:e.clientY,touch:e.pointerType!=='mouse'};
        if(id==='stick'){
          const box=this.stick.getBoundingClientRect();
          p.x=box.left+box.width/2;p.y=box.top+box.height/2;p.r=box.width*.36;
          this.moveStick(p,e);
        } else if(id==='world' && !p.touch) {
          this.tapped=true;
          this.lock();
        } else if(id==='fire') this.tapped=true;
        else if(id!=='world') this.next[id]=true;
        this.fingers.set(e.pointerId,p);
        if(!document.pointerLockElement)surface.setPointerCapture(e.pointerId);
      });
    }
    window.addEventListener('pointermove',e=>{
      if(!this.enabled || document.pointerLockElement)return;
      const p=this.fingers.get(e.pointerId);
      if(!p)return;
      if(p.id==='stick')this.moveStick(p,e);
      if(p.id==='world'||p.id==='fire'){
        this.look(e.clientX-p.x,e.clientY-p.y,p.touch);
        p.x=e.clientX;p.y=e.clientY;
      }
    });
    const release=e=>{
      if(this.fingers.get(e.pointerId)?.id==='stick')this.center();
      this.fingers.delete(e.pointerId);
    };
    window.addEventListener('pointerup',release);
    window.addEventListener('pointercancel',release);
    // Chrome sends mouse events only on some pointer lock implementations.
    document.addEventListener('mousedown',e=>{
      if(this.enabled && document.pointerLockElement===canvas && !e.button) this.mouseDown=this.tapped=true;
    });
    document.addEventListener('mouseup',e=>{if(!e.button)this.mouseDown=false;});
  }
  setTouch(v){
    this.touch=v;
    byId('hud').classList.toggle('touch',v);
  }
  lock(){
    if(!this.touch&&!document.pointerLockElement && this.canvas.requestPointerLock) {
      try{this.canvas.requestPointerLock()?.catch(()=>{});}catch{}
    }
  }
  look(x,y,touch) {
    const factor=(touch?2.55/Math.min(innerWidth,innerHeight):.00245)*this.options.sensitivity*.01;
    this.dx-=x*factor;
    this.dy-=y*factor*(this.options.comfort?.79:1);
  }
  center(){
    this.forward=this.right=0;
    this.stick.firstElementChild.style.transform='';
  }
  moveStick(p,e) {
    const x=(e.clientX-p.x)/p.r,z=(p.y-e.clientY)/p.r;
    const size=Math.max(1,Math.hypot(x,z));
    this.right=x/size;this.forward=z/size;
    this.stick.firstElementChild.style.transform='translate('+this.right*p.r+'px,'+(-this.forward*p.r)+'px)';
  }
  reset(){
    this.fingers.clear();
    this.keys.clear();
    this.next={};
    this.mouseDown=this.tapped=false;
    this.dx=this.dy=0;
    this.center();
  }
  read(dt,player){
    const keys=this.keys;
    const held=(a,b)=>Number(keys.has(a)||keys.has(b));
    const cap=this.options.comfort ? 2.75*dt : Math.PI;
    const yaw=player.yaw+clamp(this.dx,-cap,cap);
    const pitch=clamp(player.pitch+clamp(this.dy,-cap,cap),-1.38,1.38);
    this.turning=Math.abs(yaw-player.yaw)+Math.abs(pitch-player.pitch)>.006;
    const input={...this.next,yaw,pitch,
      forward:this.forward+held('KeyW','ArrowUp')-held('KeyS','ArrowDown'),
      right:this.right+held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'),
      fire:this.tapped||this.mouseDown||keys.has('Space')||[...this.fingers.values()].some(p=>p.id==='fire'||(!p.touch&&p.id==='world'))
    };
    this.next={};this.dx=this.dy=0;this.tapped=false;
    return input;
  }
}
