/**
 * 设计服务的访问边界：
 *   - 所有页面、文件 API、方案面板、SSE 都要求本次启动的访问令牌；
 *   - 令牌由已认证的 DSH 路由下发，换成 HttpOnly + SameSite=None; Secure Cookie 后供跨站 iframe 内的脚本与接口请求；
 *   - Host 只接受本机（防 DNS rebinding）；
 *   - 文件接口不跟随工程内的符号链接 / Junction 走出工程根。
 *
 *   node --test
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { startDesignerServer } from '../server/server.mjs';

function makeProject(root, name = 'Demo') {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name }));
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml><view name="Main"/></hml>');
  return dir;
}

function rawRequest(port, urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: urlPath, method: 'GET', headers,
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        text: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('没有令牌：页面、读接口、方案面板和 SSE 都在入口返回 401', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-auth-'));
  const project = makeProject(root);
  const server = await startDesignerServer({ port: 0, workspace: project });
  const ws = `ws=${encodeURIComponent(project)}`;
  try {
    const routes = [
      '/',
      '/api/health',
      '/api/capabilities',
      '/api/browse',
      `/api/project?${ws}`,
      `/api/file?${ws}&path=project.json`,
      `/api/variants?${ws}`,
      `/api/events?${ws}`,
      `/variants-panel?${ws}`,
      `/sim-panel?${ws}`,
    ];
    for (const route of routes) {
      const response = await fetch(new URL(route, server.url));
      assert.equal(response.status, 401, `GET ${route}`);
      const body = await response.json();
      assert.equal(body.error.code, 'UNAUTHORIZED', route);
    }
    const write = await fetch(new URL(`/api/files?${ws}`, server.url), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(write.status, 401);
    assert.equal((await write.json()).error.code, 'UNAUTHORIZED');

    const invalid = new URL('/api/health', server.url);
    invalid.searchParams.set('hg_auth', 'not-the-token');
    assert.equal((await fetch(invalid)).status, 401);
  } finally {
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('授权 URL 换 HttpOnly Cookie；Bearer 测试凭据可用；非本机 Host 被拒', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-auth-'));
  const project = makeProject(root);
  const server = await startDesignerServer({ port: 0, workspace: project });
  const ws = `ws=${encodeURIComponent(project)}`;
  const target = `${server.url}api/project?${ws}`;
  try {
    assert.equal(server.url.includes('hg_auth='), false, '基础 URL 不含令牌');
    const authorized = new URL(server.authorize(target));
    assert.equal(authorized.searchParams.has('hg_auth'), true);

    const first = await fetch(authorized);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('referrer-policy'), 'no-referrer');
    const setCookie = first.headers.getSetCookie?.()[0] ?? first.headers.get('set-cookie');
    assert.ok(setCookie, '响应要设置授权 Cookie');
    assert.match(setCookie, /^honeygui_designer_[a-f0-9]+=/);
    assert.match(setCookie, /;\s*HttpOnly(?:;|$)/i);
    assert.match(setCookie, /;\s*SameSite=None(?:;|$)/i);
    assert.match(setCookie, /;\s*Secure(?:;|$)/i);
    assert.match(setCookie, /;\s*Path=\/(?:;|$)/i);
    const cookie = setCookie.split(';')[0];

    const cookieOnly = await fetch(new URL(`/api/project?${ws}`, server.url), { headers: { Cookie: cookie } });
    assert.equal(cookieOnly.status, 200);
    assert.equal((await cookieOnly.json()).ok, true);

    const bearer = await fetch(new URL('/api/health', server.url), {
      headers: { Authorization: `Bearer ${server.authToken}` },
    });
    assert.equal(bearer.status, 200);

    const wrongBearer = await fetch(new URL('/api/health', server.url), {
      headers: { Authorization: 'Bearer wrong-token' },
    });
    assert.equal(wrongBearer.status, 401);

    const evilHost = await rawRequest(server.port, '/api/health', {
      Host: 'evil.example', Authorization: `Bearer ${server.authToken}`,
    });
    assert.equal(evilHost.status, 403);
    assert.equal(JSON.parse(evilHost.text).error.code, 'HOST_NOT_ALLOWED');

    const localHost = await rawRequest(server.port, '/api/health', {
      Host: `localhost:${server.port}`, Authorization: `Bearer ${server.authToken}`,
    });
    assert.equal(localHost.status, 200);
  } finally {
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('文件 API 不跟随工程内的符号链接 / Junction：读不到、写不到工程外', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-auth-'));
  const project = makeProject(root);
  const outside = path.join(root, 'outside');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'secret.hml'), 'outside secret');
  const link = path.join(project, 'ui', 'escape');
  try {
    fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (process.platform === 'win32' && ['EPERM', 'EACCES', 'EINVAL'].includes(error.code)) {
      t.skip(`cannot create a junction on this machine: ${error.code}`);
      fs.rmSync(root, { recursive: true, force: true });
      return;
    }
    throw error;
  }
  const server = await startDesignerServer({ port: 0, workspace: project });
  const ws = `ws=${encodeURIComponent(project)}`;
  const headers = { Authorization: `Bearer ${server.authToken}` };
  try {
    const projectSnapshot = await (await fetch(new URL(`/api/project?${ws}`, server.url), { headers })).json();
    assert.equal(projectSnapshot.ok, true);
    assert.ok(projectSnapshot.files.some(file => file.path === 'ui/main.hml'), '普通工程文件仍可读');
    assert.ok(!projectSnapshot.files.some(file => file.path.includes('escape') || file.path.includes('secret.hml')));

    const readable = await fetch(new URL(`/api/file?${ws}&path=${encodeURIComponent('ui/main.hml')}`, server.url), { headers });
    assert.equal(readable.status, 200);

    const escaped = await fetch(new URL(`/api/file?${ws}&path=${encodeURIComponent('ui/escape/secret.hml')}`, server.url), { headers });
    assert.equal(escaped.status, 404);
    assert.equal((await escaped.json()).error.code, 'FILE_NOT_FOUND');

    const written = await fetch(new URL(`/api/files?${ws}`, server.url), {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: [{ path: 'ui/escape/pwn.hml', base64: Buffer.from('pwned').toString('base64') }] }),
    });
    assert.equal(written.status, 400);
    assert.equal((await written.json()).error.code, 'BAD_PATH');
    assert.equal(fs.existsSync(path.join(outside, 'pwn.hml')), false);
  } finally {
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
