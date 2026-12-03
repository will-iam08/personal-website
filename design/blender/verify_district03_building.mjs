/** node design/blender/verify_district03_building.mjs
 * Uses canonical TS cinematic and city loop, never changes src or preview.
 * Optional official check: npm install --prefix design/blender/.district03-qa --no-save --package-lock=false gltf-validator
 */
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import * as THREE from 'three';
import {transformSync} from 'esbuild';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const req=createRequire(import.meta.url);
const out=path.join(root,'design/renders/district03-building');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function tsModule(source,requireFn){
  const code=transformSync(source,{loader:'ts',format:'cjs',target:'es2022'}).code;
  const module={exports:{}};new Function('require','exports','module',code)(requireFn,module.exports,module);return module.exports;
}
const authored=Object.fromEntries(['flight_in','flight_out'].map(n=>[`${n}.json`,JSON.parse(read(`design/cinematics/${n}.json`))]));
globalThis.__district03Tracks=authored;
const cine=tsModule(read('src/world/opening/cinematics.ts').replace(/import\.meta\.glob\([^\n]+\)/,'globalThis.__district03Tracks'),n=>n==='three'?THREE:JSON.parse(read(`src/world/opening/${n.replace('./','')}`)));
const geo=tsModule(read('src/world/opening/geo.ts'),()=>THREE);
const lane=[...cine.samplePath(authored['flight_in.json'],.25),...cine.samplePath(authored['flight_out.json'],.25)];
const laneAltitudeOver=(minX,maxX,minZ,maxZ)=>{
  const ys=lane.filter(p=>p.x>=minX-12&&p.x<=maxX+12&&p.z>=minZ-12&&p.z<=maxZ+12).map(p=>p.y);
  return ys.length?Math.min(...ys):null;
};
const {rnd,pick}=geo.seeded(5);
for(let y=2;y<64;y+=4)for(let x=2;x<64;x+=3){const r=rnd();if(r<.24)pick(geo.WIN);}
const B={},N={},all=[],parts=[];
const box=(batch,x,y,z,w,h,d,col,random)=>{
  if(random){random();random();}
  parts.push({x,y,z,w,h,d,batch:batch===B?'B':'N'});
  if(batch===B&&y===0)all.push({x,z,w,h,d});
};
const city=read('src/world/opening/SkylineCity.tsx');
const loop=city.slice(city.indexOf('    for (let gx = -300;'),city.indexOf('    const cityMeshes'));
new Function('B','N','rnd','pick','ST','LAB','laneAltitudeOver','box','hex','NEON','sc',loop)(B,N,rnd,pick,{x:0,z:0},{x:62,z:-300},laneAltitudeOver,box,geo.hex,geo.NEON,geo.sc);
const selected=all.find(b=>Math.abs(b.x+17.80845911512545)<1e-8&&Math.abs(b.z+102.77234791348332)<1e-8);
if(!selected)throw Error('Canonical city identity changed');
const own=parts.filter(p=>p.batch==='B'&&p.x===selected.x&&p.z===selected.z);
const originalTop=Math.max(...own.map(p=>p.y+p.h));
const gap=(a,b)=>Math.hypot(Math.max(Math.abs(a.x-b.x)-(a.w+b.w)/2,0),Math.max(Math.abs(a.z-b.z)-(a.d+b.d)/2,0));
const neighborGap=Math.min(...all.filter(b=>b!==selected).map(b=>gap(selected,b)));
const dist=p=>Math.hypot(Math.max(Math.abs(p.x-selected.x)-selected.w/2,0),Math.max(Math.abs(p.z-selected.z)-selected.d/2,0));
let clearance={distance:Infinity};
for(const [name,tr] of Object.entries(authored)){
  const sampler=new cine.CineSampler(tr,()=>null);const s=cine.newCineSample();
  const last=Math.max(...tr.keyframes.filter(k=>(k.camera.space??'ship')!=='world').map(k=>k.t));
  for(let t=0;t<=last;t+=.01){sampler.sample(t,s);const d=dist(s.shipPos);if(d<clearance.distance)clearance={distance:d,route:name,time:t,position:s.shipPos.toArray()};}
}
const shuttleBytes=fs.readFileSync(path.join(root,'public/models/shuttle.glb'));
const shuttle=JSON.parse(shuttleBytes.subarray(20,20+shuttleBytes.readUInt32LE(12)).toString());
const shuttleNodes=shuttle.nodes.map(n=>{
  const o=new THREE.Object3D();o.name=n.name??'';
  if(n.matrix){o.matrix.fromArray(n.matrix);o.matrix.decompose(o.position,o.quaternion,o.scale);}
  else{if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale);}
  return o;
});
shuttle.nodes.forEach((n,i)=>n.children?.forEach(j=>shuttleNodes[i].add(shuttleNodes[j])));
for(const n of shuttleNodes)if(!n.parent)n.updateMatrixWorld(true);
const resolve=n=>shuttleNodes.find(o=>o.name===n)?.getWorldPosition(new THREE.Vector3())??null;
const sam=new cine.CineSampler(authored['flight_in.json'],resolve),s=cine.newCineSample();sam.sample(8,s);
const cam=s.camPos.clone().applyQuaternion(s.shipQuat).add(s.shipPos);
const forward=s.camLook.clone().sub(s.camPos).applyQuaternion(s.shipQuat).normalize();
const target=new THREE.Vector3(selected.x+selected.w/2,cam.y,selected.z);
const ray=new THREE.Ray(cam,target.clone().sub(cam).normalize());
const intersections=all.map(b=>{
  const v=ray.intersectBox(new THREE.Box3(new THREE.Vector3(b.x-b.w/2,0,b.z-b.d/2),new THREE.Vector3(b.x+b.w/2,b===selected?originalTop:b.h,b.z+b.d/2)),new THREE.Vector3());
  return v?{x:b.x,z:b.z,distance:cam.distanceTo(v)}:null;
}).filter(Boolean).sort((a,b)=>a.distance-b.distance);
if(intersections[0]?.x!==selected.x)throw Error('Selected building occluded by baseline building');
const asset=fs.readFileSync(path.join(root,'public/models/district03-building.glb'));
if(asset.readUInt32LE(0)!==0x46546c67||asset.readUInt32LE(4)!==2||asset.readUInt32LE(8)!==asset.length)throw Error('Invalid GLB header');
const jsonLen=asset.readUInt32LE(12),gltf=JSON.parse(asset.subarray(20,20+jsonLen).toString());
const primitives=gltf.meshes.flatMap(m=>m.primitives);
const triangles=primitives.reduce((n,p)=>n+gltf.accessors[p.indices].count/3,0);
const positions=primitives.map(p=>gltf.accessors[p.attributes.POSITION]);
const bounds=[0,1,2].map(i=>[Math.min(...positions.map(p=>p.min[i])),Math.max(...positions.map(p=>p.max[i]))]);
const node=gltf.nodes.find(n=>n.mesh!==undefined);
if(gltf.materials.length!==3||primitives.length!==3||asset.length>2000000)throw Error('Asset budget exceeded');
if(node.translation?.some(Math.abs)||node.rotation||node.scale)throw Error('Expected base-centred applied transform');
if(bounds[1][0]!==0||Math.abs(bounds[1][1]-originalTop)>.001)throw Error('Height/origin mismatch');
if(gltf.extensionsRequired?.length)throw Error('Runtime extension required');
let validation;
try{
  const validator=req('./.district03-qa/node_modules/gltf-validator');
  validation=await validator.validateBytes(new Uint8Array(asset),{uri:'district03-building.glb'});
  fs.writeFileSync(path.join(out,'gltf_validator.json'),JSON.stringify(validation,null,2));
  if(validation.issues.numErrors)throw Error('Khronos validator errors');
}catch(e){if(e.code==='MODULE_NOT_FOUND')throw Error('Install gltf-validator as documented to finish validation');else throw e;}
const report={assetBytes:asset.length,sha256:crypto.createHash('sha256').update(asset).digest('hex'),triangles,primitives:primitives.length,materials:gltf.materials.length,meshes:gltf.meshes.length,nodes:gltf.nodes.length,images:gltf.images,extensionsUsed:gltf.extensionsUsed??[],extensionsRequired:gltf.extensionsRequired??[],gltfBoundsXYZ:bounds,canonicalSelectedBlock:selected,canonicalOriginalTop:originalTop,footprintNeighborGap:neighborGap,clearanceAt10msSamples:clearance,seatedView:{route:'flight_in',t:8,camera:cam.toArray(),forward:forward.toArray(),fov:s.fov,firstBaselineRayHit:intersections[0]},validatorIssues:validation.issues};
fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
