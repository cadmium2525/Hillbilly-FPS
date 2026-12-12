import * as THREE from 'three';
import { LIMIT, ground, houses, poles, bales } from './map.js';

// Shared, locally generated materials for the farm buildings. Texture sizes
// describe the tile in metres, so plank width stays consistent on every wall.
function surfaces(low, random) {
  const maps = { plain: { w: 1, h: 1, map: null } };
  function make(name, w, h, base, paint, grit) {
    const canvas = document.createElement('canvas'), size = low ? 256 : 512;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.scale(size / 512, size / 512);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);
    const line = (a, b, c, d, color, width) => {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.stroke();
    };
    paint(ctx, line);
    const pixels = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const noise = (random() - .5) * grit;
      for (let j = 0; j < 3; j++) pixels.data[i + j] += noise;
    }
    ctx.putImageData(pixels, 0, 0);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = low ? 2 : 4;
    maps[name] = { w, h, map };
  }
  make('cedar', 2.1, 2.5, '#87684e', (ctx, line) => {
    for (let i = 0; i < 16; i++) {
      const x = i * 32;
      ctx.fillStyle = random() < .45 ? '#38190038' : '#c9bba135';
      ctx.fillRect(x, 0, 32, 512);
      const knot = random() * 512;
      for (let j = 0; j < 33; j++) {
        ctx.beginPath();
        for (let k = 0; k <= 512; k += 6) {
          const curve = Math.sin(k * .04 + i) * 1.5 +
            Math.sign(j - 16) * Math.exp(-((k - knot) ** 2) / 250) * 3;
          ctx.lineTo(x + j + curve, k);
        }
        ctx.strokeStyle = random() < .5 ? '#3216025c' : '#c79e6d44';
        ctx.lineWidth = random() * 1.4;
        ctx.stroke();
      }
      line(x + 2, 0, x + 2, 512, '#cfac7a9c', 1.3);
      line(x, 0, x, 512, '#24170fc9', 2.5);
      for (let y = 30; y < 512; y += 128) {
        ctx.fillStyle = '#241508b9';
        ctx.fillRect(x + 7, y, 2.6, 2.6);
      }
    }
  }, 25);
  make('roof', 2.1, 1.87, '#646a70', (ctx, line) => {
    for (let y = 0; y < 512; y += 64) {
      for (let x = 0; x < 512; x += 64) {
        const wash = ctx.createLinearGradient(x, 0, x + 64, 0);
        for (const [p, c] of [[0, '#313840'], [.12, '#626a73'], [.38, '#9ea5aa'],
          [.6, '#777f89'], [.71, '#333b45'], [.83, '#a7acb2'], [.94, '#646b74'], [1, '#35373a']]) {
          wash.addColorStop(p, c);
        }
        ctx.fillStyle = wash;
        ctx.fillRect(x, y, 64, 64);
        ctx.fillStyle = 'rgba(15,19,26,' + (.04 + .15 * random()) + ')';
        ctx.fillRect(x, y, 64, 64);
      }
      line(0, y + 1, 512, y + 1, '#1c2735cb', 5);
      line(0, y + 5, 512, y + 5, '#1b27343b', 5);
      line(0, y + 62, 512, y + 62, '#c3cdd386', 2.3);
    }
  }, 17);
  make('straw', 1.28, 1.12, '#b6934c', (ctx, line) => {
    const shades = ['#845f2d', '#d5ad5d', '#fee7a1', '#f1c673', '#a47a34', '#685025'];
    for (let i = 0; i < 8500; i++) {
      const x = random() * 512, y = random() * 512, dx = random() * 147 + 15;
      const dy = (random() - .5) * (random() < .06 ? 87 : 26);
      const color = shades[Math.floor(random() * shades.length)], width = 1 + random() * 2;
      for (const px of x + dx > 512 ? [x, x - 512] : [x]) {
        line(px, y, px + dx, y + dy, color, width);
        line(px, y + width, px + dx, y + dy + width, '#34220d56', .91);
      }
    }
  }, 39);
  make('lime', 2.4, 2.4, '#fcf9ed', (ctx, line) => {
    for (let i = 0; i < 430; i++) {
      const x = random() * 512, y = random() * 512;
      line(x, y, x + random(), y + 24 + random() * 54, '#523c2410', random() * 12);
    }
  }, 21);
  make('glass', 1.8, 1.2, '#425262', (ctx, line) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0, '#344951');
    sky.addColorStop(.35, '#91a6a5');
    sky.addColorStop(.6, '#6b827e');
    sky.addColorStop(1, '#314337');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x++) {
      const top = 235 + Math.sin(x * .022) * 35 + Math.sin(x * .082) * 14 + random() * 20;
      line(x, top, x, 490, '#20312b81', 1.2);
      line(x, 0, x, 512, '#eaf2ef15', .7 + Math.sin(x * .15) * .65);
    }
    line(42, -20, -129, 512, '#f0fcff21', 65);
    line(100, -20, -71, 512, '#fcffff16', 19);
  }, 8);
  return maps;
}

// Bake the static geometry by material. The local frame rotates each facade
// towards +Z, including doors, shutters, downpipes and corner trim.
function builder(maps, low) {
  const batches = new Map();
  let ox, oy, oz, c, s;
  function frame(x, y, z, yaw = 0) {
    ox = x; oy = y; oz = z; c = Math.cos(yaw); s = Math.sin(yaw);
  }
  const tint = new THREE.Color();
  function quad(a, b, d, e, color, name = 'plain', uv = null) {
    if (!batches.has(name)) batches.set(name, { pos: [], color: [], uv: [], idx: [] });
    const g = batches.get(name), i = g.pos.length / 3;
    tint.set(color);
    for (const [x, y, z] of [a, b, d, e]) {
      g.pos.push(ox + c * x + s * z, oy + y, oz - s * x + c * z);
      g.color.push(tint.r, tint.g, tint.b);
    }
    if (!uv) {
      const span = (from, to) => Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]);
      const u = span(a, b) / maps[name].w, v = span(a, e) / maps[name].h;
      g.uv.push(0, 0, u, 0, u, v, 0, v);
    } else g.uv.push(...uv);
    g.idx.push(i, i+1, i+2, i, i+2, i+3);
  }
  function box(x, y, z, w, h, d, color, name) {
    const l = x-w/2, r = x+w/2, b = y-h/2, t = y+h/2, n = z-d/2, f = z+d/2;
    quad([l,b,f],[r,b,f],[r,t,f],[l,t,f],color,name);
    quad([r,b,n],[l,b,n],[l,t,n],[r,t,n],color,name);
    quad([r,b,f],[r,b,n],[r,t,n],[r,t,f],color,name);
    quad([l,b,n],[l,b,f],[l,t,f],[l,t,n],color,name);
    quad([l,t,f],[r,t,f],[r,t,n],[l,t,n],color,name);
    quad([l,b,n],[r,b,n],[r,b,f],[l,b,f],color,name);
  }
  function pipe(a, b, radius, color, sides = low ? 5 : 8, endRadius = radius) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const axis = B.clone().sub(A).normalize();
    const left = new THREE.Vector3(0, 1, 0);
    if (Math.abs(axis.y) > .95) left.set(1, 0, 0);
    left.cross(axis).normalize();
    const up = axis.clone().cross(left);
    let p, q;
    for (let i = 0; i <= sides; i++) {
      const angle = Math.PI * 2 * i / sides;
      const offset = left.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
      const u = A.clone().addScaledVector(offset, radius).toArray();
      const v = B.clone().addScaledVector(offset, endRadius).toArray();
      if (i) quad(p, u, v, q, color);
      p = u; q = v;
    }
  }
  function bake(scene) {
    const group = new THREE.Group();
    group.name = 'Farm • buildings and field boundaries';
    for (const [key, batch] of batches) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.pos, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uv, 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(batch.color, 3));
      geometry.setIndex(batch.idx);
      geometry.computeVertexNormals();
      const material = new THREE.MeshLambertMaterial({
        map: maps[key].map, vertexColors: true, side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'Farm • ' + key;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    scene.add(group);
    return group;
  }
  return { frame, quad, box, pipe, bake };
}

const wood = 0x50382a, trim = 0x372b24, iron = 0x36434a, slate = 0x525967;

function joinery({ box, quad }, x, z, width, door, far) {
  const bottom = door ? .24 : .92, top = 2.25;
  const h = top - bottom, y = bottom + h / 2;
  const l = x - width/2, r = x + width/2;
  const glass = door ? .85 : bottom;
  const u = x * .24;
  box(x, y, z + .036, width + .12, h + .12, .09, trim);
  if (door) box(x, y, z + .084, width, h, .035, 0xb3a69a, 'cedar');
  quad([l,glass,z+.104],[r,glass,z+.104],[r,top,z+.104],[l,top,z+.104],
    0xd6e0db,'glass',[u,0,u+.8,0,u+.8,1,u,1]);
  if (far) {
    box(x,y,z+.117,.085,h+.02,.05,wood);
    box(x,y+.12,z+.12,width,.062,.039,wood);
    return;
  }
  for (const px of [l, x, r]) box(px, y, z + .119, .058, h + .12, .056, wood);
  for (const py of [bottom, (glass + top)/2, top]) box(x, py, z + .113, width, .048, .046, trim);
  if (door) {
    for (let j = 1; j < 12; j++) box(l + width * j/12, y, z+.12, .022, h, .032, wood);
    for (const side of [-1, 1]) box(x + side*.066, 1.11, z+.172, .027, .22, .048, 0x9a8158);
    box(x, .165, z+.14, width + .19, .17, .32, 0x9c9686, 'lime');
  } else {
    for (const side of [-1, 1]) box(x + side*width/4, y, z+.12, .024, h, .033, wood);
    box(x, bottom - .08, z+.09, width + .22, .08, .22, wood);
  }
  box(x, top + .11, z+.1, width + .22, .09, .21, wood);
  box(x, top + .17, z+.12, width + .28, .04, .28, iron);
}

function machinery({ box, pipe }, x, z) {
  // Farmhouse wall-mounted condenser, fan guard and conduit.
  box(x, .6, z+.15, .91, .58, .245, 0xc7c6b7, 'lime');
  box(x-.12, .60, z+.281, .5, .5, .012, 0x64685f);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = a + Math.PI / 6;
    const point = f => [x-.12+.216*Math.cos(f), .6+.216*Math.sin(f), z+.299];
    pipe(point(a), point(b), .018, 0xb7b8a9, 4);
  }
  for (let i = -5; i <= 5; i++) {
    box(x-.12, .6 + i*.04, z+.299, .49, .014, .02, 0xb1b4a5);
  }
  box(x+.26, .72, z+.276, .135, .065, .018, 0x38557c);
  for (const side of [-1,1]) box(x+.32*side, .28, z+.14, .115, .09, .26, 0x746f61);
  pipe([x+.53,.53,z+.119],[x+.53,2.64,z+.119],.039,0xc4c1b0);
  box(x+.53,1.7,z+.12,.19,.28,.15,0x88918c);
  box(x+.53,1.719,z+.196,.13,.09,.014,0x263a3c);
}

function barnDoors({box, pipe}, width, face, low) {
  const size = width * .424, px = -width/4;
  const l = px - size/2, r = px + size/2;
  box(px, 1.3, face+.089, size+.15, 2.41, .093, trim);
  for (const side of [-1,1]) {
    const mid = px + side * size/4;
    box(mid, 1.3, face+.135, size/2-.05, 2.3, .073, 0xc89c7c, 'cedar');
    for (const py of [.29,1.4,1.83,2.35]) box(mid, py, face+.185, size/2-.05, .106, .068, wood);
    for (const py of [.32,2.31]) box(mid + side*.66, py, face+.223, .32, .085, .038, iron);
    for (const sign of [-1,1]) box(mid + sign*(size/4-.072), 1.31, face+.185,.092,2.31,.068,wood);
    pipe([mid-side*.693,1.13,face+.236],[mid-side*.693,1.37,face+.236],.021,0xa58767,6);
    for (let j = 0; j < (low ? 5 : 8); j++) {
      box(mid, 2.22 - j*(low ? .068 : .045), face+.192, size/2-.27, .027, .037, trim);
    }
  }
  pipe([l-.057,2.46,face+.196],[r+.057,2.46,face+.196],.034,iron);
  box(px, .16, face+.14, size+.24, .14, .309, 0x7a7971, 'lime');
}

function blind({box, pipe}, x, z, width, low) {
  const strips = low ? 12 : 28;
  for (let i = 0; i < strips; i++) {
    const color = [0xb89d74,0xcbae76,0xb79561,0xb79872][i%4];
    box(x, 2.24 - i*.91/strips, z+.205, width, .85/strips, .014, color);
  }
  for (const side of [-1,1]) {
    box(x + width*.33*side, 1.8, z+.223, .011, 1, .019, 0x79634c);
  }
  pipe([x-width/2,1.32,z+.221],[x+width/2,1.32,z+.221],.056,0x96744d);
}

function house(g, spec, i, low, far = false) {
  const { x, y, z, w, d, h } = spec;
  const { frame, box, pipe, quad } = g;
  const shed = !far && i === 2;
  const eave = h - 1.59, top = h - .12, body = eave + .18;
  const roof = [0xd2d6dc, 0xd39c7e, 0xa1b4c5][i % 3];
  const timber = [0xcac0aa, 0xf4e3ce, 0xb6babc][i % 3];
  const W = w/2+.54, D = d/2+.60;
  frame(x,y,z);
  box(0, -.115, 0, w+.023, .77, d+.023, 0x827e70, 'lime');
  box(0, body/2+.12, 0, w, body-.24, d, shed ? 0xc2af95 : 0xded4be, shed ? 'cedar' : 'lime');
  box(0, .56, 0, w+.046, .64, d+.046, timber, 'cedar');
  box(0, .87, 0, w+.105, .074, d+.105, trim);
  box(0, 2.49, 0, w+.11, .136, d+.11, wood);
  box(0, body-.089, 0, w+.16, .14, d+.16, trim);
  for (const sign of [-1,1]) {
    for (const side of [-1,1]) box(sign*w/2, body/2, side*d/2, .181, body, .181, trim);
  }
  for (let side = 0; side < 4; side++) {
    frame(x,y,z,Math.PI*side/2);
    const width = side % 2 ? d : w, face = (side % 2 ? w : d)/2;
    const count = side % 2 ? 3 : 4, module = width / count;
    if (shed && side === 0) barnDoors(g, width, face, low);
    for (let j = 0; j < count; j++) {
      if (shed && side === 0 && j < 2) continue;
      const center = module * (j+.5) - width/2;
      if (!far && j > 0) box(center-module/2, 1.5, face, .122, 2.65, .14, wood);
      if ((j === count-1 && side !== 0) || (j === 0 && side % 2)) {
        box(center, 1.6, face+.01, module-.06, 1.38, .032, timber, 'cedar');
        if (!far && j > 0 && side % 2) machinery(g, center, face);
      } else {
        const door = side === 0 && j === 1 || i === 1 && side === 3 && j === 1;
        joinery(g, center, face, module * .78, door, far);
        if (!far && i === 1 && side === 0 && j > 1) blind(g,center,face,module*.82,low);
      }
    }

    if (side % 2 === 0) {
      // The two broad slopes overlap the gables and cast deep eave shadows.
      const uvW = 2*W/2.1, uvH = Math.hypot(D, top - eave)/1.87;
      quad([-W,eave,D],[W,eave,D],[W,top,0],[-W,top,0], roof,
        'roof',[0,0,uvW,0,uvW,uvH,0,uvH]);
      box(0,eave-.085,D-.09,2*W,.15,.18,trim);
      pipe([-W,eave-.009,D+.03],[W,eave-.009,D+.03],.059,iron);
      if (!far) {
        const drain = w/2 - .3;
        pipe([drain,eave-.05,D],[drain,eave-.35,face+.14],.046,iron);
        pipe([drain,eave-.35,face+.14],[drain,.22,face+.14],.051,iron);
        for (const k of [.64,1.63,2.32]) box(drain,k,face+.112,.137,.051,.18,0x979687);
        const rows = Math.floor(2*W/.2625);
        for (let j = 0; j < rows; j++) {
          const px = -W + .2625*(j+.83);
          pipe([px,eave,D+.034],[px,top,0],.037,slate,low ? 4 : 6);
          if (!low) box(px, eave-.017, D+.038, .104, .082, .038, 0x63666b);
        }
        for (let j = 0; j < width/.51; j++) {
          box(-width/2+.51*j, eave-.07, face+.25, .074, .09, .47,wood);
        }
      }
    } else {
      const peak = top - .03;
      // Plaster gable with exposed rafters and a cedar louvred loft vent.
      quad([-d/2,body-.05,face],[d/2,body-.05,face],
        [.001,peak,face],[-.001,peak,face],0xccc2ae,'lime');
      for (const sign of [-1,1]) {
        pipe([D*sign,eave-.062,W-.05],[0,top-.062,W-.05],.096,trim,6);
        pipe([D*sign,eave+.018,W],[0,top+.018,W],.058,slate,6);
        pipe([d/2*sign,body-.02,face+.017],[0,peak-.05,face+.017],.075,wood,6);
      }
      box(0,body+.55,face,.12,1.12,.145,wood);
      box(0,body+.34,face+.095,.94,.48,.104,trim);
      if (!far) {
        for (let j = -2; j <= 2; j++) box(0,body+.34+.079*j,face+.156,.84,.042,.055,0x86664e);
        for (const sign of [-1,1]) box(1.37*sign,body+.295,face+.02,.091,.59,.11,wood);
      }
    }
  }
  frame(x,y,z);
  box(0,top+.03,0,2*W+.28,.147,.22,slate);
  pipe([-W-.15,top+.1,0],[W+.15,top+.1,0],.062,iron);
  for (const sign of [-1,1]) {
    box((W+.13)*sign,top+.059,0,.07,.195,.293,iron);
    if (!far) box((W+.135)*sign,top+.136,0,.084,.123,.158,slate);
  }
}

function villageHouse(g, x, z, i) {
  const y = ground(x,z) - .2;
  const w = 8 + (i%3), d = 6.4, h = 4.55;
  const tall = i === 0 || i === 3;
  const upper = tall ? 2.5 : 0;
  if (tall) {
    g.frame(x,y,z);
    g.box(0,1.09,0,w+.74,3,d+.63,0xb6a48f,'cedar');
    g.box(0,2.54,0,w+1.4,.168,d+1.37,slate);
    for (let side = 0; side < 4; side++) {
      g.frame(x,y,z,Math.PI*side/2);
      const width = side%2 ? d+.63 : w+.74, face = (side%2 ? w+.74 : d+.63)/2;
      for (const dx of [-.319,0,.319]) joinery(g,dx*width,face,.264*width,dx === 0,true);
    }
  }
  house(g,{ x, y: y+upper, z, w, d, h }, i, true, true);
}

function strawStack({ frame, quad, box }, bale, low, random) {
  const { x, y, z, w, h, d } = bale;
  frame(x, y, z, w > d ? 0 : Math.PI/2);
  const width = Math.max(w,d), depth = Math.min(w,d);
  // Sleepers support the bottom course where an embankment slopes away.
  box(0,-.14,0,width-.12,.305,depth-.12,0x978e7d,'cedar');
  // Two courses of bound straw, with a staggered seam and softened edges.
  for (let row = 0; row < 2; row++) {
    const seam = width * (.43 + .14 * row);
    for (let part = 0; part < 2; part++) {
      const l = (part ? seam : 0) - width/2;
      const r = (part ? width : seam) - width/2;
      const t = (row + 1) * h/2, b = row * h/2;
      const half = depth/2 - random()*.026;
      const cut = .044 + random()*.032;
      const color = [0xe1d4b7, 0xfff4d9, 0xf5ebda, 0xf9e9bc][Math.floor(random()*4)];
      const ring = (y, inset) => {
        const a = l + inset, c = r - inset, d = half - inset;
        return [[a+cut,y,d],[c-cut,y,d],[c,y,d-cut],[c,y,-d+cut],
          [c-cut,y,-d],[a+cut,y,-d],[a,y,-d+cut],[a,y,d-cut]];
      };
      const bottom = ring(b,.04), lower = ring(b+.067,0);
      const upper = ring(t-.067,0), top = ring(t,.04);
      for (let j = 0; j < 8; j++) {
        const k = (j+1)%8;
        quad(bottom[j],bottom[k],lower[k],lower[j],0xa48a62,'straw');
        quad(lower[j],lower[k],upper[k],upper[j],color,'straw');
        quad(upper[j],upper[k],top[k],top[j],color,'straw');
      }
      quad(top[0],top[1],top[4],top[5],color,'straw');
      quad(top[1],top[2],top[3],top[4],color,'straw');
      quad(top[6],top[7],top[0],top[5],color,'straw');
      for (const ratio of [.22,.78]) {
        const px = l + ratio*(r-l);
        box(px,t-.004,0,.031,.017,2*half-.04,0x746042);
        for (const sign of [-1,1]) {
          const face = sign * (half+.006);
          quad([px-.017,b+.021,face],[px+.017,b+.021,face],[px+.017,t-.029,face],[px-.017,t-.029,face],0x483e2d);
          quad([px-.008,b+.021,face+sign*.003],[px+.008,b+.021,face+sign*.003],
            [px+.008,t-.029,face+sign*.003],[px-.008,t-.029,face+sign*.003],0xb2a481);
          box(px,t-.02,sign*(half-.012),.034,.046,.061,0x796241);
        }
      }
      for (let j = 0; j < (low ? 6 : 18); j++) {
        const px = l + .08 + (r-l-.16)*random(), py = b + .12 + (t-b-.2)*random();
        const pz = (j%2 ? -1 : 1) * (half+.008);
        const dx = (random()-.5)*.27, dy = (random()-.5)*.147;
        quad([px,py,pz],[px+dx,py+dy,pz*1.083],[px+dx,py+dy+.005,pz*1.083],
          [px,py+.01,pz],j%3 ? 0xf0d79a : 0xab8144);
      }
    }
  }
}

function utilities({ frame, box, pipe }, low) {
  const line = 0x26282b, insulator = 0xe3e3d8;
  const end = z => ({ ...poles[0], z, y: ground(poles[0].x,z)-.1 });
  const chain = [end(-53), ...poles, end(49)];
  for (const { x, y, z, h } of chain) {
    frame(x,y,z);
    pipe([0,-.36,0],[0,h,0],.177,0x9b9788,low ? 8 : 12,.12);
    box(0,h-.06,0,.214,.116,.214,0x797b77);
    for (let i = 0; i < 7; i++) {
      pipe([0,.5+i*.117,0],[0,.5+(i+1)*.117,0],.182,i%2 ? 0xe4b737 : line,10);
    }
    for (const py of [h-.83,h-2.3]) {
      box(0,py,0,2.52,.093,.105,iron);
      box(0,py,0,.311,.184,.311,iron);
      for (const side of [-1,1]) pipe([0,py-.63,0],[side*.96,py,0],.023,iron,4);
    }
    const terminals = [[-1.12,h-.83],[0,h],[1.12,h-.83],[-.96,h-2.3],[.96,h-2.3]];
    for (const [px, py] of terminals) {
      pipe([px,py,0],[px,py+.255,0],.048,insulator,6);
      for (const rise of [.081,.159]) {
        pipe([px,py+rise,0],[px,py+rise+.043,0],.091,insulator,6,.063);
      }
    }
    box(.16,4.13,0,.085,.436,.203,0xe7e0c9);
    box(.203,4.26,0,.008,.073,.184,0x245276);
    if (!low) {
      for (let i = 0; i < 13; i++) {
        const side = i%2 ? 1 : -1;
        pipe([0,2.5+i*.36,0],[0,2.5+i*.36,side*.303],.015,0x656361,5);
      }
      pipe([-.5,5.18,.32],[-.5,5.89,.32],.26,0x828987,10);
      pipe([-.5,5.86,.32],[-.5,5.93,.32],.287,0x596564,10,0);
      box(-.26,5.17,.19,.87,.089,.58,iron);
    }
  }
  frame(0,0,0);
  for (let j = 1; j < chain.length; j++) {
    const a = chain[j-1], b = chain[j];
    for (const [offset,height] of [[-1.12,7.42],[0,8.25],[1.12,7.42],[-.96,5.95],[.96,5.95]]) {
      const steps = low ? 8 : 12;
      let prev;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const sag = t * (1-t) * (height < 6 ? 3.15 : 2.08);
        const p = [a.x + offset, a.y + (b.y-a.y)*t + height - sag, a.z + (b.z-a.z)*t];
        if (prev) pipe(prev,p,height < 6 ? .023 : .015,line,3);
        prev = p;
      }
    }
  }
}

function boundary({ frame, box, pipe, quad }) {
  const extent = LIMIT + .36;
  frame(0,0,0);
  for (const sx of [-1,1]) {
    for (const alongX of [false,true]) {
      let prev;
      for (let i = 0; i <= 12; i++) {
        const offset = extent * (i/6-1);
        const x = alongX ? offset : sx*extent, z = alongX ? sx*extent : offset;
        const y = ground(x,z);
        const p = [x,y+1.11,z];
        if (alongX || (i > 0 && i < 12)) {
          box(x,y+.52,z,.09,1.33,.09,0xa7947a,'cedar');
          box(x,y+1.135,z,.091,.081,.091,0xe5d7ac);
        }
        if (prev) {
          const mid = [(x+prev[0])/2,(p[1]+prev[1])/2-.23,(z+prev[2])/2];
          pipe(prev,mid,.014,0xd1ceb7,4);
          pipe(mid,p,.014,0xd1ceb7,4);
          const [a,b,c] = mid, dx = alongX ? .142 : 0, dz = alongX ? 0 : .142;
          quad([a-dx,b,c-dz],[a+dx,b,c+dz],[a+.01,b-.28,c+.019],[a,b-.28,c+.015],
            i%2 ? 0xea8e4b : 0xeee3be);
        }
        prev = p;
      }
    }
  }
}

export function addFarm(scene, low = false) {
  let seed = 682251;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const g = builder(surfaces(low,random), low);
  houses.forEach((spec, i) => house(g,spec,i,low));
  bales.forEach(spec => strawStack(g,spec,low,random));
  utilities(g,low);
  boundary(g);
  for (const [i,[x,z]] of [[-11,-42],[24,-43],[43,18],[-43,-21],[-19,42]].entries()) {
    villageHouse(g,x,z,i);
  }
  return g.bake(scene);
}
