import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Matrix4, Scene, Vector3 } from 'three';
import { addNature } from '../src/foliage.js';
import { houses, villageHouses } from '../src/map.js';

// Only texture painting needs a canvas. Exercise the real Three.js geometry.
function forest(low) {
  const scene = new Scene();
  const ctx = {
    beginPath(){}, moveTo(){}, lineTo(){}, quadraticCurveTo(){}, ellipse(){},
    stroke(){}, fill(){}, fillRect(){}, save(){}, restore(){}, translate(){},
    rotate(){}, drawImage(){}, createLinearGradient(){ return { addColorStop(){} }; }
  };
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  try {
    addNature(scene, low);
    return scene;
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

// Village boxes include the eaves. Extend playable walls to cover their roofs.
const yards = [...villageHouses, ...houses.map(h => ({ ...h, w:h.w+1.8, d:h.d+1.8 }))];
const billboards = ['Cedar belt', 'Mixed woodland'];

for (const low of [true, false]) {
  test(`vegetation clears every house and its eaves (${low ? 'low' : 'high'})`, () => {
    const scene = forest(low);
    const point = new Vector3(), matrix = new Matrix4(), bounds = new Box3();
    for (const name of [...billboards, 'Understory', 'Forest edge crowns', 'Zelkova crowns']) {
      assert.ok(scene.getObjectByName(name)?.count, `Missing ${name}`);
    }
    for (const mesh of scene.children) {
      if (!mesh.isMesh || !mesh.name || mesh.name === 'Red dragonflies') continue;
      const { index, attributes:{ position } } = mesh.geometry;
      // Test whole plants individually, and each triangle in merged trunk meshes.
      const instanced = mesh.isInstancedMesh;
      for (let i = 0; i < (instanced ? mesh.count : index.count / 3); i++) {
        bounds.makeEmpty();
        if (instanced) mesh.getMatrixAt(i, matrix);
        for (let j = 0; j < (instanced ? position.count : 3); j++) {
          point.fromBufferAttribute(position, instanced ? j : index.getX(i*3+j));
          if (instanced) point.applyMatrix4(matrix);
          bounds.expandByPoint(point);
        }
        // Distant crowns rotate around their trunk as the camera moves.
        if (billboards.includes(mesh.name)) {
          const radius = (bounds.max.x - bounds.min.x) / 2;
          bounds.min.z -= radius;
          bounds.max.z += radius;
        }
        for (const { x,z,w,d } of yards) {
          if (!(bounds.max.x < x-w/2 || bounds.min.x > x+w/2 ||
                bounds.max.z < z-d/2 || bounds.min.z > z+d/2)) {
            assert.fail(`${mesh.name} #${i} overlaps house at (${x}, ${z})`);
          }
        }
      }
    }
  });
}
