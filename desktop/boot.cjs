'use strict';
// The launcher owns stdin. EOF (including a launcher crash) stops the server.
// stdout is a private, one-line startup handshake, never a log or a room code.
const fs = require('node:fs');
const path = require('node:path');
const {once} = require('node:events');
const {createServer, addresses} = require('../server.cjs');

const ports = [8080, 8088, 5173];
function launchError(message) {
  return Object.assign(new Error(message), {code:'FLOOR_DESKTOP'});
}
function previousPort(file) {
  try {
    const port = fs.readFileSync(file, 'utf8').trim();
    if (ports.includes(Number(port))) return Number(port);
  } catch (e) {
    if (e.code === 'ENOENT') return null;
  }
  throw launchError('无法读取存档目录里的 port.txt，请检查文件和访问权限。');
}
function stop(server) {
  if (!server?.listening) return;
  server.close();
  server.closeAllConnections();
}
async function start(directory) {
  if (!directory || !path.isAbsolute(directory)) throw launchError('未找到电脑的个人存档目录。');
  const file = path.join(directory, 'port.txt');
  // Browser host credentials are bound to origin. Never silently change an
  // existing user's port, even when a different port is available.
  const saved = previousPort(file);
  for (const port of saved ? [saved] : ports) {
    const server = createServer({FLOOR_DATA_DIR:directory});
    try {
      const ready = once(server, 'listening');
      server.listen(port,'0.0.0.0');
      await ready;
    } catch (e) {
      if (['EADDRINUSE','EACCES'].includes(e.code)) continue;
      throw e;
    }
    try {
      if (!saved) fs.writeFileSync(file, String(port), {flag:'wx',mode:0o600});
      const ip = addresses()[0];
      return {server, url:'http://127.0.0.1:' + port + '/', lan:ip ? 'http://' + ip + ':' + port + '/join' : ''};
    } catch {
      stop(server);
      throw launchError('无法保存启动设置，请检查存档目录的权限和可用空间。');
    }
  }
  throw launchError(saved
    ? '原主持台端口 ' + saved + ' 不可用。请先退出占用它的程序，再重新打开主持台。'
    : '8080、8088、5173 均不可用。请先关闭其他本地服务，再重新打开主持台。');
}

async function run() {
  let server, stopping = false;
  function shutdown() {
    if (stopping) return;
    stopping = true;
    process.stdin.destroy();
    stop(server);
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  process.stdin.once('end', shutdown);
  process.stdin.once('error', shutdown);
  process.stdin.once('data', shutdown);
  process.stdout.on('error', shutdown);
  try {
    const result = await start(process.env.FLOOR_DATA_DIR);
    server = result.server;
    if (stopping) return stop(server);
    process.stdout.write(JSON.stringify({status:'ready',url:result.url,lan:result.lan}) + '\n');
  } catch (e) {
    const message = ['FLOOR_STORAGE','FLOOR_DESKTOP'].includes(e.code) ? e.message
      : '主持台启动失败，请检查存档目录和网络设置。';
    process.stdout.write(JSON.stringify({status:'error',message}) + '\n');
    process.exitCode = 1;
    shutdown();
  }
}
if (require.main === module) run();
module.exports = {start,stop,previousPort};
