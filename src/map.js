// Coordinates are metres. Both the renderer and the simulation use this height field.
export const LIMIT = 60;
export const HILL_START = LIMIT + 6;
export const LOOP = 36.5;
export const canalX = z => -1.78 + Math.sin(z * .177) * .72 + Math.sin(z * .085 + .4) * .83;
export const inCanal = (x,z) => Math.abs(x-canalX(z)) < 1.13;
export const roadX = z => 2.55 + .55*Math.sin(z*.19) + .32*Math.cos(z*.12);
// Signed distance to the tracks, shared by the dirt surface and the grass.
export function roadEdge(x,z) {
  const width=1.2+.1*Math.sin(z*.71)+.07*Math.sin(z*2.97);
  const loop=Math.abs(Math.max(Math.abs(x),Math.abs(z))-LOOP);
  return Math.min(Math.abs(x-roadX(z))-width,Math.abs(z)-.94,Math.abs(z+17)-.81,loop-1.14);
}
export const road = (x,z) => roadEdge(x,z)<.16;
export const fields = [];
for (const [l,r] of [[-34,-18],[-15,-5],[5.4,17],[20,34],[39,56]]) {
  for (const [t,b] of [[-34,-19],[-15,-2],[2,15],[18.5,34],[-56,-39],[39,56]]) {
    if ((l===-34 && t===-15) || (l===20 && t===2) || (l===5.4 && t===-34)) continue;
    if (l===-15 && t===-56) continue;
    // The eastern shed has its own yard. Leave the canal banks clear in the south.
    const end=l===-15 && t===39 ? -6 : r;
    const top=l===39 && t===18.5 ? 24 : t;
    const bottom=l===39 && t===2 ? 12 : b;
    fields.push({x:(l+end)/2,z:(top+bottom)/2,w:end-l,d:bottom-top});
  }
}
// Limit repeated terrain and visibility checks to nearby rows of paddies.
const rows = Array.from({length:2*LIMIT},(_,i)=>
  fields.filter(f=>Math.abs(i-LIMIT+.5-f.z)<f.d*.5+1.2));
const empty=[];
const nearbyFields = z => rows[Math.floor(z)+LIMIT] || empty;
const fieldEdge = (f,x,z) => Math.max(Math.abs(x-f.x)-f.w*.5,Math.abs(z-f.z)-f.d*.5);
export const inRice = (x,z) => nearbyFields(z).some(f => fieldEdge(f,x,z)<0);
function smooth(a,b,v) {
  const f=Math.max(0,Math.min(1,(v-a)/(b-a)));
  return f*f*(3-2*f);
}
export function ground(x,z) {
  const edge = Math.max(Math.abs(x),Math.abs(z));
  const canal = Math.abs(x-canalX(z));
  let base = .21 + .055*Math.cos(x*1.35+z*.29) + .038*Math.sin(z*.78-x*.21);
  // The western copse rises gradually above the paddies, with a level
  // clearing around the farmhouse and a lower saddle at the crossroads.
  if (x < -38) {
    const rise=smooth(38,57,-x);
    const clearing=smooth(6,17,Math.abs(z+22));
    const ridge=1.25+2.9*Math.sin(.062*z)**2+.33*Math.sin(.29*z+.22*x);
    base+=rise*clearing*ridge;
  }
  if (edge>HILL_START) {
    const ridge = .58 + .23*Math.cos(.08*x + Math.sin(z*.055)*4) + .18*Math.sin(.115*z-.04*x) + .07*Math.sin(.3*x-.25*z);
    return base + smooth(HILL_START,145,edge) * (13 + 35*ridge) + Math.max(0,edge-145)*.12;
  }
  if (canal<2.25) return -.74 + .018*Math.sin(z*2) + (base+.74)*smooth(.74,2.25,canal);
  for (const f of nearbyFields(z)) {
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
  [-33.4,16.4,.52],[-4.2,-30,.44],[32,-16.5,.37],[-16.6,33,.45],
  [-39.8,-53,.56],[-52,-49,.49],[-46.5,-42,.45],[-56,-34,.52],[-41,-31,.42],
  [-54,-23,.61],[-52,-11,.49],[-43,-7,.54],[-56.5,2.4,.47],[-47,6,.59],
  [-40,13,.43],[-52,18,.55],[-45,26,.55],[-56,31,.47],[-40.5,37,.51],
  [-48,44,.54],[-55,51,.4],[-43,55,.54],
  [-28,57.4,.49],[-16.5,46,.48],[4.4,43,.5],[18.5,50,.43],[38,48,.46],
  [48,37.5,.55],[57.5,23,.46],[38.6,11,.47],[49,-1,.47],[57.6,-19,.5],
  [38.1,-27,.46],[45,-37.5,.49],[57.6,-48,.51],[18.7,-47,.5],[4.8,-36.3,.46],
  [-4.6,-54,.41],[-26,-37.8,.52]
].map(([x,z,r])=>({x,z,r}));
const rect = (x,z,w,d,h) => ({x,z,w,d,h,y:ground(x,z)-.1});
export const houses = [
  rect(-26,-9,9.6,6.4,4.35),rect(27,9.3,8,6.2,4.25),rect(11.5,-28,8.6,6.8,4.5),
  rect(-44,-22,8.8,6.6,4.5),rect(-9.5,-45,7.4,6.1,4.4),rect(46,18,9,6.4,4.6)
];
// Exterior homes have no collision proxy. Reserve their full yards for the
// vegetation pass, including the eaves and a clear strip around each wall.
export const villageHouses = [[-27,-66],[32,-66],[68,9],[-67,-22],[-22,66]].map(([x,z],i)=>{
  const width=8+i%3,depth=6.4;
  return {x,z,y:ground(x,z)-.2,width,depth,w:width+3.3,d:depth+3.3,h:i===0||i===3?7.05:4.55};
});
export const bales = [
  [-8.5,16.9,3,1.35,1.45],[13,16.7,2.4,1.3,1.42],[-17,11,1.3,2.6,1.37],
  [4.45,8.5,1.4,3,1.64],[-11,.1,2.7,1.45,1.54],[17.9,2,1.5,3.1,1.65],
  [3,-6.5,2.6,1.3,1.4],[-4.15,-9.4,1.25,2.75,1.66],[-16.45,-9,1.55,2.8,1.48],
  [-13,-17,3,1.3,1.4],[8.6,-17.6,2.9,1.3,1.4],[24,-17.4,2.8,1.4,1.5],
  [18.6,19,1.45,2.9,1.36],[-25,1.1,2.8,1.4,1.34],[31,-.15,2.75,1.35,1.35],
  [-35.2,-46,1.45,3.4,1.51],[-6,-36.4,3.2,1.45,1.43],[12,-36,3,1.3,1.6],
  [31,-36.7,3.2,1.4,1.34],[36.5,-11,1.6,3.6,1.5],[52,-17.3,3.3,1.4,1.37],
  [36.7,25,1.5,3,1.57],[56.8,15,1.46,3.4,1.45],[27,36.8,3.5,1.6,1.57],
  [10,36,3,1.4,1.49],[-9,36.4,3.6,1.46,1.42],[-30,36,3,1.41,1.54],
  [18.5,42.5,1.4,3.4,1.37],[3.6,52,1.5,3.1,1.4],[3.8,-48,1.53,3,1.46],
  [-40,2,1.35,3.1,1.38],[-39.5,-13,1.4,3.1,1.48]
].map(a=>rect(...a));
export const poles = [-53,-33,-13,6,26,52].map(z=>rect(-16.35,z,.35,.35,8));
export const obstacles = [...trees.map(({x,z,r})=>rect(x,z,1.83*r,1.83*r,4)),...houses,...bales,...poles];
