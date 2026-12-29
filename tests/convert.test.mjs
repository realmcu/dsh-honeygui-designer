/**
 * 面板「转换资源」的宿主端路由：POST /api/convert 把 ws 交给宿主注入的 convertResources，
 * 原样回传结果；没有注入时 501，ws 不是工程时 400，转换失败时 500。
 * 不跑真实引擎（那要几秒且依赖资源），用假的 convertResources 记录调用。
 *
 *   node --test tests
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { startDesignerServer } from '../server/server.mjs';

let root;
let project;
let server;
let base;
const calls = [];
let next = { ok: true, artifacts: 3, durationMs: 12 };

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-convert-'));
  project = path.join(root, 'Demo');
  fs.mkdirSync(path.join(project, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(project, 'project.json'), '{"name":"Demo"}');
  server = await startDesignerServer({
    port: 0,
    convertResources: async ws => {
      calls.push(ws);
      return next;
    },
  });
  base = `http://127.0.0.1:${server.port}`;
});

after(async () => {
  await server?.close?.();
  fs.rmSync(root, { recursive: true, force: true });
});

const convert = ws => fetch(`${base}/api/convert?ws=${encodeURIComponent(ws)}`, {
  method: 'POST',
  headers: { authorization: `Bearer ${server.authToken}` },
});

test('能力探测里报告可以转换资源', async () => {
  const caps = await (await fetch(`${base}/api/capabilities`, {
    headers: { authorization: `Bearer ${server.authToken}` },
  })).json();
  assert.equal(caps.convert, true);
});

test('转换成功：把工程目录交给宿主并原样回传结果', async () => {
  calls.length = 0;
  next = { ok: true, artifacts: 3, durationMs: 12 };
  const response = await convert(project);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, artifacts: 3, durationMs: 12 });
  assert.equal(calls.length, 1);
  assert.equal(fs.realpathSync(calls[0]), fs.realpathSync(project));
});

test('转换失败时返回 500 和原因', async () => {
  next = { ok: false, error: 'boom' };
  const response = await convert(project);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { ok: false, error: 'boom' });
});

test('ws 不是工程目录时拒绝，不调用宿主', async () => {
  calls.length = 0;
  const response = await convert(path.join(root, 'missing'));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'NO_WORKSPACE');
  assert.equal(calls.length, 0);
});
