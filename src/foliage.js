import * as THREE from 'three';
import { LIMIT, HILL_START, ground, fields, trees, canalX, inCanal, inRice, road, roadX, houses, villageHouses } from './map.js';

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

// Keep every part of a plant outside the roof and porch, even at full sway.
// Village house footprints already include the eaves. The playable houses
// supply collision boxes at the walls, so expand those to include gutters.
const yards = [
  ...villageHouses,
  ...houses.map(({x,z,w,d}) => ({x,z,w:w+1.8,d:d+1.8}))
];
function clearance(x,z) {
  let distance = Infinity;
  for (const a of yards) {
    distance = Math.min(distance, Math.max(Math.abs(x-a.x)-a.w*.5, Math.abs(z-a.z)-a.d*.5));
  }
  return distance;
}

// A roadside trunk must remain at its simulation coordinates. Keep all its
// connected limbs on the same side of each nearby roof as their parent.
function arborBounds(x,z) {
  const bounds = new THREE.Box3(vec(-Infinity,0,-Infinity),vec(Infinity,0,Infinity));
  for (const a of yards) {
    const dx = x-a.x, dz = z-a.z;
    const axis = Math.abs(dx)-a.w*.5 > Math.abs(dz)-a.d*.5 ? 'x' : 'z';
    const r = (axis === 'x' ? a.w : a.d) * .5;
    if ((axis === 'x' ? dx : dz) > 0) bounds.min[axis] = Math.max(bounds.min[axis], a[axis]+r);
    else bounds.max[axis] = Math.min(bounds.max[axis], a[axis]-r);
  }
  return (point, radius) => {
    point.x = THREE.MathUtils.clamp(point.x,bounds.min.x+radius,bounds.max.x-radius);
    point.z = THREE.MathUtils.clamp(point.z,bounds.min.z+radius,bounds.max.z-radius);
    return point;
  };
}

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

// Bend the foliage at its centre. A spray viewed along its stem then still
// has a visible crown instead of collapsing into a horizontal or vertical line.
function branchGeometry(low) {
  const geometry = new THREE.BufferGeometry();
  // On mobile, crease the two triangles at their diagonal instead of using
  // four triangles. Both shapes keep the stem attached to its parent branch.
  const points = low
    ? [-.5,0,.095, .5,0,-.095, .5,1,.15, -.5,1,-.15]
    : [-.5,0,0, .5,0,0, .5,1,.07, -.5,1,.07, 0,.51,-.21];
  const normal = [0,1,0, 0,1,0, 0,1,0, 0,1,0];
  const uv = [0,0, 1,0, 1,1, 0,1];
  if (!low) { normal.push(0,1,0); uv.push(.5,.51); }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(low ? [0,1,2,0,2,3] : [0,1,4, 1,2,4, 2,3,4, 3,0,4]);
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
  return mesh;
}

// Static instance buffers, with a progressively smaller draw count for tiny
// plants in the distance. Compute full bounds before changing mesh.count so
// frustum culling remains accurate when we walk back towards a patch.
function patchDetail() {
  const patches = [];
  const rand = randomSource(681);
  function patch(scene, name, geometry, mat, list, near, far, minimum = 0) {
    if (!list.length) return;
    // Randomize the draw order so thinning never deletes an entire row.
    for (let i=list.length-1; i>0; i--) {
      const j = Math.floor(rand(0,i+1));
      [list[i],list[j]] = [list[j],list[i]];
    }
    const mesh = cards(scene,name,geometry,mat,list);
    mesh.computeBoundingSphere();
    const {center, radius} = mesh.boundingSphere;
    patches.push({mesh,center,radius,near,far,minimum,total:list.length});
  }
  function update(camera) {
    if (!camera) return;
    for (const {mesh,center,radius,near,far,minimum,total} of patches) {
      const d = Math.max(0,center.distanceTo(camera.position)-radius);
      const fade = THREE.MathUtils.smoothstep(d,near,far);
      mesh.count = Math.round(total*(1-(1-minimum)*fade));
      mesh.visible = mesh.count > 0;
    }
  }
  return {patch,update};
}

// Construct tapering rings along a branch or limb.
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

function roadsideTrees(scene, low, clock, leaf, bark, branches) {
  const rand = randomSource(625);
  const canopy = randomSource(2007);
  // Cull whole groves outside the view without splitting any tree across cells.
  const groves = new Map();
  const undergrowth = [];
  for (const { x, z, r } of trees) {
    const key = Math.round(1.5*x/LIMIT) + 3*Math.round(1.5*z/LIMIT);
    if (!groves.has(key)) groves.set(key,{...tubes(),foliage:[]});
    const {limb,foliage} = groves.get(key);
    const trim = arborBounds(x,z);
    const y = ground(x, z);
    const h = 4.6 + r * 7 + rand(-1.2, 1.72);
    const span = h * rand(.26, .49);
    const hue = color(rand() < .5 ? '#d9f0ce' : '#ffeebb');
    const wood = color('#ffffff').multiplyScalar(rand(.73, 1.12));
    const base = vec(x, y, z);
    const trunkHeight = rand(2.39, 3.82);
    const fork = base.clone().add(vec(rand(-.32,.32), trunkHeight, rand(-.32,.32)));
    const top = trim(fork.clone().add(vec(rand(-1.04,1.04), h - trunkHeight, rand(-1.04,1.04))),.84);
    const spine = [
      vec(x, y - .21, z), base.clone().add(vec(0, .28, 0)),
      base.clone().lerp(fork, .51).add(vec(.08 * sin(z), 0, .08 * cos(x))), fork,
      fork.clone().lerp(top, .38), fork.clone().lerp(top, .72), top,
    ];
    limb(spine, [1.42*r, 1.11*r, r, .91*r, .7*r, .37*r, .07*r], wood, low ? 8 : 12);
    for (let i = 0; i < 7; i++) {
      const a = i * TAU / 7 + rand(-.19, .19);
      const d = vec(cos(a), 0, sin(a));
      const end = trim(base.clone().addScaledVector(d, rand(1.8, 3.6) * r),.4);
      end.y = ground(end.x, end.z) - .12;
      const middle = base.clone().addScaledVector(d, r * 1.3);
      middle.y += .08;
      limb([spine[2], middle, end], [.54*r, .43*r, .02], wood, low ? 4 : 5);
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
      const end = trim(start.clone().addScaledVector(outward, extent),1.04);
      end.y += rand(.72, 1.86);
      const elbow = trim(start.clone().lerp(end, .52).add(vec(rand(-.33,.33), rand(-.32,.45), rand(-.33,.33))),.84);
      const radius = r * rand(.25, .43) * (1 - .52 * k);
      const joint = elbow.clone().lerp(end, .51).add(vec(.13*cos(i),-.14*sin(theta*3),.14*sin(i)));
      limb([start, elbow, joint, end], [radius, radius * .57, radius * .35, .013], wood, low ? 3 : 6);
      const light = .76 + .33 * k + .14 * (outward.z - outward.x);
      for (let j = -1; j < 2; j++) {
        const tip = end.clone();
        if (j !== 0) {
          const offshoot = theta + j * rand(.65, 1.44);
          tip.copy(elbow).add(vec(cos(offshoot) * extent * .43, rand(.31, 1.38), sin(offshoot) * extent * .43));
          trim(tip,1.04);
          limb([elbow, tip], [radius * .46, .017], wood, low ? 3 : 4);
        }
        const size = h * rand(.147, .256);
        for (let s = 0; s < (low ? 4 : 6); s++) {
          const angle = theta + s * 2.4 + canopy(-.43, .43);
          const tilt = canopy(.09, 1.6);
          const shade = hue.clone().multiplyScalar(light * canopy(.78, 1.23) * (1.28 - .25 * tilt));
          const scale = Math.min(size * canopy(.75, 1.15), .76 * clearance(tip.x,tip.z));
          foliage.push([tip.x, tip.y - .1, tip.z, scale * 1.24, scale, angle, shade, tilt, canopy(-.73, .73)]);
        }
      }
    }
  }
  const timber = new THREE.MeshLambertMaterial({ map: bark, vertexColors: true });
  const leaves = leafMaterial(leaf, clock, .012, .235);
  for (const {finish,foliage} of groves.values()) {
    const wood = finish(timber);
    wood.userData.paintSurface = 'bark';
    wood.castShadow = wood.receiveShadow = true;
    wood.name = 'Zelkova branches';
    scene.add(wood);
    cards(scene, 'Zelkova crowns', branches, leaves, foliage, true);
  }
  cards(scene, 'Shoots', cardGeometry(true), leafMaterial(leaf, clock, .026), undergrowth);
}

// A cedar bough, its stem at the bottom. Smaller, drooping side sprays
// break up the silhouette of each whorl of branches.
function cedarMap(rand) {
  return texture(256, 256, ctx => {
    stroke(ctx,'#65472f',4,128,256,128,12);
    for (let j = 0; j < 51; j++) {
      const t = j / 51, side = j % 2 === 0 ? 1 : -1;
      const y = 246 - 224*t;
      const dx = side * rand(52,111) * (1 - .83*t);
      const dy = rand(-67,-27) * (1 - .6*t);
      const hue = rand(94,125), l = rand(17,32) + 8*t;
      for (let i = 0; i <= 21; i++) {
        const k = i / 21;
        const x = 128 + k*dx, z = y + k*dy;
        const shade = 'hsl('+hue+',39%,'+(l+rand(-6,9))+ '%)';
        stroke(ctx,shade,rand(1.7,4),x,z+2,x+rand(-5,12)*side,z-rand(9,24));
      }
    }
  });
}

// The forest edge is visible from the boundary. Give each nearby tree
// a grounded trunk and a crown with real depth. Understory is built from
// small rooted clusters, never stretched to the width of a whole tree.
function forestEdge(scene,low,clock,leaf,cedar,bark,branches,treeShadow) {
  const rand = randomSource(6561);
  const floor = randomSource(1389);
  const {limb,finish} = tubes();
  const conifers = [], crowns = [], shrubs = [];
  function thicket(x,z,height) {
    if (clearance(x,z) < 1.57*height || road(x,z)) return;
    const y = ground(x,z) - .15;
    const base = color(floor()<.4 ? '#a3c39d' : '#cfd09d').multiplyScalar(floor(.49,.87));
    const start = floor(0,TAU);
    for (let i=0; i < (low ? 4 : 6); i++) {
      const angle = start + i*2.398;
      const h = height*floor(.77,1.17);
      const tilt = i ? floor(.41,1.29) : .21;
      const shade = base.clone().multiplyScalar(1.34 - tilt*.31);
      shrubs.push([x,y,z,h*1.17,h,angle,shade,tilt,floor(-.41,.41)]);
    }
  }
  // Jittered strata avoid both a planted grid and unrealistically large gaps.
  // Reserve the maximum radial sweep of the entire crown around each trunk.
  const extent = HILL_START + 12;
  for (let i=-extent; i<=extent; i+=6) for (let j=-extent; j<=extent; j+=6) {
    const x = i+rand(-2.66,2.66), z = j+rand(-2.66,2.66);
    const edge = Math.max(Math.abs(x),Math.abs(z));
    if (edge < LIMIT+4.7 || road(x,z) || inCanal(x,z) || rand() < .09) continue;
    const pine = sin(x*.19)+sin(z*.23) + rand(-1.26,1.27) > .15;
    const h = pine ? rand(8.5,15.3) : rand(5.1,11.3);
    const radius = Math.min(clearance(x,z)-.28, h*(pine ? rand(.19,.27) : rand(.33,.5)));
    if (radius < (pine ? 1.35 : 2.05)) continue;
    treeShadow?.(x,z,radius,h);
    const y = ground(x,z), r = h * rand(.016,.024);
    const trunk = color('#d6cebb').multiplyScalar(rand(.58,1.09));
    const fork = vec(x,y+h*(pine ? .24 : .29),z);
    const tip = vec(x+rand(-.06,.06)*radius,y+h*.91,z+rand(-.06,.06)*radius);
    const base = vec(x,y-.43,z);
    limb([base,vec(x,y+.34,z),fork,tip],[2.02*r,r,.78*r,.022],trunk,low?5:7);
    thicket(x,z,floor(.61,1.28));
    const tint = color(pine ? '#bcddc5' : rand()<.5 ? '#cdd8b4' : '#e3edbe')
      .multiplyScalar(rand(.66,1.08));
    const count = pine ? (low?33:49) : (low?8:10);
    for (let k=0; k<count; k++) {
      const q = k/count, a = k*2.4 + i*.72 + rand(-.14,.14);
      const start = fork.clone().lerp(tip,q);
      const shade = tint.clone().multiplyScalar(.61 + .58*q + .16*(cos(a)-sin(a)));
      if (pine) {
        const length = radius * (.28 + .52*(1-q*q)) * rand(.84,1.01);
        conifers.push([start.x,start.y,start.z,length*1.31,length,a,shade,rand(.84,1.42)-q*.63,.17*sin(a)]);
      } else {
        const extension = (.34-.18*q*q)*radius;
        const end = start.clone().add(vec(extension*sin(a),rand(.12,.53),extension*cos(a)));
        limb([start,end],[r*.39,.019],trunk,3);
        for (let b=0; b<(low?3:5); b++) {
          const size = radius * rand(.37,.53);
          crowns.push([end.x,end.y,end.z,size*1.24,size,a + b*1.81,shade,rand(.18,1.45),rand(-.47,.47)]);
        }
      }
    }
    if (floor() < .87) thicket(x+floor(-2,2),z+floor(-2,2),floor(.69,1.98));
  }
  for (let k=0; k<(low ? 540 : 810); k++) {
    const edge=floor(LIMIT+2,extent+10);
    const u=floor(-edge,edge), v=k%2 ? edge : -edge;
    const x=k%4<2 ? u : v, z=k%4<2 ? v : u;
    if (!inCanal(x,z)) thicket(x,z,floor(.56,edge>LIMIT+14 ? 3.05 : 1.81));
  }
  const timber = finish(new THREE.MeshLambertMaterial({map:bark,vertexColors:true}));
  timber.name='Forest edge trunks';
  timber.castShadow = timber.receiveShadow = true;
  scene.add(timber);
  cards(scene,'Cedar boughs',branches,leafMaterial(cedar,clock,.016,.24),conifers,true);
  cards(scene,'Forest edge crowns',branches,leafMaterial(leaf,clock,.013,.25),crowns,true);
  cards(scene,'Understory',branches,leafMaterial(leaf,clock,.024,.22),shrubs);
}

// Beyond the first few rows of volumetric trees, face each silhouette toward
// the player around its own vertical axis. No edge can be seen from the map.
function hillsideMaterial(map) {
  const mat = new THREE.MeshLambertMaterial({map,alphaTest:.265});
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
        vec2 eye = normalize(cameraPosition.xz - instanceMatrix[3].xz);
        transformed.xz = vec2(eye.y, -eye.x) * position.x;`
    );
  };
  return mat;
}

// Tree lines on the mountain slopes use foliage baked to two silhouettes.
function forestMap(rand, leaf, cedar, undergrowth) {
  return texture(512, 512, ctx => {
    // In a tall cedar the texture is stretched vertically. Keep the trunk
    // rooted and narrow, with light hitting one side of each whorl.
    stroke(ctx, '#403326', cedar ? 16 : 11, 256, 514, 256, 48);
    stroke(ctx, '#816849', cedar ? 5 : 4, 251, 514, 251, 192);
    for (let j=0;j<14;j++) {
      ctx.save();
      ctx.translate(256+rand(-58,58),505);
      ctx.rotate(rand(-1.06,1.06));
      const s=rand(61,147);
      ctx.drawImage(undergrowth.image,-s*.5,-s,s,s);
      ctx.restore();
    }
    for (let i = 0; i < 82; i++) {
      const k = i / 82, dir = i % 2 === 0 ? 1 : -1;
      ctx.save();
      if (cedar) {
        const w = (1 - k**1.48) * rand(106, 219) + 11;
        const offset=8*sin(k*11)+dir*rand(-6,8);
        ctx.translate(256+offset, 344 - 315 * k);
        ctx.rotate(dir * (1.69 + rand(-.14, .27) - .61 * k));
        ctx.drawImage(leaf.image, -.165*w, -w, .33*w, w);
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
    const grad = ctx.createLinearGradient(107, 36, 307, 413);
    grad.addColorStop(0, '#cee88337');
    grad.addColorStop(.41, cedar ? '#174b423a' : '#11413619');
    grad.addColorStop(1, '#101e1c91');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    // Small overlapping sprays break up the flat silhouette at medium range.
    const light = randomSource(cedar?961:603);
    for(let i=0;i<310;i++){
      const y=light(31,385), side=light(-1,1);
      const x=256+side*(cedar?223-y*.07:203)*(cedar?y/380:1);
      const size=light(25,78);
      const bright=cos(y*.13+side*3)>.13 && light()>.26;
      oval(ctx,bright?'#bfdb6127':'#09261938',x,y,size*.54,size*.14,side*.29);
      ctx.drawImage(leaf.image,x-size*.53,y-size*.47,size,size*.64);
    }
  });
}

function woodlands(scene, low, clock, leaf, bark, branches, treeShadow) {
  const rand = randomSource(218);
  const conifer = cedarMap(rand);
  forestEdge(scene,low,clock,leaf,conifer,bark,branches,treeShadow);
  const tall = [], broad = [];
  const extent = HILL_START + 88;
  for (let i = 0; i < (low ? 3600 : 5400); i++) {
    const x = rand(-extent,extent), z = rand(-extent,extent);
    if (Math.max(Math.abs(x), Math.abs(z)) < HILL_START+13 || x*x+z*z > (extent+14)**2) continue;
    const cedar = sin(x*.18) + sin(z*.24) + rand(-1.13,1.13) > 0;
    const h = cedar ? rand(9,19) : rand(8,14.5);
    const w = h * (cedar ? rand(.31,.56) : rand(.73,1.16));
    if (clearance(x,z) < w*.5+.18) continue;
    const tint = color(cedar ? '#c8e6d2' : '#d3efcf').multiplyScalar(rand(.57,1.18));
    const y = ground(x,z) - 1.32;
    (cedar ? tall : broad).push([x,y,z,w,h,0,tint]);
  }
  for (const [cedar, instances] of [[true, tall], [false, broad]]) {
    const map = forestMap(rand, cedar ? conifer : leaf, cedar, leaf);
    const mat = hillsideMaterial(map);
    cards(scene, cedar ? 'Cedar belt' : 'Mixed woodland', cardGeometry(), mat, instances);
  }
}

function paddies(scene, low, clock, patch) {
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
    // Keep a continuous silhouette on the far side of the valley.
    patch(scene, 'Rice rows', geometry, mat, plants, low?17:28, low?53:74, .46);
  }
}

// The road and canal are approached at eye level when prone. Mix in curved
// 3D blades here so the closest plants are legible even viewed edge-on.
function bladeGeometry(low) {
  const rand = randomSource(294);
  const p = [], uv = [], normals = [], tint = [], indices = [];
  for (let i = 0; i < (low ? 4 : 8); i++) {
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

function meadow(scene, low, clock, patch) {
  const rand = randomSource(392);
  const grass = [], flowers = [], blades = [];
  function tuft(x, z, h, wet = false) {
    if (inRice(x,z) || inCanal(x,z) || clearance(x,z) < .55) return;
    const bloom = !wet && rand() < .078;
    if (bloom) h = rand(.23, .38);
    const grassColor = color(wet ? '#d5f5a3' : '#fffdd1').multiplyScalar(rand(.71,1.18));
    const edge = wet || Math.abs(x-roadX(z)) < 1.81;
    const useBlades = edge && rand() < (low ? .32 : .45);
    (bloom ? flowers : useBlades ? blades : grass).push([
      x, ground(x,z) - .049, z, h * rand(.46, .83) + .066, h, rand(0, TAU), grassColor
    ]);
  }
  const samples = Math.round(4 * HILL_START**2 * (low ? 1.12 : 2.24));
  for (let i = 0; i < samples; i++) {
    const x = rand(-HILL_START, HILL_START), z = rand(-HILL_START, HILL_START);
    if (!road(x,z)) tuft(x, z, rand(.12, .32) + .05 * sin(x*.72 + z*1.11));
  }
  // Concentrate weeds on the canal slopes and both shoulders of the farm road.
  for (let z = 1-HILL_START; z < HILL_START-1; z += low ? .118 : .063) {
    for (const sign of [-1, 1]) {
      const u = rand(1.16, 2.33);
      tuft(canalX(z) + sign * u, z, rand(.2, .45) + .16 * (2.1-u), true);
      const verge = roadX(z) + sign * rand(1.35,1.86);
      if (!road(verge,z)) tuft(verge,z,rand(.08,.29));
    }
  }
  const g = cardGeometry(true);
  const grassMat = leafMaterial(fieldMap(rand, false), clock, .079, .21);
  // Each cell can be culled independently. Keep the canal and both verges
  // together in the same column of cells.
  function patches(name,geometry,mat,list,columns) {
    const grid = Array.from({length:columns*5},()=>[]);
    const cell = (value,n)=>Math.floor((value/HILL_START+1)*n*.5);
    for (const plant of list) grid[cell(plant[0],columns)+cell(plant[2],5)*columns].push(plant);
    for (const group of grid) patch(scene,name,geometry,mat,group,low?5:9,low?28:42);
  }
  patches('Grasses and sedges', g, grassMat, grass, 5);
  cards(scene, 'Wildflowers', g, leafMaterial(fieldMap(rand, false, true), clock, .091, .23), flowers);
  const material = leafMaterial(null, clock, .086, 0);
  material.vertexColors = true;
  patches('Bank grass', bladeGeometry(low), material, blades, 1);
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
  const count = Math.round(2*(LIMIT-5)/5.6)+1;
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
      const z = (LIMIT-5)*(2*i/(count-1)-1), t = time * (.8 + .17*sin(i)) + i * 1.8;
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

export function addNature(scene, low = false, treeShadow) {
  const clock = { value: 0 };
  const leaf = leafMap(randomSource(241));
  const bark = barkMap(randomSource(383));
  const branches = branchGeometry(low);
  roadsideTrees(scene, low, clock, leaf, bark, branches);
  woodlands(scene, low, clock, leaf, bark, branches, treeShadow);
  const detail = patchDetail();
  paddies(scene, low, clock, detail.patch);
  meadow(scene, low, clock, detail.patch);
  const wildlife = [egret(scene, 14.5, -1), egret(scene, -23.2, 1), dragonflies(scene)];
  return (time, camera) => {
    clock.value = time;
    detail.update(camera);
    for (const animate of wildlife) animate(time,camera);
  };
}
