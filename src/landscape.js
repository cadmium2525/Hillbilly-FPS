import * as T from 'three';
import { ground, canalX, roadX, fields, houses, trees } from './map.js';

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

function soil(scene,atlas,low) {
  // Uneven grid spacing keeps the banks smooth without tessellating distant hills.
  const axis = [];
  for(let i=-54;i<-14;i++) axis.push(i*3);
  const n=low ? 156 : 220;
  for(let j=0;j<n;j++) axis.push(-42+j*84/n);
  for(let i=14;i<=54;i++) axis.push(i*3);
  const axisX = axis.slice();
  for(let x=-6.13;x<5;x+=low ? .22 : .16) axisX.push(x);
  axisX.sort((a,b)=>a-b);
  const pos=[],mask=[],idx=[],w=axisX.length;
  for(const z of axis) for(const x of axisX) {
    const i = pos.length/3;
    const y = ground(x,z);
    const bank=Math.abs(x-canalX(z));
    const lane=Math.abs(x-roadX(z));
    const width=1.2+.1*Math.sin(z*.71)+.07*Math.sin(z*2.97);
    const path=Math.min(lane-width,Math.abs(z)-.94,Math.abs(z+17)-.81);
    const edge = Math.max(Math.abs(x),Math.abs(z));
    let occlusion = 1;
    if(edge<41){
      for(const t of trees) {
        const d2 = (t.x-x)**2+(t.z-z)**2;
        if(d2 < 18) occlusion*=1-.7/(1+d2*1.4);
      }
      for(const a of houses) {
        const d=Math.max(Math.abs(a.x-x)-a.w*.5, Math.abs(a.z-z)-a.d*.5);
        occlusion*=T.MathUtils.clamp(.43+d*.45,.3,1);
      }
    }
    if(low && edge<42) {
      for(const t of trees) {
        const d2 = (t.x+2-x)**2+(t.z-1.4-z)**2;
        if (d2 < 25) occlusion *= .63 + .37*d2/25;
      }
    }
    let dirt = Math.max(.5-path*1.65,1.3-(bank-1)*1.9);
    if(y<0) {dirt=1;occlusion*=bank<2.25 ? .52:.4;}
    const rut = 1 - Math.max(0,1-Math.abs(lane-.72)*4.3)*.14;
    pos.push(x,y,z);
    mask.push(T.MathUtils.clamp(dirt,0,1),occlusion*rut,T.MathUtils.smoothstep(edge,38,72));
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
    shader.vertexShader='varying vec2 plot;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      plot=position.xz;
    `);
    shader.fragmentShader='uniform sampler2D atlas; varying vec2 plot;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 st=plot*.30+vec2(.007*sin(plot.y*3.8),.009*sin(plot.x*3.2));
      vec2 uv=mix(vec2(.01),vec2(.99),abs(fract(st*.5)*2.-1.))*vec2(.5,1.);
      vec3 grass=texture2D(atlas,uv+vec2(.5,0.)).rgb;
      vec3 clay=texture2D(atlas,uv).rgb;
      float path=smoothstep(.12,.87,vColor.r+(grass.g-.22)*.9);
      vec3 color=mix(grass*vec3(.84,.84,.93),clay*vec3(.98,.93,.87),path);
      color*=.95+.08*sin(plot.x*1.91+plot.y*.7)+.045*sin(plot.x*.91-plot.y*.46);
      vec3 hillside=vec3(.04,.148,.086)*(.7+.3*sin(plot.x*.41+sin(plot.y*.33)));
      diffuseColor.rgb=mix(color*vColor.g,hillside,vColor.b);
    `);
  };
  const mesh=new T.Mesh(geo,mat);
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
  for(let z=-42;z<=42;z+=.35) {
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
  soil(scene,atlas,low);
  const seconds=water(scene,cloud);
  return {
    update(time,camera){sky.position.copy(camera.position);seconds.value=time;},
    dispose(){atlas.dispose();cloud.dispose();}
  };
}
