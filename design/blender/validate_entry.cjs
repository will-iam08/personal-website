// NODE_PATH=<tools>/node_modules node design/blender/validate_entry.cjs [before.glb]
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const validator=require('gltf-validator');
const file='public/models/lab_exterior.glb',bytes=fs.readFileSync(file);
const parse=b=>JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
const g=parse(bytes),old=parse(fs.readFileSync(process.argv[2]||'../landings/public/models/lab_exterior.glb'));
const contract=n=>/^COL_|^(LabExterior|Threshold_LabExterior|Spawn_LabExterior|PadBridge_LabExterior|Light_ExteriorEntry)$/.test(n.name);
const clean=n=>Object.fromEntries(Object.entries(n).filter(([k])=>!['mesh','children'].includes(k)));
const oldNodes=old.nodes.filter(contract),newNodes=g.nodes.filter(contract);
for(const n of oldNodes)assert.deepEqual(clean(newNodes.find(o=>o.name===n.name)),clean(n));
for(const n of oldNodes.filter(n=>n.name.startsWith('COL_'))){
 const next=newNodes.find(o=>o.name===n.name);
 const bounds=(doc,node)=>doc.meshes[node.mesh].primitives.map(p=>{const a=doc.accessors[p.attributes.POSITION];return [a.min,a.max]});
 assert.deepEqual(bounds(old,n),bounds(g,next));
}
assert(!g.extensionsUsed?.includes('KHR_lights_punctual'));
const count=(doc,collision)=>doc.nodes.filter(n=>n.mesh!==undefined&&(/^COL_/.test(n.name)===collision)).flatMap(n=>doc.meshes[n.mesh].primitives);
const visible=count(g,false),hidden=count(g,true);
validator.validateBytes(new Uint8Array(bytes),{uri:file}).then(validation=>{
 const report={file,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),visiblePrimitives:visible.length,visibleDraws:visible.length,visibleTriangles:visible.reduce((s,p)=>s+g.accessors[p.indices].count/3,0),hiddenColliderPrimitives:hidden.length,hiddenColliderTriangles:hidden.reduce((s,p)=>s+g.accessors[p.indices].count/3,0),contractNodesUnchanged:oldNodes.map(n=>n.name),noRealLights:true,validation};
 fs.writeFileSync('design/renders/entry-lettering/validation.json',JSON.stringify(report,null,2)+'\n');
 console.log({...report,validation:validation.issues});
 assert.equal(validation.issues.numErrors,0);assert.equal(validation.issues.numWarnings,0);
});
