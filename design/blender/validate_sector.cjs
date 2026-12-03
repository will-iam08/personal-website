/** NODE_PATH=<gltf-tools>/node_modules node design/blender/validate_sector.cjs */
const fs=require('node:fs'),cp=require('node:child_process'),assert=require('node:assert/strict');
const validator=require('gltf-validator');
const parse=b=>JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
(async()=>{
 const bytes=fs.readFileSync('public/models/elevator.glb'),after=parse(bytes);
 const before=parse(cp.execFileSync('git',['show','dadc1c3:public/models/elevator.glb'],{maxBuffer:4e6}));
 const nodes=new Map(after.nodes.map(n=>[n.name,n]));
 const required=before.nodes.filter(n=>n.mesh===undefined||/^(Cam|Screen_|Light_|Btn_|Door|Glass_)/.test(n.name));
 for(const n of required){const next=nodes.get(n.name);assert(next,'missing '+n.name);
   for(const [key,def]of[['translation',[0,0,0]],['rotation',[0,0,0,1]],['scale',[1,1,1]]])assert.deepEqual(next[key]||def,n[key]||def,n.name+'/'+key);
 }
 assert.deepEqual(after.animations.map(a=>a.name).sort(),before.animations.map(a=>a.name).sort());
 for(const a of after.animations){const b=before.animations.find(b=>b.name===a.name);
   assert.deepEqual(a.channels.map(c=>after.nodes[c.target.node].name+'/'+c.target.path).sort(),b.channels.map(c=>before.nodes[c.target.node].name+'/'+c.target.path).sort());
   const duration=j=>Math.max(...j.samplers.map(s=>after.accessors[s.input].max[0]));
   assert(Math.abs(duration(a)-1.2)<.0001,a.name+' duration');
 }
 assert(bytes.length<600000);
 const result=await validator.validateBytes(new Uint8Array(bytes),{maxIssues:100});
 assert.equal(result.issues.numErrors,0);assert.equal(result.issues.numWarnings,0);
 const report={bytes:bytes.length,errors:result.issues.numErrors,warnings:result.issues.numWarnings,
   contractNodesPreserved:required.length,clips:after.animations.map(a=>a.name),duration:1.2};
 fs.writeFileSync('design/renders/elevator-aperture/asset-validation.json',JSON.stringify(report,null,2)+'\n');
 console.log(report);
})().catch(e=>{console.error(e);process.exitCode=1});
