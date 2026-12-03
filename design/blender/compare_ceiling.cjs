// NODE_PATH=<tools>/node_modules node design/blender/compare_ceiling.cjs
const fs=require('node:fs'),assert=require('node:assert/strict'),{PNG}=require('pngjs');
const dir='design/renders/ceiling-light',report=[];
const before=JSON.parse(fs.readFileSync(dir+'/before-metrics.json')),after=JSON.parse(fs.readFileSync(dir+'/after-metrics.json'));
for(let i=0;i<before.length;i++){
 const a=before[i],b=after[i];assert.deepEqual(a.state,b.state);assert(Math.abs(a.exposure-b.exposure)<1e-8);
 const measure=file=>{const p=PNG.sync.read(fs.readFileSync(dir+'/'+file));let green=0,excess=0,fixture=0;
 for(let y=0;y<220;y++)for(let x=250;x<800;x++){const k=(y*p.width+x)*4,[r,g,blue]=p.data.subarray(k,k+3);
 if(g>r+12&&g>blue+12)green++;excess+=Math.max(0,g-Math.max(r,blue));if(r>90&&g>90&&blue>90)fixture++;}
 return {greenPixels:green,greenExcess:excess,legibleLightPixels:fixture};};
 report.push({frame:a.file.replace('before-',''),cameraMatched:true,exposure:a.exposure,before:measure(a.file),after:measure(b.file)});
 // The renderer info visible after postprocessing belongs to its fullscreen
 // triangle, so deliberately exclude it from this material comparison.
 for(const m of [a,b]){delete m.drawCalls;delete m.triangles;}
}
for(const [name,data] of [['before',before],['after',after]])fs.writeFileSync(`${dir}/${name}-metrics.json`,JSON.stringify(data,null,2)+'\n');
fs.writeFileSync(dir+'/comparison.json',JSON.stringify(report,null,2)+'\n');console.log(report);
