// /api/sim/* 转发与 /sim-panel 页面：用一个假的仿真检查服务验证路由、状态码和二进制透传
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { startDesignerServer } from '../server/server.mjs';

let authToken;

function makeProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-sim-panel-'));
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: 'demo', resolution: '4X2' }));
  return dir;
}

/** 假的 hd_inspect：/health、/state、/screenshot（2x2 RGBA）、/tap 回显 */
function fakeInspect() {
  const calls = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      calls.push({ method: req.method, url: req.url, body: Buffer.concat(chunks).toString() });
      if (req.url.startsWith('/health')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, view: 'main', screen: { width: 2, height: 2 }, frame: 7 }));
      }
      if (req.url.startsWith('/screenshot')) {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Width': '2', 'X-Height': '2' });
        return res.end(Buffer.alloc(16, 0x7f));
      }
      if (req.url.startsWith('/tap')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, target: { hit: 'btn' }, echo: JSON.parse(Buffer.concat(chunks).toString() || '{}') }));
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'UNKNOWN_ENDPOINT', message: req.url } }));
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, calls })));
}

function request(base, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, base);
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request(url, {
      method,
      headers: {
        authorization: `Bearer ${authToken}`,
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}),
      },
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('/api/sim/* 转发到仿真检查服务，/sim-panel 返回页面', async () => {
  const project = makeProject();
  const fake = await fakeInspect();
  let running = true;
  const forward = (dir, method, urlPath, payload) => new Promise((resolve, reject) => {
    const data = payload === undefined ? null : Buffer.from(JSON.stringify(payload));
    const req = http.request({ host: '127.0.0.1', port: fake.port, path: urlPath, method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {} }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
  const started = await startDesignerServer({
    port: 0,
    workspace: project,
    simInspect: {
      request: forward,
      running: () => running,
      log: (_dir, since) => ({ lines: since > 0 ? [] : ['hello', 'world'], next: 2, running, exitCode: -1 }),
    },
  });
  const ws = `ws=${encodeURIComponent(project)}`;
  authToken = started.authToken;
  try {
    const page = await request(started.url, 'GET', `/sim-panel?${ws}`);
    assert.equal(page.status, 200);
    assert.match(String(page.headers['content-type']), /text\/html/);
    assert.match(page.body.toString(), /HoneyDesigner · 仿真/);

    const health = await request(started.url, 'GET', `/api/sim/health?${ws}`);
    assert.equal(health.status, 200);
    assert.equal(JSON.parse(health.body.toString()).view, 'main');

    const frame = await request(started.url, 'GET', `/api/sim/frame?${ws}`);
    assert.equal(frame.status, 200);
    assert.equal(frame.headers['x-width'], '2');
    assert.equal(frame.headers['x-height'], '2');
    assert.equal(frame.body.length, 16);

    const tap = await request(started.url, 'POST', `/api/sim/tap?${ws}`, { x: 1, y: 1 });
    assert.equal(tap.status, 200);
    assert.deepEqual(JSON.parse(tap.body.toString()).echo, { x: 1, y: 1 });

    const log = await request(started.url, 'GET', `/api/sim/log?since=0&${ws}`);
    assert.deepEqual(JSON.parse(log.body.toString()).lines, ['hello', 'world']);

    const unknown = await request(started.url, 'GET', `/api/sim/nope?${ws}`);
    assert.equal(unknown.status, 404);

    running = false;
    const stopped = await request(started.url, 'GET', `/api/sim/health?${ws}`);
    assert.equal(stopped.status, 409);
    assert.equal(JSON.parse(stopped.body.toString()).error.code, 'SIM_NOT_RUNNING');
    // 日志不依赖仿真在运行：退出后还要能看最后的输出
    const logAfter = await request(started.url, 'GET', `/api/sim/log?since=0&${ws}`);
    assert.equal(logAfter.status, 200);

    // 跨站写请求照样被拦
    const crossSite = await new Promise((resolve, reject) => {
      const req = http.request(new URL(`/api/sim/tap?${ws}`, started.url), {
        method: 'POST', headers: {
          authorization: `Bearer ${started.authToken}`,
          'Content-Type': 'text/plain',
          'Sec-Fetch-Site': 'cross-site',
        },
      }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
      req.on('error', reject);
      req.end('{}');
    });
    assert.equal(crossSite, 403);
  } finally {
    await started.close();
    fake.server.close();
    fs.rmSync(project, { recursive: true, force: true });
  }
});
