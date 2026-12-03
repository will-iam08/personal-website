// NODE_PATH=%TEMP%/model-acceptance-tools/node_modules node design/blender/verify_slim_terrace.cjs
const fs=require('node:fs'),cp=require('node:child_process'),crypto=require('node:crypto');
const {NodeIO}=require('@gltf-transform/core'),{ALL_EXTENSIONS}=require('@gltf-transform/extensions');
const validator=require('gltf-validator');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function metrics(b){
  const j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  const ns=j.nodes.filter(n=>n.mesh!==undefined),visible=ns.filter(n=>!/^COL_/.test(n.name));
  function sum(nodes,tri){return nodes.reduce((s,n)=>s+j.meshes[n.mesh].primitives.reduce((a,p)=>a+(tri?(p.indices===undefined?j.accessors[p.attributes.POSITION].count:j.accessors[p.indices].count)/3:1),0),0)}
  return {bytes:b.length,sha256:hash(b),nodes:j.nodes.length,storedPrimitives:j.meshes.reduce((s,m)=>s+m.primitives.length,0),meshPrimitives:sum(ns,false),visiblePrimitives:sum(visible,false),triangles:sum(ns,true),visibleTriangles:sum(visible,true),extensions:j.extensionsUsed,clips:(j.animations||[]).map(a=>({name:a.name,channels:a.channels.length,duration:Math.max(...a.samplers.map(s=>j.accessors[s.input].max[0]))}))};
}
(async()=>{
  const base=fs.readFileSync('design/blender/observatory_slim_base.glb'),candidate=fs.readFileSync('public/models/observatory.glb');
  const old=cp.execFileSync('git',['show','a4119fe:public/models/observatory.glb'],{maxBuffer:8000000});
  const original=cp.execFileSync('git',['show','68073ba:public/models/observatory.glb'],{maxBuffer:8000000});
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),a=await io.readBinary(base),b=await io.readBinary(candidate);
  const nodes=new Map(b.getRoot().listNodes().map(n=>[n.getName(),n]));
  const missing=[],transforms=[];
  for(const n of a.getRoot().listNodes()){
    const other=nodes.get(n.getName());
    if(!other)missing.push(n.getName());
    else if(n.getWorldMatrix().some((v,i)=>Math.abs(v-other.getWorldMatrix()[i])>1e-7))transforms.push(n.getName());
  }
  function meshFingerprint(doc,name){const n=doc.getRoot().listNodes().find(n=>n.getName()===name);return n.getMesh().listPrimitives().map(p=>[...p.listSemantics().map(s=>[s,hash(Buffer.from(p.getAttribute(s).getArray().buffer))]),['indices',hash(Buffer.from(p.getIndices().getArray().buffer))]])}
  const roofs={};
  for(const name of ['Ceiling raft','PressureShell light_inset_sand'])roofs[name]=JSON.stringify(meshFingerprint(a,name))===JSON.stringify(meshFingerprint(b,name));
  function clips(doc){return doc.getRoot().listAnimations().map(anim=>({name:anim.getName(),channels:anim.listChannels().map(c=>({node:c.getTargetNode().getName(),path:c.getTargetPath(),interpolation:c.getSampler().getInterpolation(),input:Array.from(c.getSampler().getInput().getArray()),output:Array.from(c.getSampler().getOutput().getArray())}))}))}
  const animationDataIdentical=JSON.stringify(clips(a))===JSON.stringify(clips(b));
  const validation=await validator.validateBytes(new Uint8Array(candidate));
  const report={acceptedSlim:metrics(base),oldAuthored:metrics(original),supersededTerrace:metrics(old),candidate:metrics(candidate),missingOriginalNodes:missing,changedOriginalWorldTransforms:transforms,roofGeometryByteEquivalent:roofs,animationDataIdentical,validator:{errors:validation.issues.numErrors,warnings:validation.issues.numWarnings,infos:validation.issues.numInfos}};
  fs.writeFileSync('design/renders/connected/slim-terrace-validation.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  if(missing.length||transforms.length||Object.values(roofs).includes(false)||!animationDataIdentical||validation.issues.numErrors||validation.issues.numWarnings)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
