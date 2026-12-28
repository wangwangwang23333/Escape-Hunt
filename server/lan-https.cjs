'use strict';

// A separate TLS listener shares the running match and its WebSockets.
// Only the public certificate is ever returned to the local browser.
const https=require('node:https');
const path=require('node:path');
const fs=require('node:fs');
const {X509Certificate,createPrivateKey,randomUUID}=require('node:crypto');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {once}=require('node:events');
const run=promisify(execFile);
const desktop=path.join(__dirname,'..','desktop');
const failure=message=>Object.assign(new Error(message),{code:'LAN_TLS'});

async function generate(ip) {
  const helper=process.platform==='win32'?path.join(desktop,'lan-cert.exe'):
    path.resolve(desktop,'../../../MacOS/lan-cert');
  const source=path.join(desktop,'lan-cert');
  const packaged=(process.platform==='win32'||path.dirname(process.execPath)===path.dirname(helper))&&fs.existsSync(helper);
  const flags=process.platform==='darwin'?['-ldflags=-linkmode=external']:[];
  try {
    const {stdout}=await run(packaged?helper:'go',packaged?[ip]:['run',...flags,'main.go',ip],{
      cwd:packaged?desktop:source,windowsHide:true,maxBuffer:16384,timeout:60000,
      env:{...process.env,GOWORK:'off',GOTOOLCHAIN:'local',GOPROXY:'off'}
    });
    return JSON.parse(stdout);
  }catch{
    throw failure(packaged?'本机证书生成失败，请检查程序是否完整。':'请安装 Go 1.21 或更高版本，或使用内置证书工具的桌面版。');
  }
}

function validate(ip,{ca,cert,key}) {
  const root=new X509Certificate(ca);
  const leaf=new X509Certificate(cert);
  if(!root.ca || leaf.ca || !leaf.checkIP(ip) || !leaf.verify(root.publicKey) ||
      !leaf.checkPrivateKey(createPrivateKey(key)) || !root.verify(root.publicKey) ||
      !/^CN=Escape Hunt Local [0-9A-F]{8}$/.test(root.subject))throw failure('本机证书校验失败。');
  const expires=Math.min(Date.parse(root.validTo),Date.parse(leaf.validTo));
  const validFrom=Math.max(Date.parse(root.validFrom),Date.parse(leaf.validFrom));
  if(validFrom>Date.now())throw failure('请检查电脑的日期和时间。');
  return {cert,key,der:root.raw,info:{name:root.subject.slice(3),expires,fingerprint:root.fingerprint256}};
}

async function identity(directory,ip) {
  if(!/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip)||require('node:net').isIP(ip)!==4)
    throw failure('请先连接可供手机访问的局域网。');
  const dir=path.join(directory,'.lan-https');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,ip+'.json');
  if(fs.existsSync(file)){
    const stored=validate(ip,JSON.parse(fs.readFileSync(file,'utf8')));
    if(stored.info.expires>Date.now())return stored;
  }
  const generated=await generate(ip);
  const result=validate(ip,generated);
  const temp=file+'.'+randomUUID();
  fs.writeFileSync(temp,JSON.stringify(generated),{mode:0o600,flag:'wx'});
  fs.renameSync(temp,file);
  return result;
}

function localTLS(directory,address,handle,upgrade){
  let listener,pending,current,ip,closed=false;
  const sockets=new Set();
  function close(){
    if(listener){
      if(listener.listening)listener.close();
      for(const socket of sockets)socket.destroy();
    }
    current=null;
    listener=null;
  }
  async function launch(){
    const target=address();
    if(!target)throw failure('找不到局域网地址，请先连接网络。');
    if(current&&target===ip&&current.info.expires>Date.now())return current.info;
    const data=await identity(directory,target);
    if(closed || target!==address())throw failure('网络地址已变化，请刷新后重试。');
    close();
    ip=target;
    for(const port of [8443,8444,8445]){
      const server=https.createServer({key:data.key,cert:data.cert,minVersion:'TLSv1.2'},handle);
      server.on('upgrade',upgrade);
      server.on('connection',socket=>{
        sockets.add(socket);socket.once('close',()=>sockets.delete(socket));
      });
      try{
        const ready=once(server,'listening');
        server.listen(port,ip);
        await ready;
      }catch(e){
        if(e.code==='EADDRINUSE')continue;
        throw failure('局域网 HTTPS 启动失败，请检查网络。');
      }
      if(closed){server.close();throw failure('主持台已关闭。')}
      listener=server;
      server.on('error',()=>{if(listener===server)close()});
      current={der:data.der,info:{...data.info,base:'https://'+ip+':'+port}};
      return current.info;
    }
    throw failure('8443 至 8445 端口都在使用，请先关闭其他 HTTPS 服务。');
  }
  return {
    start(){return pending??=launch().finally(()=>{pending=null})},
    get info(){return current?.info},
    get der(){return current?.der},
    stop(){closed=true;close()}
  };
}

module.exports={localTLS,identity};
