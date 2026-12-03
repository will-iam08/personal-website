/** Capture normal PlayerController ride cameras through Orca's browser CLI.
 * node design/blender/capture_sector.cjs <browser-page-id>
 * The local Vite page must already be loaded. No src or camera code is edited.
 */
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const page=process.argv[2],orca=process.env.ORCA_CLI_COMMAND||'orca';
if(!page)throw Error('Pass the Orca browser page id');
const out='design/renders/elevator-aperture';fs.mkdirSync(out,{recursive:true});
function cli(args){const text=cp.execFileSync(orca,[...args,'--json'],{encoding:'utf8',maxBuffer:4e6});const r=JSON.parse(text);if(!r.ok)throw Error(JSON.stringify(r));return r.result;}
function evaluate(js){return cli(['eval','--page',page,'--expression',js]);}
// Match this Windows desktop's 150% display scale so native screenshots
// contain the complete 1440x900 viewport, rather than a scaled inset.
cli(['viewport','--page',page,'--width','1440','--height','900','--scale','1.5']);
evaluate(`(async()=>{
  window.qaStore=(await import('/src/state/store.ts')).useAppStore;
  qaStore.setState({screen:'play',muted:true});
  const url=performance.getEntriesByType('resource').find(e=>e.name.includes('/@react-three_fiber.js')).name;
  const roots=(await import(url))._roots;
  await new Promise((resolve,reject)=>{const start=performance.now();function ready(){
    const entry=roots.get(document.querySelector('canvas'));
    if(entry)window.qaRoot=entry.store;
    if(window.qaRoot?.getState().scene.getObjectByName('ShaftLoopFar'))return resolve();
    if(performance.now()-start>10000)return reject(Error('Elevator GLB did not load'));
    requestAnimationFrame(ready);
  }ready()});
  window.qaT=2.2;
  __pose.current.y=-80;
  __ride.current={phase:'ride',enterT:10,origin:{...__pose.current},originFloor:'main',vt:2.2,
    t:2.2,dest:{...__pose.current},destFloor:'basement',dir:-1,fromLabel:'L1',toLabel:'B1',
    sfxCloseFired:true,sfxFlipFired:true,sfxOpenFired:true,endFired:false};
  Object.defineProperty(__ride.current,'t',{configurable:true,get:()=>qaT,set:()=>{}});
  return 'Ready: camera follows unmodified PlayerController and moving-loop equations';
})()`);
cli(['mouse','move','--page',page,'--x','720','--y','450']);
const records=[];
for(const route of ['l1-to-b1','l2-to-l1']){
  evaluate(`(async()=>{__ride.current=null;Object.assign(__pose.current,{x:${route==='l2-to-l1'?600:0},
    y:${route==='l2-to-l1'?-30:-80},z:${route==='l2-to-l1'?4.05:10.2},yaw:0,pitch:0});
    qaStore.setState({floor:'main'});await new Promise(r=>setTimeout(r,500));
    qaT=1.7;__ride.current={phase:'ride',enterT:10,origin:{...__pose.current},
      originFloor:'${route==='l2-to-l1'?'l2':'main'}',vt:1.7,t:1.7,dest:{...__pose.current},
      destFloor:'${route==='l2-to-l1'?'main':'basement'}',dir:-1,
      fromLabel:'${route==='l2-to-l1'?'L2':'L1'}',toLabel:'${route==='l2-to-l1'?'L1':'B1'}',
      sfxCloseFired:true,sfxFlipFired:true,sfxOpenFired:true,endFired:false};
    Object.defineProperty(__ride.current,'t',{configurable:true,get:()=>qaT,set:()=>{}});return true;
  })()`);
  for(const t of [1.7,2.2,2.7]){
  evaluate(`(async()=>{qaT=${t};__pose.current.x=${route==='l2-to-l1'?600:0};
    __pose.current.y=${route==='l2-to-l1'?-30:-80};
    __ride.current.originFloor='${route==='l2-to-l1'?'l2':'main'}';
    __ride.current.fromLabel='${route==='l2-to-l1'?'L2':'L1'}';
    __ride.current.toLabel='${route==='l2-to-l1'?'L1':'B1'}';
    __ride.current.destFloor='${route==='l2-to-l1'?'main':'basement'}';
    qaStore.setState({nearStation:null,focusedStation:null});
    await new Promise(r=>setTimeout(r,500));return true;
  })()`);
  const name=route+'-'+String(t).replace('.','_')+'.png';
  const shot=cli(['screenshot','--page',page]);
  fs.copyFileSync(shot.path,path.join(out,name));
  const state=evaluate(`(()=>{const s=qaRoot.getState();return {t:__ride.current.vt,
    eye:s.camera.position.toArray(),rotation:s.camera.rotation.toArray(),
    near:s.scene.getObjectByName('ShaftLoopNear').position.toArray(),
    far:s.scene.getObjectByName('ShaftLoopFar').position.toArray()}})()`);
  records.push({route,t,file:name,state:JSON.parse(state.result)});
  }
  evaluate(`(async()=>{qaT=2.2;Object.defineProperty(__ride.current,'vt',{
    configurable:true,get:()=>2.7,set:()=>{}});await new Promise(r=>setTimeout(r,500));return true;})()`);
  const name=route+'-held-rear-shaft-2_7.png';
  fs.copyFileSync(cli(['screenshot','--page',page]).path,path.join(out,name));
  records.push({route,t:2.7,file:name,inspection:'Authored rear eye at camera t=2.2; shaft offset t=2.7'});
}
fs.writeFileSync(path.join(out,'browser-poses.json'),JSON.stringify(records,null,2)+'\n');
console.log(JSON.stringify(records,null,2));
