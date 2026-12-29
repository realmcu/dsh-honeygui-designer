/**
 * GitHub issue 草稿生成的单测：仓库映射、预填内容、脱敏、超长截断。
 *
 *   node --test tests
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildIssue, ISSUE_TARGETS, ISSUE_URL_LIMIT, redactSecrets } from '../server/issue.mjs';

test('三类问题分别映射到设计器 / 固件 / 插件仓库', () => {
  assert.equal(ISSUE_TARGETS.designer.repo, 'realmcu/HoneyDesigner');
  assert.equal(ISSUE_TARGETS.firmware.repo, 'realmcu/HoneyGUI');
  assert.equal(ISSUE_TARGETS.plugin.repo, 'realmcu/dsh-honeygui-designer');

  for (const category of ['designer', 'firmware', 'plugin']) {
    const draft = buildIssue({ category, title: '测试问题', description: '现象描述' });
    assert.equal(draft.ok, true);
    assert.equal(draft.category, category);
    assert.equal(draft.repo, ISSUE_TARGETS[category].repo);
    const parsed = new URL(draft.url);
    assert.equal(parsed.origin + parsed.pathname, `https://github.com/${draft.repo}/issues/new`);
    assert.equal(parsed.searchParams.get('title'), draft.title);
    assert.equal(parsed.searchParams.get('body'), draft.body);
  }
});

test('issue 正文包含现象、复现步骤、环境信息与日志', () => {
  const draft = buildIssue({
    category: 'designer',
    title: '点击预览后画布空白',
    description: '控件树正常，但点击预览只显示白色画布。',
    steps: ['打开示例工程', '点击预览按钮'],
    error: 'TypeError: Cannot read properties of undefined (reading "root")',
    environment: {
      pluginVersion: '0.1.1',
      dshVersion: '0.4.0-rc.1',
      designer: 'HoneyDesigner@8ae9d181fcb8',
      os: 'win32 x64',
      node: 'v22.14.0',
      project: {
        name: 'demo',
        targetEngine: 'honeygui',
        resolution: '480x272',
        pixelMode: 'rgb565',
        uart: { port: 'COM3', chipType: 'RTL87X3E', baudRate: 115200 },
      },
    },
  });

  assert.equal(draft.ok, true);
  assert.equal(draft.truncated, false);
  assert.match(draft.body, /### 问题描述/);
  assert.match(draft.body, /控件树正常/);
  assert.match(draft.body, /### 复现步骤\n\n1\. 打开示例工程\n2\. 点击预览按钮/);
  assert.match(draft.body, /### 环境信息/);
  assert.match(draft.body, /HoneyGUI 设计器插件：0\.1\.1/);
  assert.match(draft.body, /DeepSeek Harness：0\.4\.0-rc\.1/);
  assert.match(draft.body, /工程：demo；targetEngine=honeygui；resolution=480x272；pixelMode=rgb565；UART COM3 \(RTL87X3E\) 115200bps/);
  assert.match(draft.body, /```text\nTypeError: Cannot read properties of undefined/);
  assert.match(draft.body, /由 honeygui_report_issue 生成/);
});

test('缺少必填字段或类别错误时给出明确错误', () => {
  assert.throws(() => buildIssue({ category: 'unknown', title: 't', description: 'd' }), /未知的问题类别/);
  assert.throws(() => buildIssue({ category: 'designer', title: ' ', description: 'd' }), /缺少 issue 标题/);
  assert.throws(() => buildIssue({ category: 'designer', title: 't', description: '   ' }), /缺少问题描述/);
});

test('标题压成单行；日志含代码块时动态加长围栏；常见令牌会被隐藏', () => {
  const draft = buildIssue({
    category: 'plugin',
    title: '插件\r\n加载\t失败',
    description: '调用接口返回 401。',
    error: 'const token = "supersecret-value";\nghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ123456\n```js\nconst a = 1;\n```',
  });
  assert.equal(draft.title, '插件 加载 失败');
  assert.ok(!draft.body.includes('supersecret-value'));
  assert.ok(!draft.body.includes('ABCDEFGHIJKLMNOPQRSTUVWXYZ123456'));
  assert.ok(draft.body.includes('[已隐藏]'));
  assert.ok(draft.body.includes('[已隐藏令牌]'));
  assert.ok(draft.body.includes('````text'));
  assert.equal(redactSecrets('Bearer abcdefghijklmnop'), 'Bearer [已隐藏]');
});

test('超长内容仍生成可解析且不超过上限的链接，优先保留环境信息', () => {
  const draft = buildIssue({
    category: 'firmware',
    title: '固件运行异常'.repeat(30),
    description: '这是很长的问题描述，用来触发长度限制。'.repeat(300),
    steps: Array.from({ length: 80 }, (_, index) => `第 ${index + 1} 步：复现步骤很长`.repeat(20)),
    error: '日志行内容很多\n'.repeat(3000),
    environment: { pluginVersion: '0.1.1', dshVersion: '0.4.0-rc.1', os: 'win32 x64' },
  });
  assert.equal(draft.truncated, true);
  assert.ok(draft.url.length <= ISSUE_URL_LIMIT, `url ${draft.url.length} > ${ISSUE_URL_LIMIT}`);
  const parsed = new URL(draft.url);
  assert.equal(parsed.searchParams.get('title'), draft.title);
  assert.equal(parsed.searchParams.get('body'), draft.body);
  assert.ok(draft.body.includes('DeepSeek Harness：0.4.0-rc.1'));
  assert.ok(draft.body.includes('草稿已自动截断'));
  assert.ok(draft.title.endsWith('…'));
});

test('没有复现步骤、日志或环境时保持简洁，不生成空段落', () => {
  const draft = buildIssue({ category: 'designer', title: '界面错位', description: '控件位置偏移。' });
  assert.match(draft.body, /### 环境信息\n\n未提供/);
  assert.ok(!draft.body.includes('### 复现步骤'));
  assert.ok(!draft.body.includes('### 报错/日志'));
});
