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
  origin = v(); joint = 0;
  constructor(distant = false) { this.distant = distant; }
  at(joint, offset) {
    this.joint = joint;
    this.origin = offset;
  }
  point(p, c, shade, finish) {
    this.pos.push(p.x + this.origin.x, p.y + this.origin.y, p.z + this.origin.z);
    this.paint.push(c.r * shade, c.g * shade, c.b * shade);
    this.finish.push(finish);
    this.joints.push(this.joint, 0, 0, 0);
    this.weights.push(1, 0, 0, 0);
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
    if (skinned) {
      geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(this.joints, 4));
      geo.setAttribute('skinWeight', new T.Float32BufferAttribute(this.weights, 4));
    }
    geo.computeVertexNormals();
    return geo;
  }
}

// Rest-space coordinates keep the splashes locked to the animated clothing.
// The mask grows continuously as paint accumulates, including on the player's gloves.
function cloth() {
  const mat = new T.MeshStandardMaterial({ vertexColors: true });
  const uniforms = { coverage: { value: 0 }, dye: { value: color(teams[1]) }, swatch: { value: fabricAtlas() } };
  mat.userData.paint = uniforms;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      attribute float finish;
      varying vec4 vGarment;
      varying vec3 vAxis;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vGarment = vec4(position, finish);
      vAxis = normal;
    `);
    shader.fragmentShader = `
      uniform float coverage;
      uniform vec3 dye;
      uniform sampler2D swatch;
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
      if (vGarment.w < 1.5) {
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
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(max(.16, .82 - .175 * vGarment.w + grain*.27), .34, wet);
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      metalnessFactor = vGarment.w == 3. ? .55 : .0;
    `).replace('#include <opaque_fragment>', `
      if (vGarment.w >= 3.5) {
        float rim = 1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
        float sky = smoothstep(.01,.4,normal.y);
        outgoingLight += vec3(.64,.84,1.) * rim * rim * rim + diffuseColor.rgb * .14 + sky * vec3(.09,.14,.18);
      }
      #include <opaque_fragment>
    `);
  };
  return mat;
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
  sleeve(night, [[-.016,.037],[.024,.043],[.066,.044],[.072,.052],[.08,.05],
    [.094,.055],[.109,.05],[.128,.061],[.165,.06],[.19,.067],[.23,.066],[.4,.072]]);
  sleeve(slate, [[0,.042],[.004,.045],[.013,.046],[.02,.044]]);
  sleeve(teams[0], [[.014,.045],[.018,.046],[.026,.046],[.029,.044]]);
  sleeve(rubber, [[.03,.045],[.038,.05],[.062,.05],[.066,.046]],1);
  for (let i=0; i<5; i++) sleeve(slate, [[.033+i*.006,.0505],[.036+i*.006,.0505]],1);
  sleeve(trim[0], [[.1,.05],[.112,.055],[.126,.058]]);
  sleeve(teams[0], [[.118,.058],[.129,.062],[.135,.062]]);
  b.oval(night,-.058,-.061,-.204,.043,.043,.06,1,18);
  b.oval(rubber,-.078,-.052,-.2,.024,.036,.053,1,18);
  b.oval(slate,-.09,-.047,-.2,.012,.025,.038,1,18);
  for (let i=0; i<4; i++) {
    const z = -.258+i*.025;
    b.line(night,[-.066,-.061,z],[-.019,-.078,z],.016,1,12);
    b.line(night,[-.02,-.078,z],[.035,-.059,z],.014,1,12);
    b.oval(slate,.038,-.048,z,.015,.025,.012,1);
    b.oval(night,-.087,-.038,z+.018,.014,.019,.011,1,12);
  }
  b.pod(night,[[-.278,.004,.005,-.051,.011],[-.273,.012,.013,-.052,.012],
    [-.254,.015,.017,-.057,.009],[-.243,.014,.016,-.061,.004],
    [-.227,.018,.02,-.067,-.004],[-.218,.018,.021,-.07,-.012],
    [-.194,.023,.027,-.077,-.029],[-.181,.016,.022,-.079,-.044]],18,1);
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
  const cuff=(c,rows)=>b.loft(c,rows,18,0,.91,axis,wrist);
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
    pod.position.set(.214*fit + .006*stride*sin(step) + .077*compact,
      -.216 + .004*stride*cos(step*2) - fill*(comfort ? .024 : .084) - .135*compact,
      -.54 + .012*press - (1-fit)*.12 - .2*compact);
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

function outfit(role, distant = false) {
  const key = role + (distant ? 5 : 0);
  if (costumes.has(key)) return costumes.get(key);
  const b = new Tailor(distant), farm = role >= 2;
  const jersey = farm ? [0x6291a0,0xab7962,0x829479][role-2] : teams[role];
  const shirt = farm ? jersey : role===0 ? 0x213859 : 0x3d3342;
  const dark = farm ? 0x35455b : trim[role];
  const pant = farm ? 0x2c3c51 : 0x27364a;
  const at = i => b.at(i,anchors[i]);
  at(0);
  b.loft(pant,[[-.103,.119,.077],[-.06,.171,.108,0,.018],
    [.015,.168,.123,0,.019],[.075,.147,.098]],12);
  b.loft(night,[[.017,.171,.124,0,.011],[.06,.164,.119,0,.011]],12,1);
  b.tab(alloy,0,.038,-.112,.032,.019,.009,2);
  for(const s of [-1,1]) {
    const leg = s<0 ? 8 : 11, arm = s<0 ? 4 : 6;
    at(leg);
    b.loft(pant,[[-.46,.044,.054],[-.424,.073,.074],[-.39,.078,.085,0,0,.62],
      [-.37,.085,.079,0,0,.98],[-.34,.074,.082],[-.309,.083,.088],
      [-.22,.085,.095],[-.13,.09,.11],[-.041,.093,.113,0,.01],[.02,.067,.087]],10);
    b.tab(farm ? dark : slate,s*.079,-.196,.012,.019,.071,.065);
    b.tab(farm ? pant : night,s*.088,-.148,.012,.016,.027,.068);
    if(!farm) {
      b.tab(jersey,s*.09,-.075,.003,.011,.062,.021);
      b.tab(dark,s*.09,-.27,0,.01,.013,.062);
      b.tab(night,.01*s,.02,.099,.051,.065,.038,1);
      b.loft(jersey,[[-.023,.031,.031,.01*s,.114],[.094,.032,.032,.01*s,.114]],8,2);
      b.loft(snow,[[.094,.034,.034,.01*s,.114],[.117,.033,.033,.01*s,.114]],8,2);
    }
    at(leg+1);
    b.loft(pant,[[-.308,.055,.056],[-.218,.065,.072,0,.018],[-.17,.079,.083,0,.015],
      [-.148,.07,.075],[-.081,.072,.071],[-.056,.076,.081],[0,.071,.078],[.043,.048,.05]],9);
    const cuff = farm ? -.17 : -.287;
    b.loft(rubber,[[-.448,.042,.055],[-.408,.054,.065],[-.356,.05,.057],
      [-.328,.058,.062],[-.304,.054,.057],[cuff,.069,.079,0,.01]],10,1);
    b.loft(farm ? 0x665741 : dark,[[cuff-.026,.069,.077,0,.01],[cuff,.073,.081,0,.01]],10,1);
    if(!farm) {
      b.tab(night,0,-.024,-.056,.068,.084,.04,1,.36);
      b.tab(slate,0,-.019,-.087,.052,.064,.019,1,.42);
      b.tab(jersey,0,.023,-.105,.039,.007,.004);
    }
    at(leg+2);
    b.loft(rubber,[[-.067,.058,.137,0,-.064],[-.049,.062,.14,0,-.064],
      [-.015,.06,.131,0,-.057],[.004,.056,.099,0,-.034],[.044,.052,.061]],9,1,.8);
    b.loft(farm ? 0x504331 : 0x576069,[[-.08,.059,.14,0,-.064],[-.059,.064,.142,0,-.064]],9,1,.8);
    at(arm);
    b.loft(shirt,[[-.338,.045,.05],[-.298,.061,.062],[-.263,.069,.072,0,0,.66],
      [-.244,.06,.064],[-.175,.071,.073],[-.1,.076,.082],[-.045,.083,.089],
      [.013,.078,.081],[.052,.058,.063],[.062,.023,.03]],10);
    b.loft(farm ? dark : snow,[[-.177,.073,.075],[-.153,.075,.078]],10);
    if(!farm) {
      b.loft(jersey,[[-.157,.077,.079],[-.107,.081,.088],[-.063,.089,.092]],10);
      b.loft(dark,[[-.074,.088,.093],[-.062,.09,.093]],10);
      b.tab(night,s*.062,-.016,0,.023,.047,.056,1,.61);
      b.tab(jersey,s*.082,-.019,0,.006,.024,.036,0,.57);
    }
    at(arm+1);
    b.loft(farm ? dark : night,[[-.296,.035,.036],[-.243,.041,.043],
      [-.175,.049,.049],[-.095,.061,.063],[-.033,.06,.058],[.019,.048,.053]],9);
    b.loft(jersey,[[-.238,.044,.044],[-.221,.045,.046]],9);
    if(farm) {
      b.loft(jersey,[[-.12,.056,.061],[-.1,.063,.064],[-.087,.059,.064],
        [-.071,.069,.07],[-.017,.065,.069],[.021,.058,.055]],9);
      b.loft(0xd4bb8d,[[-.307,.039,.05],[-.301,.044,.05],[-.274,.041,.046]],8);
      b.oval(0xeedcb1,0,-.325,0,.029,.056,.047,0,8);
      for(let i=0;i<4;i++) {
        const z = -.032 + .021*i, y = -.395 + .009*Math.abs(i-1);
        b.line(0xeedcb1,[s*.012,-.343,z],[0,y,z],.011,0,6);
        b.line(0xd7be91,[0,y,z],[-s*.027,y+.005,z],.011,0,6,.69);
      }
      b.line(0xeedcb1,[-s*.012,-.311,-.026],[-s*.033,-.352,-.047],.018,0,7,.71);
    } else {
      b.tab(slate,0,-.087,.045,.049,.093,.021,1,.44);
      b.loft(dark,[[-.277,.044,.047],[-.247,.045,.046]],8,1);
    }
  }
  at(1);
  b.loft(shirt,[[-.024,.155,.108],[.013,.164,.116],[.042,.156,.105,0,0,.71],
    [.071,.17,.116],[.115,.158,.104],[.223,.17,.119],[.302,.198,.121,0,-.008],
    [.374,.216,.114],[.421,.205,.098],[.447,.161,.087],[.481,.083,.073]],14);
  b.loft(farm ? 0x975a44 : night,[[.434,.078,.078],[.57,.06,.06]],10);
  if(farm) {
    b.line(dark,[0,.045,-.107],[0,.34,-.133],.009);
    for(let i=0;i<4;i++) b.oval(snow,0,.092+.07*i,-.115-.005*i,.007,.007,.006,0,5);
    for(const s of [-1,1]) {
      b.tab(dark,s*.093,.28,-.111,.046,.044,.009);
      b.tab(jersey,s*.093,.305,-.118,.047,.016,.007);
      b.line(0xe4d6bb,[s*.077,.461,-.046],[s*.043,.374,-.118],.033,0,8,.8);
    }
    b.oval(0xeddebf,0,.431,-.074,.081,.055,.041,0,8);
  } else {
    b.loft(night,[[.098,.164,.123],[.116,.174,.13],[.259,.195,.136],
      [.309,.199,.14],[.38,.168,.132],[.409,.129,.12]],12,1,.87);
    for(const s of [-1,1]) {
      b.line(dark,[s*.123,.345,-.102],[s*.138,.447,-.034],.034);
      b.line(dark,[s*.138,.447,.028],[s*.123,.326,.104],.034);
      b.tab(slate,s*.17,.226,0,.028,.082,.079,1,.48);
      b.tab(jersey,s*.194,.245,0,.01,.011,.06);
      for(const dir of [-1,1]) {
        b.tab(jersey,s*.07,.276,dir*.125,.067,.099,.023,0,.29);
        b.tab(dark,s*.07,.144,dir*.117,.064,.024,.021);
        b.line(snow,[0,.207,dir*.152],[s*.094,.24,dir*.152],.011);
        b.line(snow,[0,.245,dir*.152],[s*.094,.278,dir*.152],.008);
      }
    }
    b.loft(jersey,[[.045,.165,.115],[.072,.177,.122]],12);
    b.loft(dark,[[.429,.104,.102],[.446,.112,.098],[.48,.092,.086]],12);
    at(3);
    inkPod(b,role,false);
  }
  at(2);
  if(farm) farmerHead(b, role); else mask(b, jersey, dark);
  const geo = b.geometry(true);
  costumes.set(key, geo);
  return geo;
}

function mask(b, c, dark) {
  b.loft(night,[[-.007,.052,.055,0,-.051],[.028,.087,.107,0,-.014],
    [.091,.103,.114],[.149,.108,.119],[.199,.092,.106],[.225,.046,.054]],12,1);
  strawHat(b,c,.019,.83);
  b.loft(dark,[[.129,.116,.13],[.15,.114,.128]],12);
  const lateral = new T.Quaternion().setFromAxisAngle(v(0,0,1),-PI/2);
  const curve = [-.111,-.1,-.084,-.062,-.039,-.023,0,.023,.039,.062,.084,.1,.111];
  function lens(c,border,z,finish) {
    b.loft(c,curve.map(x=>{
      const t = Math.abs(x)/.111, h = .042 - .022*t**5 - .016*(1-t)**4;
      return [x*(1+border),h+border*.14,.013,-.114-(.042-h)*.7,z+t*t*.079,.63+.29*t];
    }),10,finish,.48,lateral);
  }
  lens(rubber,.065,-.134,1);
  lens(dark,.031,-.14,2);
  lens(c===teams[0] ? 0x126667 : 0x995127,0,-.144,4);
  b.line(0xc4f8ff,[-.064,.141,-.131],[-.024,.142,-.153],.0017,4,6);
  b.loft(slate,[[.002,.042,.054,0,-.075],[.036,.077,.056,0,-.086],
    [.069,.093,.046,0,-.084],[.088,.055,.042,0,-.095]],9,1,.77);
  b.oval(rubber,0,.049,-.136,.05,.041,.019,1,10);
  for(let i=-3;i<4;i++) b.line(slate,[.009*i,.02,-.151+.001*i*i],
    [.011*i,.073-.005*Math.abs(i),-.153+.0008*i*i],.0023,1,6);
  for(const s of [-1,1]) {
    b.line(c,[s*.073,.042,-.111],[s*.082,.068,-.096],.004);
    b.oval(dark,s*.104,.095,0,.023,.056,.049,1,8);
    b.oval(c,s*.121,.095,-.002,.012,.036,.031,0,8);
  }
}

function strawHat(b, band, rise=0, size=1, straw=0xdeb16a) {
  const w = .242*size;
  b.loft(straw,[[.128+rise,w,w,0,0,.48],[.138+rise,w,w],[.17+rise,.125,.136],
    [.24+rise,.111,.125],[.258+rise,.08,.09],[.264+rise,.042,.051]],24,-1);
  b.loft(band,[[.163+rise,.132,.141],[.206+rise,.122,.134]],20);
  b.loft(0x906338,[[.125+rise,w+.002,w+.002],[.133+rise,w+.003,w+.003]],24,-1);
  for(let j=0;j<3;j++) {
    const h=.218+rise+.011*j, r=.119-.003*j;
    b.loft(0xa47437,[[h,r,r+.012],[h+.003,r,r+.012]],18,-1);
  }
}

function farmerHead(b, role) {
  const skin=[0xc68b67,0xb77754,0xce996f][role-2], hair=role===3 ? 0x77716a : 0x30251f;
  b.loft(skin,[[-.01,.025,.038,0,-.055,.7],[.004,.049,.063,0,-.047],
    [.015,.062,.073,0,-.033],[.039,.07,.084,0,-.028],[.067,.082,.103,0,-.013],
    [.083,.084,.097,0,-.014,.83],[.101,.086,.094,0,-.013,.62],
    [.115,.088,.099,0,-.011,.66],[.167,.086,.097,0,-.005,.58],[.203,.068,.08]],16);
  b.oval(hair,0,.103,.056,.089,.111,.059,0,10);
  for(const s of [-1,1]) {
    b.oval(skin,s*.088,.074,.001,.016,.033,.024,0,7);
    b.oval(hair,s*.078,.126,-.016,.018,.061,.054,0,7);
    b.oval(0x845443,s*.036,.093,-.101,.022,.009,.005,0,7);
    b.oval(0xe7d4b4,s*.035,.093,-.104,.016,.004,.004,0,7);
    b.oval(0x311f1b,s*.034,.094,-.108,.006,.005,.003,0,7);
    b.line(hair,[s*.017,.108,-.109],[s*.043,.113,-.102],.0048);
    b.line(hair,[s*.043,.113,-.102],[s*.063,.105,-.083],.004,0,6,.35);
    b.line(0x8e543e,[s*.016,.059,-.115],[s*.028,.033,-.103],.0012);
    b.oval(0x704231,s*.008,.055,-.126,.005,.002,.002,0,6);
    b.line(0xd1ad6f,[s*.101,.144,-.007],[s*.038,-.028,-.054],.004);
  }
  b.loft(skin,[[.05,.007,.006,0,-.112],[.056,.016,.012,0,-.117],
    [.064,.013,.013,0,-.122],[.085,.01,.009,0,-.111],[.109,.012,.008,0,-.101]],9);
  b.oval(0x824c3f,0,.029,-.112,.018,.003,.003,0,8);
  b.oval(0xaf6b58,0,.025,-.11,.015,.004,.004,0,8);
  const straw = role===3 ? 0xba9156 : 0xe2bb70;
  strawHat(b,0x654126,0,1,straw);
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
  let phase = index*2.4, stride = 0, prone = 0, role = -1;
  function update(a, time, dt) {
    root.visible = a.alive !== false;
    if (!root.visible) return;
    const farm = a.disguised || a.team === 2;
    const next = farm ? 2 + (index % 3) : a.team;
    if (role !== next) {
      role = next;
      body.geometry = outfit(role);
      distant.geometry = outfit(role,true);
      const variation = .026 * sin(index * 31.5);
      root.scale.set(1 - 2*variation, (farm ? .949 : .995) + variation, 1 - variation);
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
    phase += (forward < -.2 ? -1 : 1) * dt * (.35 + speed*3.34);
    const foot = sin(phase)*stride;
    const breath = sin(time*2.9 + index*4);
    const work = farm ? Math.max(0,1-speed*2)*(.49 + .37*sin(2.2*time+index)) : 0;
    const squat = .023 + .024*stride + .06*foot*foot + .083*work;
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
      const thigh = knee*.5 + s*foot*.47;
      bones[l].rotation.set(thigh*(1-prone) + prone*.08,s*-.084,s*(.081+.11*prone));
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
