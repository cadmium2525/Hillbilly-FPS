import * as T from 'three';
import { ground, obstacles, LIMIT } from './map.js';
import { addLandscape } from './landscape.js';
import { addFarm } from './farm.js';
import { addNature } from './foliage.js';
import { createAvatar, createViewmodel, prepareCharacters } from './characters.js';

const ink=[0x06fce3,0xff620e];
function lights(scene,shadow) {
  const sun = new T.DirectionalLight(0xffefcb,2.28);
  sun.position.set(-35,53,26).multiplyScalar(1.5);
  if(shadow) {
    sun.castShadow=true;
    const span=Math.ceil(Math.SQRT2*LIMIT)+5;
    Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:1,far:210});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(2048,2048);
    sun.shadow.normalBias=.032;
    sun.shadow.bias=-.0004;
  }
  scene.add(sun,new T.HemisphereLight(0xe5f4ff,0xa29575,1.78));
}
function paintTexture() {
  const c=document.createElement('canvas');
  c.width=c.height=128;
  const ctx=c.getContext('2d');
  ctx.fillStyle='white';
  ctx.translate(64,64);
  for(let i=0;i<36;i++) {
    const r=i<22 ? 22 : 38+Math.random()*20;
    ctx.rotate(2.37);
    ctx.beginPath();
    ctx.ellipse(r,0,i<22?10+Math.random()*21:1+Math.random()*4,i<22?5+Math.random()*11:2,0,0,2*Math.PI);
    ctx.fill();
  }
  ctx.beginPath();ctx.arc(0,0,24,0,2*Math.PI);ctx.fill();
  return new T.CanvasTexture(c);
}
// A small soft contact shadow remains visible in light mode, where shadow
// maps are disabled. Tilt it to follow the local slope on a paddy bank.
function contactShadows(scene) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d');
  const grad=ctx.createRadialGradient(32,32,0,32,32,32);
  grad.addColorStop(0,'rgba(6,12,24,.53)');
  grad.addColorStop(1,'rgba(6,12,24,0)');
  ctx.fillStyle=grad;
  ctx.fillRect(0,0,64,64);
  const shadows=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({transparent:true,map:new T.CanvasTexture(canvas),depthWrite:false}),16);
  shadows.frustumCulled=false;
  scene.add(shadows);
  const stamp=new T.Object3D(),normal=new T.Vector3(),up=new T.Vector3(0,1,0);
  return actors=>{
    shadows.count=0;
    for(const a of actors){
      if(!a.alive || a.id===0)continue;
      const {x,y,z}=a;
      normal.set(ground(x-.18,z)-ground(x+.18,z),.36,ground(x,z-.18)-ground(x,z+.18)).normalize();
      stamp.position.set(x,y+.038,z);
      stamp.quaternion.setFromUnitVectors(up,normal);
      stamp.rotateY(a.yaw);
      stamp.scale.set(1.1,1,a.prone?2.5:.92);
      stamp.updateMatrix();
      shadows.setMatrixAt(shadows.count++,stamp.matrix);
    }
    shadows.instanceMatrix.needsUpdate=true;
  };
}
function decalNormal(p) {
  let delta=Math.abs(p.y-ground(p.x,p.z));
  const g=(x,z)=>ground(p.x+x,p.z+z);
  const n=new T.Vector3(g(-.05,0)-g(.05,0),.1,g(0,-.05)-g(0,.05)).normalize();
  for(const o of obstacles) {
    if(Math.abs(p.x-o.x)>o.w/2+.01 || Math.abs(p.z-o.z)>o.d/2+.01 || p.y<o.y || p.y>o.y+o.h+.01) continue;
    const local=[p.x-o.x,p.y-o.y-o.h/2,p.z-o.z];
    [o.w,o.h,o.d].forEach((width,k)=>{
      const dist=Math.abs(Math.abs(local[k])-width/2);
      if (dist<delta) {delta=dist;n.set(0,0,0).setComponent(k,Math.sign(local[k]));}
    });
  }
  return n;
}
function effects(scene,low){
  const dummy=new T.Object3D();
  const count=low?40:100;
  const marks=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({
    map:paintTexture(),alphaTest:.45,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2
  }),count);
  const balls=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial(),384);
  const dots=[];
  let cursor=0;
  for(const mesh of [marks,balls]){
    mesh.frustumCulled=false;
    mesh.count=0;
    mesh.setColorAt(0,new T.Color());
    scene.add(mesh);
  }
  const colors=ink.map(c=>new T.Color(c));
  const face=new T.Vector3(0,0,1);
  function stamp(e) {
    if(e.type==='splat'){
      const n=decalNormal(e);
      dummy.position.set(e.x,e.y,e.z).addScaledVector(n,.013);
      dummy.quaternion.setFromUnitVectors(face,n);
      dummy.rotateZ(Math.random()*6.28);
      dummy.scale.setScalar(.38+Math.random()*.25);
      dummy.updateMatrix();
      marks.setMatrixAt(cursor,dummy.matrix);
      marks.setColorAt(cursor,colors[e.team]);
      marks.count=Math.min(count,marks.count+1);
      cursor=(cursor+1)%count;
      marks.instanceMatrix.needsUpdate=marks.instanceColor.needsUpdate=true;
    }
    for(let i=0;i<(low?6:12);i++) dots.push({
      x:e.x,y:e.y,z:e.z,vx:Math.random()*4-2,vy:Math.random()*4,vz:Math.random()*4-2,
      life:.17+Math.random()*.24,team:e.team
    });
  }
  return {
    reset(){dots.length=cursor=marks.count=0;},
    update(sim,events,dt) {
      for(const e of events) if(e.type==='splat'||(e.type==='hit' && e.target!==0)) stamp(e);
      balls.count=0;
      function add(p,size){
        if(balls.count>=384)return;
        dummy.position.set(p.x,p.y,p.z);
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        balls.setMatrixAt(balls.count,dummy.matrix);
        balls.setColorAt(balls.count++,colors[p.team]);
      }
      for(const b of sim.balls) if(b.source!==0 || b.life<1.96) add(b,.075);
      for(let i=dots.length-1;i>=0;i--) {
        const d=dots[i];
        d.life-=dt;
        if(d.life<=0){dots.splice(i,1);continue;}
        d.x+=d.vx*dt;d.y+=d.vy*dt;d.z+=d.vz*dt;d.vy-=12*dt;
        add(d,d.life*.15);
      }
      balls.instanceColor.needsUpdate=balls.instanceMatrix.needsUpdate=true;
    }
  };
}

export class Field {
  constructor(canvas){
    this.canvas=canvas;
    this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
    this.renderer.autoClear=false;
    this.renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.renderer.info.autoReset=false;
    this.camera=new T.PerspectiveCamera(64,1,.045,370);
    this.handsCamera=new T.PerspectiveCamera(55,1,.01,5);
  }
  async prepare(low) {
    if(this.scene && low===this.low)return;
    if(this.scene)this.dispose();
    this.low=low;
    this.renderer.shadowMap.enabled=!low;
    this.scene=new T.Scene();
    this.handsScene=new T.Scene();
    this.scene.fog=new T.FogExp2(0xbadbe9,.0089);
    this.avatars=[];
    this.resize();
    lights(this.scene,!low);
    lights(this.handsScene,false);
    [this.land]=await Promise.all([addLandscape(this.scene,low),prepareCharacters()]);
    addFarm(this.scene,low);
    this.nature=addNature(this.scene,low,this.land.treeShadow);
    this.contacts=contactShadows(this.scene);
    this.fx=effects(this.scene,low);
    this.hands=createViewmodel();
    this.handsScene.add(this.hands.root);
    const shape=new T.BufferGeometry();
    shape.setAttribute('position',new T.Float32BufferAttribute([
      -.16,.08,0, 0,-.025,0, .16,.08,0, -.16,-.015,0, 0,-.12,0, .16,-.015,0
    ],3));
    shape.setIndex([0,3,4,0,4,1,1,4,5,1,5,2]);
    this.tags=new T.InstancedMesh(shape,new T.MeshBasicMaterial({color:ink[0],side:T.DoubleSide}),4);
    this.tags.frustumCulled=false;
    this.scene.add(this.tags);
    this.tag=new T.Object3D();
  }
  resize() {
    const w=innerWidth,h=innerHeight;
    const limit=Math.sqrt((this.low ? 830000:2350000)/(w*h));
    this.renderer.setPixelRatio(Math.min(limit,devicePixelRatio,this.low?1.35:1.8));
    this.renderer.setSize(w,h,false);
    for(const c of [this.camera,this.handsCamera]) {
      c.aspect=w/h;c.updateProjectionMatrix();
    }
  }
  reset() {
    for(const a of this.avatars) if(a)a.root.visible=false;
    this.fx.reset();
    this.eyeHeight=null;
  }
  render(sim,options,dt,events) {
    const a=sim.player,c=this.camera,r=this.renderer;
    const y=a.y+(a.prone?.35:1.56);
    if(this.eyeHeight===null || events.some(e=>e.type==='spawn'&&e.source===0)) this.eyeHeight=y;
    this.eyeHeight=T.MathUtils.damp(this.eyeHeight,y,options.comfort?12:22,dt);
    const bob=options.comfort ? 0 : .015*Math.sin(sim.time*12)*Math.min(a.speed/4,1);
    c.position.set(a.x,Math.max(a.y+.28,this.eyeHeight+bob),a.z);
    c.rotation.set(a.pitch,a.yaw,0,'YXZ');
    if(c.fov!==options.fov){c.fov=options.fov;c.updateProjectionMatrix();}
    this.land.update(sim.time,c);
    this.nature(sim.time,c);
    this.contacts(sim.actors);
    this.tags.count=0;
    for(const actor of sim.actors) {
      if(actor.id===0) continue;
      let model=this.avatars[actor.id];
      if(!model){
        model=this.avatars[actor.id]=createAvatar(actor.id);
        this.scene.add(model.root);
      }
      model.update(actor,sim.time,dt);
      if(actor.alive && actor.team===0) {
        const m=this.tag;
        m.position.set(actor.x,actor.y+(actor.prone?.78:2.01),actor.z);
        m.quaternion.copy(c.quaternion);
        m.scale.setScalar(Math.max(.8,c.position.distanceTo(m.position)*.06));
        m.updateMatrix();
        this.tags.setMatrixAt(this.tags.count++,m.matrix);
      }
    }
    this.tags.instanceMatrix.needsUpdate=true;
    this.fx.update(sim,events,dt);
    this.hands.update(a,sim.time,dt,options.comfort,c.aspect);
    r.info.reset();
    r.clear();
    r.render(this.scene,c);
    r.clearDepth();
    r.render(this.handsScene,this.handsCamera);
  }
  dispose(){
    for(const model of this.avatars) model?.dispose();
    this.land?.dispose();
    this.hands?.dispose();
    const freed=new Set();
    const free=o=>{if(o&&!freed.has(o)){o.dispose();freed.add(o);}};
    for (const scene of [this.scene,this.handsScene]) scene?.traverse(obj=>{
      if(obj.isInstancedMesh)free(obj);
      if(obj.isLight) obj.dispose?.();
      free(obj.geometry);
      for(const m of [obj.material].flat()) if(m){free(m.map);free(m);}
    });
    this.scene=null;
  }
}
