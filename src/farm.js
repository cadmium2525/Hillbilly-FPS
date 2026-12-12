import * as THREE from 'three';
import { LIMIT, ground, houses, villageHouses, poles, bales } from './map.js';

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
  make('stone', 2.84, 2.3, '#55574b', (ctx, line) => {
    // Staggered rough-cut stone retaining walls, with light along the exposed lip.
    const shades = ['#88867a','#99998b','#8e9185','#adaba0','#a19c8a','#777b75'];
    for (let j=0;j<8;j++) {
      for (let k=0;k<5;k++) {
        const x = k*102.4+(j%2)*51.2, y = j*64;
        const color = shades[Math.floor(random()*shades.length)];
        for (const left of x>409 ? [x,x-512] : [x]) {
          const top=y+3, bottom=y+62;
          ctx.beginPath();
          ctx.moveTo(left+2,top+6);ctx.lineTo(left+8,top);ctx.lineTo(left+95,top);
          ctx.lineTo(left+100,top+7);ctx.lineTo(left+100,bottom-8);
          ctx.lineTo(left+91,bottom);ctx.lineTo(left+10,bottom);ctx.lineTo(left+2,bottom-8);
          ctx.closePath();ctx.fillStyle=color;ctx.fill();
          line(left+9,top+2,left+95,top+2,'#f6eed64d',3);
          line(left+11,bottom-2,left+92,bottom-2,'#34352e65',3);
        }
      }
    }
    for (let j=0;j<1800;j++) {
      const x=random()*512, y=random()*512;
      line(x,y,x+random()*10,y+random()*4,'#403c2a20',1+random()*5);
    }
  }, 32);
  make('hydrangea',1,1,'#0000',(ctx,line) => {
    // Cut-out sprays preserve small petals without hundreds of tiny meshes.
    for(let i=0;i<45;i++) {
      const x=256+Math.sin(i*2.4)*(72+random()*102),y=207+random()*230;
      line(256,506,x,y,'#3f682d',7);
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(Math.atan2(y-478,x-256)+(random()-.5)*1.23);
      const leaf=ctx.createLinearGradient(0,-37,0,36);
      leaf.addColorStop(0,'#839548');leaf.addColorStop(.45,'#436d34');leaf.addColorStop(1,'#1c4728');
      ctx.fillStyle=leaf;
      ctx.beginPath();ctx.moveTo(-41,0);
      ctx.bezierCurveTo(-9,-43,52,-43,85,0);ctx.bezierCurveTo(54,27,-8,45,-41,0);
      ctx.fill();
      line(-39,0,81,0,'#9eae4b',2.1);
      for(let j=0;j<5;j++) {
        const px=j*17-27;line(px,0,px+25,23,'#8ca04d9e',1.8);line(px,0,px+25,-23,'#a0ac4994',1.8);
      }
      ctx.restore();
    }
    for(const [cx,cy,r] of [[135,207,94],[348,189,106],[232,114,95],[231,241,88]]) {
      line(256,414,cx,cy,'#3e712e',5);
      for(let i=0;i<160;i++) {
        const phi=i*2.39996, radius=Math.sqrt(1-i/161)*r*.86;
        const x=cx+Math.cos(phi)*radius,y=cy+Math.sin(phi)*radius;
        const hue=216+random()*32, lightness=32+random()*21+(1-radius/r)*23;
        ctx.fillStyle='hsl('+hue+',55%,'+lightness+'%)';
        ctx.save();ctx.translate(x,y);ctx.rotate(random()*Math.PI);
        for(let j=0;j<4;j++) {
          ctx.rotate(Math.PI/2);ctx.beginPath();ctx.ellipse(0,6,4.6,7.5,0,0,Math.PI*2);ctx.fill();
        }
        ctx.restore();ctx.fillStyle='#e6e8d9';ctx.fillRect(x-1.5,y-1.5,3,3);
      }
    }
  }, 7);
  make('glass', 1.8, 1.2, '#425262', (ctx, line) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0, '#293747');
    sky.addColorStop(.26, '#698493');
    sky.addColorStop(.53, '#b9c7c1');
    sky.addColorStop(1, '#465748');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x++) {
      const top = 216 + Math.sin(x*Math.PI/64) * 27 + Math.sin(x*Math.PI/16) * 12 + random() * 14;
      line(x, top, x, 512, '#1d322a9b', 1.4);
      line(x, 0, x, 512, '#dee5d723', .7 + Math.sin(x * Math.PI/12.8) * .65);
    }
    const curtain=ctx.createLinearGradient(0,0,0,512);
    curtain.addColorStop(0,'#ebe9db72');curtain.addColorStop(1,'#c3b59b36');
    for(const offset of [0,256]) {
      for(let x=0;x<103;x+=3) {
        line(offset+x,0,offset+x,512,curtain,3);
        line(offset+x,0,offset+x,512,'#272a2e34',1+Math.sin(x*.24));
      }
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
      const shade = shadeAt ? shadeAt(x, y, z) : 1;
      g.color.push(tint.r*shade, tint.g*shade, tint.b*shade);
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
        map: maps[key].map, vertexColors: true, side: THREE.DoubleSide,
        alphaTest: key==='hydrangea' ? .36 : 0
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'Farm • ' + key;
      if (key !== 'hydrangea') mesh.userData.paintSurface = 'farm';
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    scene.add(group);
    return group;
  }
  let shadeAt;
  return { frame, quad, box, pipe, bake, shade(fn) { shadeAt = fn; } };
}

const wood = 0x50382a, trim = 0x372b24, iron = 0x36434a, slate = 0x525967;

function joinery({ box, quad }, x, z, width, door, far) {
  const bottom = door ? .24 : .92, top = 2.25;
  const h = top - bottom, y = bottom + h / 2;
  const l = x - width/2, r = x + width/2;
  const glass = door ? .85 : bottom;
  const u = x * .145;
  box(x, y, z + .036, width + .12, h + .12, .09, trim);
  if (door) box(x, y, z + .084, width, h, .035, 0xb3a69a, 'cedar');
  quad([l,glass,z+.109],[r,glass,z+.109],[r,top,z+.109],[l,top,z+.109],
    (x>0 ? 0xb8c2c8 : 0xeeeade),'glass',[u,.01,u+.78,.01,u+.78,.99,u,.99]);
  if (far) {
    box(x,y,z+.117,.085,h+.02,.05,wood);
    box(x,y+.12,z+.12,width,.062,.039,wood);
    return;
  }
  for (const px of [l, x, r]) box(px, y, z + .119, .058, h + .12, .056, wood);
  for (const py of [bottom, (glass + top)/2, top]) box(x, py, z + .113, width, .048, .046, trim);
  if (door) {
    for (let j = 1; j < 12; j++) if (j !== 6) box(l + width * j/12, y, z+.12, .022, h, .032, wood);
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

function streetSide({x,z}) {
  return Math.abs(z)>Math.abs(x) ? (z<0 ? 0 : 2) : (x<0 ? 1 : 3);
}

function house(g, spec, i, low, far = false, upper = false) {
  const { x, y, z, w, d, h } = spec;
  const { frame, box, pipe, quad } = g;
  const shed = !far && (i === 2 || i === 5);
  const eave = h - 1.59, top = h - .12, body = eave + .18;
  const hip = far && (i===0 || i===4) ? 2.4 : 0;
  const street = streetSide(spec);
  const roof = [0xd2d6dc, 0xd39c7e, 0xa1b4c5][i % 3];
  const timber = [0xcac0aa, 0xf4e3ce, 0xb6babc][i % 3];
  const W = w/2+.54, D = d/2+.60;
  frame(x,y,z);
  // Ambient occlusion under the eaves and sill, also present on mobile when
  // directional shadows are off. Tile faces remain directly sunlit.
  g.shade((_,py) => py<.36 ? .56 : py>1.98 && py<eave ? .68 : 1);
  if (!upper) box(0, -.21, 0, w+.096, 1.07, d+.096, 0xe7e2cc, 'stone');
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
    const front = side===street, detailed = !far || front;
    const count = side % 2 ? 3 : 4, module = width / count;
    if (shed && side === 0) barnDoors(g, width, face, low);
    for (let j = 0; j < count; j++) {
      if (shed && side === 0 && j < 2) continue;
      const center = module * (j+.5) - width/2;
      if (j>0 && (detailed || !low)) box(center-module/2, 1.5, face, .122, 2.65, .14, wood);
      if ((j === count-1 && side !== 0) || (j === 0 && side % 2)) {
        box(center, 1.6, face+.01, module-.06, 1.38, .032, timber, 'cedar');
        if (j > 0 && side % 2 && (!far || front && !upper && !low)) machinery(g, center, face);
      } else {
        const door = far ? front && !upper && j===1 : side === 0 && j === 1 || i === 1 && side === 3 && j === 1;
        joinery(g, center, face, module * .78, door, !detailed);
        if (!far && (i === 1 || i === 3 || i === 4) && side === 0 && j > 1) blind(g,center,face,module*.82,low);
        if (far && front && !door && (j+i)%3===0) blind(g,center,face,module*.81,true);
      }
    }

    if (side % 2 === 0) {
      // The two broad slopes overlap the gables and cast deep eave shadows.
      const uvW = 2*W/2.1, uvH = Math.hypot(D, top - eave)/1.87, cut = hip/2.1;
      quad([-W,eave,D],[W,eave,D],[W-hip,top,0],[-W+hip,top,0], roof,
        'roof',[0,0,uvW,0,uvW-cut,uvH,cut,uvH]);
      box(0,eave-.085,D-.09,2*W,.15,.18,trim);
      pipe([-W,eave-.009,D+.03],[W,eave-.009,D+.03],.059,iron);
      if (detailed) {
        const drain = w/2 - .184;
        pipe([drain,eave-.05,D],[drain,eave-.35,face+.14],.046,iron);
        pipe([drain,eave-.35,face+.14],[drain,upper ? .05 : .22,face+.14],.051,iron);
        for (const k of [.64,1.63,2.32]) box(drain,k,face+.112,.137,.051,.18,0x979687);
        const rows = far ? 0 : Math.floor(2*W/.2625);
        for (let j = 0; j < rows; j++) {
          const px = -W + .2625*(j+.83);
          pipe([px,eave,D+.034],[px,top,0],.037,slate,low ? 4 : 6);
          if (!low) box(px, eave-.017, D+.038, .104, .082, .038, 0x63666b);
        }
        for (let j = 0; j < width/.51; j++) {
          box(-width/2+.51*j, eave-.07, face+.25, .074, .09, .47,wood);
        }
      }
    } else if (hip) {
      const v=Math.hypot(top-eave,hip)/1.87;
      quad([-D,eave,W],[D,eave,W],[.001,top,W-hip],[-.001,top,W-hip],roof,
        'roof',[0,0,2*D/2.1,0,D/2.1,v,D/2.1,v]);
      box(0,eave-.085,W-.09,2*D,.15,.18,trim);
      pipe([-D,eave-.009,W+.03],[D,eave-.009,W+.03],.059,iron);
      for (const sign of [-1,1]) {
        pipe([D*sign,eave+.015,W],[0,top+.015,W-hip],.094,slate);
        box(D*sign,eave+.04,W,.141,.07,.14,iron);
      }
    } else {
      const peak = top - .03;
      // Plaster gable with exposed rafters and a cedar louvred loft vent.
      quad([-d/2,body-.05,face+.009],[d/2,body-.05,face+.009],
        [.001,peak,face+.009],[-.001,peak,face+.009],0xccc2ae,'lime');
      for (const sign of [-1,1]) {
        pipe([D*sign,eave-.062,W-.05],[0,top-.062,W-.05],.096,trim,6);
        pipe([D*sign,eave+.018,W],[0,top+.018,W],.058,slate,6);
        pipe([d/2*sign,body-.02,face+.017],[0,peak-.05,face+.017],.075,wood,6);
      }
      box(0,body+.55,face,.12,1.12,.145,wood);
      box(0,body+.34,face+.095,.94,.48,.104,trim);
      if (detailed || !low) {
        for (let j = -2; j <= 2; j++) box(0,body+.34+.079*j,face+.156,.84,.042,.055,0x86664e);
        for (const sign of [-1,1]) box(1.37*sign,body+.295,face+.02,.091,.59,.11,wood);
      }
    }
  }
  frame(x,y,z);
  const ridge=W-hip;
  box(0,top+.03,0,2*ridge+.28,.147,.22,slate);
  pipe([-ridge-.15,top+.1,0],[ridge+.15,top+.1,0],.062,iron);
  for (const sign of [-1,1]) {
    box((ridge+.13)*sign,top+.059,0,.07,.195,.293,iron);
    if (!far) box((ridge+.135)*sign,top+.136,0,.084,.123,.158,slate);
  }
  g.shade(null);
}

// Houses just outside the field can still be approached to within a few metres.
// Their street-facing rooms and gardens receive more geometry than their backs.
function balcony({box,quad,pipe}, width, face, low, variant) {
  const extent = width*.39, rail = face+.77;
  box(0,2.81,face+.38,extent*2+.15,.13,.82,0x534537);
  box(0,2.91,rail,extent*2,.11,.063,iron);
  box(0,3.78,rail,extent*2+.06,.08,.078,iron);
  const columns=Math.ceil(extent*2/(low ? .21 : .142));
  for(let j=0;j<=columns;j++) {
    const x=extent*(2*j/columns-1);
    quad([x-.021,2.95,rail],[x+.021,2.95,rail],[x+.021,3.74,rail],[x-.021,3.74,rail],0x51493e);
  }
  for(const sign of [-1,1]) {
    box(sign*extent,3.34,rail,.078,.93,.095,iron);
    box(sign*extent,3.78,face+.4,.064,.079,.75,iron);
    pipe([sign*extent*.78,5.42,face+.46],[sign*extent*.78,4.66,face+.46],.022,iron,4);
  }
  pipe([-extent*.94,4.66,face+.46],[extent*.94,4.66,face+.46],.022,0xc1c6c4,6);
  // Folded cotton towels clipped to a drying pole behind the railing.
  const colors=variant ? [0xe1dfca,0x8aadb9,0xccccaa] : [0x87b8c2,0xfff8e8,0xc3b6a4];
  for(let j=0;j<3;j++) {
    const center=(j-1)*.74+(variant?-.49:.63), bottom=3.89-j*.071;
    const sample=(u,v)=>[center+(u-.5)*(.61+.032*v),
      4.69+(bottom-4.69)*v+.023*v*Math.sin(u*12),
      face+.49+.015*Math.cos(u*18)+v*(.049+.029*Math.cos(u*15+j))];
    for(let k=0;k<9;k++) {
      const a=k/9,b=(k+1)/9;
      quad(sample(a,0),sample(b,0),sample(b,.85),sample(a,.85),colors[j]);
      quad(sample(a,.85),sample(b,.85),sample(b,.88),sample(a,.88),j===1?0x889da8:0xefebd6);
      quad(sample(a,.88),sample(b,.88),sample(b,1),sample(a,1),colors[j]);
    }
    for(const side of [-1,1]) box(center+side*.25,4.69,face+.513,.034,.094,.036,0x637688);
  }
}

function veranda(g, width, face, door, i, low) {
  const { box, quad, pipe }=g;
  const left=-width/2+.18,right=width/2-.18;
  const edge=face+(i===0||i===3 ? .89 : .77);
  // Tiled porch canopy, posts, exposed rafters and projecting timber deck.
  quad([left,2.45,edge],[right,2.45,edge],[right,2.71,face],[left,2.71,face],0xb2bac1,'roof');
  box(0,2.4,edge-.019,right-left,.116,.121,trim);
  box(0,2.44,edge+.013,right-left,.051,.123,slate);
  for(const px of [left+.14,door-.99,right-.14]) {
    box(px,1.36,edge-.093,.093,2.29,.096,wood);
    box(px,.36,edge-.093,.148,.26,.148,0xbcb5a5,'stone');
    pipe([px,2.4,edge-.09],[px,2.67,face],.036,trim,4);
  }
  box(0,.397,face+.333,width-.47,.093,.66,0xc0aea4,'cedar');
  box(0,.28,face+.282,width-.59,.206,.545,0x4a3b32);
  // Post box with the Japanese postal mark beside the sliding door.
  const post=door+1.187;
  box(post,1.687,face+.059,.368,1.23,.106,wood);
  box(post,1.34,face+.164,.346,.311,.192,i===3?0x225544:0xaf3627);
  box(post,1.514,face+.184,.392,.056,.234,i===3?0x2c6552:0xcc3c26);
  box(post,1.441,face+.264,.275,.027,.022,trim);
  for (const py of [1.365,1.326]) box(post,py,face+.27,.112,.016,.013,0xf4eddd);
  box(post,1.286,face+.269,.017,.079,.015,0xf4eddd);
  // Shaded glass entrance lamp.
  box(post,1.97,face+.172,.17,.247,.139,0xe0d5b3);
  for (const py of [1.84,2.1]) box(post,py,face+.167,.208,.044,.191,iron);
  if (!low) {
    for (const dx of [-.066,.066]) box(post+dx,1.97,face+.248,.018,.24,.018,iron);
    // A pair of rubber boots left on the veranda.
    for (const dx of i%2 ? [] : [-.09,.09]) {
      const px=door-.61+dx;
      pipe([px,.464,face+.33],[px,.78,face+.33],.06,0x374441,7,.076);
      pipe([px,.766,face+.33],[px,.785,face+.33],.079,0xafa375,7);
      box(px,.485,face+.387,.138,.086,.258,0x354240);
    }
  }
  if(i===1) {
    // Three indigo noren panels over the summer entrance.
    pipe([door-.96,2.246,face+.255],[door+.96,2.246,face+.255],.018,trim,6);
    for (const col of [-1,0,1]) {
      const x=door+col*.548;
      for(let j=0;j<9;j++) {
        const p=(k,f)=>[x+(k/9-.5)*(.54-f*.018),2.24-.718*f+.01*Math.sin(k*2)*f,face+.266+.027*Math.cos(k*1.5)*f];
        quad(p(j,0),p(j+1,0),p(j+1,.88),p(j,.88),0x274269,'lime');
        quad(p(j,.88),p(j+1,.88),p(j+1,.917),p(j,.917),0xcfd4c9);
        quad(p(j,.917),p(j+1,.917),p(j+1,1),p(j,1),0x28456d);
      }
    }
  }
}

function flowerpot({pipe,quad}, x, z, seed, low) {
  const pot=seed%2 ? 0xa05a36 : 0x7a7c65;
  const n=low?8:14;
  pipe([x,.256,z],[x,.55,z],.109,pot,n,.17);
  pipe([x,.515,z],[x,.567,z],.186,pot,n);
  pipe([x,.54,z],[x,.55,z],.174,0x4b3822,n,0);
  for(let j=0;j<3;j++) {
    const angle=j*Math.PI/3+seed*.37;
    const dx=Math.cos(angle)*.296,dz=Math.sin(angle)*.296;
    const h=1.075+.059*Math.cos(seed*3+j);
    quad([x-dx,.501,z-dz],[x+dx,.501,z+dz],[x+dx,h,z+dz],[x-dx,h,z-dz],
      seed%2?0xf0f8ff:0xffe4eb,'hydrangea',[0,0,1,0,1,1,0,1]);
  }
}

function garden(g, width, face, door, i, low) {
  const {box,quad}=g;
  // Stone landings with two short wing fences resting on buried footings.
  const gate=face+1.219;
  box(0,-.203,face+.54,width+.54,.84,1.53,0xbeb69c,'stone');
  box(0,.213,face+.54,width+.56,.044,1.55,0xaeaaa0,'lime');
  box(door,-.082,face+1.36,2.31,.654,.5,0xdfd7c6,'stone');
  box(door,.249,face+1.394,2.33,.033,.443,0xacafa4,'lime');
  box(door,.289,face+1.067,1.473,.087,.637,0xc1bfb3,'lime');
  box(door,.361,face+.836,1.573,.063,.479,0xaba497,'lime');
  const half=width/2+.12;
  for(const side of [-1,1]) {
    const a=side<0?-half:door+1.06,b=side<0?door-1.06:half;
    box((a+b)/2,.287,gate,b-a,.277,.161,0xcbc7b6,'stone');
    for (const x of [a,b]) {
      box(x,.642,gate,.109,.868,.109,wood);
      box(x,1.07,gate,.124,.054,.125,iron);
    }
    if(i%2===0) {
      for(const y of [.517,.904]) box((a+b)/2,y,gate-.038,b-a,.065,.052,0x684c34);
      const n=Math.round((b-a)/.141);
      for(let j=1;j<n;j++) {
        const x=a+(b-a)*j/n;
        quad([x-.05,.418,gate],[x+.05,.418,gate],[x+.05,.994,gate],[x-.05,.994,gate],0xdcc29d,'cedar');
      }
      for(const y of [.517,.904]) box(side*half,y,face+.73,.055,.066,.971,wood);
      for(let j=0;j<7;j++) box(side*half,.706,face+.268+j*.137,.04,.584,.087,0xd9be95,'cedar');
    } else {
      box((a+b)/2,.702,gate,b-a,.579,.116,0xcec3a7,'stone');
      box((a+b)/2,1.012,gate,b-a,.076,.174,slate);
      box(side*half,.605,face+.709,.112,.775,1.02,0xcec3a7,'stone');
      box(side*half,1.012,face+.693,.154,.073,1.01,slate);
    }
    flowerpot(g,door+side*.884,gate+.11,i+(side>0?1:0),low);
  }
}

function rooftopAerial({pipe}, x, y, low) {
  const metal=0x606467;
  pipe([x,y-.14,0],[x,y+1.39,0],.026,metal,5);
  for(const side of [-1,1]) pipe([x,y+.73,0],[x+side*.57,y+.034,0],.012,metal,3);
  pipe([x-.82,y+1.32,0],[x+.82,y+1.32,0],.019,metal,4);
  const n=low ? 5 : 8;
  for(let j=0;j<n;j++) {
    const u=j/(n-1), px=x-.72+u*1.44, span=.19+.17*u;
    pipe([px,y+1.324,-span],[px,y+1.324,span],.014,metal,3);
  }
}

function villageHouse(g, spec, i, low) {
  const {x, z, width:w, depth:d, h}=spec;
  const tall=h>6, upper=tall?2.5:0, street=streetSide(spec);
  // Anchor each house to the high edge of its lot, with masonry reaching
  // below the downhill edge. The map also reserves room around the eaves.
  let y=spec.y;
  for(const dx of [-w/2,0,w/2]) for(const dz of [-d/2,0,d/2]) {
    y=Math.max(y,ground(x+dx,z+dz)-.208);
  }
  house(g,{ x, y:y+upper, z, w, d, h:h-upper },i,low,true,tall);
  const width=(street%2?d:w), face=(street%2?w:d)/2;
  if (tall) {
    g.frame(x,y,z);
    g.box(0,.936,0,w+.62,3.252,d+.62,0xb7a28a,'cedar');
    g.box(0,-.157,0,w+.68,1.081,d+.68,0xc4bfb1,'stone');
    g.box(0,2.534,0,w+.95,.116,d+.95,slate);
    for (let side = 0; side < 4; side++) {
      g.frame(x,y,z,Math.PI*side/2);
      const span = (side%2?d:w)+.62, wall = (side%2?w:d)/2+.31;
      for(const dx of [-.319,0,.319]) {
        if(side!==street && dx===-.319) {
          if (!low && Math.abs(side-street)!==2) machinery(g,dx*span,wall);
        } else {
          joinery(g,dx*span,wall,.237*span,dx===0&&side===street,side!==street);
          if(side!==street && dx>0) blind(g,dx*span,wall,.24*span,true);
        }
      }
      for(const dx of [-.48,-.16,.16,.48]) g.box(dx*span,1.4,wall,.12,2.35,.143,wood);
    }
    g.frame(x,y,z,Math.PI*street/2);
    balcony(g,width,face,low,i!==0);
  }
  if (i===1 || i===3 || i===4) {
    g.frame(x,y,z);
    rooftopAerial(g,w*.116,h,low);
  }
  const door=tall || street%2?0:-width/8;
  g.frame(x,y,z,Math.PI*street/2);
  veranda(g,width,face+(tall ? .31 : 0),door,i,low);
  garden(g,width,face,door,i,low);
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
  const end = z => {
    const x=poles[0].x-(z<0?1.95:0);
    return { ...poles[0], x, z, y: ground(x,z)-.1 };
  };
  const chain = [end(-LIMIT-13), ...poles, end(LIMIT+13)];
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
        const p = [a.x + (b.x-a.x)*t + offset, a.y + (b.y-a.y)*t + height - sag, a.z + (b.z-a.z)*t];
        if (prev) pipe(prev,p,height < 6 ? .023 : .015,line,3);
        prev = p;
      }
    }
  }
}

function boundary({ frame, box, pipe, quad }) {
  const extent = LIMIT + .36;
  const spans = 2*Math.ceil(LIMIT/6);
  frame(0,0,0);
  for (const sx of [-1,1]) {
    for (const alongX of [false,true]) {
      let prev;
      for (let i = 0; i <= spans; i++) {
        const offset = extent * (2*i/spans-1);
        const x = alongX ? offset : sx*extent, z = alongX ? sx*extent : offset;
        const y = ground(x,z);
        const p = [x,y+1.11,z];
        if (alongX || (i > 0 && i < spans)) {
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
  villageHouses.forEach((spec,i) => villageHouse(g,spec,i,low));
  return g.bake(scene);
}
