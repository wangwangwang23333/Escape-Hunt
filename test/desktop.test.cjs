'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {addresses} = require('../server.cjs');
const {start, stop, previousPort} = require('../desktop/boot.cjs');

const ipv4 = address => ({family:'IPv4', address, internal:false});
const wifi = ipv4('192.168.1.12');
test('扫码地址优先选实际无线网卡，忽略虚拟网卡、重复和非局域网地址', () => {
  for (const name of ['Wi-Fi', 'WLAN', '无线局域网', 'en0']) {
    assert.deepEqual(addresses({
      'vEthernet (WSL)':[ipv4('172.27.16.1')],
      'VMware Network Adapter VMnet1':[ipv4('192.168.254.1')],
      utun4:[ipv4('10.5.0.1')],
      Ethernet:[ipv4('10.1.1.10'), ipv4('172.32.0.1'), {...wifi, internal:true, address:'10.1.1.1'}],
      [name]:[wifi, wifi, {family:'IPv6', address:'fe80::1'}]
    }), [wifi.address, '10.1.1.10'], name);
  }
});

// Exercise the real save lock and boot code without binding any sockets.
function fixture(t, errors = {}, interfaces = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '主持台 测试-'));
  const attempts = [];
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  t.mock.method(os, 'networkInterfaces', () => interfaces);
  t.mock.method(http, 'createServer', () => Object.assign(new EventEmitter(), {
    listen(port) {
      attempts.push(port);
      const code = errors[port];
      if (code) return this.emit('error', Object.assign(new Error(code), {code}));
      this.listening = true;
      this.emit('listening');
    },
    close() { this.listening = false; this.emit('close'); },
    closeAllConnections() {}
  }));
  return {dir, file:path.join(dir, 'port.txt'), attempts};
}

test('首次启动按顺序尝试可用端口，重启后保持浏览器的房主凭据所属地址', async t => {
  const errors = {8080:'EADDRINUSE', 8088:'EACCES'};
  const {dir, file, attempts} = fixture(t, errors, {WLAN:[wifi]});
  assert.equal(previousPort(file), null);
  const first = await start(dir);
  stop(first.server);
  assert.deepEqual(attempts, [8080, 8088, 5173]);
  assert.equal(first.url, 'http://127.0.0.1:5173/');
  assert.equal(first.lan, 'http://192.168.1.12:5173/join');
  assert.equal(previousPort(file), 5173);
  delete errors[8080];
  errors[5173] = 'EADDRINUSE';
  await assert.rejects(start(dir), /原主持台端口 5173/);
  delete errors[5173];
  const second = await start(dir);
  stop(second.server);
  assert.equal(second.url, first.url);
  assert.deepEqual(attempts, [8080, 8088, 5173, 5173, 5173]);
});

test('端口全部被占用时不写配置，恢复后可在无 Wi-Fi 时本机使用', async t => {
  const errors = {8080:'EADDRINUSE', 8088:'EADDRINUSE', 5173:'EADDRINUSE'};
  const {dir, file, attempts} = fixture(t, errors);
  await assert.rejects(start(dir), /均不可用/);
  assert.deepEqual(attempts, [8080, 8088, 5173]);
  assert.equal(previousPort(file), null);
  delete errors[8080];
  const result = await start(dir);
  stop(result.server);
  assert.equal(result.url, 'http://127.0.0.1:8080/');
  assert.equal(result.lan, '');
});

test('拒绝相对路径、损坏配置和未允许的端口，不覆盖原文件', async t => {
  const {dir, file, attempts} = fixture(t);
  await assert.rejects(start('saves'), /存档目录/);
  for (const value of ['oops', '6667', '8080abc']) {
    fs.writeFileSync(file, value);
    await assert.rejects(start(dir), /port\.txt/);
    assert.equal(fs.readFileSync(file, 'utf8'), value);
  }
  assert.deepEqual(attempts, []);
});
