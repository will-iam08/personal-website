/** Patch only the terrace opening and collision footprint into accepted 3aacccb.
 * NODE_PATH=%TEMP%/model-acceptance-tools/node_modules
 * Requires @gltf-transform/core, functions, extensions and gl-matrix, v4.
 * Never re-batches/simplifies the baseline or changes its exact node names.
 */
const fs = require('node:fs');
const crypto = require('node:crypto');
const {NodeIO} = require('@gltf-transform/core');
const {ALL_EXTENSIONS} = require('@gltf-transform/extensions');
const {mergeDocuments} = require('@gltf-transform/functions');
const {vec3} = require('gl-matrix');
const [basePath, deltaPath, outPath] = process.argv.slice(2);
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

(async()=>{
  if (sha(fs.readFileSync(basePath)) !== 'de7a2cd0947446c4f2dc1448b9482475e9175c7feec34a4c3315f0581e1801af') throw Error('Wrong slim baseline');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(basePath), root = doc.getRoot();
  const names = new Map(root.listNodes().map(n=>[n.getName(),n]));
  const beforeTransforms = new Map(root.listNodes().map(n=>[n.getName(),Array.from(n.getWorldMatrix())]));
  const removed = [];
  // Simplified static batches still consist of disconnected cassette/glyph parts.
  // Remove entire components within the construction cassette, leaving all other
  // accessors, indices, materials, original node names and roof meshes intact.
  for (const n of root.listNodes()) for (const p of n.getMesh()?.listPrimitives() || []) {
    if (/^COL_/.test(n.getName())) continue;
    const pos = p.getAttribute('POSITION'), idx = p.getIndices();
    if (!idx) continue;
    const ids = idx.getArray(), parent = Array.from({length:pos.getCount()},(_,i)=>i);
    function find(a){while(parent[a]!==a){parent[a]=parent[parent[a]];a=parent[a]}return a}
    function union(a,b){parent[find(a)]=find(b)}
    for(let i=0;i<ids.length;i+=3){union(ids[i],ids[i+1]);union(ids[i],ids[i+2])}
    const parts = new Map(), matrix = n.getWorldMatrix();
    for(let i=0;i<ids.length;i++){
      const v=ids[i], group=find(v);
      if(!parts.has(group))parts.set(group,{min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity],triangles:[]});
      const part=parts.get(group), world=vec3.transformMat4([],pos.getElement(v,[]),matrix);
      for(let k=0;k<3;k++){part.min[k]=Math.min(part.min[k],world[k]);part.max[k]=Math.max(part.max[k],world[k])}
      if(i%3===0)part.triangles.push(i);
    }
    const discard = new Set();
    for(const part of parts.values()){
      const [lo,hi]=[part.min,part.max];
      const cassette=lo[0]>=-5.09&&hi[0]<=-3.425&&lo[2]>=5.26&&hi[2]<=5.72&&lo[1]>=-.05&&hi[1]<=4.4;
      const oldSign=p.getMaterial()?.getName()==='ink_graphite'&&lo[0]>=-6.4&&hi[0]<=-.9&&lo[1]>2.2&&hi[1]<2.95&&lo[2]>=5.20&&hi[2]<=5.29;
      if(cassette||oldSign){part.triangles.forEach(i=>discard.add(i));removed.push({node:n.getName(),min:lo,max:hi,triangles:part.triangles.length})}
    }
    if(discard.size){
      const keep=[];for(let i=0;i<ids.length;i+=3)if(!discard.has(i))keep.push(ids[i],ids[i+1],ids[i+2]);
      if(keep.length)p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new ids.constructor(keep)).setBuffer(root.listBuffers()[0]));
      else {const mesh=n.getMesh();mesh.removePrimitive(p);p.dispose();if(!mesh.listPrimitives().length){n.setMesh(null);mesh.dispose()}}
    }
  }
  if(removed.filter(p=>p.min[0]>-5.1&&p.max[0]<-3.42).length<4)throw Error('Cassette component detection failed');
  const delta=await io.read(deltaPath), oldRoot=names.get('Observatory');
  const mapping=mergeDocuments(doc,delta);
  const incoming=mapping.get(delta.getRoot().listNodes().find(n=>n.getName()==='Observatory'));
  for(const child of [...incoming.listChildren()]){
    if(['COL_Bounds','COL_RearWest_A'].includes(child.getName())){
      child.dispose();continue;
    }
    oldRoot.addChild(child);
  }
  for(const scene of [...root.listScenes()])if(scene!==root.getDefaultScene())scene.dispose();
  incoming.dispose();
  function collisionBox(node,lo,hi){
    const matrix=node.getWorldMatrix();
    const {mat4}=require('gl-matrix'), inv=mat4.invert([],matrix);
    const corners=[];
    for(let x of [lo[0],hi[0]])for(let y of [lo[1],hi[1]])for(let z of [lo[2],hi[2]])corners.push(...vec3.transformMat4([],[x,y,z],inv));
    const mesh=doc.createMesh(), buffer=root.listBuffers()[0];
    const pos=doc.createAccessor().setType('VEC3').setArray(new Float32Array(corners)).setBuffer(buffer);
    const ids=[0,1,3,0,3,2,4,6,7,4,7,5,0,4,5,0,5,1,2,3,7,2,7,6,0,2,6,0,6,4,1,5,7,1,7,3];
    mesh.addPrimitive(doc.createPrimitive().setAttribute('POSITION',pos).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(ids)).setBuffer(buffer)));
    node.setMesh(mesh);
  }
  collisionBox(names.get('COL_RearWest'),[-8.5,-.03,5.26],[-5.074,2.65,5.73]);
  collisionBox(names.get('COL_Bounds'),[-11.1,-.03,-5.58],[8.63,2.65,12.3]);
  // Assert exact original names/transforms, including individually hideable roof.
  for(const [name,m] of beforeTransforms){
    const n=names.get(name);
    if(!root.listNodes().includes(n)||n.getWorldMatrix().some((v,i)=>Math.abs(v-m[i])>1e-7))throw Error('Original transform lost: '+name);
  }
  for(const name of ['Ceiling raft','PressureShell light_inset_sand'])if(!names.get(name)?.getMesh())throw Error('Roof contract lost');
  const buffer=root.listBuffers()[0];
  for(const accessor of root.listAccessors())accessor.setBuffer(buffer);
  for(const other of root.listBuffers().slice(1))other.dispose();
  await io.write(outPath,doc);
  fs.writeFileSync(require('node:path').resolve(__dirname,'../renders/connected/terrace-composition.json'),JSON.stringify({source:basePath,sourceSha256:sha(fs.readFileSync(basePath)),removed,originalNodesPreserved:beforeTransforms.size,bytes:fs.statSync(outPath).size},null,2));
  console.log('Composed slim terrace',fs.statSync(outPath).size,'bytes;',beforeTransforms.size,'original nodes/transforms preserved;',removed.length,'components removed');
})().catch(e=>{console.error(e);process.exitCode=1});
