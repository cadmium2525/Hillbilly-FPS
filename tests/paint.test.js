import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { paintSurfaces, projectPaint, createPaintLayer } from '../src/paint.js';

function field(geometry) {
  const scene = new T.Scene();
  const mesh = new T.Mesh(geometry);
  mesh.userData.paintSurface = 'solid';
  scene.add(mesh);
  return scene;
}

// Every painted triangle must be supported by one real triangle, even when
// its texture extends past the silhouette or across an uneven surface.
function checkContact(geometry, impact) {
  const blocks = paintSurfaces(field(geometry));
  const faces = [];
  for (let i=0; i<geometry.index.count; i+=3) {
    const vertices = [0,1,2].map(j=>new T.Vector3().fromBufferAttribute(
      geometry.attributes.position,geometry.index.getX(i+j)));
    faces.push(new T.Triangle(...vertices));
  }
  for (const angle of [0,.41,1.2,2.83]) {
    const patch = projectPaint(blocks,impact,.63,angle,new T.Color(0x06fce3));
    assert.ok(patch && patch.length>=24 && patch.length%24===0);
    const closest = new T.Vector3();
    for (let offset=0; offset<patch.length; offset+=24) {
      const points = [0,8,16].map(j=>{
        for (const uv of [3,4]) assert.ok(Math.abs(patch[offset+j+uv]-.5)<=.500001);
        return new T.Vector3().fromArray(patch,offset+j);
      });
      assert.ok(faces.some(f=>points.every(p=>
        f.closestPointToPoint(p,closest).distanceTo(p)<1e-5)), 'unsupported patch');
    }
  }
}

test('a splat near the top and side of a bale stays inside the silhouette',()=>{
  const box = new T.BoxGeometry(1.4,1.64,3);
  checkContact(box,{x:.69,y:.81,z:1.5});
  checkContact(box,{x:.68,y:.82,z:1.48});
});

test('paint follows a curved trunk and the folds of a bank',()=>{
  checkContact(new T.CylinderGeometry(.33,.48,4,12),{x:.32,y:0,z:.32});
  const bank = new T.PlaneGeometry(1,1,4,4).rotateX(-Math.PI/2);
  const pos = bank.attributes.position;
  for(let i=0; i<pos.count; i++)pos.setY(i,Math.abs(pos.getX(i))*.65);
  checkContact(bank,{x:.01,y:0,z:0});
});

test('empty space leaves no persistent decal, and the paint budget resets between rounds',()=>{
  const scene=field(new T.BoxGeometry(4,1,1)), layer=createPaintLayer(scene,null,2);
  const paint=scene.getObjectByName('Paint marks');
  const stamp=x=>{layer.stamp({x,y:0,z:.5},new T.Color());layer.flush();};
  stamp(5);
  assert.equal(paint.visible,false);
  stamp(-1);
  stamp(0);
  stamp(1);
  assert.ok(paint.visible && paint.geometry.drawRange.count>0);
  for(let i=0;i<paint.geometry.drawRange.count;i++) {
    assert.ok(paint.geometry.attributes.position.getX(i)>-.5);
  }
  layer.reset();
  assert.equal(paint.visible,false);
  stamp(1);
  for(let i=0;i<paint.geometry.drawRange.count;i++) {
    assert.ok(paint.geometry.attributes.position.getX(i)>.5);
  }
});
