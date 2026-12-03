/** node design/blender/capture_cockpit.cjs <Orca-page-id> [baseline|yaw12|yaw15]
 * Compare steady-seat look candidates in the existing dev cinematic hook.
 */
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const page=process.argv[2],variant=process.argv[3]||'baseline';
const orca=process.env.ORCA_CLI_COMMAND||'orca',out='design/renders/cockpit-sightline';
fs.mkdirSync(out,{recursive:true});
// Always compare against the accepted ride data, even after authoring rebuilds
// or Vite reloads. Keep this generated comparison input out of the commit.
fs.writeFileSync(path.join(out,'baseline_flights.json'),JSON.stringify(Object.fromEntries(
 ['flight_in','flight_out'].map(n=>[n,JSON.parse(cp.execFileSync('git',['show','6900993:design/cinematics/'+n+'.json'],{encoding:'utf8',maxBuffer:4e6}))]))));
function cli(args){const r=JSON.parse(cp.execFileSync(orca,[...args,'--json'],{encoding:'utf8',maxBuffer:6e6}));if(!r.ok)throw Error(JSON.stringify(r));return r.result;}
const evaluate=js=>cli(['eval','--page',page,'--expression',js]);
cli(['viewport','--page',page,'--width','1440','--height','900','--scale','1.5']);
cli(['mouse','move','--page',page,'--x','720','--y','450']);
evaluate(`(async()=>{
  const store=(await import('/src/state/store.ts')).useAppStore;
  // Old app safety-net timers are shorter than a multi-frame frozen audit.
  // Suspend only those long fallback timers in this local QA page.
  window.qaNativeTimeout??=window.setTimeout.bind(window);
  window.setTimeout=(fn,delay,...args)=>qaNativeTimeout(fn,delay>=20000?3600000:delay,...args);
  store.setState({screen:'title'});await new Promise(r=>qaNativeTimeout(r,50));
  window.__ride.current=null;store.setState({screen:'leaving',muted:true,npcLine:null,caption:null});
  await new Promise(r=>setTimeout(r,700));
  const url=performance.getEntriesByType('resource').find(e=>e.name.includes('/@react-three_fiber.js')).name;
  window.qaRoot=(await import(url))._roots.get(document.querySelector('canvas')).store;
  window.qaCine=await import('/src/world/opening/cinematics.ts');
  window.qaBaseCines=await (await fetch('/design/renders/cockpit-sightline/baseline_flights.json')).json();
  for(const n of ['flight_in','flight_out'])Object.assign(qaCine.loadCinematic(n),structuredClone(qaBaseCines[n]));
  ${variant==='baseline'?'':`for(const n of ['flight_in','flight_out'])for(const k of qaCine.loadCinematic(n).keyframes){
    if(k.camera.offset?.anchor!=='CamCopilot')continue;
    const p=[.62,1.92,-3.55].map((v,i)=>v+(k.camera.offset.add?.[i]||0));
    const yaw=${variant==='yaw12'?12:15}*Math.PI/180,pitch=.22;
    k.camera.look=[p[0]-20*Math.sin(yaw),p[1]+20*Math.tan(pitch),p[2]-20*Math.cos(yaw)];
  }`}
  return 'candidate data ready';
})()`);
const report=[];
for(const name of ['flight_in','flight_out'])for(const time of [20,27.5]){
 evaluate(`(async()=>{__opening.cine('${name}',${time});await new Promise(r=>setTimeout(r,550));
   if(__opening.state().mode!=='cine'||(await import('/src/state/store.ts')).useAppStore.getState().screen!=='leaving')throw Error('Fixed-frame audit left cinematic mode');
   return __opening.state()})()`);
 const filename=variant+'-'+name+'-'+String(time).replace('.','_')+'.png';
 fs.copyFileSync(cli(['screenshot','--page',page]).path,path.join(out,filename));
 const data=evaluate(`(()=>{
  const s=qaRoot.getState(),ship=s.scene.getObjectByName('Shuttle'),ray=s.raycaster;
  const opaque=h=>{const m=Array.isArray(h.object.material)?h.object.material[h.face?.materialIndex||0]:h.object.material;
    return !/glass/i.test(m?.name||'')&&!h.object.name.startsWith('Flame');};
  let outside=0,pilot=0,total=0,upperOutside=0,upperTotal=0;
  for(let y=0;y<28;y++)for(let x=0;x<48;x++){
    ray.setFromCamera({x:-1+(x+.5)*2/48,y:.82-(y+.5)*1.64/28},s.camera);
    const hit=ray.intersectObject(ship,true).find(opaque);
    total++;if(y<18)upperTotal++;
    if(!hit){outside++;if(y<18)upperOutside++;}
    else {let o=hit.object;while(o&&o!==ship){if(o.name==='Pilot'){pilot++;break;}o=o.parent;}}
  }
  return {camera:s.camera.position.toArray(),rotation:s.camera.rotation.toArray(),fov:s.camera.fov,
    exteriorSamplePct:100*outside/total,top65ExteriorPct:100*upperOutside/upperTotal,pilotSamples:pilot,
    rendererExposure:s.gl.toneMappingExposure,ambientLights:s.scene.children.filter(o=>o.isLight).map(o=>({type:o.type,intensity:o.intensity})),
    state:__opening.state()};
 })()`);
 report.push({variant,name,time,file:filename,...JSON.parse(data.result)});
}
fs.writeFileSync(path.join(out,variant+'-metrics.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
