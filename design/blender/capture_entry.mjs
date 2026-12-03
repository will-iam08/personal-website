// Actual renderer capture using the project's Playwright QA hooks.
// PW_CORE=<tools>/node_modules node design/blender/capture_entry.mjs [base URL]
// BEFORE_GLB points at the unchanged 457d4c2 asset; defaults to sibling landings.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {enterLab} from '../../tests/lib/enter-lab.mjs';
const require=createRequire(path.join(process.env.PW_CORE,'x.js'));
const {chromium}=require('playwright-core');
const out='design/renders/entry-lettering/qa';fs.mkdirSync(out,{recursive:true});
const before=process.env.BEFORE_GLB||'../landings/public/models/lab_exterior.glb';
if(createHash('sha256').update(fs.readFileSync(before)).digest('hex')!=='006a81d4fa0815aff8f3c173a01d6eb5888e15908bf8aa0aed37a57cb7337e64')throw Error('BEFORE_GLB must be the original 457d4c2 asset');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const results=[];
for(const dpr of [1,2])for(const variant of (process.env.VARIANTS||'before,after').split(',')){
 const ctx=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:dpr});
 if(variant==='before')await ctx.route('**/models/lab_exterior.glb',r=>r.fulfill({path:before,contentType:'model/gltf-binary'}));
 const page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&!/502|Bad Gateway|\/api\//.test(m.text()))errors.push(m.text())});
 await enterLab(page,`${process.argv[2]||'http://127.0.0.1:5316'}/?qa&q=ultra`);
 await page.waitForFunction(()=>window.__store?.getState().worldReady,null,{timeout:60000});
 await page.evaluate(()=>{
  window.qaTimeout=window.setTimeout.bind(window);
  window.setTimeout=(fn,ms,...args)=>qaTimeout(fn,ms>=20000?3600000:ms,...args);
  __store.setState({screen:'leaving',muted:true,npcLine:null,caption:null});
 });
 await page.waitForFunction(()=>!!window.__opening);
 await sleep(1500);
 // Count geometry across the complete composed frame, including shadow passes.
 await page.evaluate(()=>{
  window.qaDraw={calls:0,triangles:0};
  const gl=__renderer.getContext();
  for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
   const f=gl[key];gl[key]=function(...args){qaDraw.calls++;const n=key.startsWith('drawElements')?args[1]:args[2];qaDraw.triangles+=n/3*(key.endsWith('Instanced')?args.at(-1):1);return f.apply(this,args)};
  }
 });
 const frames=[];
 for(const t of [36,42,46,'pad']){
  if(t==='pad'){
   await page.evaluate(()=>__store.setState({screen:'play'}));await sleep(1800);
   await page.evaluate(()=>Object.assign(__pose.current,{x:0,z:10.2,yaw:0,pitch:.08}));
  }else await page.evaluate(t=>__opening.cine('flight_in',t),t);
  await sleep(1600);
  const metrics=await page.evaluate(async()=>{
   qaDraw.calls=0;qaDraw.triangles=0;
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const camera=__opening.camera();
   return {camera:camera.position.toArray(),quaternion:camera.quaternion.toArray(),fov:camera.fov,exposure:__renderer.toneMappingExposure,canvas:[__renderer.domElement.width,__renderer.domElement.height],pixelRatio:__renderer.getPixelRatio(),drawsOverTwoRAF:qaDraw.calls,trianglesOverTwoRAF:qaDraw.triangles,quality:__quality.tier};
  });
  const file=`${variant}-${t==='pad'?'pad-entry':'flight_in-'+t}-1440x900@${dpr}.png`;
  await page.screenshot({path:path.join(out,file)});frames.push({file,...metrics});
 }
 results.push({variant,dpr,errors,frames});
 fs.writeFileSync(path.join(out,`${variant}-metrics@${dpr}.json`),JSON.stringify({variant,dpr,errors,frames},null,2)+'\n');
 console.log(variant,dpr,errors,frames.map(f=>[f.file,f.exposure,f.canvas]));
 await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(out,'matched.json'),JSON.stringify(results,null,2)+'\n');
for(const dpr of [1,2]){
 const a=JSON.parse(fs.readFileSync(path.join(out,`before-metrics@${dpr}.json`))),b=JSON.parse(fs.readFileSync(path.join(out,`after-metrics@${dpr}.json`)));
 for(let i=0;i<a.frames.length;i++)for(const key of ['camera','quaternion','fov','exposure','canvas']){
  // The default play camera eases from 60 to 64 degrees; <.005 degrees
  // is below one tenth of a pixel here. Poses/exposure/canvas must match exactly.
  if(key==='fov'&&Math.abs(a.frames[i][key]-b.frames[i][key])<.005)continue;
  if(JSON.stringify(a.frames[i][key])!==JSON.stringify(b.frames[i][key]))throw Error(`Unmatched ${dpr} ${i} ${key}`);
 }
}
if(results.some(r=>r.errors.length))throw Error('Browser errors');
