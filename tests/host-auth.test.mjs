/**
 * Host 侧接线：两条 webServer 路由必须显式要求 DSH owner 认证；
 * 已认证的 url 路由才把带 hg_auth 的设计器地址交给 Client。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { apply } from '../index.js';

function responseDouble() {
  let body = '';
  return {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(value = '') { body = String(value); },
    get body() { return body; },
  };
}

test('webServer 路由显式 auth: required；url 路由下发带本次令牌、可打开的设计器地址', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-host-auth-'));
  const project = path.join(root, 'Demo');
  fs.mkdirSync(path.join(project, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(project, 'project.json'), '{"name":"Demo"}');
  fs.writeFileSync(path.join(project, 'ui', 'main.hml'), '<hml><view/></hml>');

  const routes = [];
  const disposers = [];
  const ctx = {
    webServer: {
      register(route) { routes.push(route); return () => undefined; },
    },
    tools: { register() { return () => undefined; } },
    workspaceRegistry: { list: () => [] },
    effect(fn) {
      const result = fn();
      if (typeof result === 'function') disposers.push(result);
      return () => undefined;
    },
    get: () => undefined,
  };

  apply(ctx, { port: 0, workspace: project });
  try {
    const urlRoute = routes.find(route => route.path === '/plugins/honeygui/url');
    const simRoute = routes.find(route => route.path === '/plugins/honeygui/sim-status');
    assert.ok(urlRoute, '要注册设计器地址路由');
    assert.ok(simRoute, '要注册仿真状态路由');
    assert.equal(urlRoute.auth, 'required');
    assert.equal(simRoute.auth, 'required');

    let response;
    let payload;
    for (let attempt = 0; attempt < 100; attempt++) {
      response = responseDouble();
      urlRoute.handler({ url: `/plugins/honeygui/url?project=${encodeURIComponent(project)}` }, response);
      try { payload = JSON.parse(response.body); } catch { payload = undefined; }
      if (response.statusCode !== 503 && payload) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(payload?.ok, true, `设计服务没启动：${response?.body}`);
    const url = new URL(payload.url);
    assert.equal(url.searchParams.get('ws'), project);
    assert.ok(url.searchParams.get('hg_auth'), '地址必须带本次设计服务实例的令牌');

    const opened = await fetch(url);
    assert.equal(opened.status, 200);
    const anonymous = await fetch(`${url.origin}/api/health`);
    assert.equal(anonymous.status, 401);
  } finally {
    for (const dispose of disposers) {
      try { await dispose(); } catch { /* 测试清理 */ }
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});
