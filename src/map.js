// Coordinates are metres. Both the renderer and the simulation use this height field.
export const LIMIT = 36;
export const canalX = z => -1.78 + Math.sin(z * .177) * .72 + Math.sin(z * .085 + .4) * .83;
export const inCanal = (x,z) => Math.abs(x-canalX(z)) < 1.13;
export const roadX = z => 2.55 + .55*Math.sin(z*.19) + .32*Math.cos(z*.12);
export const road = (x,z) => Math.abs(x-roadX(z)) < 1.35 || Math.abs(z) < 1.1 || Math.abs(z+17.1)<.95;
export const fields = [];
for (const [l,r] of [[-34,-18],[-15,-5],[5.4,17],[20,34]]) {
  for (const [t,b] of [[-34,-19],[-15,-2],[2,15],[18.5,34]]) {
    if ((l===-34 && t===-15) || (l===20 && t===2) || (l===5.4 && t===-34)) continue;
    fields.push({x:(l+r)/2,z:(t+b)/2,w:r-l,d:b-t});
  }
}
const fieldEdge = (f,x,z) => Math.max(Math.abs(x-f.x)-f.w*.5,Math.abs(z-f.z)-f.d*.5);
export const inRice = (x,z) => fields.some(f => fieldEdge(f,x,z)<0);
function smooth(a,b,v) {
  const f=Math.max(0,Math.min(1,(v-a)/(b-a)));
  return f*f*(3-2*f);
}
export function ground(x,z) {
  const edge = Math.max(Math.abs(x),Math.abs(z));
  const canal = Math.abs(x-canalX(z));
  const base = .21 + .055*Math.cos(x*1.35+z*.29) + .038*Math.sin(z*.78-x*.21);
  if (edge>42) {
    const ridge = .58 + .23*Math.cos(.08*x + Math.sin(z*.055)*4) + .18*Math.sin(.115*z-.04*x) + .07*Math.sin(.3*x-.25*z);
    return base + smooth(42,140,edge) * (13 + 35*ridge) + Math.max(0,edge-140)*.12;
  }
  if (canal<2.25) return -.74 + .018*Math.sin(z*2) + (base+.74)*smooth(.74,2.25,canal);
  for (const f of fields) {
    const d = fieldEdge(f,x,z);
    if(d<.62) return -.09+(base+.09)*smooth(-.06,.62,d);
  }
  return base;
}
export const trees = [
  [-4.3,18,.41],[6,16.7,.48],[-16.4,22,.51],[18.8,26,.52],[-21,16.9,.46],
  [-16.2,2,.54],[-4.8,-.6,.44],[10,1.3,.55],[18.7,-7,.38],[27,-1.1,.52],
  [-16.7,-19,.5],[-5.7,-16.1,.53],[5,-15.8,.44],[18.6,-26,.5],[-26,-16.4,.54],
  [-33,-3.5,.43],[34,16.2,.6],[22.5,3,.4],[-5,35.2,.5],[4.45,33.2,.49],
  [-33.4,16.4,.52],[-4.2,-30,.44],[32,-16.5,.37],[-16.6,33,.45]
].map(([x,z,r])=>({x,z,r}));
const rect = (x,z,w,d,h) => ({x,z,w,d,h,y:ground(x,z)-.1});
export const houses = [rect(-26,-9,9.6,6.4,4.35),rect(27,9.3,8,6.2,4.25),rect(11.5,-28,8.6,6.8,4.5)];
// Exterior homes have no collision proxy. Reserve their full yards for the
// vegetation pass, including the eaves and a clear strip around each wall.
export const villageHouses = [[-11,-42],[24,-43],[43,18],[-43,-21],[-19,42]].map(([x,z],i)=>{
  const width=8+i%3,depth=6.4;
  return {x,z,y:ground(x,z)-.2,width,depth,w:width+3.3,d:depth+3.3,h:i===0||i===3?7.05:4.55};
});
export const bales = [
  [-8.5,16.9,3,1.35,1.45],[13,16.7,2.4,1.3,1.42],[-17,11,1.3,2.6,1.37],
  [4.45,8.5,1.4,3,1.64],[-11,.1,2.7,1.45,1.54],[17.9,2,1.5,3.1,1.65],
  [3,-6.5,2.6,1.3,1.4],[-4.15,-9.4,1.25,2.75,1.66],[-16.45,-9,1.55,2.8,1.48],
  [-13,-17,3,1.3,1.4],[8.6,-17.6,2.9,1.3,1.4],[24,-17.4,2.8,1.4,1.5],
  [18.6,19,1.45,2.9,1.36],[-25,1.1,2.8,1.4,1.34],[31,-.15,2.75,1.35,1.35]
].map(a=>rect(...a));
export const poles = [-33,-13,6,26].map(z=>rect(-16.35,z,.35,.35,8));
export const obstacles = [...trees.map(({x,z,r})=>rect(x,z,1.83*r,1.83*r,4)),...houses,...bales,...poles];
