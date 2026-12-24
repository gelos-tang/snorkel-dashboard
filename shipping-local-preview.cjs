const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const readSnapshot=require('./shipping-local-data.cjs');

function startShippingLocalPreview(root){
  const localDir=path.join(os.homedir(),'Documents','ChatGPT','work','water-sku-local');
  const launcher=path.join(localDir,'show-water-zlwl-password.ps1');
  if(!fs.existsSync(launcher))return;
  const port=8770;
  const host='127.0.0.1:'+port;
  const maxAge=5*60*1000;
  let data, completed=0, refreshing=false, error='';
  try{data=readSnapshot(localDir);}catch{}
  function refresh(){
    if(refreshing||Date.now()-completed<maxAge)return;
    refreshing=true;
    error='';
    const env=Object.fromEntries(Object.entries(global.process.env).filter(([key])=>key.toLowerCase()!=='psmodulepath'));
    const process=spawn('C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',
      ['-NoProfile','-NonInteractive','-STA','-ExecutionPolicy','Bypass','-File',launcher],
      {stdio:'ignore',windowsHide:true,env:{...env,ZLWL_NONINTERACTIVE:'1'}});
    process.once('error',()=>{
      error='无法启动 Zlwl 只读查询。';
      completed=Date.now();refreshing=false;
    });
    process.once('exit',code=>{
      try{
        if(code!==0)throw Error('session not available');
        data=readSnapshot(localDir);
      }catch{error='Zlwl 刷新失败，正在保留上次成功的数据。';}
      completed=Date.now();refreshing=false;
    });
  }
  const assets=new Map([
    ['/shipping-sku.html','text/html; charset=utf-8'],
    ['/shipping-sku-app.js','application/javascript; charset=utf-8'],
    ['/shipping-sku-demo.js','application/javascript; charset=utf-8'],
    ['/chart.umd.js','application/javascript; charset=utf-8']
  ]);
  const server=http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store');
    if(req.headers.host!==host||req.method!=='GET'){res.writeHead(403);res.end();return;}
    const route=new URL(req.url,'http://'+host).pathname;
    if(route==='/api/category-trends'){
      const origin=req.headers.origin;
      if(origin!=='http://127.0.0.1:8769'&&origin!=='http://localhost:8769'){res.writeHead(403);res.end();return;}
      fs.readFile(path.join(localDir,'shipping-category-aba.json'),(error,body)=>{
        if(error){res.writeHead(404);res.end();return;}
        res.setHeader('Access-Control-Allow-Origin',origin);
        res.setHeader('Vary','Origin');
        res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});res.end(body);
      });
      return;
    }
    if(route==='/api/water-sku-snapshot'){
      if(req.headers['sec-fetch-site']!=='same-origin' || (req.headers.origin&&req.headers.origin!=='http://'+host)){
        res.writeHead(403);res.end();return;
      }
      refresh();
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify({data:data?{...data,revision:data.asOf}:null,refreshing,error}));
      return;
    }
    if(!assets.has(route)){res.writeHead(404);res.end();return;}
    fs.readFile(path.join(root,route.slice(1)),(err,body)=>{
      if(err){res.writeHead(404);res.end();return;}
      res.setHeader('Content-Type',assets.get(route));
      if(route==='/shipping-sku.html'){
        res.setHeader('Content-Security-Policy',"frame-ancestors http://127.0.0.1:8769 http://localhost:8769");
        body=body.toString('utf8').replace("connect-src 'none'","connect-src 'self'");
      }
      res.end(body);
    });
  });
  server.on('error',e=>console.error('Local shipping data listener:',e.code));
  server.listen(port,'127.0.0.1');
}
module.exports=startShippingLocalPreview;
