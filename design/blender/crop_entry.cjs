// NODE_PATH=<tools>/node_modules node design/blender/crop_entry.cjs
const sharp=require('sharp'),fs=require('node:fs');
const dir='design/renders/entry-lettering/qa';
(async()=>{
 for(const d of [1,2])for(const v of ['before','after'])for(const [name,rect] of Object.entries({header:[400,95,640,115],service:[0,365,315,70],visitor:[1150,365,290,70],portal:[480,280,480,410]})){
  const [left,top,width,height]=rect.map(x=>x*d);
  await sharp(`${dir}/${v}-pad-entry-1440x900@${d}.png`).extract({left,top,width,height}).png().toFile(`${dir}/${v}-${name}-crop@${d}.png`);
 }
 const matched=[];
 for(const d of [1,2]){
  const a=JSON.parse(fs.readFileSync(`${dir}/before-metrics@${d}.json`)),b=JSON.parse(fs.readFileSync(`${dir}/after-metrics@${d}.json`));
  matched.push({dpr:d,frames:a.frames.map((f,i)=>({before:f.file,after:b.frames[i].file,cameraIdentical:JSON.stringify(f.camera)===JSON.stringify(b.frames[i].camera),quaternionIdentical:JSON.stringify(f.quaternion)===JSON.stringify(b.frames[i].quaternion),exposure:f.exposure,afterExposure:b.frames[i].exposure,fovDifference:Math.abs(f.fov-b.frames[i].fov),beforeCanvas:f.canvas,afterCanvas:b.frames[i].canvas}))});
 }
 fs.writeFileSync(`${dir}/matched.json`,JSON.stringify(matched,null,2)+'\n');
})();
