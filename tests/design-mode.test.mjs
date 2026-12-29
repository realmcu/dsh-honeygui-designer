/**
 * 设计模式：三栏宽度计算（client.js 的 binding 区块）、设计服务的跨站写拦截与方案面板页。
 *
 *   node --test tests
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { isCrossSiteWrite, startDesignerServer } from '../server/server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function loadBinding() {
  const source = fs.readFileSync(path.join(HERE, '..', 'client.js'), 'utf8');
  const match = source.match(/\/\/ binding-start\r?\n([\s\S]*?)\/\/ binding-end/);
  assert.ok(match, 'client.js 里找不到 binding-start / binding-end 区块');
  return new Function(`${match[1]}\nreturn binding;`)();
}

const binding = loadBinding();

test('宽屏：左右栏按偏好宽度，中间留给设计器', () => {
  const sizes = binding.designModeWidths(1600, { left: 280, right: 460 });
  assert.equal(sizes.narrow, false);
  assert.equal(sizes.showLeft, true);
  assert.equal(sizes.left, 280);
  assert.equal(sizes.right, 460);
  // 中间至少 360px
  assert.ok(1600 - sizes.left - sizes.right - 12 >= 360);
});

test('没有偏好时用默认宽度；偏好超出范围时夹到上下限', () => {
  const defaults = binding.designModeWidths(1600, {});
  assert.equal(defaults.left, binding.DESIGN_LEFT.initial);
  assert.equal(defaults.right, binding.DESIGN_RIGHT.initial);
  const clamped = binding.designModeWidths(2400, { left: 9999, right: 10 });
  assert.equal(clamped.left, binding.DESIGN_LEFT.max);
  assert.equal(clamped.right, binding.DESIGN_RIGHT.min);
});

test('窗口变窄时收紧两栏、保证设计器至少 360px，但不改偏好', () => {
  const preferred = { left: 400, right: 700 };
  const sizes = binding.designModeWidths(1200, preferred);
  assert.ok(sizes.left >= binding.DESIGN_LEFT.min && sizes.left <= 400);
  assert.ok(sizes.right >= binding.DESIGN_RIGHT.min && sizes.right <= 700);
  assert.ok(1200 - sizes.left - sizes.right - 12 >= 360 || sizes.right === binding.DESIGN_RIGHT.min);
  assert.deepEqual(preferred, { left: 400, right: 700 }, '偏好对象不应被改写');
});

test('隐藏方案栏时左栏宽度为 0，右栏可以更宽', () => {
  const sizes = binding.designModeWidths(1100, { variants: false, right: 600 });
  assert.equal(sizes.showLeft, false);
  assert.equal(sizes.left, 0);
  assert.equal(sizes.right, 600);
});

test('窄于 960px 改为单栏切换', () => {
  assert.equal(binding.designModeWidths(959, {}).narrow, true);
  assert.equal(binding.designModeWidths(960, {}).narrow, false);
});

test('拖动分隔条：左栏向右变宽，右栏向左变宽，都有上下限', () => {
  assert.equal(binding.designModeResize('left', 260, 40), 300);
  assert.equal(binding.designModeResize('right', 420, -40), 460);
  assert.equal(binding.designModeResize('left', 260, -999), binding.DESIGN_LEFT.min);
  assert.equal(binding.designModeResize('right', 420, -999), binding.DESIGN_RIGHT.max);
});

const req = (method, headers = {}) => ({ method, headers });

test('跨站写拦截：同源与命令行放行，跨站页面的写请求拒绝', () => {
  // 读请求永远放行
  assert.equal(isCrossSiteWrite(req('GET', { 'sec-fetch-site': 'cross-site' })), false);
  // node fetch / curl：不带浏览器头
  assert.equal(isCrossSiteWrite(req('POST')), false);
  // 设计器页面自己
  assert.equal(isCrossSiteWrite(req('POST', {
    'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1:39300', host: '127.0.0.1:39300',
  })), false);
  // 别的网站发来的简单请求
  assert.equal(isCrossSiteWrite(req('POST', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' })), true);
  assert.equal(isCrossSiteWrite(req('POST', { 'sec-fetch-site': 'same-site' })), true);
  // 没有 Sec-Fetch-Site 的旧浏览器：靠 Origin 与 Host 比对
  assert.equal(isCrossSiteWrite(req('POST', { origin: 'https://evil.example', host: '127.0.0.1:39300' })), true);
  assert.equal(isCrossSiteWrite(req('POST', { origin: 'null', host: '127.0.0.1:39300' })), true);
});

test('设计服务：跨站写返回 403、不改文件；方案面板页可访问', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-design-'));
  const project = path.join(root, 'Demo');
  fs.mkdirSync(path.join(project, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(project, 'project.json'), '{"name":"Demo"}');
  fs.writeFileSync(path.join(project, 'ui', 'main.hml'), 'original');
  const server = await startDesignerServer({ port: 0 });
  const base = `http://127.0.0.1:${server.port}`;
  const authorization = { authorization: `Bearer ${server.authToken}` };
  try {
    const attacked = await fetch(`${base}/api/files?ws=${encodeURIComponent(project)}`, {
      method: 'POST',
      headers: { ...authorization, 'Content-Type': 'text/plain', Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' },
      body: JSON.stringify({ files: [{ path: 'ui/main.hml', base64: Buffer.from('pwned').toString('base64') }] }),
    });
    assert.equal(attacked.status, 403);
    assert.equal((await attacked.json()).error.code, 'CROSS_SITE');
    assert.equal(fs.readFileSync(path.join(project, 'ui', 'main.hml'), 'utf8'), 'original');

    const panel = await fetch(`${base}/variants-panel?ws=${encodeURIComponent(project)}`, { headers: authorization });
    assert.equal(panel.status, 200);
    assert.match(panel.headers.get('content-type'), /text\/html/);
    assert.match(await panel.text(), /保存当前设计为方案/);
  } finally {
    await server.close?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
