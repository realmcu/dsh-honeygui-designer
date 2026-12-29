/**
 * 工程 ↔ 会话关联规则的单测。
 *
 *   node --test dsh-plugin/tests
 *
 * client.js 由 DSH 的 Module Loader 加载，不能 import；这里把它的 binding 区块
 * （binding-start / binding-end 之间）单独取出来求值，测的就是线上跑的那段代码。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { isWithinAuthorizedWorkspace, resolveWorkspace } from '../index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function loadBinding() {
  const source = fs.readFileSync(path.join(HERE, '..', 'client.js'), 'utf8');
  const match = source.match(/\/\/ binding-start\r?\n([\s\S]*?)\/\/ binding-end/);
  assert.ok(match, 'client.js 里找不到 binding-start / binding-end 区块');
  return new Function(`${match[1]}\nreturn binding;`)();
}

const binding = loadBinding();

const session = (overrides = {}) => ({ blank: false, updatedAt: 0, ...overrides });

test('路径比较忽略分隔符、尾部斜杠和 Windows 盘符大小写', () => {
  assert.ok(binding.samePath('E:\\Work\\Proj\\', 'e:/work/proj'));
  assert.ok(binding.samePath('/home/a/proj/', '/home/a/proj'));
  // POSIX 路径大小写敏感
  assert.ok(!binding.samePath('/home/a/Proj', '/home/a/proj'));
  assert.ok(!binding.samePath('', ''));
  assert.ok(!binding.samePath(undefined, 'e:/x'));
});

test('按工程目录找工作区', () => {
  const workspaces = [
    { workspaceId: 'w1', path: 'D:\\a', sessionIds: [] },
    { workspaceId: 'w2', path: 'E:\\BT\\proj', sessionIds: [] },
  ];
  assert.equal(binding.findWorkspace(workspaces, 'e:/bt/proj')?.workspaceId, 'w2');
  assert.equal(binding.findWorkspace(workspaces, 'e:/bt/other'), undefined);
  assert.equal(binding.findWorkspace(undefined, 'e:/bt/proj'), undefined);
});

test('专属会话：置顶的优先，多个置顶取最近置顶的', () => {
  const workspace = { workspaceId: 'w', path: 'e:/p', sessionIds: ['s1', 's2', 's3'] };
  const sessions = { s1: session({ updatedAt: 30 }), s2: session({ updatedAt: 10 }), s3: session({ updatedAt: 20 }) };
  const picked = binding.pickDedicatedSession({ workspace, sessions, pinnedSessionIds: ['s3', 's2'] });
  assert.deepEqual(picked, { sessionId: 's3', reason: 'pinned' });
});

test('专属会话：别的工作区的置顶会话不算', () => {
  const workspace = { workspaceId: 'w', path: 'e:/p', sessionIds: ['s1'] };
  const sessions = { s1: session({ updatedAt: 5 }), other: session() };
  const picked = binding.pickDedicatedSession({ workspace, sessions, pinnedSessionIds: ['other'] });
  assert.deepEqual(picked, { sessionId: 's1', reason: 'recent' });
});

test('专属会话：没有置顶时取最近更新、已开始的会话，空白会话不算', () => {
  const workspace = { workspaceId: 'w', path: 'e:/p', sessionIds: ['old', 'blank', 'new'] };
  const sessions = {
    old: session({ updatedAt: 1 }),
    blank: session({ blank: true, updatedAt: 99 }),
    new: session({ updatedAt: 5 }),
  };
  assert.deepEqual(binding.pickDedicatedSession({ workspace, sessions }), { sessionId: 'new', reason: 'recent' });
});

test('专属会话：归档的、子代理的、列表里没有的都跳过', () => {
  const workspace = { workspaceId: 'w', path: 'e:/p', sessionIds: ['archived', 'child', 'gone'] };
  const sessions = { archived: session(), child: session({ origin: 'subagent' }) };
  const picked = binding.pickDedicatedSession({
    workspace,
    sessions,
    pinnedSessionIds: ['archived'],
    archivedSessionIds: ['archived'],
  });
  assert.equal(picked, undefined);
});

test('专属会话：只有空白会话或没有工作区时需要新建', () => {
  const workspace = { workspaceId: 'w', path: 'e:/p', sessionIds: ['b'] };
  assert.equal(binding.pickDedicatedSession({ workspace, sessions: { b: session({ blank: true }) } }), undefined);
  assert.equal(binding.pickDedicatedSession({ workspace: undefined, sessions: {} }), undefined);
});

test('会话所在工程：工作区归属优先，其次会话自己的 cwd', () => {
  const state = {
    workspaces: [{ workspaceId: 'w', path: 'E:\\proj', sessionIds: ['s1'] }],
    sessions: { s1: session({ cwd: 'E:\\proj\\sub' }), s2: session({ cwd: 'D:\\loose' }) },
  };
  assert.equal(binding.projectOfSession('s1', state), 'E:\\proj');
  assert.equal(binding.projectOfSession('s2', state), 'D:\\loose');
  assert.equal(binding.projectOfSession('missing', state), undefined);
  assert.equal(binding.projectOfSession(undefined, state), undefined);
});

function memoryStorage() {
  const data = new Map();
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    data,
  };
}

test('每个会话的设计器位置分开存，读写往返一致', () => {
  const storage = memoryStorage();
  binding.writeLocation(storage, 's1', { ws: 'E:\\proj\\A', file: 'ui/main.hml' });
  binding.writeLocation(storage, 's2', { ws: null });
  assert.deepEqual(binding.readLocation(storage, 's1'), { ws: 'E:\\proj\\A', file: 'ui/main.hml' });
  // 回到启动页也是一种位置（不是「没用过」）
  assert.deepEqual(binding.readLocation(storage, 's2'), { ws: null });
  assert.equal(binding.readLocation(storage, 'never'), undefined);
  assert.equal(binding.readLocation(undefined, 's1'), undefined);
});

test('读位置时丢掉损坏的数据和没有工程的文件', () => {
  const storage = memoryStorage();
  storage.setItem('dsh-honeygui-designer.location.bad', '{not json');
  storage.setItem('dsh-honeygui-designer.location.num', '42');
  storage.setItem('dsh-honeygui-designer.location.orphan', JSON.stringify({ ws: '', file: 'ui/a.hml' }));
  assert.equal(binding.readLocation(storage, 'bad'), undefined);
  assert.equal(binding.readLocation(storage, 'num'), undefined);
  assert.deepEqual(binding.readLocation(storage, 'orphan'), { ws: null });
});

test('存储写不进去时不抛错', () => {
  const broken = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } };
  assert.doesNotThrow(() => binding.writeLocation(broken, 's1', { ws: 'E:\\a' }));
});

test('设计器通知：换工程清掉旧文件，切文件只在同一工程内生效', () => {
  const start = { ws: 'E:\\proj\\A', file: 'ui/main.hml' };
  // 打开了另一个工程
  assert.deepEqual(binding.applyDesignerMessage(start, { type: 'honeygui:project', ws: 'E:\\proj\\B' }), { ws: 'E:\\proj\\B' });
  // 同一工程再报一次（路径写法不同）：保持原样，不丢文件
  assert.equal(binding.applyDesignerMessage(start, { type: 'honeygui:project', ws: 'e:/proj/a' }), start);
  // 回到启动页
  assert.deepEqual(binding.applyDesignerMessage(start, { type: 'honeygui:project', ws: null }), { ws: null });
  // 同一工程内切文件
  assert.deepEqual(binding.applyDesignerMessage(start, { type: 'honeygui:file', ws: 'E:\\proj\\A', file: 'ui/settings.hml' }), {
    ws: 'E:\\proj\\A',
    file: 'ui/settings.hml',
  });
  // 旧工程迟到的文件消息不覆盖新工程
  const moved = { ws: 'E:\\proj\\B' };
  assert.equal(binding.applyDesignerMessage(moved, { type: 'honeygui:file', ws: 'E:\\proj\\A', file: 'ui/main.hml' }), moved);
  // 没有工程时收到文件消息：忽略
  assert.equal(binding.applyDesignerMessage(undefined, { type: 'honeygui:file', ws: 'E:\\a', file: 'ui/x.hml' }), undefined);
  // 不认识的消息
  assert.equal(binding.applyDesignerMessage(start, { type: 'other' }), start);
  assert.equal(binding.applyDesignerMessage(start, null), start);
});

test('按记住的位置拼设计器地址', () => {
  const base = 'http://127.0.0.1:39300/?embed=1&ws=E%3A%5Cdefault';
  const url = new URL(binding.designerUrlFor(base, { ws: 'E:\\proj\\A', file: 'ui/main.hml' }));
  assert.equal(url.searchParams.get('ws'), 'E:\\proj\\A');
  assert.equal(url.searchParams.get('file'), 'ui/main.hml');
  assert.equal(url.searchParams.get('embed'), '1');
  // 只有工程：不带 file
  assert.equal(new URL(binding.designerUrlFor(base, { ws: 'E:\\proj\\A' })).searchParams.get('file'), null);
  // 上次停在启动页：去掉 Host 兜底的工程
  const launcher = new URL(binding.designerUrlFor(base, { ws: null }));
  assert.equal(launcher.searchParams.get('ws'), null);
  // 没有记录：用 Host 给的地址
  assert.equal(new URL(binding.designerUrlFor(base, undefined)).searchParams.get('ws'), 'E:\\default');
  // 地址不合法时原样返回
  assert.equal(binding.designerUrlFor('not a url', { ws: 'E:\\a' }), 'not a url');
});

test('方案栏和仿真 iframe 继承 Host 下发的 hg_auth：有令牌才带，换了页面也带同一令牌', () => {
  const base = 'http://127.0.0.1:39300/?embed=1&ws=E%3A%5Cdefault&hg_auth=secret-token';
  for (const pathname of ['/variants-panel', '/sim-panel']) {
    const url = new URL(binding.designerPanelUrl(pathname, base, 'E:\\proj\\A'));
    assert.equal(url.pathname, pathname);
    assert.equal(url.searchParams.get('ws'), 'E:\\proj\\A');
    assert.equal(url.searchParams.get('hg_auth'), 'secret-token');
  }
  // 设计器 URL 也要保留 Host 给的令牌
  const designer = new URL(binding.designerUrlFor(base, { ws: 'E:\\proj\\A' }));
  assert.equal(designer.searchParams.get('hg_auth'), 'secret-token');
  // 不含令牌的旧地址不会被凭空加参数
  assert.equal(new URL(binding.designerPanelUrl('/variants-panel', 'http://127.0.0.1:39300/', 'E:\\a')).searchParams.get('hg_auth'), null);
});

test('预填文字带工程名和完整路径', () => {
  const prompt = binding.dedicatedPrompt('E:\\work\\Dashboard\\');
  // 工程名保留原始大小写，不被路径比较用的小写化影响
  assert.match(prompt, /「Dashboard」/);
  assert.match(prompt, /E:\\work\\Dashboard/);
  assert.match(binding.dedicatedPrompt('/home/a/Watch'), /「Watch」/);
});

test('Host 解析工程目录：显式工程 → 会话所属工作区 → 配置 → 任一工程工作区', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-binding-'));
  try {
    const makeProject = name => {
      const dir = path.join(root, name);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'project.json'), '{}');
      return dir;
    };
    const first = makeProject('first');
    const second = makeProject('second');
    const plain = path.join(root, 'plain');
    fs.mkdirSync(plain);
    const workspaces = [
      { path: plain, sessionIds: ['in-plain'] },
      { path: first, sessionIds: [] },
      { path: second, sessionIds: ['in-second'] },
    ];

    assert.deepEqual(resolveWorkspace({ project: second, workspaces }), { path: second, source: 'session' });
    // 显式指定的目录不是工程时不采用
    assert.deepEqual(resolveWorkspace({ project: plain, workspaces }), { path: first, source: 'workspace' });
    assert.deepEqual(resolveWorkspace({ sessionId: 'in-second', workspaces }), { path: second, source: 'session' });
    // 会话所在工作区不是工程时，退回配置
    assert.deepEqual(resolveWorkspace({ sessionId: 'in-plain', configured: second, workspaces }), { path: second, source: 'config' });
    assert.deepEqual(resolveWorkspace({ sessionId: 'unknown', workspaces }), { path: first, source: 'workspace' });
    assert.equal(resolveWorkspace({ workspaces: [{ path: plain, sessionIds: [] }] }), undefined);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('模型工具的 project 只允许 DSH 工作区、配置 workspace 或设计器打开过的工程', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-binding-'));
  try {
    const makeProject = name => {
      const dir = path.join(root, name);
      fs.mkdirSync(path.join(dir, 'ui'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'project.json'), '{}');
      return dir;
    };
    const configured = makeProject('configured');
    const workspace = path.join(root, 'workspace');
    const nested = makeProject(path.join('workspace', 'nested'));
    const opened = makeProject('opened');
    const outside = makeProject('outside');
    const allowed = { configured, workspaces: [{ path: workspace }], opened: [opened] };

    assert.equal(isWithinAuthorizedWorkspace(configured, allowed), true);
    assert.equal(isWithinAuthorizedWorkspace(nested, allowed), true, '工作区内的子工程也属于已授权根');
    assert.equal(isWithinAuthorizedWorkspace(opened, allowed), true, '用户在已认证设计器中打开过的工程');
    assert.equal(isWithinAuthorizedWorkspace(outside, allowed), false, '模型自己编的工程路径');
    assert.equal(isWithinAuthorizedWorkspace(path.join(opened, 'missing'), allowed), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
