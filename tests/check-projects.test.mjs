/**
 * 启动页「最近工程」的宿主端：POST /api/check-projects 报告哪些工程目录已不存在，
 * 页面据此把它们移出列表。工程目录被删后，服务也不能再把它当有效的 ws（缓存要失效）。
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
let server;
let base;

function makeProject(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name }));
  return dir;
}

const check = async paths => (await fetch(`${base}/api/check-projects`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', authorization: `Bearer ${server.authToken}` },
  body: JSON.stringify({ paths }),
})).json();

before(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-check-'));
  server = await startDesignerServer({ port: 0 });
  base = `http://127.0.0.1:${server.port}`;
});

after(async () => {
  await server?.close?.();
  fs.rmSync(root, { recursive: true, force: true });
});

test('只报告已不存在或不再含 project.json 的目录', async () => {
  const kept = makeProject('Kept');
  const deleted = makeProject('Deleted');
  const emptied = makeProject('Emptied');
  fs.rmSync(deleted, { recursive: true, force: true });
  fs.rmSync(path.join(emptied, 'project.json'));
  const result = await check([kept, deleted, emptied, path.join(root, 'NeverExisted')]);
  assert.equal(result.ok, true);
  assert.deepEqual(result.missing.sort(), [deleted, emptied, path.join(root, 'NeverExisted')].sort());
});

test('空列表或非法参数不报错，也不误报', async () => {
  assert.deepEqual(await check([]), { ok: true, missing: [] });
  assert.deepEqual(await check([42, null, '']), { ok: true, missing: [] });
});

test('工程目录被删后不再被当作有效工程（缓存失效）', async () => {
  const dir = makeProject('Cached');
  const opened = await fetch(`${base}/api/project?ws=${encodeURIComponent(dir)}`, {
    headers: { authorization: `Bearer ${server.authToken}` },
  });
  assert.equal(opened.status, 200);
  fs.rmSync(dir, { recursive: true, force: true });
  const again = await fetch(`${base}/api/project?ws=${encodeURIComponent(dir)}`, {
    headers: { authorization: `Bearer ${server.authToken}` },
  });
  assert.equal(again.status, 400);
  assert.equal((await again.json()).error.code, 'NO_WORKSPACE');
});
