/**
 * 方案栏「让 AI 出几版」：按工程认场景、拼出给 AI 的要求。
 * 在 jsdom 里跑 server/variants-panel.html 自己的脚本，接真的设计服务。
 * jsdom 是 HoneyDesigner 主仓的开发依赖；本仓库没装它时跳过（CI 只跑本仓库）。
 *
 *   node --test tests
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startDesignerServer } from '../server/server.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PANEL = fs.readFileSync(path.join(HERE, '..', 'server', 'variants-panel.html'), 'utf8');

function loadJsdom() {
  const candidates = [path.join(HERE, '..'), process.env.HONEYGUI_REPO, path.join(HERE, '..', '..', 'HoneyDesigner')].filter(Boolean);
  for (const base of candidates) {
    try {
      return createRequire(path.join(base, 'package.json'))('jsdom');
    } catch {
      // 换下一个位置
    }
  }
  return undefined;
}
const jsdom = loadJsdom();

let tmp;
let server;
let base;

function project(dir, config, hml) {
  const root = path.join(tmp, dir);
  fs.mkdirSync(path.join(root, 'ui'), { recursive: true });
  fs.writeFileSync(path.join(root, 'project.json'), JSON.stringify({ mainHmlFile: 'ui/main.hml', ...config }));
  fs.writeFileSync(path.join(root, 'ui', 'main.hml'), `<hml><view>${hml}</view></hml>`);
  return root;
}

async function panelFor(ws) {
  const dom = new jsdom.JSDOM(PANEL, { url: `${base}/variants-panel?ws=${encodeURIComponent(ws)}`, runScripts: 'outside-only' });
  const w = dom.window;
  w.fetch = (url, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set('authorization', `Bearer ${server.authToken}`);
    return fetch(new URL(url, base), { ...init, headers });
  };
  // Node 的 fetch 只认本 realm 的 AbortSignal；面板脚本用 window 里的会直接被拒
  w.AbortController = AbortController;
  w.setInterval = () => 0;
  const script = PANEL.match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace(/\}\)\(\);\s*$/, 'window.__panel = { loadProjectInfo, buildPrompt, load, roundVariants, writeRound }; })();');
  w.eval(script);
  const info = await w.__panel.loadProjectInfo();
  return { info, w, panel: w.__panel, prompt: avoid => w.__panel.buildPrompt(avoid) };
}

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-panel-'));
  server = await startDesignerServer({ port: 0 });
  base = `http://127.0.0.1:${server.port}`;
});

after(async () => {
  await server?.close?.();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('按工程名与界面内容认出场景', { skip: !jsdom && '没有 jsdom' }, async () => {
  const cases = [
    ['smart_watch', { name: 'SmartWatch', resolution: '410X502' }, '<hg_view id="WatchMain"><hg_label id="heart_rate" text="72"/></hg_view>', 'watch'],
    ['dashboard_demo', { name: 'Dashboard', resolution: '800X480' }, '<hg_view id="DashboardMainView"><hg_label id="speed" text="100 km/h"/></hg_view>', 'dashboard'],
    ['earbuds_case', { name: 'TwsCase', resolution: '240X240' }, '<hg_view id="CaseView"><hg_label id="anc_mode" text="降噪"/></hg_view>', 'earbuds'],
    ['chat_bot', { name: 'ChatBotTemplate', resolution: '480X320' }, '<hg_view id="ChatBotChatView"/>', 'chatbot'],
    ['ebadge', { name: 'ebadge', resolution: '360X360' }, '<hg_view id="BadgeView"><hg_label text="工牌"/></hg_view>', 'ebadge'],
  ];
  for (const [dir, config, hml, expected] of cases) {
    const { info } = await panelFor(project(dir, config, hml));
    assert.equal(info.scene?.id, expected, dir);
  }
});

test('不会被常见词误判：fromBottom 不是 bot，手表里的电量不是耳机', { skip: !jsdom && '没有 jsdom' }, async () => {
  const motion = await panelFor(project('motion_lab', { name: 'motion_demo' },
    '<hg_view id="index"><hg_button id="fromBottom" text="fromBottom"/><hg_label id="balance" text="底部弹入"/></hg_view>'));
  assert.equal(motion.info.scene, null, '动效演示页不应被认成聊天机器人');

  const watch = await panelFor(project('watchui-demo', { name: 'Demo360', resolution: '360X360' },
    '<hg_view id="Main"><hg_label id="battery" text="电量 80%"/><hg_label id="battery_icon"/></hg_view>'));
  assert.equal(watch.info.scene?.id, 'watch', '目录名里的 watch 比界面里的 battery 更可信');
});

test('拼出的要求：带数量、屏幕参数与场景提示；用户写了方向就以用户为准；不出现工具名', { skip: !jsdom && '没有 jsdom' }, async () => {
  const panel = await panelFor(project('dash', { name: 'Dashboard', resolution: '800X480', pixelMode: 'ARGB8888' },
    '<hg_view id="DashboardMainView"/>'));
  panel.w.document.getElementById('ask-count').value = '4';
  const auto = panel.prompt();
  assert.match(auto, /改出 4 个/);
  assert.match(auto, /车载\/仪表盘/);
  assert.match(auto, /800×480/);
  assert.match(auto, /ARGB8888/);
  assert.match(auto, /存成一个方案，叫「原版」/);
  assert.doesNotMatch(auto, /honeygui_/);

  panel.w.document.getElementById('ask-direction').value = '夜间驾驶护眼';
  const custom = panel.prompt();
  assert.match(custom, /方向：夜间驾驶护眼/);
  assert.doesNotMatch(custom, /请按这个场景自己定/);

  const unknown = await panelFor(project('rotary', { name: 'Rotary', resolution: '480X480' }, '<hg_view id="RotaryMain"/>'));
  assert.equal(unknown.info.scene, null);
  assert.match(unknown.prompt(), /先看当前页面是做什么用的/);
});

test('重新生成一组：只认这一轮 AI 存的方案，要求里回到原版并避开上一组', { skip: !jsdom && '没有 jsdom' }, async () => {
  const { saveVariant } = await import('../server/variants.mjs');
  const dir = project('regen', { name: 'Demo', resolution: '480X320' }, '<hg_view id="Main"/>');
  // 上一轮之前就有的方案：不算这一轮
  saveVariant(dir, { name: '旧方案', source: 'ai' });
  const panel = await panelFor(dir);
  const roundStart = Date.now();
  panel.panel.writeRound({ startedAt: roundStart });
  await new Promise(r => setTimeout(r, 5));
  saveVariant(dir, { name: '原版', source: 'ai' });
  saveVariant(dir, { name: '深色科技风', note: '背景改深蓝', source: 'ai' });
  saveVariant(dir, { name: '浅色简约风', source: 'ai' });
  saveVariant(dir, { name: '我手动存的', source: 'manual' });
  await panel.panel.load();
  const round = panel.panel.roundVariants().map(v => v.name).sort();
  assert.deepEqual(round, ['浅色简约风', '深色科技风'], '只含这一轮 AI 存的，不含原版、手动方案和更早的方案');

  const prompt = panel.prompt(panel.panel.roundVariants());
  assert.match(prompt, /重新出一组/);
  assert.match(prompt, /先回到方案「原版」/);
  assert.doesNotMatch(prompt, /先把当前设计存成一个方案，叫「原版」/, '已有基线就不再存一次');
  assert.match(prompt, /「深色科技风」（背景改深蓝）/);
  assert.match(prompt, /不要和它们相似/);

  // 第一次（没有上一组）：照旧先存基线
  assert.match(panel.prompt([]), /先把当前设计存成一个方案，叫「原版」/);
});
