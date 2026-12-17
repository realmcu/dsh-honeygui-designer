/**
 * 完整仿真编译前补脚手架：build/ 只有转换好的资源、没有 port/ 时，引擎会把整个 build/
 * 删掉重建，romfs 跟着丢，程序启动报「ROMFS NOT MATCH」。插件先补齐脚手架，且不覆盖资源。
 *
 *   node --test tests
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { ensureSimScaffold } from '../index.js';

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-scaffold-'));
  // 假的 lib/sim/win32_sim 脚手架
  const lib = path.join(root, 'lib', 'sim');
  fs.mkdirSync(path.join(lib, 'win32_sim', 'port', 'realgui_port'), { recursive: true });
  fs.writeFileSync(path.join(lib, 'win32_sim', 'SConstruct'), 'scaffold');
  fs.writeFileSync(path.join(lib, 'win32_sim', 'port', 'realgui_port', 'sdl_driver.c'), 'driver');
  // 资源转换过、脚手架还没有的 build/
  const project = path.join(root, 'proj');
  fs.mkdirSync(path.join(project, 'build', 'assets'), { recursive: true });
  fs.writeFileSync(path.join(project, 'build', 'app_romfs_0x704D1400.bin'), 'romfs');
  fs.writeFileSync(path.join(project, 'build', 'ui_resource.h'), 'resources');
  fs.writeFileSync(path.join(project, 'build', 'assets', 'icon.bin'), 'icon');
  return { root, lib, project };
}

test('build/ 只有资源时补上脚手架，转换好的资源原样保留', () => {
  const { root, lib, project } = setup();
  try {
    assert.equal(ensureSimScaffold(project, lib), true);
    const build = path.join(project, 'build');
    assert.ok(fs.existsSync(path.join(build, 'port', 'realgui_port', 'sdl_driver.c')), '脚手架已补上');
    assert.equal(fs.readFileSync(path.join(build, 'SConstruct'), 'utf8'), 'scaffold');
    assert.equal(fs.readFileSync(path.join(build, 'app_romfs_0x704D1400.bin'), 'utf8'), 'romfs', 'romfs 还在');
    assert.equal(fs.readFileSync(path.join(build, 'ui_resource.h'), 'utf8'), 'resources');
    assert.equal(fs.readFileSync(path.join(build, 'assets', 'icon.bin'), 'utf8'), 'icon');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('已有脚手架时什么都不做；已有文件不被覆盖', () => {
  const { root, lib, project } = setup();
  try {
    fs.mkdirSync(path.join(project, 'build', 'port'), { recursive: true });
    fs.writeFileSync(path.join(project, 'build', 'SConstruct'), 'customized');
    assert.equal(ensureSimScaffold(project, lib), false);
    assert.equal(fs.readFileSync(path.join(project, 'build', 'SConstruct'), 'utf8'), 'customized');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('没有 build/ 时也能补；缺脚手架源目录时不报错', () => {
  const { root, lib } = setup();
  try {
    const fresh = path.join(root, 'fresh');
    fs.mkdirSync(fresh);
    assert.equal(ensureSimScaffold(fresh, lib), true);
    assert.ok(fs.existsSync(path.join(fresh, 'build', 'port')));
    assert.equal(ensureSimScaffold(fresh, path.join(root, 'missing-lib')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
