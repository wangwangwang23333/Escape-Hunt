'use strict';

const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const qr = require('./vendor/qrcode.js');
const { createRooms } = require('./server/rooms.cjs');
const { games } = require('./public/games.js');
const { createPlaza } = require('./server/plaza.cjs');
const { localTLS } = require('./server/lan-https.cjs');
const { createStorage, restoreBackup } = require('./server/persistence.cjs');

function addresses(interfaces = os.networkInterfaces()) {
  // Windows often enumerates a VM/WSL adapter before the household Wi-Fi.
  const wireless = /^(?:wi[-‐‑ ]?fi|wlan|无线(?:局域网|网络)|en0\b|wl[a-z0-9]+)/i;
  const virtual = /^(docker|utun|tailscale|veth|tun|tap[- ]|vmnet|vboxnet|vmware|virtualbox|zerotier|vethernet|本地连接\*)/i;
  const devices = Object.entries(interfaces)
    .filter(([name]) => !virtual.test(name))
    .sort(([a], [b]) => Number(wireless.test(b)) - Number(wireless.test(a)));
  return [...new Set(devices.flatMap(([, list]) => list || [])
    .filter(ip => !ip.internal && ip.family === 'IPv4' &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip.address))
    .map(ip => ip.address))];
}

function qrImage(link) {
  const matrix = qr(0, 'M');
  matrix.addData(link);
  matrix.make();
  return matrix.createSvgTag({ scalable: true, cellSize: 1 })
    .replace('<svg ', '<svg shape-rendering="crispEdges" ');
}

const types = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8',
  '.wav':'audio/wav', '.mp3':'audio/mpeg', '.json':'application/json; charset=utf-8', '.txt':'text/plain; charset=utf-8',
  '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.ico':'image/x-icon', '.webp':'image/webp', '.avif':'image/avif', '.gif':'image/gif',
  '.woff2':'font/woff2', '.woff':'font/woff', '.otf':'font/otf', '.ttf':'font/ttf'
};
const root = fs.realpathSync(path.resolve(__dirname, 'public'));
const artwork = new Set(['section.svg', 'skyline.svg', 'logo.svg', 'team.png', 'faces.png','backs.png','supplies.png']);

function dataDirectory() {
  if (process.env.FLOOR_DATA_DIR) return path.resolve(process.env.FLOOR_DATA_DIR);
  const work = path.resolve(__dirname, '../../work');
  return path.basename(path.dirname(__dirname)) === 'outputs' && fs.existsSync(work)
    ? path.join(work, 'floor-saves') : path.join(__dirname, 'data');
}

async function serveFile(res, pathname, send) {
  if (/^\/(?:(?:join|screen)(?:\/\d{4})?|host\/\d{4})?\/?$/.test(pathname)) pathname = '/index.html';
  const name = decodeURIComponent(pathname).slice(1);
  const mime = types[path.extname(name).toLowerCase()];
  if (!mime || !name.split('/').every(part => /^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(part))) {
    return send(404, { error:'未找到页面' });
  }
  try {
    const file = await fs.promises.realpath(path.join(root, name));
    if (!file.startsWith(root + path.sep)) return send(404, { error:'未找到页面' });
    const bytes = await fs.promises.readFile(file);
    if (artwork.has(name)) res.setHeader('Cache-Control', 'public, max-age=86400');
    if (!res.destroyed) send(200, bytes, name==='map.png'?'image/webp':mime);
  } catch {
    if (!res.destroyed) send(404, { error:'未找到页面' });
  }
}

// Programmatic use remains in-memory unless the caller opts into a directory.
function createServer(env = {}) {
  const override = env.JOIN_ORIGIN && new URL(env.JOIN_ORIGIN).origin;
  const storage = env.FLOOR_DATA_DIR ? createStorage(env.FLOOR_DATA_DIR) : null;
  const plaza=createPlaza();
  let rooms;
  try { rooms = createRooms({storage,plaza}); }
  catch (error) { plaza.close(); storage?.close(); throw error; }
  function allowedOrigins(){
    const port=server.address().port;
    const ips=env.HOST==='127.0.0.1'?[]:addresses();
    const origins=['127.0.0.1','localhost',...ips].map(ip=>new URL('http://'+ip+':'+port).origin);
    if(override)origins.push(override);
    return origins;
  }
  const lan = storage && !override && (!env.HOST||env.HOST==='0.0.0.0')
    ? localTLS(env.FLOOR_DATA_DIR,()=>addresses()[0],handle,upgrade) : null;
  function localConsole(req){
    return lan && !req.socket.encrypted && ['127.0.0.1','::ffff:127.0.0.1','::1'].includes(req.socket.remoteAddress)
      && /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host);
  }
  function requestOrigins(req){
    return req.socket.encrypted ? (lan?.info?[lan.info.base]:[]) : allowedOrigins();
  }
  const server = http.createServer(handle);
  async function handle(req,res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('Permissions-Policy', 'microphone=(), camera=(), geolocation=()');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    function send(status, data, mime) {
      res.writeHead(status, {'Content-Type': mime || 'application/json; charset=utf-8'});
      res.end(mime ? data : JSON.stringify(data));
    }
    try {
      const origins=requestOrigins(req);
      const current = origins.find(origin => new URL(origin).host === req.headers.host);
      if (!current) return send(403, {error:'请使用启动窗口中的访问地址'});
      if (req.method === 'POST' && ((req.headers.origin && req.headers.origin !== current) ||
          !/^application\/json\s*(?:;|$)/i.test(req.headers['content-type'] || ''))) {
        return send(403, {error:'请求来源或格式无效'});
      }
      const url = new URL(req.url, current);
      if (url.origin !== current || /(^|\/)\.{1,2}(\/|$)|\\|%2e|%2f|%5c/i.test(req.url.split('?')[0])) {
        return send(400, {error:'请求地址无效'});
      }
      if (/^\/join(?:\/\d{4})?\/?$/.test(url.pathname)) {
        res.setHeader('Permissions-Policy','microphone=(self), camera=(), geolocation=()');
        const connect=current.replace(/^http/,'ws');
        res.setHeader('Content-Security-Policy',res.getHeader('Content-Security-Policy')+"; connect-src 'self' "+connect);
      }
      if (url.pathname==='/mic'||url.pathname==='/mic.html'){
        if(req.method!=='GET')return send(405,{error:'请求方式无效'});
        res.setHeader('Permissions-Policy','microphone=(self), camera=(), geolocation=()');
        res.setHeader('Content-Security-Policy',res.getHeader('Content-Security-Policy')+"; connect-src 'none'");
        return await serveFile(res,'/mic.html',send);
      }
      const secure=/^\/api\/rooms\/(\d{4})\/local-https$/.exec(url.pathname);
      if(secure){
        if(req.method!=='POST'||!localConsole(req)||req.headers.origin!==current||
            !rooms.localVoiceHost(secure[1],req))return send(403,{error:'请从开房电脑的房主页开启手机语音。'});
        req.resume();
        try {return send(200,await lan.start())}
        catch(e){return send(503,{error:e.code==='LAN_TLS'?e.message:'未能启动 HTTPS，请检查存档目录和网络。'})}
      }
      if(url.pathname==='/api/voice-ca.cer'){
        if(req.method!=='GET'||!localConsole(req)||!lan.der)return send(404,{error:'未找到证书'});
        res.setHeader('Content-Disposition','attachment; filename="Escape-Hunt-Local.cer"');
        return send(200,lan.der,'application/pkix-cert');
      }
      if (rooms.handle(req, res, url)) return;
      if (req.method !== 'GET') return send(405, {error:'请求方式无效'});
      if (url.pathname === '/api/config') {
        const local = !req.socket.encrypted && origins.slice(0, 2).includes(current);
        const base = override || (local && origins.length>2 ? origins[2] : current);
        return send(200, {
          app:'floor-desk', rules:2, build:'home-33', persistent: !!storage,
          gameIds: games.map(game=>game.id), playableGames: games.filter(game=>!game.lobbyOnly).map(game=>game.id),
          ...(localConsole(req)?{localVoice:true,voice:lan.info}:{}),
          base, lan: !!req.socket.encrypted || !origins.slice(0, 2).includes(base), serverTime: Date.now()
        });
      }
      if (url.pathname === '/qr.svg') {
        const link = url.searchParams.get('link') || '';
        if(localConsole(req)&&lan.info){
          if(link===lan.info.base+'/mic')return send(200,qrImage(link),'image/svg+xml');
          origins.push(lan.info.base);
        }
        if (!origins.some(origin => link.startsWith(origin + '/') &&
            /^\/join(?:\/\d{4})?\/?$/.test(link.slice(origin.length)))) {
          return send(400, {error:'邀请链接无效'});
        }
        return send(200, qrImage(link), 'image/svg+xml');
      }
      return await serveFile(res, url.pathname, send);
    } catch {
      if (!res.headersSent) send(400, {error:'无法处理请求'});
      else res.destroy();
    }
  }
  server.on('upgrade',upgrade);
  function upgrade(req,socket,head){
    const match=/^\/api\/rooms\/(\d{4})\/plaza$/.exec(req.url);
    const origin=req.headers.origin;
    if(!server.listening || !match || !requestOrigins(req).includes(origin) ||
        new URL(origin).host!==req.headers.host)return socket.destroy();
    rooms.upgrade(match[1],req,socket,head);
  }
  // HTTP closeAllConnections() excludes sockets upgraded to WebSocket.
  const close=server.close.bind(server);
  server.close=callback=>{lan?.stop();plaza.close();return close(callback)};
  let closed = false, warned = false;
  function checkpoint() {
    try { rooms.checkpoint(); warned = false; }
    catch {
      if (!warned) console.error('倒计时存盘失败，请检查磁盘空间和存档目录权限。');
      warned = true;
    }
  }
  const timer = storage && setInterval(checkpoint, 10000).unref();
  function release() {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    if (storage) checkpoint();
    try { rooms.close(); } finally { storage?.close(); }
  }
  server.once('close', release);
  server.on('error', () => { if (!server.listening) release(); });
  return server;
}

function main() {
  const directory = dataDirectory();
  if (process.argv[2] === '--restore-backup' || process.argv[2] === '--rebuild-backup') {
    const fromPrimary = process.argv[2] === '--rebuild-backup';
    restoreBackup(directory, fromPrimary);
    console.log(fromPrimary ? '已从主档重新建立备份。' : '已从备份恢复主档。');
    return;
  }
  const port=process.env.PORT || '8080';
  if(!['8080','8088','5173'].includes(port)){
    console.error('请选择网页端口 8080、8088 或 5173。');
    process.exitCode=1;return;
  }
  const server = createServer({...process.env, FLOOR_DATA_DIR:directory});
  const host = process.env.HOST || '0.0.0.0';
  server.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? '端口已占用，可改用 PORT=8088 node server.cjs' : '服务无法启动，请检查网络和端口设置。');
    process.exitCode = 1;
  });
  function stop() {
    server.close();
    server.closeAllConnections();
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  server.listen(Number(port), host, () => {
    const port = server.address().port;
    console.log('\n  客厅主持台\n\n  首页    http://127.0.0.1:' + port + '/');
    console.log('  大屏    http://127.0.0.1:' + port + '/screen');
    if (host !== '127.0.0.1') {
      for (const ip of addresses()) console.log('  手机    http://' + ip + ':' + port + '/join');
    }
    console.log('\n  本机存档    ' + directory);
    console.log('  保持本窗口打开。按 Ctrl+C 保存并停止，重启后可继续。\n');
  });
}
if (require.main === module) {
  try { main(); }
  catch (error) {
    console.error(error.code === 'FLOOR_STORAGE' ? error.message : '启动失败，请检查配置。');
    process.exitCode = 1;
  }
}
module.exports = { createServer, qrImage, addresses };
