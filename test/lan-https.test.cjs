'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {X509Certificate}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const https=require('node:https');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createServer}=require('../server.cjs');
const {identity}=require('../server/lan-https.cjs');
const {defaults}=require('../public/match-settings.js');
const {WebSocket}=require('../vendor/ws');
const ip='192.168.74.30';

test('本地 HTTPS 拒绝非私网地址，试麦页不允许上传，外部代理不开放本机发证接口',async t=>{
  for(const address of ['127.0.0.1','192.168.1.3/test','0.0.0.0','203.0.113.10','::1']){
    await assert.rejects(identity(null,address),/局域网/);
  }
  const s=createServer({HOST:'127.0.0.1',JOIN_ORIGIN:'https://game.example.org'});
  s.listen(0,'127.0.0.1');await once(s,'listening');
  t.after(()=>{s.close();s.closeAllConnections()});
  const root='http://127.0.0.1:'+s.address().port;
  assert.equal((await(await fetch(root+'/api/config')).json()).localVoice,undefined);
  for(const url of ['/mic','/mic.html']){
    const page=await fetch(root+url);
    assert.match(page.headers.get('content-security-policy'),/connect-src 'none'/);
    assert.match(page.headers.get('permissions-policy'),/microphone=\(self\)/);
    assert.match(await page.text(),/手机试麦/);
  }
  assert.equal((await fetch(root+'/api/voice-ca.cer')).status,404);
  assert.equal((await fetch(root+'/api/rooms/1234/local-https',{method:'POST',headers:{origin:root,'Content-Type':'application/json'},body:'{}'})).status,403);
});

test('本机房主开启 HTTPS，核对证书和 IP，HTTP 与 WSS 共享座位，同地址复用证书', {timeout:90000},async t=>{
  if(spawnSync('go',['version']).error?.code==='ENOENT')return t.skip('源码签发测试需要 Go');
  // Exercise real TLS on loopback only. Map the advertised LAN address to
  // the test socket, while keeping SNI/certificate and origin checks on.
  t.mock.method(os,'networkInterfaces',()=>({en0:[{address:ip,family:'IPv4',internal:false}]}));
  let port;
  const create=https.createServer;
  t.mock.method(https,'createServer',(...args)=>{
    const tls=create(...args);
    const bind=tls.listen.bind(tls);
    tls.listen=(_,addr)=>{
      assert.equal(addr,ip);
      tls.once('listening',()=>{port=tls.address().port});
      return bind(0,'127.0.0.1');
    };
    return tls;
  });
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'floor-voice-test-'));
  const server=createServer({FLOOR_DATA_DIR:dir});
  t.after(()=>{server.close();server.closeAllConnections();fs.rmSync(dir,{recursive:true,force:true})});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const post=async(url,data,token,expected=200,source=origin)=>{
    const r=await fetch(origin+'/api/rooms'+url,{method:'POST',headers:{
      'Content-Type':'application/json',origin:source,...(token?{Authorization:'Bearer '+token}:{})
    },body:JSON.stringify(data)});
    const body=await r.json();
    assert.equal(r.status,expected,body.error);
    return body;
  };
  const room=await post('',{});
  const code='/'+room.code,enable=code+'/local-https';
  await post(enable,{},room.token,403);
  await post(code+'/action',{type:'settings',capacity:10,prefs:{...defaults,plaza:true},expectedVersion:room.state.version},room.token);
  const player=await post(code+'/join',{name:'试音'});
  await post(enable,{},player.token,403);
  await post(enable,{},room.token,403,'https://other.invalid');
  assert.equal((await fetch(origin+'/api/voice-ca.cer')).status,404);
  const [info,b]=await Promise.all([post(enable,{},room.token),post(enable,{},room.token)]);
  assert.deepEqual(info,b);
  assert.equal(info.base,'https://'+ip+':8443');
  assert.doesNotMatch(JSON.stringify(info),/PRIVATE KEY/);
  const download=await fetch(origin+'/api/voice-ca.cer');
  const ca=new X509Certificate(Buffer.from(await download.arrayBuffer()));
  assert.equal(ca.fingerprint256,info.fingerprint);
  assert.equal((await identity(dir,ip)).info.fingerprint,info.fingerprint);
  const headers={host:new URL(info.base).host};
  const tlsOptions={ca:ca.toString(),checkServerIdentity:(_,leaf)=>require('node:tls').checkServerIdentity(ip,leaf)};
  const local='https://127.0.0.1:'+port;
  function get(url,key){
    return new Promise((ok,no)=>{
      const req=https.get(local+url,{...tlsOptions,agent:false,headers:{...headers,...(key?{authorization:'Bearer '+key}:{})}},r=>{
        assert.equal(r.socket.authorized,true);
        let body='';r.on('data',chunk=>body+=chunk.toString());
        r.on('end',()=>ok({body,status:r.statusCode}));
      });
      req.on('error',no);
    });
  }
  assert.equal(JSON.parse((await get('/api/config')).body).base,info.base);
  assert.equal((await get('/api/voice-ca.cer')).status,404);
  assert.equal(JSON.parse((await get('/api/rooms'+code,player.token)).body).me,player.state.me);
  for(const route of ['/mic','/join'+code]){
    const qr=await fetch(origin+'/qr.svg?link='+encodeURIComponent(info.base+route));
    assert.equal(qr.status,200);await qr.arrayBuffer();
  }
  const ws=new WebSocket(local.replace('https:','wss:')+'/api/rooms'+code+'/plaza',{
    ...tlsOptions,headers,origin:info.base
  });
  await once(ws,'open');
  ws.send(JSON.stringify({token:player.token}));
  const [frame]=await once(ws,'message');
  assert.equal(JSON.parse(frame).zone,'square');
  ws.terminate();
});
