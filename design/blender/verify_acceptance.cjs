/** NODE_PATH=<tools>/node_modules node design/blender/verify_acceptance.cjs <before-models> <after-models> <report.json> */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const validator=require('gltf-validator');
const THREE=require('three');
global.self=globalThis;

function raw(file){const b=fs.readFileSync(file);return {b,j:JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))};}
function stats({b,j}){return {bytes:b.length,nodes:j.nodes.length,primitives:j.meshes.reduce((n,m)=>n+m.primitives.length,0),materials:j.materials.length,triangles:j.meshes.reduce((n,m)=>n+m.primitives.reduce((s,p)=>s+j.accessors[p.indices??p.attributes.POSITION].count/3,0),0),clips:j.animations.map(a=>a.name)};}
async function load(loader,file){const {b}=raw(file);return await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');}
function close(a,b,label,tolerance=1e-4){assert.equal(a.length,b.length,label);for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<tolerance,`${label}[${i}]: ${a[i]} != ${b[i]}`);}

(async()=>{
 const base=path.resolve(path.dirname(require.resolve('three')),'..');
 const {GLTFLoader}=await import(pathToFileURL(path.join(base,'examples/jsm/loaders/GLTFLoader.js')));
 const loader=new GLTFLoader();
 loader.register(()=>({name:'AcceptanceTexture',loadTexture:async()=>new THREE.Texture()}));
 const [beforeDir,afterDir,reportPath]=process.argv.slice(2),report={};
 for(const name of ['shuttle','pilot','elevator','observatory','lab']){
  const oldPath=path.join(beforeDir,name+'.glb'),newPath=path.join(afterDir,name+'.glb');
  const before=raw(oldPath),after=raw(newPath), errors=[];
  const oldNodes=new Map(before.j.nodes.map((n,i)=>[n.name,{n,i}])),newNodes=new Map(after.j.nodes.map((n,i)=>[n.name,{n,i}]));
  const animatedNames=new Set(before.j.animations.flatMap(a=>a.channels.map(c=>before.j.nodes[c.target.node].name)));
  const hideableRoof=['Ceiling raft','PressureShell light_inset_sand'];
  const contractNames=new Set([...animatedNames,...before.j.nodes.filter(n=>!('mesh' in n)||hideableRoof.includes(n.name)||/^(Screen_|COL_|Btn_|Light_|Glass_|EngineGlow|NavLight|Beacon)/.test(n.name)).map(n=>n.name)]);
  function parentName(j,index){return j.nodes.find(n=>n.children?.includes(index))?.name;}
  for(const key of contractNames){
   const old=oldNodes.get(key),next=newNodes.get(key);assert.ok(next,`missing ${name}/${key}`);
   assert.equal(parentName(before.j,old.i),parentName(after.j,next.i),`changed parent ${name}/${key}`);
   for(const [field,defaultValue] of [['translation',[0,0,0]],['rotation',[0,0,0,1]],['scale',[1,1,1]]])close(old.n[field]||defaultValue,next.n[field]||defaultValue,`${name}/${key}/${field}`);
   if(key.startsWith('Screen_')){
    assert.notEqual(next.n.mesh,undefined,`${key} lost its mesh`);
    for(const p of after.j.meshes[next.n.mesh].primitives)assert.ok(p.attributes.TEXCOORD_0!==undefined,`${key} missing UVs`);
   }
  }
  assert.deepEqual(before.j.animations.map(a=>a.name).sort(),after.j.animations.map(a=>a.name).sort());
  const old=await load(loader,oldPath),next=await load(loader,newPath),poses=[];
  if(name==='observatory') for(const key of hideableRoof){
   const a=old.scene.getObjectByName(key.replaceAll(' ','_')),b=next.scene.getObjectByName(key.replaceAll(' ','_'));
   assert(a?.isMesh&&b?.isMesh,`${key} must keep independently hideable geometry`);
   const points=o=>{const p=o.geometry.getAttribute('position');return [...new Set(Array.from({length:p.count},(_,i)=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(5)).join(',')))].sort()};
   assert.deepEqual(points(a),points(b),`${key} geometry changed`);
   b.visible=false;assert.equal(b.visible,false);
  }
  const samples=[0,.125,.25,.375,.5,.625,.75,.875,1];
  for (const key of contractNames) if(key.startsWith('Screen_')) {
   const a=old.scene.getObjectByName(key),b=next.scene.getObjectByName(key);
   const signature=mesh=>{
    const u=mesh.geometry.attributes.uv,p=mesh.geometry.attributes.position;
    return Array.from({length:u.count},(_,i)=>[p.getX(i),p.getY(i),p.getZ(i),u.getX(i),u.getY(i)])
     .sort((x,y)=>x[0]-y[0]||x[1]-y[1]||x[2]-y[2]);
   };
   const u=signature(a),v=signature(b);
   assert.equal(u.length,v.length,`${name}/${key}/UV count`);
   for(let i=0;i<u.length;i++)close(u[i],v[i],`${name}/${key}/UV/${i}`);
  }
  for(const clip of old.animations){
   const nextClip=next.animations.find(c=>c.name===clip.name);close([clip.duration],[nextClip.duration],`${name}/${clip.name}/duration`);
   for(const ratio of samples){
    const a=new THREE.AnimationMixer(old.scene),b=new THREE.AnimationMixer(next.scene);
    a.clipAction(clip).setLoop(THREE.LoopOnce,1).play();b.clipAction(nextClip).setLoop(THREE.LoopOnce,1).play();
    a.setTime(clip.duration*ratio);b.setTime(nextClip.duration*ratio);old.scene.updateMatrixWorld(true);next.scene.updateMatrixWorld(true);
    for(const key of animatedNames){const x=old.scene.getObjectByName(key),y=next.scene.getObjectByName(key);assert.ok(x&&y,key);close(x.matrixWorld.elements,y.matrixWorld.elements,`${name}/${clip.name}/${ratio}/${key}`);}
    a.stopAllAction();b.stopAllAction();a.uncacheRoot(old.scene);b.uncacheRoot(next.scene);
   }
   poses.push({clip:clip.name,duration:clip.duration,samples});
  }
  const checked=await validator.validateBytes(new Uint8Array(after.b),{maxIssues:1000});
  const issues=checked.issues;assert.equal(issues.numErrors,0,`${name} validation errors: ${JSON.stringify(issues.messages.filter(m=>m.severity===0))}`);
  report[name]={before:stats(before),after:stats(after),contractNodesChecked:contractNames.size,poses,
   validation:{numErrors:issues.numErrors,numWarnings:issues.numWarnings,numInfos:issues.numInfos,messages:issues.messages.filter(m=>m.severity<2)}};
  console.log(name,JSON.stringify({before:report[name].before,after:report[name].after,contractNodes:contractNames.size,poseSamples:poses.length*samples.length,errors:issues.numErrors,warnings:issues.numWarnings}));
 }
 fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1});
