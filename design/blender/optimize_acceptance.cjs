/** Runtime-only batching; the editable Blender sources remain separate.
 * npm install --prefix <tools> @gltf-transform/core@4 @gltf-transform/functions@4
 *   @gltf-transform/extensions@4 meshoptimizer gl-matrix
 * NODE_PATH=<tools>/node_modules node design/blender/optimize_acceptance.cjs <models> <out>
 * No compressed geometry or decoder dependency. Shuttle and pilot static batches use
 * standard KHR_mesh_quantization; named contract nodes retain authored transforms.
 */
const fs = require('node:fs');
const path = require('node:path');
const {NodeIO, PropertyType} = require('@gltf-transform/core');
const {ALL_EXTENSIONS, KHRMeshQuantization} = require('@gltf-transform/extensions');
const {dedup, weld, simplifyPrimitive, prune, quantize, transformPrimitive, joinPrimitives, listTextureSlots} = require('@gltf-transform/functions');
const {MeshoptSimplifier} = require('meshoptimizer');
const {mat4} = require('gl-matrix');

function metrics(file) {
  const b = fs.readFileSync(file);
  const j = JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
  return {bytes:b.length, nodes:j.nodes.length, meshes:j.meshes.length,
    primitives:j.meshes.reduce((n,m)=>n+m.primitives.length,0), materials:j.materials.length,
    vertices:j.meshes.reduce((n,m)=>n+m.primitives.reduce((s,p)=>s+j.accessors[p.attributes.POSITION].count,0),0),
    triangles:j.meshes.reduce((n,m)=>n+m.primitives.reduce((s,p)=>s+(p.indices===undefined?j.accessors[p.attributes.POSITION].count:j.accessors[p.indices].count)/3,0),0),
    clips:(j.animations||[]).map(a=>a.name), extensions:j.extensionsRequired||[]};
}

async function optimize(input, output) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(input), root = doc.getRoot();
  if (path.basename(input)==='shuttle.glb') {
    // Blender's 24fps forced sampler uses whole frames. Preserve every ramp
    // pose and retime both complete takes to the agreed runtime 1.30 seconds.
    for (const animation of root.listAnimations()) {
      if (!['RampOpen','RampClose'].includes(animation.getName())) continue;
      const duration=Math.max(...animation.listSamplers().map(s=>s.getInput().getMax([])[0]));
      for (const sampler of animation.listSamplers()) {
        const input=sampler.getInput();
        sampler.setInput(input.clone().setArray(Float32Array.from(input.getArray(),t=>t*1.3/duration)));
      }
    }
  }
  const animated = new Set(root.listAnimations().flatMap(a=>a.listChannels().map(c=>c.getTargetNode())));
  const protectedMesh = n => animated.has(n) || ['Ceiling raft', 'PressureShell light_inset_sand'].includes(n.getName()) || /^(Screen_|COL_|Btn_|Light_|Glass_|EngineGlow|NavLight|Beacon)/.test(n.getName());
  // These materials can be changed independently by runtime code.
  const liveMaterials = new Set(root.listNodes().filter(protectedMesh).flatMap(n=>n.getMesh()?.listPrimitives().map(p=>p.getMaterial())||[]));
  if (path.basename(input)==='shuttle.glb') {
    const aliases = {console_body:'hull_dark', seat_trim:'hull_accent'};
    for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
      const m = p.getMaterial(), replacement = aliases[m?.getName()];
      if (replacement && !liveMaterials.has(m)) p.setMaterial(root.listMaterials().find(m=>m.getName()===replacement));
    }
  }
  // Remove unused UVs only on untextured static surfaces. Screen UVs are a contract.
  for (const n of root.listNodes()) if (n.getMesh() && !n.getName().startsWith('Screen_')) {
    for (const p of n.getMesh().listPrimitives()) if (!p.getMaterial() || !listTextureSlots(p.getMaterial()).length) {
      for (const s of p.listSemantics()) if (s.startsWith('TEXCOORD_')) p.setAttribute(s,null);
    }
  }
  // Deduplicate exact static materials, but keep every live screen/indicator unique.
  const materialMap = new Map();
  for (const m of root.listMaterials()) {
    if (liveMaterials.has(m)) continue;
    const match = [...materialMap.keys()].find(other=>m.equals(other, new Set(['name'])));
    if (match) {
      for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) if (p.getMaterial()===m) p.setMaterial(match);
    } else materialMap.set(m,true);
  }
  // Stable animation owner: transform rigid parts into its local coordinates.
  // Keep all original group empties and animated ancestry exactly. Disposable
  // static mesh leaves are replaced by material batches.
  const batches = new Map();
  for (const n of [...root.listNodes()]) {
    const mesh = n.getMesh();
    if (!mesh || protectedMesh(n) || n.getSkin()) continue;
    let owner = n.getParentNode();
    while (owner?.getParentNode() && !animated.has(owner) && !['Basement','ShaftLoopNear','ShaftLoopFar','DoorOutside_Main','DoorOutside_Basement','Landing_L2'].includes(owner.getName())) owner = owner.getParentNode();
    if (!owner) continue;
    const matrix = mat4.multiply(mat4.create(),mat4.invert(mat4.create(),owner.getWorldMatrix()),n.getWorldMatrix());
    for (const p of mesh.listPrimitives()) {
      const copy = p.clone();
      // Accessors can be shared across instances; never transform them in place.
      for (const s of copy.listSemantics()) copy.setAttribute(s,copy.getAttribute(s).clone());
      transformPrimitive(copy,matrix);
      const key = owner.getName()+'|'+(copy.getMaterial()?.getName()||'')+'|'+copy.listSemantics().sort().join();
      if (!batches.has(key)) batches.set(key,{owner,parts:[]});
      batches.get(key).parts.push(copy);
    }
    n.setMesh(null);
    if (!n.listChildren().length) n.dispose();
  }
  for (const [key,{owner,parts}] of batches) {
    const prim = parts.length===1 ? parts[0] : joinPrimitives(parts);
    owner.addChild(doc.createNode('Batch_'+key).setMesh(doc.createMesh('Batch_'+key).addPrimitive(prim)));
  }
  await doc.transform(weld());
  // Relative error: 0.01% elevator lettering, 0.1% shuttle, 0.06% elsewhere.
  // Contract meshes (including independently hidden L2 roof panels) excluded.
  for (const n of root.listNodes()) if (n.getMesh() && !protectedMesh(n)) {
    for (const p of n.getMesh().listPrimitives()) simplifyPrimitive(p,{simplifier:MeshoptSimplifier,ratio:.35,error:path.basename(input)==='elevator.glb' ? .0001 : path.basename(input)==='shuttle.glb' ? .001 : .0006,lockBorder:false});
  }
  // Normal quantization does not need compensating node transforms.
  await doc.transform(quantize({pattern:/^NORMAL$/,quantizeNormal:8,cleanup:false}),
    dedup({propertyTypes:[PropertyType.ACCESSOR]}),
    prune({keepLeaves:true,keepAttributes:true,keepExtras:true}));
  if (['shuttle.glb','pilot.glb'].includes(path.basename(input))) {
    for (const n of root.listNodes()) {
      if (!n.getName().startsWith('Batch_') || !n.getMesh()) continue;
      const positions=n.getMesh().listPrimitives().map(p=>p.getAttribute('POSITION'));
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for (const a of positions) {
        const min=a.getMin([]),max=a.getMax([]);
        for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],min[k]);hi[k]=Math.max(hi[k],max[k]);}
      }
      const center=lo.map((v,k)=>(v+hi[k])/2), scale=Math.max(...lo.map((v,k)=>(hi[k]-v)/2))||1;
      for (const p of n.getMesh().listPrimitives()) {
        const a=p.getAttribute('POSITION'), src=a.getArray(), dst=new Int16Array(src.length);
        for(let i=0;i<src.length;i++) dst[i]=Math.round((src[i]-center[i%3])/scale*32767);
        p.setAttribute('POSITION',a.clone().setArray(dst).setNormalized(true));
      }
      n.setTranslation(center).setScale([scale,scale,scale]);
    }
    doc.createExtension(KHRMeshQuantization).setRequired(true);
    await doc.transform(prune({keepLeaves:true,keepAttributes:true,keepExtras:true}));
  }
  // Normal BYTE accessors also require this extension (even with float positions).
  // Add after pruning: generic extension pruning misses the normal-only case.
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  // Only node, material and clip names are runtime contracts. Accessor and
  // mesh datablock names merely repeat those labels in the transport JSON.
  for (const a of root.listAccessors()) a.setName('');
  for (const m of root.listMeshes()) m.setName('');
  // Disposable batch labels carry no runtime meaning. Keep animation/contract names.
  root.listNodes().filter(n=>n.getName().startsWith('Batch_')).forEach((n,i)=>n.setName('B'+i));
  await io.write(output,doc);
}

(async()=>{
  await MeshoptSimplifier.ready;
  const [inputDir,outputDir] = process.argv.slice(2);
  fs.mkdirSync(outputDir,{recursive:true});
  const report = {};
  for (const name of (process.argv.slice(4).length ? process.argv.slice(4) : ['shuttle','pilot','elevator','observatory','lab'])) {
    const input = path.join(inputDir,name+'.glb'), output = path.join(outputDir,name+'.glb');
    const before = metrics(input);
    await optimize(input,output);
    report[name] = {before,after:metrics(output)};
    console.log(name,JSON.stringify(report[name]));
  }
  fs.writeFileSync(path.join(outputDir,'acceptance-metrics.json'),JSON.stringify(report,null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1});
