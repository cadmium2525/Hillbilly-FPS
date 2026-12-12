import { LIMIT, LOOP, fields, trees, houses, bales, canalX, roadX } from './map.js';

// A north-up snapshot, drawn only on pause. Map units are world metres.
export function drawFieldMap(canvas, player) {
  const ctx=canvas.getContext('2d');
  const size=2*LIMIT, pad=6, scale=canvas.width/(size+pad*2);
  ctx.save();
  ctx.translate(canvas.width/2,canvas.height/2);
  ctx.scale(scale,scale);
  ctx.lineJoin='round';
  ctx.fillStyle='#183c36';
  ctx.fillRect(-LIMIT-pad,-LIMIT-pad,size+2*pad,size+2*pad);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-LIMIT,-LIMIT,size,size);
  ctx.clip();
  const slope=ctx.createLinearGradient(-LIMIT,0,-LOOP,0);
  slope.addColorStop(0,'#36684e');
  slope.addColorStop(1,'#84a564');
  ctx.fillStyle=slope;
  ctx.fillRect(-LIMIT,-LIMIT,size,size);
  for(const f of fields) {
    const x=f.x-f.w/2,z=f.z-f.d/2;
    ctx.fillStyle='#bed272';
    ctx.fillRect(x,z,f.w,f.d);
    ctx.fillStyle='#9cba5e';
    for(let u=1;u<f.w;u+=1.65)ctx.fillRect(x+u,z+.45,.55,f.d-.9);
  }
  function strip(curve,width,color) {
    ctx.beginPath();
    for(let z=-LIMIT;z<=LIMIT;z++)ctx.lineTo(curve(z),z);
    ctx.lineWidth=width;
    ctx.strokeStyle=color;
    ctx.stroke();
  }
  const dirt='#efce97';
  ctx.fillStyle=dirt;
  ctx.fillRect(-LIMIT,-1,size,2);
  ctx.fillRect(-LIMIT,-17.8,size,1.6);
  ctx.lineWidth=2.3;
  ctx.strokeStyle=dirt;
  ctx.strokeRect(-LOOP,-LOOP,LOOP*2,LOOP*2);
  strip(roadX,2.4,dirt);
  strip(canalX,3.5,'#275d63');
  strip(canalX,2.4,'#68d4ea');
  for(const h of houses) {
    ctx.fillStyle='#253b43';
    ctx.fillRect(h.x-h.w/2-.5,h.z-h.d/2-.5,h.w+1,h.d+1);
    ctx.fillStyle='#b56642';
    ctx.fillRect(h.x-h.w/2,h.z-h.d/2,h.w,h.d);
    ctx.fillStyle='#ffb87f';
    ctx.fillRect(h.x-h.w/2,h.z-h.d/2,h.w,h.d/2);
  }
  for(const b of bales) {
    ctx.fillStyle='#755129';
    ctx.fillRect(b.x-b.w/2-.25,b.z-b.d/2-.25,b.w+.5,b.d+.5);
    ctx.fillStyle='#ffd563';
    ctx.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);
  }
  for(const t of trees) {
    for(const [offset,color] of [[.55,'#183f38'],[-.15,'#34734a'],[-.75,'#5d9952']]) {
      ctx.beginPath();
      ctx.arc(t.x+offset,t.z+offset,t.r*(4+offset),0,Math.PI*2);
      ctx.fillStyle=color;
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.strokeStyle='#d1ebc6';
  ctx.lineWidth=.45;
  ctx.strokeRect(-LIMIT,-LIMIT,size,size);
  ctx.translate(player.x,player.z);
  ctx.rotate(-player.yaw);
  ctx.beginPath();
  ctx.moveTo(0,-5.2);ctx.lineTo(3.9,3.8);ctx.lineTo(0,2);ctx.lineTo(-3.9,3.8);ctx.closePath();
  ctx.strokeStyle='#092532';ctx.lineWidth=2.8;ctx.stroke();
  ctx.strokeStyle='white';ctx.lineWidth=1.1;ctx.stroke();
  ctx.fillStyle='#04f4dc';ctx.fill();
  ctx.restore();
}
