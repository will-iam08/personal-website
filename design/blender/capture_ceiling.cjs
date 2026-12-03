/** Matched integrated-renderer frames; node ... <Orca page id> <before|after>. */
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const page=process.argv[2],variant=process.argv[3];
if(!page||!['before','after'].includes(variant))throw Error('Pass page id and before|after');
const out='design/renders/ceiling-light';fs.mkdirSync(out,{recursive:true});
function cli(args){const r=JSON.parse(cp.execFileSync(process.env.ORCA_CLI_COMMAND||'orca',[...args,'--json'],{encoding:'utf8',maxBuffer:8e6}));if(!r.ok)throw Error(JSON.stringify(r));return r.result;}
const evaluate=js=>cli(['eval','--page',page,'--expression',js]);
cli(['viewport','--page',page,'--width','1440','--height','900','--scale','1.5']);
cli(['mouse','move','--page',page,'--x','720','--y','450']);
evaluate(`(async()=>{
 const store=(await import('/src/state/store.ts')).useAppStore;
 window.qaNativeTimeout??=window.setTimeout.bind(window);
 window.setTimeout=(fn,delay,...args)=>qaNativeTimeout(fn,delay>=20000?3600000:delay,...args);
 store.setState({screen:'title'});await new Promise(r=>qaNativeTimeout(r,100));
 window.__ride.current=null;store.setState({screen:'leaving',muted:true,npcLine:null,caption:null});
 await new Promise(r=>qaNativeTimeout(r,1500));
 const url=performance.getEntriesByType('resource').find(e=>e.name.includes('/@react-three_fiber.js')).name;
 window.qaRoot=(await import(url))._roots.get(document.querySelector('canvas')).store;
 const style=document.createElement('style');style.textContent='.nn-lb,.nn-skip,.nn-cap{display:none!important}';document.head.append(style);
 return __opening.state();
})()`);
const report=[];
for(const name of ['flight_in','flight_out'])for(const time of [12,27.5]){
 evaluate(`(async()=>{__opening.cine('${name}',${time});
  // Advance only the integrated opening callback at the frozen cinematic time:
  // inactive Orca tabs can throttle RAF, leaving its eased seat grade unsettled.
  const root=qaRoot.getState(),opening=root.internal.subscribers.find(s=>s.priority===-1);
  for(let i=0;i<240;i++)opening.ref.current(root,.05);
  if(Math.abs(qaRoot.getState().gl.toneMappingExposure-1.085)>0.000001)throw Error('Seat exposure did not settle');
  await new Promise(r=>qaNativeTimeout(r,1000));return __opening.state()})()`);
 const file=`${variant}-${name}-${time}.png`;
 fs.copyFileSync(cli(['screenshot','--page',page]).path,path.join(out,file));
 const result=evaluate(`(()=>{const s=qaRoot.getState();return {state:__opening.state(),exposure:s.gl.toneMappingExposure,drawCalls:s.gl.info.render.calls,triangles:s.gl.info.render.triangles,viewport:[innerWidth,innerHeight],pixelRatio:s.gl.getPixelRatio()}})()`);
 report.push({file,...JSON.parse(result.result)});
}
fs.writeFileSync(path.join(out,variant+'-metrics.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
