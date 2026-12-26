'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {once}=require('node:events');
const {createServer}=require('../server.cjs');
const {defaults}=require('../public/match-settings.js');
const pass='周六一起玩-4739';

async function fixture(t,password,save=false){
  const dir=save?fs.mkdtempSync(path.join(os.tmpdir(),'gate-test-')):null;
  let server,origin,api='/api/rooms';
  const launch=async()=>{
    server=createServer({HOST:'127.0.0.1',FLOOR_DATA_DIR:dir,JOIN_ORIGIN:'https://table.example.org'});
    server.listen(0,'127.0.0.1');await once(server,'listening');
    origin='http://127.0.0.1:'+server.address().port;
  };
  const stop=async()=>{
    const closed=once(server,'close');server.close();server.closeAllConnections();await closed;
  };
  await launch();
  t.after(async()=>{await stop();if(dir)fs.rmSync(dir,{recursive:true,force:true})});
  async function request(suffix,body,token,status=200){
    const r=await fetch(origin+api+suffix,{method:body?'POST':'GET',
      headers:{'Content-Type':'application/json',...token?{Authorization:'Bearer '+token}:{}},
      body:body?JSON.stringify(body):undefined});
    assert.equal(r.status,status,suffix);
    if(suffix==='/events'&&r.ok)return r.body.pipeThrough(new TextDecoderStream()).getReader();
    const result=await r.json();
    if(status!==200)assert.deepEqual(Object.keys(result),['error']);
    assert.doesNotMatch(JSON.stringify(result),/周六一起玩|scrypt-v1|"salt"|"hash"/);
    return result;
  }
  const {code,token:host}=await request('',{password});
  api+='/'+code;
  const auth=async(purpose,password=pass,status=200)=>(await request('/access',{purpose,password},null,status)).token;
  const settings=async(password,status=200,who=host)=>{
    const {version}=await request('',null,who);
    return request('/action',{type:'settings',capacity:10,expectedVersion:version,prefs:defaults,password},who,status);
  };
  return {dir,request,host,code,auth,settings,origin,restart:async()=>{await stop();await launch()}};
}

test('密码房保护快照、实时流、加入和找回。大屏只读且不占座，不能替代玩家或房主',async t=>{
  const {request,auth,host,origin,code}=await fixture(t,pass);
  for(const p of ['/screen','/screen/','/screen/'+code,'/join/'+code])assert.ok((await fetch(origin+p)).ok);
  const config=await (await fetch(origin+'/api/config')).json();
  assert.equal(config.base,'https://table.example.org');
  await request('',null,null,401);
  await request('/events',null,null,401);
  await request('/join',{name:'甲'},null,401);
  await request('/recover',{seat:1,request:true},null,401);
  await request('/recover',{ticket:'x'},null,401);
  await auth('screen','1234',403);
  await auth('host',pass,400);
  const screen=await auth('screen');
  const before=await request('',null,screen);
  assert.equal(before.me,null);assert.equal(before.players.length,0);
  assert.ok(before.passwordRequired);
  assert.equal(before.prefs,undefined);
  await request('/join',{name:'乙'},screen,401);
  await request('/recover',{seat:1,request:true},screen,401);
  await request('/action',{type:'demo'},screen,401);
  const seat=await auth('seat');
  await request('/events',null,seat,401);
  const first=await request('/join',{name:'甲',seat:10},seat);
  await request('/action',{type:'settings',password:'hello'},first.token,403);
  const s=await request('',null,screen);
  assert.equal(s.players.length,1);
  for(const field of ['private','sheet','recoveryCode','recoveryRequests','password','undoLabel'])assert.equal(s[field],undefined);
  const result=await request('/recover',{seat:10,code:first.state.recoveryCode},seat);
  assert.equal(result.state.me,first.state.me);
  await request('',null,first.token,401);
  assert.equal((await request('',null,host)).me,'host');
});

test('房主加密或改密后旧大屏立即停止，真人继续，撤销不回退密码，允许显式关闭',async t=>{
  const {request,auth,settings,host}=await fixture(t);
  const player=await request('/join',{name:'朋友'});
  const stream=await request('/events');
  assert.match((await stream.read()).value,/朋友/);
  await settings(pass);
  assert.equal((await stream.read()).value,':locked\n\n');
  const key=await auth('screen'),seat=await auth('seat');
  const display=await request('/events',null,key);
  assert.match((await display.read()).value,/朋友/);
  await settings('12',400);
  assert.ok((await request('',null,key)).passwordRequired);
  const changed=await settings('新局密码');
  assert.equal((await display.read()).value,':locked\n\n');
  await request('',null,key,401);await request('/recover',{seat:1,request:true},seat,401);
  await request('/action',{type:'undo',expectedVersion:changed.state.version},host);
  await auth('screen',pass,403);
  const next=await auth('screen','新局密码');
  assert.equal((await request('',null,next)).players.length,1);
  assert.equal((await request('',null,player.token)).me,player.state.me);
  await settings('');
  assert.equal((await request('')).passwordRequired,undefined);
});

test('持久化只保存口令校验数据。重启后须重新验证大屏，原玩家可直接回座',async t=>{
  const {dir,request,host,auth,restart}=await fixture(t,pass,true);
  const screen=await auth('screen');
  const seat=await auth('seat');
  const player=await request('/join',{name:'阿乐'},seat);
  await restart();
  for(const name of fs.readdirSync(dir)){
    const file=fs.readFileSync(path.join(dir,name));
    for(const item of [pass,screen,seat])for(const enc of ['utf8','utf16le'])assert.ok(!file.includes(Buffer.from(item,enc)));
  }
  await request('',null,screen,401);await request('',null,null,401);
  assert.equal((await request('',null,host)).me,'host');
  assert.equal((await request('',null,player.token)).me,player.state.me);
  assert.ok(await auth('screen'));
});

test('同房连续输错会限速，房主和入座玩家仍可操作，重设密码后可再验证',async t=>{
  const {request,auth,settings,host}=await fixture(t,pass);
  const seat=await auth('seat'),p=await request('/join',{name:'泡泡'},seat);
  await Promise.all(Array.from({length:8},()=>auth('screen','输错一次',403)));
  await auth('seat',pass,429);
  assert.equal((await request('',null,p.token)).me,p.state.me);
  assert.equal((await request('',null,host)).me,'host');
  await settings('换个密码');
  assert.ok(await auth('screen','换个密码'));
});

test('HTTPS 反向代理保留域名时大屏和密码可用，不接受跨站写请求',async t=>{
  const {origin,code}=await fixture(t,pass);
  const http=require('node:http');
  function via(suffix,site){
    return new Promise((resolve,reject)=>{
      const r=http.request(origin+suffix,{method:site?'POST':'GET',headers:{
        Host:'table.example.org',...(site?{Origin:site,'Content-Type':'application/json'}:{})
      }},res=>{
        let data='';res.on('data',v=>data+=v);res.on('end',()=>resolve([res.statusCode,data]));
      });
      r.on('error',reject);
      r.end(site?JSON.stringify({purpose:'screen',password:pass}):undefined);
    });
  }
  assert.equal((await via('/screen'))[0],200);
  const access='/api/rooms/'+code+'/access';
  assert.equal((await via(access,'https://other.example.org'))[0],403);
  const [status,data]=await via(access,'https://table.example.org');
  assert.equal(status,200);assert.ok(JSON.parse(data).token);
});
