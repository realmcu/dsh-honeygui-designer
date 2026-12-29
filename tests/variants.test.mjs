/**
 * 方案（variants）：快照的保存、列出、采用（含自动备份）、删除，以及服务端路由。
 *
 *   node --test tests
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

import { startDesignerServer } from '../server/server.mjs';
import {
  MAX_AUTO_BACKUPS, applyVariant, cancelCompare, cleanAutoBackups, dedupeVariants, deleteVariant, keepCompare, listVariants,
  previewVariant, readCompare, readVariantHml, saveVariant, startCompare,
} from '../server/variants.mjs';

let tmp;
let root;

function makeProject() {
  const dir = fs.mkdtempSync(path.join(tmp, 'proj-'));
  fs.mkdirSync(path.join(dir, 'ui'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'i18n'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'assets', 'icons'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'build', 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ name: 'Demo', mainHmlFile: 'ui/main.hml', resolution: '480X272' }));
  fs.writeFileSync(path.join(dir, 'styles.json'), JSON.stringify({ styles: [] }));
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml><view name="MainView"/></hml>');
  fs.writeFileSync(path.join(dir, 'i18n', 'strings.json'), '{"en-US":{}}');
  fs.writeFileSync(path.join(dir, 'assets', 'icons', 'a.svg'), '<svg/>');
  // build/ 是生成物，不应进快照
  fs.writeFileSync(path.join(dir, 'build', 'assets', 'x.bin'), 'built');
  return dir;
}

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-variants-'));
  root = makeProject();
});

after(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('保存方案：快照包含界面文件，不含 build/', () => {
  const meta = saveVariant(root, { name: 'Baseline', note: 'initial', source: 'ai' });
  assert.match(meta.id, /^[a-z0-9-]+$/);
  assert.equal(meta.name, 'Baseline');
  assert.equal(meta.note, 'initial');
  assert.equal(meta.source, 'ai');
  assert.equal(meta.entryHml, 'ui/main.hml');
  assert.equal(meta.files, 5);
  const dir = path.join(root, '.honeygui', 'variants', meta.id, 'files');
  assert.equal(fs.readFileSync(path.join(dir, 'ui', 'main.hml'), 'utf8'), '<hml><view name="MainView"/></hml>');
  assert.ok(fs.existsSync(path.join(dir, 'i18n', 'strings.json')));
  assert.ok(fs.existsSync(path.join(dir, 'assets', 'icons', 'a.svg')));
  assert.ok(fs.existsSync(path.join(dir, 'project.json')));
  assert.ok(fs.existsSync(path.join(dir, 'styles.json')));
  assert.ok(!fs.existsSync(path.join(dir, 'build')));
});

test('列表按时间倒序，新的在前', async () => {
  const before = listVariants(root).length;
  const first = saveVariant(root, { name: 'A' });
  await new Promise(resolve => setTimeout(resolve, 5));
  const second = saveVariant(root, { name: 'B' });
  const list = listVariants(root);
  assert.equal(list.length, before + 2);
  assert.equal(list[0].id, second.id);
  assert.equal(list[1].id, first.id);
});

test('同名再存：更新原来那个方案，不新建；以前留下的同名重复一起清掉', () => {
  const dir = makeProject();
  const hml = path.join(dir, 'ui', 'main.hml');
  const first = saveVariant(dir, { name: '原版', source: 'ai' });
  fs.writeFileSync(hml, '<hml>changed</hml>');
  const again = saveVariant(dir, { name: '原版', source: 'ai' });
  assert.equal(again.id, first.id, '同名的复用原来的 id');
  assert.equal(again.updated, true);
  assert.equal(listVariants(dir).filter(v => v.name === '原版').length, 1);
  assert.match(readVariantHml(dir, first.id).content, /changed/, '快照内容是最新的');
  assert.equal(listVariants(dir).find(v => v.current)?.id, first.id);
  assert.ok(!fs.readdirSync(path.join(dir, '.honeygui', 'variants')).some(name => name.endsWith('.saving')), '不留临时目录');

  // 修改之前就已经存出来的重复：手工造一个同名的旧方案，再存一次后只剩一个
  const variantsDir = path.join(dir, '.honeygui', 'variants');
  fs.cpSync(path.join(variantsDir, first.id), path.join(variantsDir, 'vdup'), { recursive: true });
  const meta = JSON.parse(fs.readFileSync(path.join(variantsDir, 'vdup', 'meta.json'), 'utf8'));
  fs.writeFileSync(path.join(variantsDir, 'vdup', 'meta.json'), JSON.stringify({ ...meta, id: 'vdup', seq: 1 }));
  assert.equal(listVariants(dir).filter(v => v.name === '原版').length, 2);
  saveVariant(dir, { name: '原版', source: 'ai' });
  assert.equal(listVariants(dir).filter(v => v.name === '原版').length, 1);

  // 自动备份同名也照常各存各的
  saveVariant(dir, { name: '备份', source: 'auto' });
  saveVariant(dir, { name: '备份', source: 'auto' });
  assert.equal(listVariants(dir).filter(v => v.name === '备份').length, 2);
});

test('合并以前留下的同名同内容重复：对比中也能合并，起点改指向留下的那个', () => {
  const dir = makeProject();
  const variantsDir = path.join(dir, '.honeygui', 'variants');
  const older = saveVariant(dir, { name: '原版', source: 'ai' });
  // 模拟修改之前存出来的第二个「原版」（内容一样、id 不同）
  fs.cpSync(path.join(variantsDir, older.id), path.join(variantsDir, 'vnewer'), { recursive: true });
  const meta = JSON.parse(fs.readFileSync(path.join(variantsDir, 'vnewer', 'meta.json'), 'utf8'));
  fs.writeFileSync(path.join(variantsDir, 'vnewer', 'meta.json'), JSON.stringify({ ...meta, id: 'vnewer', seq: meta.seq + 1 }));
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>other</hml>');
  const other = saveVariant(dir, { name: '深色', source: 'ai' });
  // 对比中：起点是较新的那个「原版」，正在预览较旧的那个
  fs.writeFileSync(path.join(variantsDir, 'compare.json'), JSON.stringify({ startId: 'vnewer', startedAt: 1, previewId: older.id }));

  const deleted = dedupeVariants(dir);
  assert.deepEqual(deleted, [older.id]);
  assert.equal(listVariants(dir).filter(v => v.name === '原版').length, 1);
  assert.deepEqual(readCompare(dir), { startId: 'vnewer', startedAt: 1, previewId: 'vnewer' });
  // 对比中，不是起点也不在预览的方案可以删；起点不能删
  assert.equal(deleteVariant(dir, 'vnewer').ok, false);
  assert.equal(deleteVariant(dir, other.id).ok, true);
});

test('对比中正在预览的方案不能删', () => {
  const dir = makeProject();
  const a = saveVariant(dir, { name: 'A' });
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>B</hml>');
  saveVariant(dir, { name: 'B' });
  previewVariant(dir, a.id);
  assert.equal(deleteVariant(dir, a.id).code, 'COMPARE_PREVIEW');
  cancelCompare(dir);
});

test('采用方案：恢复界面文件，先自动备份当前状态（可关）', () => {
  const dir = makeProject();
  const base = saveVariant(dir, { name: 'Base' });
  // 改出另一版
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml><view name="ChangedView"/></hml>');
  fs.writeFileSync(path.join(dir, 'ui', 'extra.hml'), '<hml/>');
  fs.rmSync(path.join(dir, 'i18n', 'strings.json'));

  const applied = applyVariant(dir, base.id);
  assert.equal(applied.ok, true);
  assert.equal(applied.applied.id, base.id);
  assert.ok(applied.backup, '默认应自动备份');
  assert.equal(applied.backup.source, 'auto');
  assert.equal(fs.readFileSync(path.join(dir, 'ui', 'main.hml'), 'utf8'), '<hml><view name="MainView"/></hml>');
  assert.ok(!fs.existsSync(path.join(dir, 'ui', 'extra.hml')), '快照里没有的文件应被移除');
  assert.ok(fs.existsSync(path.join(dir, 'i18n', 'strings.json')), '快照里的 i18n 文件应恢复');

  // 自动备份里保存的是应用前的状态
  const backupDir = path.join(dir, '.honeygui', 'variants', applied.backup.id, 'files');
  assert.equal(fs.readFileSync(path.join(backupDir, 'ui', 'main.hml'), 'utf8'), '<hml><view name="ChangedView"/></hml>');
  assert.ok(fs.existsSync(path.join(backupDir, 'ui', 'extra.hml')));

  // backup:false 不产生新方案
  const countBefore = listVariants(dir).length;
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), 'changed again');
  const again = applyVariant(dir, base.id, { backup: false });
  assert.equal(again.ok, true);
  assert.equal(again.backup, null);
  assert.equal(listVariants(dir).length, countBefore);
});

test('采用方案：快照里没有的 styles.json 会被删除；assets 只补不删', () => {
  const dir = makeProject();
  fs.rmSync(path.join(dir, 'styles.json'));
  const base = saveVariant(dir, { name: 'No styles' });
  fs.writeFileSync(path.join(dir, 'styles.json'), '{"styles":[1]}');
  fs.writeFileSync(path.join(dir, 'assets', 'later.png'), 'new');
  applyVariant(dir, base.id, { backup: false });
  assert.ok(!fs.existsSync(path.join(dir, 'styles.json')));
  assert.ok(fs.existsSync(path.join(dir, 'assets', 'later.png')), '多出来的资源保留');
  assert.ok(fs.existsSync(path.join(dir, 'assets', 'icons', 'a.svg')));
});

test('读方案入口 HML；非法或不存在的 id 被拒绝', () => {
  const dir = makeProject();
  const base = saveVariant(dir, { name: 'Base' });
  const hml = readVariantHml(dir, base.id);
  assert.equal(hml.ok, true);
  assert.equal(hml.path, 'ui/main.hml');
  assert.match(hml.content, /MainView/);
  for (const bad of ['../outside', 'nope', '', 'a/b']) {
    assert.equal(applyVariant(dir, bad).ok, false);
    assert.equal(readVariantHml(dir, bad).ok, false);
    assert.equal(deleteVariant(dir, bad).ok, false);
  }
});

test('列表标出和当前设计一样的方案（current）', () => {
  const dir = makeProject();
  const a = saveVariant(dir, { name: 'A' });
  assert.equal(listVariants(dir).find(v => v.id === a.id).current, true, '刚存的就是当前设计');
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>B</hml>');
  assert.equal(listVariants(dir).some(v => v.current), false, '改了以后没有方案等于当前设计');
  // 只是换行风格不同，不算改动
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml><view name="MainView"/></hml>'.replace(/\n/g, '\r\n'));
  assert.equal(listVariants(dir).find(v => v.id === a.id).current, true);
  // assets 多出来的文件不影响判断（切换时 assets 只补不删）
  fs.writeFileSync(path.join(dir, 'assets', 'extra.png'), 'x');
  assert.equal(listVariants(dir).find(v => v.id === a.id).current, true);
});

test('几个方案内容相同时，「当前」标在刚切换到的那个上', () => {
  const dir = makeProject();
  const first = saveVariant(dir, { name: 'First' });
  const second = saveVariant(dir, { name: 'Second' });
  assert.equal(listVariants(dir).find(v => v.current).id, second.id, '刚存的那个是当前');
  applyVariant(dir, first.id);
  assert.equal(listVariants(dir).find(v => v.current).id, first.id, '切换后标在选中的那个上');
  assert.equal(listVariants(dir).filter(v => v.current).length, 1);
});

test('在已存的方案之间来回切换不产生备份', () => {
  const dir = makeProject();
  const a = saveVariant(dir, { name: 'A' });
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>B</hml>');
  const b = saveVariant(dir, { name: 'B' });
  for (const target of [a, b, a, b]) {
    const result = applyVariant(dir, target.id);
    assert.equal(result.ok, true);
    assert.equal(result.backup, null, `切换到 ${target.name} 不应备份`);
    assert.equal(listVariants(dir).find(v => v.current)?.id, target.id);
  }
  assert.equal(listVariants(dir).filter(v => v.source === 'auto').length, 0);
});

test('没存过的改动在切换前自动备份；自动备份只留最近几个', () => {
  const dir = makeProject();
  const base = saveVariant(dir, { name: 'Base' });
  for (let i = 0; i < MAX_AUTO_BACKUPS + 3; i++) {
    fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), `<hml>edit ${i}</hml>`);
    const result = applyVariant(dir, base.id);
    assert.ok(result.backup, `第 ${i + 1} 次有未存的改动，应备份`);
  }
  const backups = listVariants(dir).filter(v => v.source === 'auto');
  assert.equal(backups.length, MAX_AUTO_BACKUPS);
  // 留下的是最新的几个：最新一份备份里是最后一次改动
  const newest = path.join(dir, '.honeygui', 'variants', backups[0].id, 'files', 'ui', 'main.hml');
  assert.equal(fs.readFileSync(newest, 'utf8'), `<hml>edit ${MAX_AUTO_BACKUPS + 2}</hml>`);
  // 手动存的方案不受影响
  assert.ok(listVariants(dir).some(v => v.id === base.id));
});

test('清理自动备份：保留和当前设计一样的那份，不动手动方案', () => {
  const dir = makeProject();
  const base = saveVariant(dir, { name: 'Base', source: 'ai' });
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>one</hml>');
  applyVariant(dir, base.id);
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>two</hml>');
  const second = applyVariant(dir, base.id);
  // 切回第二份备份，让它成为「当前」
  applyVariant(dir, second.backup.id);
  const result = cleanAutoBackups(dir);
  assert.equal(result.ok, true);
  assert.equal(result.deleted.length, 1);
  assert.equal(result.kept, second.backup.id);
  const left = listVariants(dir);
  assert.deepEqual(left.map(v => v.id).sort(), [base.id, second.backup.id].sort());
  assert.equal(fs.readFileSync(path.join(dir, 'ui', 'main.hml'), 'utf8'), '<hml>two</hml>', '清理不改工程文件');
});

test('对比：预览不算数，放弃后回到开始对比前的设计（起点没存过也能回去）', () => {
  const dir = makeProject();
  const hml = path.join(dir, 'ui', 'main.hml');
  const a = saveVariant(dir, { name: 'A', source: 'ai' });
  fs.writeFileSync(hml, '<hml>B</hml>');
  const b = saveVariant(dir, { name: 'B', source: 'ai' });
  // 用户自己又改了一版、没存成方案
  fs.writeFileSync(hml, '<hml>mine</hml>');

  previewVariant(dir, a.id);
  assert.equal(fs.readFileSync(hml, 'utf8'), '<hml><view name="MainView"/></hml>', '预览时设计器看到 A');
  assert.equal(readCompare(dir).previewId, a.id);
  previewVariant(dir, b.id);
  assert.equal(fs.readFileSync(hml, 'utf8'), '<hml>B</hml>');

  const result = cancelCompare(dir);
  assert.equal(result.ok, true);
  assert.equal(fs.readFileSync(hml, 'utf8'), '<hml>mine</hml>', '放弃后回到自己那一版，而不是最后点过的 B');
  assert.equal(readCompare(dir), null);
});

test('对比：「用这一版」保留正在预览的方案并结束对比', () => {
  const dir = makeProject();
  const hml = path.join(dir, 'ui', 'main.hml');
  saveVariant(dir, { name: 'A' });
  fs.writeFileSync(hml, '<hml>B</hml>');
  const b = saveVariant(dir, { name: 'B' });
  applyVariant(dir, listVariants(dir).find(v => v.name === 'A').id, { backup: false });
  previewVariant(dir, b.id);
  const result = keepCompare(dir);
  assert.equal(result.ok, true);
  assert.equal(result.kept.id, b.id);
  assert.equal(fs.readFileSync(hml, 'utf8'), '<hml>B</hml>');
  assert.equal(readCompare(dir), null);
});

test('对比状态持久：刷新、重启后仍在对比中，不会默默停在最后点过的那一版', () => {
  const dir = makeProject();
  const a = saveVariant(dir, { name: 'A' });
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>B</hml>');
  const b = saveVariant(dir, { name: 'B' });
  startCompare(dir);
  previewVariant(dir, a.id);
  // 重新读一次（等同于面板刷新 / 服务重启后的第一次读取）
  const compare = readCompare(dir);
  assert.equal(compare.startId, b.id, '起点是开始对比时的设计');
  assert.equal(compare.previewId, a.id);
});

test('对比的起点受保护：清理和自动裁剪都不会删掉它，也不能手动删除', () => {
  const dir = makeProject();
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>unsaved</hml>');
  const other = saveVariant(dir, { name: 'Other', source: 'ai' });
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>unsaved again</hml>');
  const { compare, created } = startCompare(dir);
  assert.ok(created, '起点没存过，应自动存一份');
  previewVariant(dir, other.id);
  cleanAutoBackups(dir);
  assert.ok(listVariants(dir).some(v => v.id === compare.startId), '清理后起点还在');
  assert.equal(deleteVariant(dir, compare.startId).code, 'COMPARE_START');
  cancelCompare(dir);
  assert.equal(fs.readFileSync(path.join(dir, 'ui', 'main.hml'), 'utf8'), '<hml>unsaved again</hml>');
});

test('切换方案前先关掉该工程的仿真窗口（设计器重载后停止按钮会消失）', async () => {
  const dir = makeProject();
  const a = saveVariant(dir, { name: 'A' });
  fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), '<hml>B</hml>');
  const b = saveVariant(dir, { name: 'B' });
  const stops = [];
  const server = await startDesignerServer({
    port: 0,
    simulation: { start: () => ({ ok: true }), status: () => ({ ok: true }), launch: () => ({ ok: true }), stop: ws => { stops.push(ws); return { ok: true }; } },
  });
  const base = `http://127.0.0.1:${server.port}`;
  const ws = encodeURIComponent(dir);
  const post = (route, body) => fetch(`${base}${route}?ws=${ws}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${server.authToken}` },
    body: JSON.stringify(body),
  });
  try {
    assert.equal((await post('/api/variants/compare/preview', { id: a.id })).status, 200);
    assert.equal(stops.length, 1, '预览前关仿真');
    assert.equal((await post('/api/variants/compare/cancel', {})).status, 200);
    assert.equal(stops.length, 2, '放弃对比前关仿真');
    assert.equal((await post('/api/variants/apply', { id: b.id })).status, 200);
    assert.equal(stops.length, 3, '直接采用前关仿真');
    assert.equal((await post('/api/variants/compare/start', {})).status, 200);
    assert.equal(stops.length, 3, '只开始对比、不改工程时不关');
    assert.ok(stops.every(value => fs.realpathSync(value) === fs.realpathSync(dir)));
  } finally {
    await server.close?.();
  }
});

test('删除方案后列表里不再出现', () => {
  const dir = makeProject();
  const base = saveVariant(dir, { name: 'Temp' });
  assert.equal(listVariants(dir).length, 1);
  assert.equal(deleteVariant(dir, base.id).ok, true);
  assert.equal(listVariants(dir).length, 0);
  assert.ok(!fs.existsSync(path.join(dir, '.honeygui', 'variants', base.id)));
});

test('服务端路由：保存、列表、缩略图用 HML、采用、删除；.honeygui 不进工程快照', async () => {
  const dir = makeProject();
  const server = await startDesignerServer({ port: 0 });
  const base = `http://127.0.0.1:${server.port}`;
  const ws = encodeURIComponent(dir);
  const authorization = { authorization: `Bearer ${server.authToken}` };
  try {
    const saved = await (await fetch(`${base}/api/variants?ws=${ws}`, {
      method: 'POST',
      headers: { ...authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'From UI', note: 'n', source: 'manual' }),
    })).json();
    assert.equal(saved.ok, true);
    assert.equal(saved.variant.name, 'From UI');

    const listed = await (await fetch(`${base}/api/variants?ws=${ws}`, { headers: authorization })).json();
    assert.equal(listed.variants.length, 1);
    assert.equal(listed.variants[0].id, saved.variant.id);

    const hml = await (await fetch(`${base}/api/variants/hml?ws=${ws}&id=${saved.variant.id}`, { headers: authorization })).json();
    assert.equal(hml.ok, true);
    assert.match(hml.content, /MainView/);

    // 改文件后采用方案，接口回传自动备份
    fs.writeFileSync(path.join(dir, 'ui', 'main.hml'), 'changed');
    const applied = await (await fetch(`${base}/api/variants/apply?ws=${ws}`, {
      method: 'POST',
      headers: { ...authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: saved.variant.id }),
    })).json();
    assert.equal(applied.ok, true);
    assert.ok(applied.backup);
    assert.equal(fs.readFileSync(path.join(dir, 'ui', 'main.hml'), 'utf8'), '<hml><view name="MainView"/></hml>');

    const missing = await fetch(`${base}/api/variants/apply?ws=${ws}`, {
      method: 'POST',
      headers: { ...authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: '../outside' }),
    });
    assert.equal(missing.status, 404);

    // 工程快照不包含方案存放目录
    const project = await (await fetch(`${base}/api/project?ws=${ws}`, { headers: authorization })).json();
    assert.ok(!project.files.some(file => file.path.startsWith('.honeygui')));

    const deleted = await (await fetch(`${base}/api/variants/delete?ws=${ws}`, {
      method: 'POST',
      headers: { ...authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: saved.variant.id }),
    })).json();
    assert.equal(deleted.ok, true);
  } finally {
    await server.close?.();
  }
});
