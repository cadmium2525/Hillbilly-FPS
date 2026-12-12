import * as THREE from 'three';
import { ground, fields, trees, canalX, inCanal, inRice, road, roadX } from './map.js';

// All foliage is generated locally. A separate seed keeps scenery independent
// from the random sequence used by the bots.
function randomSource(seed) {
  return (a = 0, b = 1) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return a + (b - a) * (seed / 4294967296);
  };
}
const TAU = Math.PI * 2;
const { sin, cos } = Math;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const color = value => new THREE.Color(value);

function texture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

function stroke(ctx, shade, width, x, y, u, v) {
  ctx.strokeStyle = shade;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(u, v);
  ctx.stroke();
}

function oval(ctx, shade, x, y, w, h, theta = 0) {
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, theta, 0, TAU);
  ctx.fill();
}

function barkMap(rand) {
  const tex = texture(256, 512, ctx => {
    ctx.fillStyle = '#76614d';
    ctx.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 4200; i++) {
      const x = rand(0, 256), y = rand(-45, 512), w = rand(.2, 3.7);
      const dx = x + rand(-4, 4), dy = y + rand(4, 65);
      const l = rand(11, 52);
      stroke(ctx, 'hsla(31,17%,' + l + '%,.65)', w, x, y, dx, dy);
      stroke(ctx, '#dbc4a84a', .6, x + w / 2, y, dx + w / 2, dy);
    }
    for (let i = 0; i < 350; i++) {
      const x = rand(0, 256), y = rand(0, 512);
      for (let j = 0; j < 10; j++) {
        oval(ctx, '#c8d6aa47', x + rand(-6, 6), y + rand(-5, 5), rand(.3, 2), rand(.4, 2));
      }
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function leafMap(rand) {
  return texture(512, 512, ctx => {
    // A branch fans out from the bottom center. Leaf colors are layered from
    // the shaded underside through the sunlit tips.
    for (let arm = 0; arm < 16; arm++) {
      const t = rand(-1.24, 1.24);
      const endX = 256 + sin(t) * rand(126, 203);
      const endY = 262 - cos(t) * rand(120, 213) + Math.abs(t) * 92;
      stroke(ctx, '#4b4130', 4, 256, 504, endX, endY);
      for (let side = 0; side < 9; side++) {
        const k = .18 + side * .098, x = 256 + k * (endX - 256), y = 504 + k * (endY - 504);
        const u = x + (side % 2 ? -1 : 1) * rand(30, 78);
        const v = y - rand(29, 89);
        stroke(ctx, '#5a582f', 1.8, x, y, u, v);
        const brightness = rand(19, 36) + (1 - y / 512) * 8;
        for (let leaf = 0; leaf < 9; leaf++) {
          const f = leaf / 8;
          const cx = x + (u - x) * f + rand(-14, 14);
          const cy = y + (v - y) * f + rand(-10, 10);
          const angle = (leaf % 2 ? -1 : 1) * rand(.1, 1.5), length = rand(7, 15);
          const l = brightness + rand(-9, 8) + f * 5;
          oval(ctx, 'hsl(' + rand(74, 105) + ',48%,' + l + '%)', cx, cy, rand(3, 8), length, angle);
          stroke(ctx, '#eeffab59', 1, cx, cy, cx + sin(angle) * length, cy - cos(angle) * length);
        }
      }
    }
  });
}

function fieldMap(rand, rice, flowers = false) {
  return texture(256, 512, ctx => {
    for (let i = 0; i < (rice ? 42 : 40); i++) {
      const x = 128 + rand(-1, 1) * (rice ? 31 : 108);
      const side = rand(-1, 1), tip = 128 + side * rand(74, 131);
      const h = 510 - rand(184, 459) * (1 - Math.abs(side) * .19);
      const bend = x + (tip - x) * .28;
      const y = h - rand(-85, 56);
      const hue = rice ? rand(69, 91) : rand(64, 98);
      const l = rand(34, 60);
      const blade = ctx.createLinearGradient(0, 520, 0, h);
      blade.addColorStop(0, rice ? '#384522' : '#5f722e');
      blade.addColorStop(.47, 'hsl(' + (hue + 5) + ',48%,' + (l * .77) + '%)');
      blade.addColorStop(1, 'hsl(' + hue + ',66%,' + l + '%)');
      ctx.fillStyle = blade;
      ctx.beginPath();
      ctx.moveTo(x, 514);
      ctx.quadraticCurveTo(bend, y, tip, h);
      ctx.quadraticCurveTo(bend + rand(3, 8), y + rand(-7, 8), x + rand(2, 6), 514);
      ctx.fill();
    }
    for (let i = 0; i < (rice ? 6 : 3); i++) {
      const x = rand(87, 177), dx = rand(-1, 1), u = 128 + dx * rand(23, 88);
      const v = rand(17, 112) + Math.abs(dx) * 39;
      ctx.lineWidth = rice ? 3.1 : 2;
      ctx.strokeStyle = rice ? '#abaf46' : '#869549';
      ctx.beginPath();
      ctx.moveTo(x, 512);
      ctx.quadraticCurveTo(x, v + 17, u, v);
      ctx.stroke();
      if (flowers) {
        const petal = rand() < .7 ? '#fff9ee' : '#ffbe32';
        for (let p = 0; p < 8; p++) {
          const angle = p * TAU / 8;
          oval(ctx, petal, u + cos(angle) * 11, v + sin(angle) * 11, 9, 5, angle);
        }
        oval(ctx, '#f89c20', u, v, 7, 6);
      } else if (rice) {
        // Drooping grain panicles, with spikelets alternating along the stem.
        const shade = 'hsl(' + rand(48, 72) + ',61%,' + rand(53, 69) + '%)';
        let a = u, b = v;
        for (let j = 1; j <= 18; j++) {
          const nx = u + Math.sign(dx) * 47 * sin(j * .074);
          const ny = v + j * (j * .44 - 1.7);
          stroke(ctx, '#c1ae47', 1.8, a, b, nx, ny);
          a = nx;
          b = ny;
          oval(ctx, '#86772e', nx, ny + 2, 1.9, 4.1, -dx);
          oval(ctx, shade, nx + (j % 2 ? 2 : -2), ny, 2, 4.2, -dx);
        }
      } else {
        oval(ctx, '#d5bd72', u, v, 3.5, 22, dx * .48);
      }
    }
  });
}

// A card uses a softened upward normal rather than a flat vertical normal.
// This keeps the thin blades luminous from either side in direct sunlight.
function cardGeometry(crossed = false) {
  const p = [], uv = [], n = [], indices = [];
  for (let side = 0; side < (crossed ? 2 : 1); side++) {
    const i = side * 4;
    for (const [x, y] of [[-.5,0],[.5,0],[.5,1],[-.5,1]]) {
      p.push(side ? 0 : x, y, side ? x : 0);
      n.push(0, 1, 0);
      uv.push(x + .5, y);
    }
    indices.push(i, i+1, i+2, i, i+2, i+3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

function leafMaterial(map, clock, sway, alphaTest = .30) {
  const material = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest });
  material.onBeforeCompile = shader => {
    shader.uniforms.windTime = clock;
    shader.uniforms.sway = { value: sway };
    shader.vertexShader = 'uniform float windTime, sway;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        vec2 p = instanceMatrix[3].xz;
        float breeze = sin(p.x * .7 + p.y * .31 + windTime * 1.9)
                     + .55 * sin(p.y * .84 - windTime * 2.3);
        transformed.x += sway * uv.y * uv.y * breeze;`
    );
    // Preserve the color of small leaves when the mip chain averages them
    // with transparent black pixels from the edge of the cutout.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      '#include <map_fragment>\ndiffuseColor.rgb /= max(.48, diffuseColor.a);'
    ).replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;'
    );
  };
  return material;
}

function cards(scene, name, geometry, material, list, shadows = false) {
  if (!list.length) return;
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  const transform = new THREE.Object3D();
  for (let i = 0; i < list.length; i++) {
    const [x, y, z, w, h, heading, shade, tilt = 0, roll = 0] = list[i];
    transform.position.set(x, y, z);
    transform.rotation.set(tilt, heading, roll, 'YXZ');
    transform.scale.set(w, h, w);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    mesh.setColorAt(i, shade);
  }
  mesh.name = name;
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  scene.add(mesh);
}

// Construct tapering rings along a branch or limb. One batch for all trunks,
// roots and branches in the arena.
function tubes(capEnds = false) {
  const p = [], c = [], uv = [], indices = [];
  function limb(points, radii, tint, sides = 6) {
    let direction, right, up, y = 0;
    for (let i = 0; i < points.length; i++) {
      direction = points[Math.min(points.length - 1, i + 1)].clone()
        .sub(points[Math.max(0, i - 1)]).normalize();
      if (!right) right = Math.abs(direction.z) < .95 ? vec(0,0,1) : vec(1,0,0);
      up = direction.clone().cross(right).normalize();
      right = up.clone().cross(direction).normalize();
      if (i) y += points[i].distanceTo(points[i - 1]) * .47;
      const r = radii[i];
      for (let j = 0; j <= sides; j++) {
        const n = p.length / 3, a = j / sides * TAU;
        const v = points[i].clone().addScaledVector(right, r * cos(a)).addScaledVector(up, r * sin(a));
        p.push(v.x, v.y, v.z);
        c.push(tint.r, tint.g, tint.b);
        uv.push(j / sides, y);
        if (i && j) {
          const b = n - sides - 1;
          indices.push(b - 1, b, n, b - 1, n, n - 1);
        }
      }
    }
    if (capEnds) {
      const tip = p.length / 3 - sides - 1;
      for (let j = 1; j + 1 < sides; j++) indices.push(tip, tip+j, tip+j+1);
    }
  }
  function finish(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return new THREE.Mesh(g, material);
  }
  return { limb, finish };
}

function roadsideTrees(scene, low, clock, leaf) {
  const rand = randomSource(625);
  const canopy = randomSource(2007);
  const { limb, finish } = tubes();
  const foliage = [], undergrowth = [];
  for (const { x, z, r } of trees) {
    const y = ground(x, z);
    const h = 4.6 + r * 7 + rand(-1.2, 1.72);
    const span = h * rand(.26, .49);
    const hue = color(rand() < .5 ? '#d9f0ce' : '#ffeebb');
    const wood = color('#ffffff').multiplyScalar(rand(.73, 1.12));
    const base = vec(x, y, z);
    const trunkHeight = rand(2.39, 3.82);
    const fork = base.clone().add(vec(rand(-.32,.32), trunkHeight, rand(-.32,.32)));
    const top = fork.clone().add(vec(rand(-1.04,1.04), h - trunkHeight, rand(-1.04,1.04)));
    const spine = [
      vec(x, y - .21, z), base.clone().add(vec(0, .28, 0)),
      base.clone().lerp(fork, .51).add(vec(.08 * sin(z), 0, .08 * cos(x))), fork,
      fork.clone().lerp(top, .38), fork.clone().lerp(top, .72), top,
    ];
    limb(spine, [1.42*r, 1.11*r, r, .91*r, .7*r, .37*r, .07*r], wood, low ? 8 : 12);
    for (let i = 0; i < 7; i++) {
      const a = i * TAU / 7 + rand(-.19, .19);
      const d = vec(cos(a), 0, sin(a));
      const end = base.clone().addScaledVector(d, rand(1.8, 3.6) * r);
      end.y = ground(end.x, end.z) - .12;
      const middle = base.clone().addScaledVector(d, r * 1.3);
      middle.y += .08;
      limb([spine[2], middle, end], [.54*r, .43*r, .02], wood, 5);
      undergrowth.push([end.x, end.y + .09, end.z, .61, rand(.2, .52), a, hue]);
    }

    // Branches follow a phyllotactic spiral: wider and more horizontal near
    // the ground, narrower and more vertical toward the crown.
    const count = 13;
    const initial = rand(0, TAU);
    for (let i = 0; i <= count; i++) {
      const k = i / count, theta = initial + i * 2.4 + rand(-.19, .19);
      const outward = vec(cos(theta), 0, sin(theta));
      const start = fork.clone().lerp(top, k * .89);
      const extent = span * (.32 + .68 * cos(k * 1.52)) * rand(.70, 1.09);
      const end = start.clone().addScaledVector(outward, extent);
      end.y += rand(.72, 1.86);
      const elbow = start.clone().lerp(end, .52).add(vec(rand(-.33,.33), rand(-.32,.45), rand(-.33,.33)));
      const radius = r * rand(.25, .43) * (1 - .52 * k);
      const joint = elbow.clone().lerp(end, .51).add(vec(.13*cos(i),-.14*sin(theta*3),.14*sin(i)));
      limb([start, elbow, joint, end], [radius, radius * .57, radius * .35, .013], wood, low ? 4 : 6);
      const light = .76 + .33 * k + .14 * (outward.z - outward.x);
      for (let j = -1; j < 2; j++) {
        const tip = end.clone();
        if (j !== 0) {
          const offshoot = theta + j * rand(.65, 1.44);
          tip.copy(elbow).add(vec(cos(offshoot) * extent * .43, rand(.31, 1.38), sin(offshoot) * extent * .43));
          limb([elbow, tip], [radius * .46, .017], wood, 4);
        }
        const size = h * rand(.147, .256);
        for (let s = 0; s < (low ? 4 : 6); s++) {
          const angle = theta + s * 2.4 + canopy(-.43, .43);
          const tilt = canopy(.09, 1.6);
          const shade = hue.clone().multiplyScalar(light * canopy(.78, 1.23) * (1.28 - .25 * tilt));
          const scale = size * canopy(.75, 1.15);
          foliage.push([tip.x, tip.y - .1, tip.z, scale * 1.24, scale, angle, shade, tilt, canopy(-.73, .73)]);
        }
      }
    }
  }
  const wood = finish(new THREE.MeshLambertMaterial({ map: barkMap(rand), vertexColors: true }));
  wood.castShadow = wood.receiveShadow = true;
  wood.name = 'Zelkova branches';
  scene.add(wood);
  cards(scene, 'Zelkova crowns', cardGeometry(), leafMaterial(leaf, clock, .012, .235), foliage, true);
  cards(scene, 'Shoots', cardGeometry(true), leafMaterial(leaf, clock, .026), undergrowth);
}

// Tree lines on the mountain slopes use foliage baked to two silhouettes.
function forestMap(rand, leaf, cedar) {
  return texture(512, 512, ctx => {
    stroke(ctx, '#514338', 16, 256, 514, 256, 58);
    for (let i = 0; i < 82; i++) {
      const k = i / 82, dir = i % 2 === 0 ? 1 : -1;
      ctx.save();
      if (cedar) {
        const w = (1 - k) * rand(95, 205) + 14;
        ctx.translate(256, 368 - 342 * k);
        ctx.rotate(dir * (1.36 + rand(-.13, .46) - .61 * k));
        ctx.drawImage(leaf.image, -.31*w, -w, .62*w, w);
      } else {
        const theta = k * TAU;
        const x = rand(99, 166) * cos(theta), y = rand(38, 116) * sin(theta);
        const size = rand(83, 179);
        ctx.translate(256 + x * .76, 267 + y);
        ctx.rotate(x * .005);
        ctx.drawImage(leaf.image, -size / 2, -size, size, size);
      }
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-atop';
    const grad = ctx.createLinearGradient(0, 0, 170, 411);
    grad.addColorStop(0, '#b8e39619');
    grad.addColorStop(.41, cedar ? '#124a45a2' : '#11413657');
    grad.addColorStop(1, '#0d261ce5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  });
}

function woodlands(scene, low, clock, leaf) {
  const rand = randomSource(218);
  const tall = [], broad = [], shrubs = [];
  for (let i = 0; i < (low ? 1600 : 2500); i++) {
    const x = rand(-109, 109), z = rand(-109, 109);
    if (Math.max(Math.abs(x), Math.abs(z)) < 42 || x*x + z*z > 116*116) continue;
    const cedar = sin(x*.18) + sin(z*.24) + rand(-.74, .74) > 0;
    const h = cedar ? rand(7, 17) : rand(6.2, 12.5);
    const w = h * (cedar ? rand(.22, .45) : rand(.84, 1.41));
    const tint = color(cedar ? '#afdad7' : '#d3efcf').multiplyScalar(rand(.53, 1.15));
    const heading = Math.atan2(x, z) + rand(-.58, .58);
    const y = ground(x,z) - .62;
    (cedar ? tall : broad).push([x, y, z, w, h, heading, tint, 0, rand(-.085, .085)]);
    if (Math.max(Math.abs(x), Math.abs(z)) < 67) {
      shrubs.push([x, y, z, w + 2.7, rand(2.4, 5.8), heading, tint]);
    }
  }
  for (const [cedar, instances] of [[true, tall], [false, broad]]) {
    const map = forestMap(rand, leaf, cedar);
    const mat = leafMaterial(map, clock, 0);
    cards(scene, cedar ? 'Cedar belt' : 'Mixed woodland', cardGeometry(), mat, instances);
  }
  cards(scene, 'Forest floor', cardGeometry(true), leafMaterial(leaf, clock, 0, .19), shrubs);
}

function paddies(scene, low, clock) {
  const rand = randomSource(8463);
  const mat = leafMaterial(fieldMap(rand, true), clock, .077, .225);
  const geometry = cardGeometry(true);
  // One batch per paddy. This leaves far-off or behind-camera plots out of
  // the draw list and lets the renderer process nearer fields first.
  for (const f of fields) {
    const plants = [];
    const cols = Math.round((f.w - .54) / (low ? .56 : .45));
    const rows = Math.round((f.d - .54) / (low ? .47 : .35));
    const width = low ? .75 : .62;
    const tint = color(rand() < .45 ? '#fff8db' : '#e4ffdd');
    for (let i = 0; i <= cols; i++) {
      for (let j = 0; j <= rows; j++) {
        const x = f.x + (i / cols - .5) * (f.w - .54) + rand(-.02, .02);
        const z = f.z + (j / rows - .5) * (f.d - .54) + rand(-.02, .02);
        const patch = .11 * sin(.8*x + .44*z) + .07 * sin(.51*x - z);
        const shade = tint.clone().multiplyScalar(rand(.68, 1.02) + patch);
        const h = rand(.88, 1.09) + patch * .32;
        plants.push([x, -.07, z, width * rand(.91,1.16), h, rand(0, TAU), shade]);
      }
    }
    cards(scene, 'Rice rows', geometry, mat, plants);
  }
}

// The road and canal are approached at eye level when prone. Mix in curved
// 3D blades here so the closest plants are legible even viewed edge-on.
function bladeGeometry(low) {
  const rand = randomSource(294);
  const p = [], uv = [], normals = [], tint = [], indices = [];
  for (let i = 0; i < (low ? 6 : 11); i++) {
    const theta = i * 2.4, x = cos(theta), z = sin(theta);
    const h = rand(.59, 1.08), bend = rand(.22, .72);
    const width = rand(.018, .037);
    const base = p.length / 3;
    const shade = color(rand() < .3 ? '#d1c154' : '#acd746');
    for (const [r,y,w,l] of [[.06,0,-1,.19],[.06,0,1,.19],[bend*.26,h*.66,-.68,.66],[bend*.26,h*.66,.68,.54],[bend,h,0,1.23]]) {
      p.push(r*x + w*width*z, y, r*z - w*width*x);
      normals.push(0,1,0);
      tint.push(shade.r*l, shade.g*l, shade.b*l);
      uv.push(0,y);
    }
    indices.push(base,base+1,base+2, base+1,base+2,base+3, base+2,base+3,base+4);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(p,3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(tint,3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals,3));
  geom.setIndex(indices);
  return geom;
}

function meadow(scene, low, clock) {
  const rand = randomSource(392);
  const grass = [], flowers = [], blades = [];
  function tuft(x, z, h, wet = false) {
    if (inRice(x,z) || inCanal(x,z)) return;
    const bloom = !wet && rand() < .078;
    if (bloom) h = rand(.23, .38);
    const grassColor = color(wet ? '#d5f5a3' : '#fffdd1').multiplyScalar(rand(.71,1.18));
    const edge = wet || Math.abs(x-roadX(z)) < 1.81;
    const useBlades = edge && rand() < (low ? .32 : .45);
    (bloom ? flowers : useBlades ? blades : grass).push([
      x, ground(x,z) - .049, z, h * rand(.46, .83) + .066, h, rand(0, TAU), grassColor
    ]);
  }
  for (let i = 0; i < (low ? 10500 : 21200); i++) {
    const x = rand(-42, 42), z = rand(-42, 42);
    if (!road(x,z)) tuft(x, z, rand(.12, .32) + .05 * sin(x*.72 + z*1.11));
  }
  // Concentrate weeds on the canal slopes and both shoulders of the farm road.
  for (let z = -41; z < 41; z += low ? .118 : .063) {
    for (const sign of [-1, 1]) {
      const u = rand(1.16, 2.33);
      tuft(canalX(z) + sign * u, z, rand(.2, .45) + .16 * (2.1-u), true);
      if (Math.abs(z) > 1 && Math.abs(z + 17) > 1) {
        tuft(roadX(z) + sign * rand(1.17, 1.78), z, rand(.08, .29));
      }
    }
  }
  const g = cardGeometry(true);
  cards(scene, 'Grasses and sedges', g, leafMaterial(fieldMap(rand, false), clock, .079, .21), grass);
  cards(scene, 'Wildflowers', g, leafMaterial(fieldMap(rand, false, true), clock, .091, .23), flowers);
  const material = leafMaterial(null, clock, .086, 0);
  material.vertexColors = true;
  cards(scene, 'Bank grass', bladeGeometry(low), material, blades);
}

function egretWing(material) {
  // Spanwise sections of the lifting surface. The outer primary feathers
  // separate toward their trailing edges.
  const xyz = [], index = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const x = t * .78, y = .08 * sin(t * 3.7);
    const z = .1 * t * t * t - .08 * sin(t * Math.PI);
    const span = .135 * (1 - t) + .236 * sin(t * 2.8);
    const notch = t > .52 && i % 2 ? .056 * t : 0;
    xyz.push(x,y,z-.066, x,y+.024,z+.04, x,y-.013,z+span-notch);
    if (i > 0) {
      const p = 3 * i;
      index.push(p-3,p-2,p, p-2,p+1,p, p-2,p-1,p+1, p-1,p+2,p+1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g,material);
  mesh.position.set(0, .037, -.046);
  return mesh;
}

function egret(scene, z, sign) {
  const root = new THREE.Group();
  root.name = 'Great egret';
  const body = tubes(true), neck = tubes(true), feet = tubes(true);
  const white = color('#f8f9f2'), pale = color('#e1e7e2'), dark = color('#252627'), gold = color('#f2a22a');
  const material = new THREE.MeshLambertMaterial({ vertexColors:true });
  body.limb([vec(0,.03,-.17), vec(0,0,-.1), vec(0,0,0), vec(0,.012,.12), vec(0,.044,.29)],
    [.034,.085,.107,.086,.016], white, 12);
  neck.limb([
    vec(0,.002,-.1), vec(0,.056,-.159), vec(0,.128,-.19), vec(0,.19,-.157),
    vec(0,.27,-.106), vec(0,.332,-.11), vec(0,.388,-.145), vec(0,.398,-.208)
  ], [.064,.062,.049,.038,.03,.028,.031,.026],white,10);
  neck.limb([vec(0,.394,-.142),vec(0,.406,-.192),vec(0,.406,-.225),vec(0,.397,-.267)],
    [.016,.047,.041,.014],white,10);
  neck.limb([vec(0,.397,-.231),vec(0,.39,-.268),vec(0,.358,-.425)], [.018,.016,.001],gold);
  for (const d of [-1,1]) {
    const hip = vec(d*.039,0,.038), ankle = vec(d*.04,-.51,d*.05-.04);
    feet.limb([hip, vec(d*.041,-.216,.087), ankle], [.014,.010,.006], dark);
    feet.limb([ankle,vec(d*.065,-.52,-.14+d*.05)],[.008,.002],dark);
    neck.limb([vec(0,.414,-.227),vec(.037*d,.414,-.227),vec(.04*d,.414,-.227)], [.013,.009,.001],dark,9);
    body.limb([vec(.058*d,.034,-.11),vec(.07*d,.027,0),vec(.058*d,.026,.11),vec(.018*d,.051,.266)],
      [.014,.054,.043,.005],pale,10);
  }
  const head = neck.finish(material), legs = feet.finish(material);
  const wing = egretWing(new THREE.MeshLambertMaterial({ color:0xfafbf9, side:THREE.DoubleSide }));
  const opposite = wing.clone();
  opposite.scale.x = -1;
  root.add(body.finish(material), head, legs, wing, opposite);
  root.children.forEach(child => child.castShadow = true);
  scene.add(root);
  const x = canalX(z) + sign * .48;
  const y = ground(x,z) + .51;
  let launch = Infinity;
  return (time, camera) => {
    if (time < launch && launch !== Infinity) launch = Infinity;
    if (camera && launch === Infinity && Math.hypot(camera.position.x - x, camera.position.z - z) < 4) launch = time;
    const t = Math.max(0,time-launch);
    root.visible = t < 16;
    if (!root.visible) return;
    const flying = Math.min(1,t * 1.65);
    const travel = Math.max(0, t - .18);
    const dz = sign * (travel - 1 + Math.exp(-travel)) * 6;
    const px = canalX(z + dz) + sign * .48;
    const climb = 12 * (1 - Math.exp(-travel * .26));
    root.position.set(px, y + climb + .055 * sin(10*t) * flying, z + dz);
    root.rotation.y = (sign > 0 ? Math.PI : 0) - 1.14 * (1-flying) + (canalX(z+dz+1)-canalX(z+dz)) * flying;
    const dip = Math.pow(.5 + .5*sin(1.33*time + z),5);
    head.rotation.set(-.16 - .74*dip*(1-flying), .47 * sin(.97*time+z)*(1-flying), 0);
    legs.rotation.x = -1.48 * flying;
    wing.visible = opposite.visible = t > 0;
    wing.scale.x = flying;
    opposite.scale.x = -flying;
    wing.rotation.z = .17 + .87 * sin(10*t);
    opposite.rotation.z = -wing.rotation.z;
    root.rotation.x = .18*flying*Math.exp(-t*.49);
  };
}

function dragonflies(scene) {
  const insect = tubes(true);
  insect.limb([vec(0,0,-.022),vec(0,0,-.014),vec(0,0,.003),vec(0,.004,.047)],
    [.002,.006,.004,.002], color('#d63f15'), 7);
  insect.limb([vec(-.007,0,-.017),vec(0,0,-.017),vec(.007,0,-.017)],
    [.001,.006,.001],color('#37261c'));
  const body = insect.finish(new THREE.MeshLambertMaterial({ vertexColors:true }));
  const veined = new THREE.BufferGeometry();
  const positions = [];
  for (const d of [-1,1]) {
    for (const a of [-1,1]) {
      positions.push(0,0,-.008, d*.048,.006,a*.021-.009, d*.045,.006,a*.008-.009);
    }
  }
  veined.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const count = 12;
  const swarm = new THREE.InstancedMesh(body.geometry, body.material, count);
  const wings = new THREE.InstancedMesh(veined, new THREE.MeshBasicMaterial({
    color:0xfbf0d1, side:THREE.DoubleSide, transparent:true, opacity:.58, depthWrite:false
  }),count);
  swarm.name = 'Red dragonflies';
  swarm.frustumCulled = wings.frustumCulled = false;
  scene.add(swarm,wings);
  const pose = new THREE.Object3D();
  return time => {
    for (let i = 0; i < count; i++) {
      const z = -31 + 5.6 * i, t = time * (.8 + .17*sin(i)) + i * 1.8;
      const a = t + .82*sin(t);
      pose.position.set(canalX(z) + 1.55 * sin(a), .59 + .31*cos(1.54*t), z + 1.92 * cos(a));
      pose.rotation.set(.13*sin(t), a - 1.571, .26 * sin(2*t), 'YXZ');
      pose.updateMatrix();
      swarm.setMatrixAt(i,pose.matrix);
      pose.rotation.x += sin(t*63) * .41;
      pose.updateMatrix();
      wings.setMatrixAt(i,pose.matrix);
    }
    wings.instanceMatrix.needsUpdate = swarm.instanceMatrix.needsUpdate = true;
  };
}

export function addNature(scene, low = false) {
  const clock = { value: 0 };
  const leaf = leafMap(randomSource(241));
  roadsideTrees(scene, low, clock, leaf);
  woodlands(scene, low, clock, leaf);
  paddies(scene, low, clock);
  meadow(scene, low, clock);
  const wildlife = [egret(scene, 14.5, -1), egret(scene, -23.2, 1), dragonflies(scene)];
  return (time, camera) => {
    clock.value = time;
    for (const animate of wildlife) animate(time,camera);
  };
}
