import test from 'node:test';
import assert from 'node:assert/strict';
import { createAvatar, createViewmodel } from '../src/characters.js';

test('both LOD meshes keep the same standing and prone body within the collision envelope',()=>{
  const avatar=createAvatar(1);
  for(const team of [0,1,2]){
    for(const prone of team===2?[false]:[false,true]){
      avatar.update({team,prone,x:2,y:.2,z:12,yaw:.2},1,1);
      avatar.root.updateMatrixWorld(true);
      for(const {object} of avatar.root.levels){
        object.computeBoundingBox();
        const {min,max}=object.boundingBox;
        assert.ok(Math.abs(min.y)<.08);
        assert.ok(max.y>(prone?.4:1.5) && max.y<(prone?.65:1.85));
        assert.ok(max.x-min.x<1);
        assert.ok(max.z-min.z<(prone?2:1.1));
      }
    }
  }
  avatar.dispose();
});

test('disguise swaps the first-person model, going out hides both',()=>{
  const model=createViewmodel();
  const p={alive:true,ammo:24,disguised:false,speed:4};
  const visible=()=>{
    const meshes=[];
    model.root.traverseVisible(obj=>{if(obj.isMesh)meshes.push(obj);});
    return meshes;
  };
  model.update(p,0,.016,true,1.8);
  const playing=visible();
  assert.ok(playing.length);
  p.disguised=true;
  model.update(p,1,.016,true,1.8);
  assert.ok(visible().length && visible().every(o=>!playing.includes(o)));
  p.alive=false;
  model.update(p,2,.016,true,1.8);
  assert.equal(visible().length,0);
  model.dispose();
});
