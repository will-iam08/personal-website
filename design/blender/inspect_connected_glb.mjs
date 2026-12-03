// Read the actual exported scene graph, accessor bounds and primitive budgets.
// node design/blender/inspect_connected_glb.mjs public/models/landings.glb
import fs from 'node:fs';
import { Matrix4, Quaternion, Vector3, Box3 } from 'three';
const path = process.argv[2];
const bytes = fs.readFileSync(path);
const g = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
const results = [];
function visit(i, parent, group) {
  const n = g.nodes[i];
  const local = n.matrix ? new Matrix4().fromArray(n.matrix) : new Matrix4().compose(
    new Vector3(...(n.translation || [0,0,0])),
    new Quaternion(...(n.rotation || [0,0,0,1])), new Vector3(...(n.scale || [1,1,1])));
  const world = parent.clone().multiply(local);
  const collision = /^COL_|_COL(?:_|$)/.test(n.name) || n.extras?.collision;
  let draws = 0, triangles = 0;
  const bounds = new Box3();
  if (n.mesh !== undefined) for (const p of g.meshes[n.mesh].primitives) {
    draws++;
    triangles += (p.indices !== undefined ? g.accessors[p.indices].count : g.accessors[p.attributes.POSITION].count) / 3;
    const a = g.accessors[p.attributes.POSITION];
    if (a.min) bounds.union(new Box3(new Vector3(...a.min), new Vector3(...a.max)).applyMatrix4(world));
  }
  results.push({name:n.name, group, collision:!!collision, position:new Vector3().setFromMatrixPosition(world).toArray(),
    draws, triangles, ...(bounds.isEmpty()?{}:{min:bounds.min.toArray(),max:bounds.max.toArray()})});
  for (const c of n.children || []) visit(c, world, group);
}
for (const i of g.scenes[g.scene || 0].nodes) visit(i, new Matrix4(), g.nodes[i].name);
const visible = results.filter(n=>!n.collision);
console.log(JSON.stringify({path, bytes:bytes.length, extensions:g.extensionsUsed || [],
  visibleDraws:visible.reduce((s,n)=>s+n.draws,0), visibleTriangles:visible.reduce((s,n)=>s+n.triangles,0),
  animations:(g.animations||[]).map(a=>({name:a.name,channels:a.channels.length})),nodes:results}, null, 2));
