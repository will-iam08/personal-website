/** NODE_PATH=<gltf-tools>/node_modules node design/cinematics/validate_ride_assets.cjs */
const fs=require('node:fs'),assert=require('node:assert/strict'),cp=require('node:child_process');
const validator=require('gltf-validator');
(async()=>{
  const report={};
  for(const name of ['shuttle']) {
    const bytes=fs.readFileSync(`public/models/${name}.glb`);
    const result=await validator.validateBytes(new Uint8Array(bytes),{maxIssues:100});
    report[name]={bytes:bytes.length,errors:result.issues.numErrors,warnings:result.issues.numWarnings,infos:result.issues.numInfos,messages:result.issues.messages.filter(m=>m.severity<2)};
    assert.equal(result.issues.numErrors,0,name+' validation errors');
    assert.equal(result.issues.numWarnings,0,name+' validation warnings');
  }
  const pilot=fs.readFileSync('public/models/pilot.glb');
  report.pilotUnchangedFromBase=pilot.equals(cp.execFileSync('git',['show','dadc1c3:public/models/pilot.glb'],{maxBuffer:4e6}));
  assert(report.pilotUnchangedFromBase,'separately owned pilot must remain unchanged');
  report.combinedCrewBytes=report.shuttle.bytes+pilot.length;
  assert(report.combinedCrewBytes<=600000);
  fs.writeFileSync('design/renders/flight-walk/validation.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
