import * as T from 'three';
import { ground, canalX, roadX, roadEdge, fields, houses, villageHouses, trees, LIMIT, HILL_START } from './map.js';

// Project a mirrored hemisphere photograph above the landscape and into the water.
const sampleSky = `
  uniform sampler2D cloud;
  vec3 skyColor(vec3 dir) {
    float u = atan(dir.x, -dir.z) / 3.14159265 + .32;
    float v = asin(clamp(dir.y,0.,1.)) * .84;
    vec3 rgb = texture2D(cloud,vec2(u,v)).rgb;
    return mix(rgb,vec3(.004,.073,.282),smoothstep(.83,1.28,v));
  }
`;
const worldDirection = `
  varying vec3 look;
  void main() {
    vec4 p=modelMatrix*vec4(position,1.);
    look=p.xyz-cameraPosition;
    gl_Position=projectionMatrix*viewMatrix*p;
  }`;
function dome(scene,cloud) {
  const material = new T.ShaderMaterial({
    uniforms: {cloud:{value:cloud}}, side:T.BackSide,depthWrite:false,
    vertexShader:worldDirection,
    fragmentShader:sampleSky + `
      varying vec3 look;
      void main() {
        gl_FragColor = vec4(skyColor(normalize(look)),1.);
        #include <colorspace_fragment>
      }`
  });
  const sky=new T.Mesh(new T.SphereGeometry(312,36,20),material);
  sky.renderOrder=-100;
  sky.frustumCulled=false;
  scene.add(sky);
  return sky;
}

// A baked ground-light mask for mobile, where live shadow maps are off.
// The forest edge contributes to this same texture as it places each trunk.
const lightSpan=2*(LIMIT+20);
function groundLight(low){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,512,512);
  ctx.setTransform(512/lightSpan,0,0,512/lightSpan,256,256);
  const texture=new T.CanvasTexture(canvas);
  texture.flipY=false;
  const brush=ctx.createRadialGradient(0,0,0,0,0,1);
  brush.addColorStop(0,'black');
  brush.addColorStop(.55,'rgba(0,0,0,.74)');
  brush.addColorStop(1,'transparent');
  function shade(x,z,r,opacity){
    ctx.save();
    ctx.translate(x,z);
    ctx.scale(r,r);
    ctx.fillStyle=brush;
    ctx.globalAlpha=opacity;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  function tree(x,z,r,h){
    shade(x,z,.47+r*.45,.57);
    if(low) {
      // The shadow follows the direction of the sun, broken up at the crown.
      const sx=x+h*.41,sz=z-h*.31;
      shade(sx,sz,r*1.44,.39);
      for(let i=0;i<11;i++){
        const a=x+i*2.4;
        shade(sx+r*Math.cos(a)*.78,sz+r*Math.sin(a)*.78,r*(.47+.18*Math.cos(z+a*3)),.28);
      }
    } else shade(x,z,r*1.36,.14);
  }
  for(const a of trees)tree(a.x,a.z,a.r*7,4.6+a.r*7);
  return {texture,tree};
}

// Spend vertices on the lips of the paddies and the curved canal. Flat field
// interiors can be sampled more sparsely even as the playable area grows.
function terrainAxis(low,coord,size) {
  const samples=new Set();
  for(let i=0;i<=HILL_START;i+=low?1:.75) {samples.add(i);samples.add(-i);}
  for(let i=HILL_START+3;i<=162;i+=3) {samples.add(i);samples.add(-i);}
  for(const f of fields)for(const sign of [-1,1]) {
    const bank=f[coord]+sign*f[size]*.5;
    samples.add(bank);
    samples.add(bank+sign*.6);
  }
  if(coord==='x')for(let i=-24;i<=8;i++)samples.add(i*.25);
  return [...samples].sort((a,b)=>a-b);
}

function soil(scene,atlas,low,light) {
  const axis=terrainAxis(low,'z','d'), axisX=terrainAxis(low,'x','w');
  const pos=[],mask=[],idx=[],w=axisX.length;
  const buildings=[...houses,...villageHouses.map(a=>({...a,w:a.width+.68,d:a.depth+.68}))];
  for(const z of axis) for(const x of axisX) {
    const i = pos.length/3;
    const y = ground(x,z);
    const bank=Math.abs(x-canalX(z));
    const lane=Math.abs(x-roadX(z));
    const path=roadEdge(x,z);
    const edge = Math.max(Math.abs(x),Math.abs(z));
    let occlusion=1, yard=0;
    if(edge<HILL_START+12)for(const a of buildings) {
      const dx=x-a.x,dz=z-a.z;
      const d=Math.max(Math.abs(dx)-a.w*.5,Math.abs(dz)-a.d*.5);
      occlusion*=.35+.65*T.MathUtils.smoothstep(d,-.45,1.7);
      if(low){
        const shadow=Math.max(Math.abs(dx-a.h*.23)-a.w*.5-a.h*.21,Math.abs(dz+a.h*.17)-a.d*.5-a.h*.16);
        occlusion*=.55+.45*T.MathUtils.smoothstep(shadow,-.15,1.1);
      }
      yard=Math.max(yard,.79-.53*d);
    }
    // Farm tracks disappear into grass before the wooded slopes begin.
    const worn = 1-T.MathUtils.smoothstep(edge+Math.sin(x*.8+z*.74),HILL_START+2,HILL_START+13);
    let dirt = Math.max(Math.min(1,.5-path*1.65)*worn,Math.min(1,1.3-(bank-1)*1.9)*worn,yard);
    if(y<0) {dirt=1;occlusion*=bank<2.25 ? .52:.4;}
    const rut = 1 - Math.max(0,1-Math.abs(lane-.72)*4.3)*.14;
    pos.push(x,y,z);
    mask.push(T.MathUtils.clamp(dirt,0,1),occlusion*rut,T.MathUtils.smoothstep(edge,LIMIT+2,LIMIT+36));
    if(i>=w && i%w) idx.push(i-w-1,i-1,i,i-w-1,i,i-w);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(mask,3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new T.MeshLambertMaterial({vertexColors:true});
  mat.onBeforeCompile = shader => {
    shader.uniforms.atlas={value:atlas};
    shader.uniforms.floorLight={value:light};
    shader.vertexShader='varying vec2 plot;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      plot=position.xz;
    `);
    shader.fragmentShader='uniform sampler2D atlas, floorLight; varying vec2 plot;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 st=plot*.30+vec2(.007*sin(plot.y*3.8),.009*sin(plot.x*3.2));
      vec2 uv=mix(vec2(.01),vec2(.99),abs(fract(st*.5)*2.-1.))*vec2(.5,1.);
      vec3 grass=texture2D(atlas,uv+vec2(.5,0.)).rgb;
      vec3 clay=texture2D(atlas,uv).rgb;
      float path=smoothstep(.12,.87,vColor.r+(grass.g-.22)*.9);
      vec3 color=mix(grass*vec3(.84,.84,.93),clay*vec3(.98,.93,.87),path);
      color*=.95+.08*sin(plot.x*1.91+plot.y*.7)+.045*sin(plot.x*.91-plot.y*.46);
      vec3 hillside=vec3(.034,.12,.064)*(.7+.3*sin(plot.x*.41+sin(plot.y*.33)));
      vec2 shadowUV=plot/${lightSpan.toFixed(1)}+.5;
      float sun=texture2D(floorLight,shadowUV+.002*(grass.rg-.3)).r;
      sun=mix(sun,1.,smoothstep(.46,.5,max(abs(shadowUV.x-.5),abs(shadowUV.y-.5))));
      diffuseColor.rgb=mix(color*vColor.g,hillside,vColor.b)*mix(vec3(.09,.16,.27),vec3(1.),sun);
    `);
  };
  const mesh=new T.Mesh(geo,mat);
  mesh.userData.paintSurface='soil';
  mesh.receiveShadow=true;
  scene.add(mesh);
}

function water(scene,cloud) {
  const coords=[], triangles=[];
  function strip(x,z,w,y) {
    const n=coords.length/3;
    coords.push(x-w/2,y,z, x+w/2,y,z);
    return n;
  }
  function stitch(i){ triangles.push(i-2,i,i-1,i-1,i,i+1); }
  for(let z=-HILL_START;z<=HILL_START;z+=.35) {
    const n = strip(canalX(z),z,2.78,-.56);
    if(n) stitch(n);
  }
  for(const f of fields){
    strip(f.x,f.z-f.d/2-.23,f.w+.46,0);
    stitch(strip(f.x,f.z+f.d/2+.23,f.w+.46,0));
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geo.setIndex(triangles);
  const seconds={value:0};
  const mat=new T.ShaderMaterial({
    uniforms:{cloud:{value:cloud},seconds},transparent:true,depthWrite:false,
    vertexShader:worldDirection,
    fragmentShader:sampleSky+`
      varying vec3 look;
      uniform float seconds;
      // A sloping wave and two finer ripples moving across it. Attenuate
      // the fine ripples where each fragment covers a long stretch of water.
      vec2 ripples(vec2 p,float t){
        vec2 k=vec2(9.1,18.6);
        vec2 dir=vec2(.89,-.46);
        vec2 st=vec2(dot(p,dir),dot(p,dir.yx*vec2(-1.,1.)));
        st+=.12*sin(p.yx*5.+t*.4)+.033*sin(p*17.-t*.6);
        vec2 a=sin(st*k - t*vec2(.82,1.9) + .38*cos(st.yx*13.7));
        float detail=1.-smoothstep(3.,19.,length(look));
        vec2 f=st*2.13+.024*a.yx;
        a+=.52*sin(f.yx*k + t*vec2(-1.46,2.2));
        a+=detail*(.31*cos(p*vec2(64.,91.)+st.yx*73.+a*2.-t*3.)
                   +.18*sin(p.yx*vec2(190.,152.)+st*114.+t*3.9));
        return a*mix(.017,.042,detail);
      }
      void main(){
        vec3 dir=normalize(look);
        vec3 p=cameraPosition+look;
        float t=seconds*(p.y<-.2?1.:.38);
        vec2 ripple=ripples(p.xz,t);
        vec3 N=normalize(vec3(ripple.x,1.,ripple.y));
        vec3 ray=reflect(dir,N);
        float fresnel=pow(1.-max(0.,dot(-dir,N)),3.);
        float banks=abs(ray.x)*.21+.045*sin(ray.x*34.+ray.z*16.);
        vec3 reflected=mix(vec3(.036,.134,.089),skyColor(ray),smoothstep(banks-.07,banks+.17,ray.y));
        float glint=pow(max(0.,dot(ray,normalize(vec3(-.46,.79,.36)))),220.);
        vec3 color=mix(vec3(.018,.171,.157),reflected,.28+.64*fresnel);
        gl_FragColor=vec4(color+glint*1.4,.47+.5*fresnel+.42*glint);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,mat);
  scene.add(mesh);
  return seconds;
}
export async function addLandscape(scene,low) {
  const loader=new T.TextureLoader();
  const textures=['./output/imagegen/ground.webp','./output/imagegen/sky.webp'];
  const [atlas,cloud]=await Promise.all(textures.map(path=>loader.loadAsync(path)));
  atlas.colorSpace=cloud.colorSpace=T.SRGBColorSpace;
  atlas.anisotropy=low ? 2 : 6;
  cloud.wrapS=T.MirroredRepeatWrapping;
  const sky=dome(scene,cloud);
  const light=groundLight(low);
  soil(scene,atlas,low,light.texture);
  const seconds=water(scene,cloud);
  return {
    update(time,camera){sky.position.copy(camera.position);seconds.value=time;},
    treeShadow:light.tree,
    dispose(){atlas.dispose();cloud.dispose();light.texture.dispose();}
  };
}
