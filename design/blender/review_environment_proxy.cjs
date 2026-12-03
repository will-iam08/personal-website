// Local review only. Keeps the integrator's source checkout untouched; proxies
// its dev app while serving this worktree's candidate observatory GLB.
// node design/blender/review_environment_proxy.cjs 5287 5294
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const [target=5287,port=5294]=process.argv.slice(2);
const root=path.resolve(__dirname,'../..');
http.createServer((req,res)=>{
  const asset=req.url.split('?')[0];
  if(['/models/observatory.glb','/models/lab_exterior.glb'].includes(asset)){
    const b=fs.readFileSync(path.join(root,'public',asset.slice(1)));
    res.writeHead(200,{'Content-Type':'model/gltf-binary','Content-Length':b.length,'Cache-Control':'no-store'});
    if(req.method==='HEAD')res.end();else res.end(b);
    return;
  }
  const upstream=http.request({hostname:'127.0.0.1',port:target,path:req.url,method:req.method,
    headers:{...req.headers,host:'127.0.0.1:'+target}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});
  upstream.on('error',e=>{res.writeHead(502);res.end(e.message)});
  req.pipe(upstream);
}).listen(port,'127.0.0.1',()=>console.log('Asset review proxy http://127.0.0.1:'+port+' -> '+target));
