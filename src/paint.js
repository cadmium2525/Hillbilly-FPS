import * as T from 'three';

// Farm, bark and terrain vertices are baked in world coordinates. Bound small
// runs of triangles once, so impacts only have to inspect nearby surfaces.
export function paintSurfaces(scene) {
  const blocks = [], point = new T.Vector3();
  scene.traverse(mesh => {
    const surface = mesh.userData.paintSurface;
    if (!surface) return;
    const {index,attributes:{position}} = mesh.geometry;
    for (let start=0; start<index.count; start+=96) {
      const end = Math.min(start+96,index.count);
      const box = new T.Box3();
      for (let i=start; i<end; i++) {
        box.expandByPoint(point.fromBufferAttribute(position,index.getX(i)));
      }
      blocks.push({box,position,index,start,end,surface});
    }
  });
  return blocks;
}

// Clip a convex polygon against one side of the stamp volume. Intersections
// lie along the original triangle edges, so no vertices extend into air.
function clip(poly, axis, sign, limit) {
  const out = [];
  let previous = poly.at(-1);
  let a = previous[axis]*sign-limit;
  for (const point of poly) {
    const b = point[axis]*sign-limit;
    if ((a>0)!==(b>0)) out.push(previous.clone().lerp(point,a/(a-b)));
    if (b<=0) out.push(point);
    previous=point;
    a=b;
  }
  return out;
}

export function projectPaint(blocks, hit, size, angle, color) {
  const point = new T.Vector3(hit.x,hit.y,hit.z);
  const center = new T.Vector3(), normal = new T.Vector3(), nearest = new T.Vector3();
  const triangle = new T.Triangle(), nearby = [];
  // The simulation uses simplified collision boxes. Find real geometry
  // within 30 cm, skipping empty corners of roofs and tree proxies.
  let best = .30**2, surface;
  const half = size/2, depth = .14;
  const reach = Math.hypot(half,half,depth)+.30;
  for (const block of blocks) {
    if (block.box.distanceToPoint(point)>reach) continue;
    const {position,index,start,end}=block;
    for (let i=start; i<end; i+=3) {
      triangle.a.fromBufferAttribute(position,index.getX(i));
      triangle.b.fromBufferAttribute(position,index.getX(i+1));
      triangle.c.fromBufferAttribute(position,index.getX(i+2));
      triangle.closestPointToPoint(point,nearest);
      const distance = nearest.distanceToSquared(point);
      if (!(distance<=reach*reach) || triangle.getArea()<.00001) continue;
      nearby.push({triangle:triangle.clone(),surface:block.surface});
      if (distance<best) {
        best=distance;
        surface=block.surface;
        center.copy(nearest);
        triangle.getNormal(normal);
      }
    }
  }
  if (!surface) return null;

  const front = new T.Vector3(0,0,1);
  const frame = new T.Quaternion().setFromUnitVectors(front,normal)
    .multiply(new T.Quaternion().setFromAxisAngle(front,angle));
  const inverse = frame.clone().invert();
  const vertices = [];
  for (const face of nearby) {
    if (face.surface!==surface) continue;
    const tri=face.triangle;
    // Include bevels, but avoid stretching the motif down perpendicular faces.
    if (Math.abs(tri.getNormal(nearest).dot(normal))<.42) continue;
    let poly=[tri.a,tri.b,tri.c];
    for (const p of poly) p.sub(center).applyQuaternion(inverse);
    for (const axis of ['z','x','y']) {
      const bound=axis==='z'?depth:half;
      poly=clip(poly,axis,1,bound);
      if (poly.length<3) break;
      poly=clip(poly,axis,-1,bound);
      if (poly.length<3) break;
    }
    for (let i=2; i<poly.length; i++) {
      for (const p of [poly[0],poly[i-1],poly[i]]) {
        const v=nearest.copy(p).applyQuaternion(frame).add(center);
        vertices.push(v.x,v.y,v.z,.5+p.x/size,.5+p.y/size,color.r,color.g,color.b);
      }
    }
  }
  return vertices.length ? new Float32Array(vertices) : null;
}

// All marks share one draw call. Repack only on frames with new impacts.
export function createPaintLayer(scene, texture, limit) {
  const blocks=paintSurfaces(scene), patches=[];
  const mesh = new T.Mesh(new T.BufferGeometry(),new T.MeshLambertMaterial({
    map:texture,vertexColors:true,flatShading:true,side:T.DoubleSide,alphaTest:.45,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  }));
  mesh.name='Paint marks';
  mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  mesh.renderOrder=1;
  mesh.visible=false;
  scene.add(mesh);
  let buffer, dirty=false;
  return {
    reset() {
      patches.length=0;
      mesh.visible=dirty=false;
    },
    stamp(hit,color) {
      const patch=projectPaint(blocks,hit,.38+Math.random()*.25,Math.random()*Math.PI*2,color);
      if (!patch) return;
      if (patches.length===limit) patches.shift();
      patches.push(patch);
      dirty=true;
    },
    flush() {
      if (!dirty) return;
      const length=patches.reduce((n,p)=>n+p.length,0);
      if (!buffer || length>buffer.array.length) {
        mesh.geometry.dispose();
        mesh.geometry=new T.BufferGeometry();
        buffer=new T.InterleavedBuffer(new Float32Array(T.MathUtils.ceilPowerOfTwo(length)),8);
        buffer.setUsage(T.DynamicDrawUsage);
        for (const [key,n,offset] of [['position',3,0],['uv',2,3],['color',3,5]]) {
          mesh.geometry.setAttribute(key,new T.InterleavedBufferAttribute(buffer,n,offset));
        }
      }
      let offset=0;
      for (const p of patches) {
        buffer.array.set(p,offset);
        offset+=p.length;
      }
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0,length);
      buffer.needsUpdate=true;
      mesh.geometry.setDrawRange(0,length/8);
      mesh.visible=true;
      dirty=false;
    }
  };
}
