import * as T from 'three';

// All shapes for a person share one indexed mesh. Build in the rig's rest pose
// once per costume and let the GPU animate it. Local axes are +Y up, -Z forward.
const PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos;
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const up = v(0, 1), down = v(0, -1);
const alongZ = new T.Quaternion().setFromAxisAngle(v(1), PI / 2);
const color = value => new T.Color(value);
const night = 0x172132, rubber = 0x111925, slate = 0x344353;
const snow = 0xf8f4dc, alloy = 0xb4c1c3, amber = 0xffae24;
const teams = [0x00d8c1, 0xff541a], trim = [0x00797b, 0xae291d];
const chambray = 1, denim = 2, knit = 3, weave = 4, portrait = 5;
const textile = {value:null}, faces = {value:null};
let ready;
export async function prepareCharacters() {
  if (typeof document === 'undefined') return;
  const loader = new T.TextureLoader();
  ready ??= Promise.all(['./assets/people/textile.webp','./assets/people/faces.webp']
    .map(async (url,i) => {
      const tex = await loader.loadAsync(url);
      tex.anisotropy = 4;
      if (i) tex.colorSpace = T.SRGBColorSpace;
      (i ? faces : textile).value = tex;
    }));
  try { await ready; }
  catch(error) { ready=null; throw error; }
}

// One tile for denim weave, wear, splashes and dye mottling. The tile is
// deterministic so the stains do not swim when the character turns.
let swatch;
function fabricAtlas() {
  if (swatch) return swatch;
  const n = 256, bytes = new Uint8Array(n*n*4);
  let seed = 221;
  const rand = () => (seed = Math.imul(1664525,seed) + 1013904223 >>> 0)/4294967296;
  const cell = (x,y) => (((y&255)*n + (x&255))*4);
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const i=cell(x,y), u=x*TAU/n, w=y*TAU/n;
    const f = sin(u*4+sin(w*5))*.47+sin(w*9+sin(u*7)*3)*.26+sin(23*u+4*sin(w*12))*.14;
    bytes[i] = 70+rand()*127;
    bytes[i+1] = 122+(((x+y)&3)-1.5)*39 + (rand()-.5)*84;
    bytes[i+2] = 255;
    bytes[i+3] = 116+f*73+rand()*24;
  }
  function drop(x,y,r,h,t) {
    for(let j=Math.floor(-r*h); j<=r*h; j++) for(let k=Math.floor(-r); k<=r; k++) {
      const i=cell(x+k,y+j);
      const d=(k*k+j*j/(h*h))/(r*r);
      if (d<1.) bytes[i+2]=Math.min(bytes[i+2], (t+d*.45)*255);
    }
  }
  for(let i=0;i<65;i++) {
    const x=rand()*n,y=rand()*n,r=15+rand()*28,t=.015+rand()*.67;
    drop(x,y,r,1,t);
    for(let j=0;j<17;j++) {
      const a=rand()*TAU, len=(.67+rand()*.85)*r;
      drop(x+len*cos(a),y+len*sin(a),1+rand()*r*.29,1+rand()*.9,t+.09*rand());
    }
    drop(x,y-r*.66,1+rand()*3,4+rand()*6,t+.15);
  }
  for(let i=0;i<85;i++) {
    const x=n*rand(),y=n*rand(),a=TAU*rand(),l=2+rand()*22;
    for(let j=0;j<l;j++) bytes[cell(x+cos(a)*j,y+sin(a)*j)]=rand()>.55 ? 255 : 14;
  }
  swatch=new T.DataTexture(bytes,n,n);
  swatch.wrapS=swatch.wrapT=T.RepeatWrapping;
  swatch.magFilter=T.LinearFilter;
  swatch.minFilter=T.LinearMipmapLinearFilter;
  swatch.generateMipmaps=true;
  swatch.needsUpdate=true;
  return swatch;
}

class Tailor {
  pos = []; paint = []; finish = []; indices = []; joints = []; weights = [];
  panel = []; seams = [];
  origin = v(); joint = 0;
  constructor(distant = false) { this.distant = distant; }
  at(joint, offset) {
    this.joint = joint;
    this.origin = offset;
  }
  point(p, c, shade, finish, tile=0, u=0, t=0, blend) {
    this.pos.push(p.x + this.origin.x, p.y + this.origin.y, p.z + this.origin.z);
    this.paint.push(c.r * shade, c.g * shade, c.b * shade);
    this.finish.push(finish);
    if (tile && tile!==portrait) {
      const i = tile-1;
      u = .009 + (i%2)*.5 + .482*u;
      t = .009 + (i<2 ? .5 : 0) + .482*t;
    }
    this.panel.push(u,t,tile);
    this.joints.push(this.joint, blend?.[0] ?? 0, 0, 0);
    const weight=blend?.[1] ?? 0;
    this.weights.push(1-weight,weight,0,0);
  }
  // Wrap a surface around its axis, duplicating only the UV seam. Average the
  // two normals later so the lighting stays continuous across the join.
  rings(n,count,emit,cap=true) {
    const first = this.pos.length/3, stride = n+1;
    for (let j=0;j<count;j++) {
      const start=first+j*stride;
      for(let i=0;i<=n;i++) {
        emit(i/n,j);
        if(!j || !i) continue;
        const a=start+i-stride-1,b=a+stride;
        this.indices.push(a,b,a+1,a+1,b,b+1);
      }
      this.seams.push(start,start+n);
    }
    const end=first+(count-1)*stride;
    if(cap) for(let i=1;i<n-1;i++) {
      this.indices.push(first,first+i,first+i+1,end,end+i+1,end+i);
    }
  }
  // [height, width radius, depth radius, centerX, centerZ, ambient occlusion]
  loft(c, rows, n = 12, finish = 0, square = 1, rotation, offset) {
    if (this.distant) {
      // At a distance of 13 m fingers, seams and buckles are subpixel detail.
      if (rows.every(r => r[1] < .018 && (r[2] ?? r[1]) < .018)) return;
      n = n > 13 ? 8 : 6;
      if (rows.length > 4) {
        const end = rows.length - 1;
        rows = [rows[0], rows[1], rows[Math.round(end/2)], rows[end-1], rows[end]];
      } else if (rows.length === 4) {
        rows = [rows[0], rows[2], rows[3]];
      }
    }
    const tint = color(c), first = this.pos.length / 3;
    const t = v();
    const signedPow = a => Math.sign(a) * Math.pow(Math.abs(a), square);
    rows.forEach(([y, w, d = w, x = 0, z = 0, ao = 1], r) => {
      for (let i = 0; i < n; i++) {
        const a = TAU * i / n;
        t.set(x + w * signedPow(cos(a)), y, z + d * signedPow(sin(a)));
        if (rotation) t.applyQuaternion(rotation);
        if (offset) t.add(offset);
        this.point(t, tint, ao, finish);
        if (!r) continue;
        const a0 = first + n * (r - 1), j = a0 + i, k = a0 + (i + 1) % n;
        this.indices.push(j, j + n, k, k, j + n, k + n);
      }
    });
    const end = this.pos.length / 3 - n;
    for (let i = 1; i < n - 1; i++) {
      this.indices.push(first, first + i, first + i + 1, end, end + i + 1, end + i);
    }
  }
  // Same profile, spun along the length of the paint pod.
  pod(c, rows, n = 16, finish = 2, square = 1) {
    this.loft(c, rows.map(([z, w, h, x, y = 0, ao]) => [z, w, h, x, -y, ao]), n, finish, square, alongZ);
  }
  oval(c, x, y, z, w, h, d, finish = 0, n = 10) {
    this.loft(c, [-1, -.78, -.36, .25, .74, 1].map(t => {
      const r = Math.sqrt(Math.max(.002, 1 - t*t));
      return [y + t*h, w*r, d*r, x, z, .84 + .16*t];
    }), n, finish);
  }
  line(c, start, end, radius, finish = 0, n = 7, taper = 1) {
    const a = v(...start), axis = v(...end).sub(a);
    const length = axis.length();
    this.loft(c, [[0, radius], [length, radius*taper]], n, finish, 1,
      new T.Quaternion().setFromUnitVectors(up, axis.normalize()), a);
  }
  tab(c, x, y, z, w, h, d, finish = 0, radius = .18) {
    this.loft(c, [[y-h, w*.91, d*.91, x, z, .6], [y-h+h*radius, w, d, x, z],
      [y+h-h*radius, w, d, x, z], [y+h, w*.91, d*.91, x, z]], 8, finish, .3);
  }
  geometry(skinned) {
    const geo = new T.BufferGeometry();
    geo.setIndex(this.indices);
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.paint, 3));
    geo.setAttribute('finish', new T.Float32BufferAttribute(this.finish, 1));
    geo.setAttribute('panel', new T.Float32BufferAttribute(this.panel,3));
    if (skinned) {
      geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(this.joints, 4));
      geo.setAttribute('skinWeight', new T.Float32BufferAttribute(this.weights, 4));
    }
    geo.computeVertexNormals();
    const normal=geo.getAttribute('normal'), a=v(), b=v();
    for (let i=0; i<this.seams.length; i+=2) {
      const p=this.seams[i], q=this.seams[i+1];
      a.fromBufferAttribute(normal,p).add(b.fromBufferAttribute(normal,q)).normalize();
      normal.setXYZ(p,a.x,a.y,a.z);
      normal.setXYZ(q,a.x,a.y,a.z);
    }
    return geo;
  }
}

// Rest-space coordinates keep the splashes locked to the animated clothing.
// The mask grows continuously as paint accumulates, including on the player's gloves.
function cloth() {
  const mat = new T.MeshStandardMaterial({ vertexColors: true });
  const uniforms = { coverage: { value: 0 }, dye: { value: color(teams[1]) }, swatch: { value: fabricAtlas() }, textile, faces };
  mat.userData.paint = uniforms;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      attribute float finish;
      attribute vec3 panel;
      varying vec3 vPanel;
      varying vec4 vGarment;
      varying vec3 vAxis;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vGarment = vec4(position, finish);
      vPanel = panel;
      vAxis = normal;
    `);
    shader.fragmentShader = `
      uniform float coverage;
      uniform vec3 dye;
      uniform sampler2D swatch;
      uniform sampler2D faces;
      uniform sampler2D textile;
      varying vec3 vPanel;
      varying vec4 vGarment;
      varying vec3 vAxis;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float wet = 0.;
      vec3 plane = abs(vAxis);
      plane *= plane;
      plane /= max(.001, dot(plane, vec3(1.)));
      vec3 r = vGarment.xyz;
      vec4 texel = texture2D(swatch, r.zy * 7.) * plane.x
                 + texture2D(swatch, r.xz * 7.) * plane.y
                 + texture2D(swatch, r.xy * 7.) * plane.z;
      float grain = texel.r - .5;
      float rumple = texel.a - .5;
      float weave = texel.g - .5;
      float relief = 0.;
      if (vPanel.z > 4.5) {
        diffuseColor.rgb *= texture2D(faces,vPanel.xy).rgb;
      } else if (vPanel.z > .5) {
        vec3 sampleColor = texture2D(textile,vPanel.xy).rgb;
        float l = dot(sampleColor,vec3(.29,.58,.13));
        float base = vPanel.z > 2.5 ? (vPanel.z > 3.5 ? .62 : .70) : (vPanel.z > 1.5 ? .19 : .56);
        float textileShade = clamp(l/base,.15,1.8);
        relief = textileShade + .25 * grain;
        diffuseColor.rgb *= (.15 + .85*textileShade*textileShade) * (.99+.35*weave+.27*grain);
      } else if (vGarment.w < 1.5) {
        diffuseColor.rgb *= 1. + .42*rumple + .72*weave + .36*grain;
        if (vGarment.w < -.5) {
          float radius = length(r.xz);
          float lines = sin(radius*850. + r.y*675. + .75*sin(atan(r.z,r.x)*53.));
          diffuseColor.rgb *= 1. + (1. - smoothstep(.0008,.004,fwidth(radius))) * .41*lines;
        }
      } else if (vGarment.w < 3.5) {
        diffuseColor.rgb *= .99 + .32*grain + .24*rumple;
        diffuseColor.rgb += max(0., grain-.21)*.22;
      }
      if (coverage > 0. && vGarment.w < 1.5) {
        float stain = texture2D(swatch, (r.xy + r.z*vec2(.72, -.3))*1.19).b;
        float threshold = .045 + coverage * .64 + max(0., coverage - .75) * 1.42;
        wet = 1. - smoothstep(threshold - .018, threshold, stain);
        diffuseColor.rgb = mix(diffuseColor.rgb, dye, wet);
      }
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      vec2 wrinkle = vec2(dFdx(relief),dFdy(relief));
      if (vPanel.z > .5 && vPanel.z < 4.5) {
        normal = normalize(normal - vec3(clamp(wrinkle,-.30,.30)*.66,0.));
      }
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(max(.16, .82 - .175 * vGarment.w + grain*.27), .34, wet);
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      metalnessFactor = vGarment.w == 3. ? .55 : .0;
    `).replace('#include <opaque_fragment>', `
      if (vGarment.w >= 4.5) {
        vec3 view=normalize(vViewPosition);
        vec3 ray=reflect(-view,normal);
        float rim=1.-clamp(dot(normal,view),0.,1.);
        float hill=.14+.045*sin(24.*ray.x)+.12*sin(8.*ray.x);
        float sheen=smoothstep(hill,hill+.05,ray.y);
        vec3 filterTint=vGarment.w<5.5?vec3(.015,.79,.69):vec3(1.,.34,.017);
        vec3 sky=mix(vec3(.09,.21,.12),vec3(.33,.7,1.),sheen);
        outgoingLight=outgoingLight*(vec3(.74)+filterTint*.32)
          + sky*filterTint*(.21+.58*rim)
          + vec3(.59,.83,1.)*pow(rim,3.)*.68
          + vec3(.53,.59,.57)*smoothstep(.81,.935,ray.y);
      } else if (vGarment.w >= 3.5) {
        float rim = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
        float sky = smoothstep(.01,.4,normal.y);
        outgoingLight += vec3(.64,.84,1.) * rim * rim * rim + diffuseColor.rgb * .14 + sky * vec3(.09,.14,.18);
      }
      #include <opaque_fragment>
    `);
  };
  return mat;
}

const smooth = T.MathUtils.smoothstep;

// A cut of fabric following the body, with uneven hems and oblique folds.
// Ring widths describe the actual relaxed garment, not the underlying limb.
function cut(b, c, rows, tile, opts={}) {
  const { crease=.052, n=18, seed=0, blend, rotate, offset, ao, shape=1, finish=0 } = opts;
  const tint=color(c), p=v(), far=b.distant;
  if (far && rows.length>7) rows=rows.filter((r,i)=>!i||i===rows.length-1||i%2);
  const low=rows[0][0], high=rows.at(-1)[0], span=high-low;
  b.rings(far ? 8 : n,rows.length,(u,i)=>{
    const [y,w,d=w,x=0,z=0,shade=1] = rows[i], t=(y-low)/span;
    const a=TAU*u+PI*.5, amp=crease*Math.min(w,d), s=sin(a), q=cos(a);
    const fold=sin(4*a+seed+6*t)*.66 + .47*cos(7*a+seed-3*t)+.66*sin(2*a+seed+28*t);
    const waviness=(sin(2*a+seed+5*t)+.7*cos(a+seed+15*t))*Math.min(.014,span*.048);
    const rr=amp*fold;
    p.set(x+(w+rr)*Math.sign(q)*Math.pow(Math.abs(q),shape),
      y+waviness*Math.min(1,crease*16),
      z+(d+rr)*Math.sign(s)*Math.pow(Math.abs(s),shape));
    const tinting = shade*(1+fold*crease*1.25)*(ao ? ao(p,u,t) : 1);
    const joint = blend?.(p,u,t);
    if(rotate)p.applyQuaternion(rotate);
    if(offset)p.add(offset);
    b.point(p,tint,tinting,finish,tile,u,t,joint);
  });
}

// Parallel transport the cross-section along a bent finger, seam or strap.
function tube(b, c, path, tile=0, n=9, finish=0) {
  if(b.distant && path[0][3]<.013)return;
  const tint=color(c), axis=v(), side=v(), other=v(), p=v();
  const points=path.map(([x,y,z])=>v(x,y,z));
  const end=path.length-1;
  b.rings(b.distant ? 6 : n,path.length,(u,i)=>{
    if(!u) {
      axis.subVectors(points[Math.min(i+1,end)],points[Math.max(0,i-1)]).normalize();
      if (!i) side.copy(Math.abs(axis.y)<.8 ? up : v(1));
      side.addScaledVector(axis,-side.dot(axis)).normalize();
      other.crossVectors(side,axis);
    }
    const [, , , w,d=w,ao=1]=path[i];
    p.copy(points[i]).addScaledVector(side,w*cos(TAU*u)).addScaledVector(other,d*sin(TAU*u));
    b.point(p,tint,ao,finish,tile,u,i/end);
  });
}

// The ink pod is deliberately stylised as a sports product. Dimensions are metres.
function inkPod(b, team, close) {
  const aqua = teams[team], deep = trim[team], n = close ? 32 : 10;
  const gel = team ? 0xff7539 : 0x08f7dd;
  const band = (c, z, width, r, h = r, y = 0, finish = 2, shape = 1) => {
    const first = z-width/2, last = z+width/2;
    const bevel = Math.min(width*.22, .002);
    b.pod(c, [[first,r*.95,h*.95,0,y,.75],[first+bevel,r,h,0,y],
      [last-bevel,r,h,0,y],[last,r*.95,h*.95,0,y,.75]], n, finish, shape);
  };
  b.pod(night, [[-.398,.025],[-.39,.03],[-.23,.033],[-.215,.045,.052],
    [.08,.046,.055],[.13,.034,.041],[.142,.012]], n, 2, .8);
  band(deep, -.38, .037, .034);
  band(aqua, -.387, .009, .0355);
  band(slate, -.346, .024, .028);
  band(aqua, -.328, .006, .032);
  b.pod(snow, [[-.31,.033,.031],[-.304,.037,.038],[-.27,.043,.043],
    [-.2,.043,.046],[-.173,.046,.056],[-.14,.047,.057]], n, 2, .72);
  b.pod(deep, [[-.205,.045,.048],[-.192,.047,.052],[-.179,.048,.054],
    [-.146,.052,.059],[-.13,.054,.061],[-.023,.054,.063],[.018,.052,.062]], n, 2, .68);
  b.pod(aqua, [[-.162,.053,.06],[-.147,.055,.062],[-.089,.055,.064],
    [-.047,.054,.064]], n, 2, .7);
  band(rubber, -.036, .025, .057, .065, 0, 2, .68);
  b.pod(snow, [[-.022,.054,.062],[-.014,.056,.064],[.055,.056,.062],
    [.101,.053,.057],[.12,.043,.049],[.122,.041,.047]], n, 2, .68);
  band(slate, .123, .012, .042, .047, 0, 2, .68);
  b.line(night, [.012,-.013,.021],[.016,-.178,.056], .027, 2, 9, .87);
  b.tab(night, 0, .051, -.051, .039, .022, .11, 2);
  const chamber = [[-.197,.012,.012,0,.108],[-.191,.03,.03,0,.108],
    [-.177,.043,.043,0,.108],[-.154,.052,.052,0,.108],[-.117,.054,.054,0,.108],
    [-.006,.054,.054,0,.108],[.02,.052,.052,0,.108],[.042,.036,.036,0,.108]];
  if (!close) b.pod(gel, chamber, n, 4);
  band(night, .016, .029, .058, .058, .108, 2);
  band(snow, .021, .012, .059, .059, .108);
  band(slate, .039, .021, .05, .05, .108);
  band(deep, .049, .007, .043, .043, .108);
  band(aqua, .053, .004, .033, .033, .108, 4);
  band(night, -.153, .013, .055, .055, .108);
  band(snow, -.153, .008, .056, .056, .108);
  if (!close) {
    b.oval(night, .025, -.066, .029, .044, .05, .05, 1, 8);
    b.oval(night, -.03, -.06, -.22, .05, .047, .064, 1, 8);
    b.line(slate, [-.062,-.054,-.217],[-.05,.006,-.252], .015, 1);
    for(let i=0;i<4;i++) b.line(slate, [.025,-.075,-.251+i*.022],
      [.048,-.024,-.251+i*.022], .012, 1, 6);
    return;
  }
  // Fine ribs, cap, pressed seams and enamel markings only on the near model.
  for (let i=0; i<4; i++) band(rubber, -.358 + i*.006, .003, .031);
  for (let i=0; i<5; i++) band(slate, -.273 + i*.009, .004, .044, .045, 0, 2, .72);
  band(alloy, -.197, .004, .047, .052, 0, 3, .7);
  band(night, -.166, .008, .053, .06, 0, 2, .68);
  band(snow, -.113, .007, .0558, .0645, 0, 2, .7);
  band(snow, -.101, .003, .0558, .0645, 0, 2, .7);
  band(alloy, -.026, .004, .0577, .065, 0, 3, .68);
  band(deep, .066, .016, .057, .064, 0, 2, .68);
  band(rubber, .102, .007, .054, .058, 0, 2, .68);
  for (const s of [-1,1]) {
    b.tab(night, s*.052, -.004, .021, .006, .015, .033, 2);
    for (let i=0; i<6; i++) b.tab(i === 0 ? amber : gel, s*.058, -.004, -.001+.008*i, .001, .009, .0026, 4);
    b.tab(deep, s*.045, .037, .024, .004, .003, .029, 2);
    for (const z of [-.145, -.064, .004, .043]) {
      b.line(slate, [s*.051,.024,z],[s*.055,.026,z],.0043,2,10);
      b.line(alloy, [s*.055,.026,z],[s*.056,.0265,z],.0026,3,6);
    }
    for (let i=0; i<3; i++) b.line(night, [s*.044,.023,-.187+.009*i],
      [s*.049,.008,-.176+.009*i],.002,2);
    b.line(snow, [s*.055,.004,-.089],[s*.055,.021,-.081],.0024,2);
    b.line(snow, [s*.055,.004,-.089],[s*.055,.021,-.096],.0024,2);
  }
  for (let i=0; i<24; i++) {
    const a = i*TAU/24, x = .05*cos(a), y = .108 + .05*sin(a);
    b.line(night, [x,y,.03],[x,y,.047], .002, 2);
  }
  band(alloy, .003, .0035, .0585, .0585, .108, 3);
  band(night, .055, .003, .027, .027, .108);
  band(slate, .056, .003, .021, .021, .108);
  // Three raised rice grains on the fill cap.
  b.line(snow, [0,-.014+.108,.058],[0,.122,.058], .0016, 2);
  for (const s of [-1,1]) {
    b.line(snow, [0,.106,.058],[s*.01,.116,.058], .0018, 2, 6, 1.45);
    b.line(snow, [0,.098,.058],[s*.012,.108,.058], .0018, 2, 6, 1.45);
  }
  // Reflected streaks and fill graduations on the clear capsule.
  const shine = 0xd9fff7;
  for (let i = 0; i < 8; i++) {
    const z = -.124 + .014*i;
    b.line(deep, [-.0545,.102,z],[-.0545,.108 + (i % 3 ? 0 : .008),z], .0011,2);
  }
  b.line(shine, [-.031,.152,-.124],[-.031,.152,-.026],.0012,4,10,.63);
  b.line(shine, [-.044,.14,-.104],[-.044,.14,-.074],.0006,4);
  b.pod(deep,chamber.slice(0,4),n,2);
  return chamber;
}

function gloves(b) {
  // Lead hand and rolled, ribbed cuff. Shape the sleeve around the forearm axis.
  const wrist = v(-.082,-.084,-.163);
  const rot = new T.Quaternion().setFromUnitVectors(up, v(-.42,-.37,.84).normalize());
  const sleeve = (c, rows, material = 0) => b.loft(c, rows, 20, material, .92, rot, wrist);
  cut(b,0x28374a,[[-.016,.037],[.024,.043],[.066,.044],[.072,.052],[.08,.05],
    [.094,.055],[.109,.05],[.128,.061],[.165,.06],[.19,.067],[.23,.066],
    [.257,.071],[.277,.064],[.284,.071],[.4,.072]],denim,
    {rotate:rot,offset:wrist,shape:.93,crease:.052,n:24});
  sleeve(slate, [[0,.042],[.004,.045],[.013,.046],[.02,.044]]);
  sleeve(teams[0], [[.014,.045],[.018,.046],[.026,.046],[.029,.044]]);
  sleeve(rubber, [[.03,.045],[.038,.05],[.062,.05],[.066,.046]],1);
  for (let i=0; i<5; i++) sleeve(slate, [[.033+i*.006,.0505],[.036+i*.006,.0505]],1);
  sleeve(trim[0], [[.1,.05],[.112,.055],[.126,.058]]);
  sleeve(teams[0], [[.118,.058],[.129,.062],[.135,.062]]);
  b.oval(night,-.058,-.061,-.204,.043,.043,.06,1,18);
  // Wrapped fabric back with padded knuckles, a thumb gusset and raised welt.
  tube(b,0x2b384a,[[-.072,-.049,-.254,.008,.023,.6],[-.078,-.049,-.231,.021,.033],
    [-.082,-.053,-.207,.024,.036],[-.084,-.061,-.184,.027,.035],
    [-.084,-.078,-.16,.027,.032,.7]],knit,18,1);
  tube(b,0x455163,[[-.093,-.035,-.234,.004,.009],[-.099,-.04,-.216,.008,.018],
    [-.102,-.048,-.191,.008,.021],[-.106,-.056,-.171,.005,.013]],denim,12,1);
  tube(b,0x687785,[[-.102,-.043,-.229,.0014],[-.109,-.054,-.207,.0014],
    [-.11,-.064,-.18,.0014],[-.107,-.071,-.169,.001]],0,6,1);
  for (let i=0; i<4; i++) {
    const z = -.258+i*.025;
    const pad=.0135-i*.0005;
    tube(b,0x263346,[[-.072,-.057,z,pad,.017,.64],[-.05,-.069,z,pad,.015],
      [-.032,-.075,z,pad,.015],[-.017,-.076,z,pad,.014,.69],
      [.022,-.068,z,pad],[.039,-.056,z,pad],[.039,-.035,z,.009]],knit,12,1);
    tube(b,0x364052,[[-.087,-.054,z+.018,.012,.014,.69],[-.089,-.035,z+.018,.014,.012],
      [-.08,-.022,z+.018,.011,.01]],knit,12,1);
  }
  tube(b,0x303c4e,[[-.051,.011,-.278,.005,.005,.68],[-.052,.012,-.273,.012,.013],
    [-.057,.009,-.254,.015,.017],[-.061,.004,-.243,.014,.016,.78],
    [-.067,-.004,-.227,.018,.02],[-.07,-.012,-.218,.018,.021],
    [-.077,-.029,-.194,.023,.027],[-.079,-.044,-.181,.016,.022]],knit,18,1);
  b.line(slate,[-.084,-.007,-.225],[-.068,.017,-.257],.0042,1,10);
  b.line(teams[0],[-.098,-.027,-.195],[-.087,-.01,-.214],.0019,1,8);
  b.line(teams[0],[-.084,-.005,-.224],[-.076,.006,-.238],.0012,1);
  for (let i=0; i<9; i++) b.line(alloy,[-.103,-.049,-.224+.005*i],[-.103,-.051,-.222+.005*i],.00045,1);
  b.oval(rubber,.048,-.105,.071,.045,.057,.062,1,16);
  b.line(night,[.041,-.102,.066],[.21,-.175,.305],.046,0,16,1.6);
  for (let i=0; i<4; i++) b.oval(slate,-.009,-.069-.021*i,.026+.004*i,.019,.016,.034,1);
}

// The farmer carries a tied clump of seedlings. All stems, the muddy roots,
// glove and sleeve share one draw, independent of the paint pod.
function seedlingBundle() {
  const b = new Tailor();
  let seed = 99;
  const rand = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0)/4294967296;
  for (let i=0;i<24;i++) {
    const a = i*2.4, radius = Math.sqrt((i+1)/24)*.022;
    const x = radius*cos(a), z = radius*sin(a);
    b.loft(i%3===0 ? 0xbfc972 : 0x96b049,[
      [-.075,.0032,.0032,x*1.2,z*1.2,.58],[-.035,.003,.003,x,z],
      [.052,.0025,.0025,x,z],[.086,.0015,.0015,x*1.32,z*1.32]],5);
    for(let j=0;j<2;j++) {
      const height=.092+.113*rand(), dx=x*1.7+.096*(rand()-.5), dz=z*2+.09*(rand()-.5);
      const c=[0x6ea51b,0xb0cf35,0x568517,0x90bb21,0x50951b][(i+j)%5];
      const width = .003+.0021*rand();
      b.loft(c,[0,.19,.43,.64,.83,1].map(t=>{
        const w=width*(1-.98*t*t*t);
        return [.057+height*(t-.28*t*t),w,.34*w,x+dx*t*t,z+dz*t*t,.51+.64*t];
      }),4);
    }
    const root = 0x8e723c;
    const foot = -.077-rand()*.014;
    b.oval([0x49341e,0x59412a,0x332415][i%3],x*1.15,foot,z*1.15,
      .005+rand()*.008,.008+rand()*.01,.009,1,6);
    for (let j=0;j<3;j++) {
      const length=.02+rand()*.054, dx=.013*(rand()-.5);
      const rows = [1,.81,.57,.3,0].map(t=>[foot-length*t,.001*(1-.81*t),
        .00086*(1-.8*t),x*1.32+t*dx+.006*rand()+.01*t*t,z*1.34+.005*rand()]);
      b.loft(j===0 ? 0xd7bd7c : root,rows,4);
    }
  }
  // Twisted straw cord with two loose ends.
  for(let i=0;i<5;i++) {
    const y=.045+i*.0032;
    b.loft(i%2 ? 0xb17c38 : 0xd6a954,[[y,.024],[y+.0016,.026],[y+.0032,.024]],17);
  }
  b.oval(0xbe8945,-.01,.051,.023,.009,.006,.005);
  b.line(0xdbb46a,[-.008,.052,.026],[-.042,.064,.033],.002,0,6,.49);
  b.line(0xca9f54,[-.011,.05,.026],[-.051,.044,.033],.0015,0,6,.65);

  // Cotton work glove. The four fingers curl around the stems from behind.
  const cotton = 0xe1d5b6;
  b.oval(cotton,.034,-.006,.008,.032,.051,.04,0,14);
  for(let i=0;i<4;i++) {
    const y=.022-i*.019, x=.003*i;
    b.pod(cotton,[[-.038,.012,.006,.009,y,.65],[-.032,.027,.01,-.009,y],
      [-.023,.021,.011,-.022+x,y],[-.011,.013,.011,-.031+x,y],
      [.002,.011,.01,-.033+x,y],[.018,.013,.011,-.03+x,y],
      [.027,.013,.01,-.024+x,y],[.034,.012,.009,-.014+x,y,.82],
      [.037,.007,.006,-.01+x,y,.7]],11,0);
    b.oval(0xc3ae85,-.012+x,y,.031,.012,.009,.009,0,10);
  }
  const across = new T.Quaternion().setFromAxisAngle(v(0,0,1),-PI/2);
  b.loft(cotton,[[-.029,.005,.006,-.028,.034,.68],[-.024,.011,.009,-.028,.035],
    [-.006,.012,.011,-.025,.039],[.008,.011,.012,-.017,.042,.81],
    [.023,.017,.015,-.011,.041],[.04,.024,.023,.003,.034],
    [.052,.029,.024,.011,.028],[.073,.032,.032,.026,.024]],14,0,.94,across);
  const wrist=v(.05,-.023,.026);
  const axis=new T.Quaternion().setFromUnitVectors(up,v(.4,-.79,.51).normalize());
  const cuff=(c,rows)=>cut(b,c,rows,c===cotton?knit:chambray,
    {rotate:axis,offset:wrist,shape:.91,crease:rows.length>4?.052:.011});
  cuff(cotton,[[-.025,.03],[0,.038],[.032,.042],[.041,.04]]);
  cuff(0x354c62,[[.031,.049],[.049,.048],[.059,.053],[.073,.048],
    [.09,.059],[.104,.056],[.165,.074],[.33,.085]]);
  cuff(0x7e9eac,[[.036,.05],[.044,.051],[.059,.054],[.063,.052]]);
  cuff(0x8a6332,[[.022,.042],[.025,.043],[.029,.042]]);
  const mesh = new T.Mesh(b.geometry(false),cloth());
  mesh.name='Rice seedlings';
  return mesh;
}

export function createViewmodel() {
  const b = new Tailor();
  const chamber = inkPod(b,0,true);
  gloves(b);
  const root = new T.Group(), pod = new T.Mesh(b.geometry(false), cloth());
  const seedlings = seedlingBundle();
  root.add(pod, seedlings);
  pod.name = 'Rice crest • paint pod';
  pod.frustumCulled = false;
  const casing = new Tailor(), gel = new Tailor();
  casing.pod(0x72c9cb,chamber.slice(3),32,4);
  const glass = new T.Mesh(casing.geometry(false),new T.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader: `
      varying vec3 n;
      varying vec3 eye;
      void main() {
        vec4 p = modelViewMatrix * vec4(position,1.);
        eye = -p.xyz;
        n = normalMatrix * normal;
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      varying vec3 n;
      varying vec3 eye;
      void main() {
        vec3 normal = normalize(n);
        float rim = pow(1.-clamp(dot(normal,normalize(eye)),0.,1.),2.);
        vec3 ray = reflect(-normalize(eye),normal);
        float shine = smoothstep(.48,.82,ray.y);
        float stripe = smoothstep(.88,.96,ray.y) * (1.-smoothstep(.965,1.,ray.y));
        vec3 tint = mix(vec3(.01,.18,.22),vec3(.53,.92,1.),shine);
        gl_FragColor = vec4(tint + stripe*.36, .15 + .56*rim + .13*shine + .28*stripe);
        #include <colorspace_fragment>
      }
    `
  }));
  // Two layers of paintballs, each row is one continuous index range.
  for(let i=0;i<24;i++) {
    const x = (i%3 - 1)*.031, z = -.128 + Math.floor((i%12)/3)*.033;
    const y = .09 + .032*Math.floor(i/12) + .001*sin(19*i);
    const profile = Array.from({length:13},(_,k)=>{
      const a = PI*k/12, r = .016*sin(a);
      return [y-.016*cos(a),r,r,x,z,.55-.44*cos(a)];
    });
    gel.loft([0x00cfc0,0x08e5d5,0x00d5c8][i%3],profile,16,4);
  }
  const rounds = new T.Mesh(gel.geometry(false),cloth());
  pod.add(rounds,glass);
  let step = 0;
  function update(actor, time, dt, comfort, aspect = globalThis.innerWidth / globalThis.innerHeight || 16/9) {
    root.visible = actor.alive !== false;
    if (!root.visible) return;
    rounds.geometry.setDrawRange(0,rounds.geometry.index.count * ((actor.ammo ?? 24)/24));
    const stride = comfort ? 0 : Math.min(1, (actor.speed || 0) * .25);
    const press = comfort ? 0 : Math.min(1,(actor.firing || 0)*10);
    const fill = actor.reload > 0 ? sin(PI*Math.min(1,actor.reload/1.45)) : 0;
    step += (dt || 0) * stride * 10;
    const fit = Math.min(1,aspect/1.35), compact = Math.max(0,1-aspect);
    pod.visible = !actor.disguised;
    seedlings.visible = !!actor.disguised;
    if (actor.disguised) {
      seedlings.position.set(.297*fit + .03*compact + .006*stride*sin(step),
        -.2 - .126*compact + .004*stride*cos(step*2),-.67-.3*compact);
      seedlings.rotation.set(-.1,.04,.51-.33*compact + .025*stride*sin(step));
      return;
    }
    pod.position.set(.214*fit + .006*stride*sin(step) + .117*compact,
      -.216 + .004*stride*cos(step*2) - fill*(comfort ? .024 : .084) - .292*compact,
      -.54 + .012*press - (1-fit)*.12 - .46*compact);
    pod.rotation.set(.032 + .012*press + fill*(comfort ? 0 : .2),
      .139*fit, .016 - fill*(comfort ? 0 : .55),'YXZ');
    pod.material.userData.paint.coverage.value = (actor.paint || 0)/100;
  }
  return { root, update, dispose() {
    for(const mesh of [pod,glass,rounds,seedlings]) { mesh.geometry.dispose(); mesh.material.dispose(); }
  } };
}

// Parent joint, followed by bind-space anchor. Limbs alternate L/R chains.
const joints = [
  [-1,0,.91,0], [0,0,.97,0], [1,0,1.48,0], [1,.068,1.355,-.295],
  [1,-.188,1.372,0], [4,-.188,1.08,0], [1,.188,1.372,0], [6,.188,1.08,0],
  [0,-.095,.91,0], [8,-.095,.497,0], [9,-.095,.08,0],
  [0,.095,.91,0], [11,.095,.497,0], [12,.095,.08,0]
];
const anchors = joints.map(([,x,y,z])=>v(x,y,z));
const costumes = new Map();

// Each garment is continuous across its joint; the two controlling bones use
// complementary weights. Pockets, welt seams and harness straps sit on top.
function trousers(b,side,farm,jersey,dark) {
  const thigh=side<0?8:11;
  const leg=farm?0x364455:0x394553;
  b.at(thigh,anchors[thigh]);
  cut(b,leg,[
    ...farm ? [[-.598,.057,.063,0,.012]] : [
    [-.741,.051,.058],[-.68,.061,.065,0,.012],[-.64,.071,.077,0,.02],
    [-.611,.067,.074,0,.018,.78],[-.596,.072,.079,0,.02]],
    [-.544,.074,.08,0,.018],[-.489,.063,.073,0,.006,.84],
    [-.466,.071,.074,0,.004],[-.452,.068,.072,0,0,.69],[-.428,.071,.079,0,-.005],
    [-.409,.072,.078,0,-.006],[-.389,.072,.081,0,-.006,.86],
    [-.37,.077,.088],[-.361,.071,.081,0,.003,.57],
    [-.349,.08,.092],[-.328,.073,.082,0,.003,.68],[-.297,.08,.089],
    [-.245,.081,.097],[-.159,.087,.108],[-.092,.092,.112,-.006*side,.003],
    [-.057,.094,.108,-.009*side,.01,.93],[-.018,.083,.09,-.011*side,.009,.7],[.019,.06,.081,-.016*side,.012]
  ],denim,{seed:side*4,n:16,crease:.075,blend:p=>p.y>-.17 ? [0,.84*smooth(p.y,-.14,.025)] :
    [thigh+1,1-smooth(p.y,-.481,-.349)],ao:p=>1-.33*smooth(-p.x*side,.026,.088)});
  if(!b.distant) {
    const x=side*.077;
    // The cargo pocket follows the outside of the thigh.
    cut(b,leg,[[-.285,.006,.051,x],[-.271,.014,.065,x],
      [-.226,.016,.066,x+.004*side],[-.166,.018,.064,x+.002*side]],denim,{n:10,shape:.36});
    cut(b,night,[[-.207,.013,.064,x+.01*side],[-.194,.016,.067,x+.01*side],
      [-.161,.017,.067,x+.01*side]],denim,{n:10,shape:.39});
    b.line(slate,[x*1.31,-.18,0],[x*1.39,-.18,0],.0065,1);
    if(!farm) b.line(jersey,[x*1.3,-.217,-.054],[x*1.3,-.21,.047],.003);
  }
  b.at(thigh+1,anchors[thigh+1]);
  const cuff = farm ? -.17 : -.31;
  cut(b,farm?0x292c28:rubber,[[-.431,.043,.058],[-.399,.056,.071],
    [-.372,.055,.065],[-.351,.061,.065,0,0,.65],[-.337,.058,.066],
    [-.32,.057,.064],[cuff,.074,.084,0,.011]],0,{crease:.032,finish:1});
  b.loft(farm?0x565039:dark,[[cuff-.024,.076,.084,0,.012],[cuff-.018,.077,.086,0,.012],
    [cuff,.077,.089,0,.012]],14,1);
  if(!farm) {
    cut(b,0x1b242c,[[-.099,.061,.037,0,-.048],[-.068,.074,.044,0,-.048],
      [-.009,.073,.049,0,-.057],[.031,.061,.038,0,-.056]],denim,{shape:.74,finish:1});
    cut(b,slate,[[-.08,.031,.007,0,-.091],[-.059,.051,.013,0,-.088],
      [-.029,.056,.011,0,-.096],[.009,.048,.012,0,-.091],[.017,.036,.008,0,-.087]],
      0,{crease:0,finish:1,shape:.65,n:10});
    if(!b.distant) b.line(jersey,[-.032,.001,-.104],[.032,.002,-.104],.003);
  }
  b.at(thigh+2,anchors[thigh+2]);
  const leather=farm?0x282d29:0x1b2226;
  cut(b,leather,[[-.065,.06,.132,0,-.064],[-.044,.062,.138,0,-.065],
    [-.021,.061,.132,0,-.06],[-.013,.059,.119,0,-.052],[.004,.056,.088,0,-.022],
    [.029,.056,.071],[.071,.054,.066]],farm?0:denim,{crease:.017,shape:.8,finish:1});
  b.loft(0x383833,[[-.08,.058,.132,0,-.064],[-.076,.064,.14,0,-.065],[-.056,.064,.14,0,-.065]],
    16,1,.75);
  if(!b.distant && !farm) {
    for(let j=0;j<4;j++) {
      const y=-.009+.014*j, z=-.131+.018*j;
      b.line(0x766e60,[-.033,y,z],[.033,y+.008,z+.009],.003,0,5);
      b.line(0x545554,[.033,y,z],[-.033,y+.008,z+.009],.003,0,5);
    }
  }
}

function sleeve(b,side,farm,shirt,jersey,dark) {
  const arm=side<0?4:6;
  b.at(arm,anchors[arm]);
  const rolls=[
    [-.429,.044,.042],
    [-.411,.056,.056],[-.384,.06,.056],[-.372,.058,.055,0,0,.64],
    [-.358,.062,.064],[-.332,.062,.061],[-.315,.059,.058,0,0,.68],
    [-.299,.063,.063],[-.282,.061,.06],[-.268,.062,.06,0,0,.79],
    [-.245,.072,.07],[-.234,.067,.066,0,0,.6],[-.218,.073,.072],
    [-.201,.063,.065],[-.135,.062,.067],[-.102,.066,.067],
    [-.075,.067,.069],[-.047,.07,.072],[-.021,.068,.073,-.004*side],
    [.001,.063,.068,-.012*side],[.017,.054,.064,-.023*side],
    [.029,.041,.056,-.041*side],[.037,.024,.041,-.061*side]
  ];
  cut(b,shirt,rolls,farm?chambray:denim,{crease:.074,seed:side*5,n:18,
    blend:p=>p.y>-.15 ? [1,.98*smooth(p.y-side*p.x*.78,-.025,.096)] :
      [arm+1,1-smooth(p.y,-.347,-.24)],
    ao:p=>1-.34*smooth(-side*p.x,.01,.07)});
  if(!farm) {
    cut(b,jersey,[[-.185,.076,.081],[-.152,.076,.08],[-.093,.08,.082],[-.081,.08,.084]],chambray,
      {crease:.006,n:16});
    b.loft(dark,[[-.099,.082,.086],[-.093,.083,.087]],16);
    b.loft(snow,[[-.181,.078,.084],[-.175,.078,.084]],16);
    if(!b.distant) {
      b.tab(night,.077*side,-.126,-.005,.004,.021,.029,1);
      b.line(snow,[.082*side,-.135,-.017],[.082*side,-.121,-.001],.003);
      b.line(snow,[.082*side,-.121,-.001],[.082*side,-.135,.015],.003);
    }
  }
  b.at(arm+1,anchors[arm+1]);
  if(farm) {
    cut(b,shirt,[[-.141,.054,.057],[-.129,.062,.064],[-.106,.06,.061],
      [-.092,.064,.064],[-.078,.066,.067]],chambray,{crease:.069});
    cut(b,0x24364d,[[-.282,.038,.04],[-.217,.049,.046],[-.124,.056,.057]],denim);
    cut(b,0xc0a97c,[[-.309,.038,.042],[-.298,.04,.043],[-.278,.041,.043]],knit);
    const glove=0xcbbda3;
    cut(b,glove,[[-.381,.016,.038],[-.364,.028,.047],[-.326,.03,.043],[-.293,.027,.036]],knit);
    if(!b.distant) {
      for(let i=0;i<4;i++) {
        const z=-.031+.021*i, y=-.422+.009*Math.abs(i-1);
        tube(b,glove,[[0,-.35,z,.011],[.003*side,-.385,z,.011],[-.008*side,y,z,.009],
          [-.025*side,y+.008,z,.008],[-.032*side,y+.02,z,.005]],knit,6);
      }
      tube(b,glove,[[-.011*side,-.322,-.022,.019],[-.023*side,-.344,-.05,.014],
        [-.038*side,-.369,-.046,.011],[-.046*side,-.371,-.042,.006]],knit);
    }
  } else {
    cut(b,night,[[-.293,.041,.043],[-.254,.047,.046],[-.178,.057,.055],[-.12,.063,.063]],denim,{crease:.024});
    b.loft(dark,[[-.277,.046,.047],[-.256,.048,.048]],12,1);
    b.oval(rubber,0,-.289,0,.037,.05,.037,1,9);
  }
}

function shirtDetails(b,shirt) {
  const flap=0xcac3af;
  // Two lapels around the open collar. The towel follows the chest.
  cut(b,0xcec7b7,[[.314,.004,.011,0,-.123],[.364,.04,.026,0,-.1],
    [.411,.062,.035,0,-.075],[.43,.064,.041,0,-.054],[.446,.059,.041,0,-.04],
    [.45,.045,.033,0,-.031]],chambray,{crease:.02});
  for(const s of [-1,1]) {
    tube(b,shirt,[[s*.058,.464,-.039,.023],[s*.078,.429,-.08,.031],
      [s*.064,.382,-.111,.027],[s*.053,.333,-.121,.002]],chambray);
    tube(b,flap,[[s*.061,.463,.029,.023],[s*.084,.45,-.021,.023],[s*.109,.406,-.097,.024],
      [s*.118,.354,-.125,.023],[s*.114,.316,-.126,.018],[s*.123,.279-.037*s,-.121,.02,.023,.76]],knit);
    cut(b,shirt,[[.198,.028,.008,s*.076,-.114],[.219,.05,.015,s*.076,-.109],
      [.275,.048,.015,s*.076,-.112]],chambray,{shape:.38,n:9});
    cut(b,shirt,[[.255,.036,.014,s*.076,-.119],[.268,.051,.015,s*.076,-.118],
      [.281,.05,.012,s*.076,-.119]],chambray,{shape:.26,n:8});
  }
  tube(b,shirt,[[0,.021,-.117,.012,.008],[0,.087,-.114,.012,.008],[0,.16,-.122,.012,.008],
    [0,.23,-.134,.012,.008],[0,.32,-.139,.012,.008]],chambray);
  if(!b.distant) for(let i=0;i<5;i++) {
    b.oval(0xbbbdaf,0,.066+.06*i,-.123-.006*i,.006,.006,.003,0,6);
  }
}

function harness(b,team,jersey,dark) {
  cut(b,night,[[.072,.164,.124],[.115,.17,.129],[.19,.185,.134],[.269,.198,.143],
    [.337,.187,.135],[.393,.137,.121]],denim,{shape:.81,crease:.015});
  for(const s of [-1,1]) {
    tube(b,0x25313d,[[s*.118,.143,.127,.027,.014],[s*.13,.329,.116,.028,.016],
      [s*.134,.405,.078,.028,.016],[s*.13,.433,.017,.028,.017],[s*.128,.421,-.054,.03,.016],
      [s*.119,.354,-.119,.031,.014],[s*.106,.18,-.129,.026,.014]],denim,10);
    // Curved fabric chest bib and ribbed back panel.
    for(const side of [-1,1]) {
      cut(b,jersey,[[.166,.056,.015,s*.066,.122*side],[.217,.066,.018,s*.069,.13*side],
        [.278,.067,.022,s*.072,.136*side],[.344,.059,.019,s*.069,.132*side],
        [.362,.051,.015,s*.064,.124*side]],chambray,{n:14,crease:.012,shape:.45});
      cut(b,night,[[.085,.062,.015,s*.075,.115*side],[.144,.069,.026,s*.074,.124*side],
        [.173,.059,.024,s*.074,.126*side]],denim,{shape:.49,n:10});
      if(!b.distant) {
        b.line(snow,[s*.006,.207,side*.15],[s*.093,.244,side*.157],.008);
        b.line(snow,[s*.006,.236,side*.155],[s*.093,.273,side*.158],.0054);
        b.line(slate,[s*.02,.143,side*.15],[s*.123,.134,side*.15],.006);
        b.tab(0x14232f,s*.096,.351,side*.147,.023,.025,.009,1);
        b.tab(slate,s*.096,.35,side*.155,.016,.009,.005,1);
      }
    }
    cut(b,night,[[.095,.023,.062,s*.16],[.168,.027,.071,s*.168],[.25,.023,.068,s*.171]],denim);
  }
  cut(b,dark,[[.389,.117,.104],[.424,.111,.101],[.446,.099,.093],[.472,.085,.081]],denim);
  b.at(3,anchors[3]);
  inkPod(b,team,false);
}

function outfit(role, distant = false) {
  const key=role+(distant ? 6 : 0);
  if(costumes.has(key))return costumes.get(key);
  const b=new Tailor(distant),farm=role>=2;
  const shirt = farm ? [0x7397b3,0xb68e76,0x86a085,0x5a7c94][role-2] : role===0 ? 0x283c50 : 0x3d3840;
  const jersey=farm ? shirt : teams[role],dark=farm ? 0x35455b : trim[role];
  const skin=farm?[0xb97050,0xc88665,0xad6849,0xc18359][role-2]:0xb97959;
  b.at(0,anchors[0]);
  cut(b,0x374455,[[-.092,.119,.084,0,.017],[-.066,.164,.113,0,.011],
    [.011,.177,.124,0,.009],[.071,.153,.108]],denim);
  b.loft(0x262627,[[.008,.185,.136,0,.008],[.02,.184,.137,0,.008],[.057,.176,.125,0,.008]],20,1);
  b.tab(0x766d5a,0,.036,-.117,.027,.017,.008,2);
  for(const s of [-1,1]) {
    trousers(b,s,farm,jersey,dark);
    sleeve(b,s,farm,shirt,jersey,dark);
    if(!farm) {
      b.at(0,anchors[0]);
      b.tab(night,.086*s,.02,.109,.047,.062,.037,1);
      b.loft(jersey,[[.006,.026,.026,.089*s,.129],[.099,.029,.029,.089*s,.129]],9,2);
      b.loft(snow,[[.088,.031,.031,.089*s,.129],[.106,.029,.029,.089*s,.129]],9,2);
    }
  }
  b.at(1,anchors[1]);
  cut(b,shirt,[[-.024,.141,.101],[.003,.154,.109],[.015,.166,.122],
    [.029,.168,.119],[.041,.153,.108,0,0,.66],[.078,.163,.119],
    [.116,.158,.113],[.155,.16,.119],[.209,.172,.123,0,-.004],
    [.257,.182,.129,0,-.006],[.313,.191,.128,0,-.006],[.358,.194,.111],
    [.388,.193,.097],[.403,.185,.09],[.421,.159,.085],[.439,.117,.077],[.458,.078,.067]],
    farm?chambray:denim,{crease:farm?.059:.031,n:24,seed:role,
      blend:p=>[0,1-smooth(p.y,.012,.113)],ao:p=>1-.25*smooth(p.y,.37,.46)});
  cut(b,skin,[[.397,.091,.081],[.433,.077,.069],[.452,.066,.061],[.476,.057,.055],
    [.498,.055,.058,0,.004],[.521,.06,.063,0,.006],[.547,.064,.061,0,.01]],0,
    {crease:.005,blend:p=>[2,smooth(p.y,.461,.537)],
      ao:p=>.74-.37*smooth(p.y,.471,.532)-.09*cos(88*p.x)});
  if(!farm)cut(b,night,[[.403,.154,.097],[.436,.113,.086],[.445,.093,.079],[.453,.099,.082],
    [.468,.085,.076],[.474,.09,.077],[.496,.079,.071],[.505,.075,.066]],denim,
    {crease:.056,seed:role,blend:p=>[2,.6*smooth(p.y,.455,.512)]});
  if(farm)shirtDetails(b,shirt);
  else harness(b,role,jersey,dark);
  b.at(2,anchors[2]);
  if(farm)farmerHead(b,role); else mask(b,jersey,dark);
  const geo=b.geometry(true);
  costumes.set(key,geo);
  return geo;
}

function mask(b,c,dark) {
  const team = c===teams[0]?0:1;
  // Ballistic-style rounded sports visor. Underlying ocular relief and the
  // environment reflected by the curved glass are shaded independently.
  cut(b,night,[[.001,.055,.067,0,-.032],[.032,.079,.089,0,-.014],
    [.068,.087,.105],[.113,.091,.111],[.162,.091,.107],[.212,.068,.081]],denim,{crease:.012});
  const rim=color(rubber), tone=color(0xfff3de);
  const p=v(), n=b.distant?14:40;
  const front = (t,u,outset)=>{
    const edge=Math.abs(t);
    const brow=.143-.004*cos(7*t)-.009*edge**5;
    const bottom=.064+.027*Math.exp(-t*t*22)+.025*edge**4;
    p.set(t*(.096+outset*1.5),bottom+(brow-bottom)*u+outset*(2*u-1),
      -.136+.091*(.54*t*t+.46*t**6)+.006*Math.pow(u*2-1,2)-outset);
  };
  // Swept outline around the asymmetric eye opening.
  const path=[];
  for(let i=0;i<=n;i++) {
    front(2*i/n-1,1,0);path.push([...p.toArray(),.008]);
  }
  for(let i=n;i>=0;i--) {
    front(2*i/n-1,0,0);path.push([...p.toArray(),.007]);
  }
  path.push(path[0]);
  tube(b,0x111820,path,0,7,1);
  const id=team?3:0;
  const start=b.pos.length/3;
  for(let j=0;j<=8;j++)for(let i=0;i<=n;i++) {
    const t=2*i/n-1;
    front(t,j/8,0);
    const x=.508+.363*Math.tanh(t*1.28);
    const y=.409+(.103-p.y)*4.9-(team?.018:0);
    b.point(p,tone,.77,5+team,portrait,((id%2)+x)*.5,((id<2?2:1)-y)*.5);
    if(i&&j) {
      const k=start+j*(n+1)+i;
      b.indices.push(k-1,k,k-n-1,k-1,k-n-1,k-n-2);
    }
  }
  cut(b,0x263039,[[-.014,.041,.055,0,-.059],
    [.001,.062,.062,0,-.061],[.018,.075,.059,0,-.071],[.052,.083,.051,0,-.086],
    [.071,.068,.046,0,-.088],[.082,.03,.036,0,-.097],[.094,.009,.017,0,-.109]],
    denim,{crease:.018,shape:.89,finish:1});
  if (!b.distant) for(let i=-4;i<=4;i++) {
    const z=.0009*i*i;
    tube(b,0x0b1218,[[i*.008,.007,-.126+z,.0024],[i*.009,.029,-.135+z,.0032],
      [i*.009,.048-.002*Math.abs(i),-.138+z,.0025]],0,6,1);
  }
  for(const s of [-1,1]) {
    b.oval(rubber,s*.09,.086,.004,.016,.049,.039,1,10);
    b.oval(dark,s*.099,.084,.003,.012,.035,.029,1,10);
    tube(b,c,[[s*.064,.02,-.102,.003],[s*.071,.045,-.104,.005],
      [s*.069,.06,-.114,.003]]);
    tube(b,0x11161a,[[s*.069,.036,-.094,.013],[s*.087,.052,-.048,.015],
      [s*.095,.087,0,.014],[s*.093,.122,.029,.013]],denim);
  }
  b.loft(dark,[[.112,.101,.118],[.141,.099,.115]],18);
  strawHat(b,c,.021,.83);
}

function strawHat(b,band,rise=0,size=1,straw=0xdeb16a) {
  const w=.234*size, tint=color(straw), p=v();
  // The underside follows the same curve as the top, rather than a flat cap.
  const rings=[[.113,.169,.44],[w*.7,.151,.47],[w*.9,.134,.62],[w,.127,.75],
    [w+.002,.133,.86],[w*.91,.141,1],[w*.73,.158,1],[.124,.173,1],
    [.113,.217,.87],[.101,.247,.9],[.069,.259,1],[.038,.26,.91]];
  b.rings(b.distant?16:48,rings.length,(u,i)=>{
    const [r,h,ao]=rings[i],a=TAU*u;
    const warp=smooth(r,.122,.22)*(.006*sin(2*a)+.004*sin(3*a));
    p.set(r*cos(a),h+rise+warp,r*sin(a)*1.04);
    b.point(p,tint,ao,0,weave,Math.abs(2*u-1),i/(rings.length-1));
  });
  cut(b,band,[[.167+rise,.129,.133],[.174+rise,.128,.131],
    [.195+rise,.123,.127],[.211+rise,.12,.124]],chambray,{n:28,crease:.009});
}

function farmerHead(b, role) {
  // The portrait is only the albedo. The brow, eye sockets, malar bones, lips
  // and nose are modelled in relief so the profile and shadows turn naturally.
  const id=(role-2)%4, woman=id===1, elder=id===2;
  const scalp = [0x241d1b,0x231c20,0x737270,0x1b1717][id];
  const skin = [0xbe7758,0xd39271,0xb57655,0xc38961][id];
  const across = woman ? .956 : id===0 ? 1.045 : 1;
  const tone = color(0xfff7ea), p=v();
  const profile = [
    [-.008,.025,.052,-.035,.99],[.001,.041,.068,-.022,.954],
    [.013,.053,.077,-.016,.902],[.023,.059,.079,-.015,.846],
    [.031,.063,.081,-.015,.798],[.035,.065,.081,-.016,.777],
    [.04,.067,.08,-.016,.749],[.047,.068,.083,-.013,.706],
    [.056,.069,.084,-.011,.658],[.061,.07,.086,-.009,.632],
    [.068,.071,.088,-.007,.598],[.075,.072,.091,-.005,.551],
    [.084,.074,.093,-.003,.504],[.094,.075,.092,-.001,.46],
    [.105,.076,.093,0,.415],[.114,.077,.096,0,.366],
    [.126,.078,.1,0,.327],[.137,.079,.102,.001,.272],
    [.153,.08,.102,.001,.182],[.175,.08,.096,.003,.081],
    [.204,.063,.073,.003,.04],[.221,.032,.045,.004,.033]
  ].filter((_,i)=>!b.distant||i%2===0||i===21);
  const bell = (x,y,rx,ry)=>Math.exp(-x*x/(rx*rx)-y*y/(ry*ry));
  b.rings(b.distant ? 14 : 54,profile.length,(u,j)=>{
    const [y,w,d,z,fy] = profile[j], a=TAU*(u-.5), front=cos(a);
    const x=w*sin(a), abs=Math.abs(x);
    let depth = z - d * front;
    if(front>0) {
      depth -= .006*bell(abs-.041,y-.08,.022,.02);
      depth += .007*bell(abs-.031,y-.106,.023,.012);
      depth -= .005*bell(abs-.034,y-.126,.026,.012);
      depth -= .018*bell(x,y-.077,.009,.036)+.015*bell(x,y-.065,.012,.009);
      depth -= .009*bell(abs-.013,y-.061,.006,.008);
      depth -= .004*bell(x,y-.037,.023,.004)+.003*bell(x,y-.029,.02,.004);
      depth += .003*bell(x,y-.021,.018,.006);
      depth -= .005*bell(x,y-.009,.023,.012);
    }
    p.set(x*across,y,depth);
    const fx = .508 + T.MathUtils.clamp(x*4.89,-.315,.315);
    const row = fy + (woman?.01:elder?-.013:id===3?-.017:0);
    const shade = (1.04-.27*smooth(y,.09,.166))*(.6+.4*smooth(y,-.008,.03));
    const side = 1-smooth(front,-.06,.42);
    b.point(p,tone,shade,0,portrait,(id%2+T.MathUtils.lerp(fx,.245,.9*side))*.5,
      ((id<2?2:1)-T.MathUtils.lerp(row,.55,.9*side))*.5);
  });
  // A close cropped scalp with uneven sideburns, locks and a gathered ponytail.
  const hair=color(scalp);
  b.rings(b.distant?16:48,8,(u,i)=>{
    const a=TAU*u, t=i/7, front=-sin(a);
    const edge = .009 + .064*smooth(front,-.45,.01)+.093*smooth(front,.04,.59)
      + .007*sin(a*11) + .003*cos(a*17);
    const h=edge+t*(.225-edge);
    const crown = Math.sqrt(Math.max(.03,1-Math.pow((h-.112)/.124,2)));
    const r=crown*(1+.017*sin(16*a+3*t));
    p.set(.087*across*r*cos(a),h,.015+.123*r*sin(a));
    b.point(p,hair,.65+.2*sin(23*a)+.16*cos(a*15+t)+.14*t,0);
  });
  if(woman) {
    b.oval(scalp,0,.074,.12,.058,.043,.055);
    tube(b,scalp,[[0,.073,.117,.036],[.014,.036,.143,.036],[.016,-.022,.148,.025],
      [.024,-.087,.139,.018],[.028,-.105,.136,.004]]);
    b.loft(night,[[.046,.039,.036,.01,.136],[.057,.04,.037,.01,.136]]);
  }
  for(const s of [-1,1]) {
    if(!b.distant) for(let i=0;i<13;i++) {
      const a=i*.088-.63;
      const x=s*.081*cos(a), z=.009+.113*sin(a);
      const top=.151+.008*sin(i*2.5), h=.085-.04*sin(a*2)+.008*sin(i*2.4);
      tube(b,i%4===0&&elder?0xaeaaa6:scalp,[[x,top,z,.009],[x*1.03,(top+h)*.5,z+.007,.007],
        [x*.99,h,z+.016,.001]],0,5);
    }
    b.oval(skin,s*.077*across,.079,.002,.015,.031,.018,0,9);
    b.oval(elder?0x874f3b:0x9e6449,s*.089*across,.081,.001,.005,.018,.012,0,8);
    tube(b,skin,[[s*.082*across,.101,-.01,.004],[s*.089*across,.106,-.004,.004],
      [s*.092*across,.098,.009,.003],[s*.09*across,.078,.011,.0025],[s*.089*across,.063,.005,.002]]);
    tube(b,0x90683d,[[s*.105,.151,-.004,.002],[s*.081,.038,-.017,.002],
      [s*.061,.002,-.046,.0019],[s*.03,-.02,-.066,.0019],[0,-.021,-.069,.0017]]);
  }
  strawHat(b,elder?0x484337:0x624326,.01,woman?.96:1,elder?0xb38b55:0xe2bc79);
}

// Analytic two-link reach, solved in chest space. The lead hand stays on the
// front of the pod while the torso leans, aims, reloads or drops into the grass.
const reach = v(), bend = v(), aim = v(), hand = v(), wrist = new T.Quaternion();
function hold(upper, lower, pod, s, prone) {
  if (s < 0) hand.set(-.048,-.063,-.192);
  else hand.set(.04,-.059,.059);
  hand.applyQuaternion(pod.quaternion).add(pod.position);
  reach.copy(hand).sub(upper.position);
  const d = Math.min(.577,reach.length());
  reach.normalize();
  bend.set(s*(.5+prone*1.2), -1+prone*.76, .32);
  bend.addScaledVector(reach,-bend.dot(reach)).normalize().multiplyScalar(Math.sqrt(.29**2-d*d*.25));
  aim.copy(reach).multiplyScalar(d*.5).add(bend).normalize();
  upper.quaternion.setFromUnitVectors(down,aim);
  aim.copy(reach).multiplyScalar(d*.5).sub(bend).normalize();
  wrist.setFromUnitVectors(down,aim);
  lower.quaternion.copy(upper.quaternion).invert().multiply(wrist);
}

export function createAvatar(index = 0) {
  const root = new T.LOD(), body = new T.SkinnedMesh(outfit(0),cloth());
  const distant = new T.SkinnedMesh(outfit(0,true),body.material);
  const bones = joints.map(()=>new T.Bone());
  for (let i=0; i<joints.length; i++) {
    const parent = joints[i][0];
    bones[i].position.copy(anchors[i]);
    if (parent >= 0) bones[i].position.sub(anchors[parent]);
    (parent < 0 ? root : bones[parent]).add(bones[i]);
  }
  // Both detail levels share a skeleton parented to the LOD group.
  // Its rest matrices must be current before bind() computes their inverses.
  root.updateMatrixWorld(true);
  body.bind(new T.Skeleton(bones));
  distant.bind(body.skeleton,body.bindMatrix);
  for(const mesh of [body,distant]) {
    mesh.boundingSphere = new T.Sphere(v(0,.78),1.8);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  root.addLevel(body,0);
  root.addLevel(distant,13,.1);
  root.name = 'Field player ' + index;
  const [hips,chest,head,pod] = bones;
  let phase = index*2.4, stride = 0, strafe = 0, prone = 0, role = -1;
  function update(a, time, dt) {
    root.visible = a.alive !== false;
    if (!root.visible) return;
    const farm = a.disguised || a.team === 2;
    const next = farm ? 2 + (index % 4) : a.team;
    if (role !== next) {
      role = next;
      body.geometry = outfit(role);
      distant.geometry = outfit(role,true);
      const variation = .026 * sin(index * 31.5);
      const width = [1,1,.99,.88,.95,.96][role];
      root.scale.set(width - 2*variation, (farm ? .949 : .995) + variation, Math.sqrt(width) - variation);
      body.material.userData.paint.dye.value.set(teams[a.team === 1 ? 0 : 1]);
    }
    body.material.userData.paint.coverage.value = (a.paint || 0)/100;
    root.position.set(a.x, a.y, a.z);
    root.rotation.y = a.yaw || 0;
    const speed = a.speed || 0, pitch = T.MathUtils.clamp(a.pitch || 0, -.85, .76);
    const ease = 1 - Math.exp(-16*dt);
    stride += (Math.min(1,speed*.32) - stride)*ease;
    prone += (Number(!!a.prone) - prone)*ease;
    const forward = -(a.vx || 0)*sin(root.rotation.y) - (a.vz || 0)*cos(root.rotation.y);
    const lateral = (a.vx || 0)*cos(root.rotation.y) - (a.vz || 0)*sin(root.rotation.y);
    strafe += (T.MathUtils.clamp(lateral/Math.max(.6,speed),-1,1)-strafe)*ease;
    phase += (forward < -.2 ? -1 : 1) * dt * (.35 + speed*3.34);
    const foot = sin(phase)*stride;
    const breath = sin(time*2.9 + index*4);
    const work = farm ? Math.max(0,1-speed*2)*(.49 + .37*sin(2.2*time+index)) : 0;
    const squat = .023 + .024*stride + .06*foot*foot + .083*work;
    hips.position.x = .023*cos(phase)*stride*(1-prone);
    hips.position.y = .91 - squat;
    hips.position.y += (.158 - hips.position.y)*prone;
    hips.rotation.set(-prone*1.52, -.08*foot, .026*foot);
    const lean = -.08 - .13*stride - work + .011*breath;
    chest.rotation.set(lean*(1-prone)+.18*prone,pitch*.05 + .14*foot,-.042*foot);
    head.rotation.set(.64*pitch - .7*lean + 1.13*prone,-.16*foot + .056*breath,0);
    const reload = a.reload ? sin(PI*Math.min(1,a.reload/1.45)) : 0;
    const pressure = Math.min(1,10*(a.firing || 0));
    pod.position.set(.068 + .039*reload, .377 + pitch*.2 + .117*prone,
      -.3 + .208*prone + .03*pressure);
    pod.rotation.set(pitch - lean*(1-prone) + 1.34*prone - .37*reload, -.07*foot, -.61*reload);
    for (const s of [-1,1]) {
      const l = s<0 ? 8 : 11, arm = s<0 ? 4 : 6;
      const lift = Math.max(0,s*cos(phase))*stride;
      const knee = .48 + .42*work + .84*lift;
      const thigh = knee*.5 + s*foot*.47*(1-.8*strafe*strafe);
      const sideStep = (.12*Math.abs(strafe)*stride + .18*strafe*foot)*(1-prone);
      bones[l].rotation.set(thigh*(1-prone) + prone*.08,s*-.084,s*(.081+.11*prone+sideStep));
      bones[l+1].rotation.x = -knee*(1-prone) - prone*(.30+.38*lift);
      bones[l+2].rotation.x = (knee-thigh-.44*lift)*(1-prone) + prone*1.24;
      if (farm) {
        bones[arm].rotation.set(.06 + work*.73 - s*foot,0,s*.17);
        bones[arm+1].rotation.set(.17 + work*(s>0 ? .41 : .08),0,-s*.31);
      } else hold(bones[arm],bones[arm+1],pod,s,prone);
    }
  }
  return { root, update, dispose() { body.skeleton.dispose(); body.material.dispose(); } };
}
