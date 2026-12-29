/**
 * 问题诊断规则的单测：缺工具 / LVGL 工程 / 串口插件推荐 / 缺工程。
 *
 *   node --test tests
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { diagnose, renderGuidance, RECOMMENDED_PLUGINS } from '../server/diagnose.mjs';

const serialPackage = RECOMMENDED_PLUGINS.find(item => item.id === 'serial').package;

test('没有事实时不报问题', () => {
  const result = diagnose({});
  assert.equal(result.ok, true);
  assert.deepEqual(result.issues, []);
  assert.equal(result.guidance, '没有发现环境或工程配置上的问题。');
});

test('缺 scons / gcc 时报错误并给出本机环境配置步骤', () => {
  const result = diagnose({ missingTools: ['scons', 'gcc'], platform: 'win32', project: {} });
  assert.equal(result.ok, false);
  const issue = result.issues.find(item => item.id === 'env.missing-build-tools');
  assert.ok(issue, '应报缺编译工具');
  assert.equal(issue.severity, 'error');
  assert.equal(issue.fix.kind, 'env');
  assert.ok(issue.fix.steps.some(step => step.includes('pip install scons')));
  assert.ok(issue.fix.steps.some(step => step.includes('MinGW-w64 8.1.0')));
  assert.ok(result.guidance.includes('scons'));
});

test('非 Windows 平台给通用编译器安装步骤', () => {
  const result = diagnose({ missingTools: ['gcc'], platform: 'linux' });
  const issue = result.issues.find(item => item.id === 'env.missing-build-tools');
  assert.ok(issue.fix.steps.some(step => step.includes('build-essential')));
  assert.ok(!issue.fix.steps.some(step => step.includes('MinGW')));
});

test('LVGL 工程预测编译与仿真不可用', () => {
  const result = diagnose({ project: { targetEngine: 'lvgl' } });
  assert.equal(result.ok, true);
  const issue = result.issues.find(item => item.id === 'project.lvgl-engine');
  assert.ok(issue);
  assert.equal(issue.severity, 'warning');
  assert.equal(issue.fix.kind, 'project');
});

test('没有工程目录时报缺工程并提示如何指定', () => {
  const result = diagnose({ projectMissing: true, projectMessage: 'D:/proj/demo 下没有 project.json' });
  assert.equal(result.ok, false);
  const issue = result.issues.find(item => item.id === 'project.missing');
  assert.ok(issue);
  assert.ok(issue.detail.includes('project.json'));
  assert.equal(issue.fix.kind, 'project');
});

test('需要串口/烧录时推荐已存在的 DSH 串口插件（未安装）', () => {
  const result = diagnose({ project: {}, needs: ['flash'], installedPlugins: {} });
  const issue = result.issues.find(item => item.id === 'plugin.serial');
  assert.ok(issue);
  assert.equal(issue.fix.kind, 'plugin');
  assert.equal(issue.fix.package, serialPackage);
  assert.equal(issue.fix.installed, false);
  assert.ok(issue.fix.steps.some(step => step.includes('Plugins')));
  assert.ok(issue.fix.steps.some(step => step.includes('plugin_manager')));
});

test('project.json 里配置了串口时也会提示', () => {
  const result = diagnose({ project: { uart: { port: 'COM3', chipType: 'RTL87X3E' } } });
  const issue = result.issues.find(item => item.id === 'plugin.serial');
  assert.ok(issue);
  assert.ok(issue.detail.includes('COM3'));
  assert.ok(issue.detail.includes('RTL87X3E'));
});

test('推荐插件已安装时不再引导安装，已启用 / 未启用给不同提示', () => {
  const enabled = diagnose({ needs: ['serial'], installedPlugins: { [serialPackage]: { installed: true, enabled: true } } });
  const on = enabled.issues.find(item => item.id === 'plugin.serial');
  assert.equal(on.fix.installed, true);
  assert.ok(on.fix.steps.some(step => step.includes('已安装并启用')));
  assert.ok(!on.fix.steps.some(step => step.includes('Discover')));

  const disabled = diagnose({ needs: ['serial'], installedPlugins: { [serialPackage]: { installed: true, enabled: false } } });
  const off = disabled.issues.find(item => item.id === 'plugin.serial');
  assert.equal(off.fix.installed, true);
  assert.ok(off.fix.steps.some(step => step.includes('未启用')));
});

test('renderGuidance 列出每个问题的标题与步骤', () => {
  const text = renderGuidance([
    { severity: 'error', title: '缺少工具', detail: '细节', fix: { steps: ['第一步'] } },
  ]);
  assert.ok(text.includes('[error] 缺少工具'));
  assert.ok(text.includes('细节'));
  assert.ok(text.includes('- 第一步'));
});
