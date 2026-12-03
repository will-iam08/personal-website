/** Verify this follow-up changes only look vectors in the accepted route data. */
const fs=require('node:fs'),cp=require('node:child_process'),assert=require('node:assert/strict');
const report={base:'6900993',routes:{},models:{}};
for(const name of ['flight_in','flight_out']){
 const file='design/cinematics/'+name+'.json';
 const before=JSON.parse(cp.execFileSync('git',['show','6900993:'+file],{encoding:'utf8',maxBuffer:4e6}));
 const after=JSON.parse(fs.readFileSync(file,'utf8'));
 const strip=c=>({...c,keyframes:c.keyframes.map(k=>({...k,camera:{...k.camera,look:undefined}}))});
 assert.deepEqual(strip(after),strip(before),name+' changed something besides gaze');
 report.routes[name]={duration:after.duration,keys:after.keyframes.length,
   changedLooks:after.keyframes.filter((k,i)=>JSON.stringify(k.camera.look)!==JSON.stringify(before.keyframes[i].camera.look)).length,
   eyePathShipPathYawEventsFovAndEndpointsUnchanged:true};
}
for(const name of ['shuttle','pilot']){
 const file='public/models/'+name+'.glb';
 assert(fs.readFileSync(file).equals(cp.execFileSync('git',['show','6900993:'+file],{maxBuffer:4e6})),name+' geometry changed');
 report.models[name]='Byte-identical to accepted main ride';
}
fs.writeFileSync('design/renders/cockpit-sightline/data-validation.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
