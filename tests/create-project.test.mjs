/**
 * 面板「新建工程」的宿主端：只建新文件夹、不覆盖、文件不越界。
 *
 *   node --test dsh-plugin/tests
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { createProject } from '../server/server.mjs';

const file = (relative, text = '') => ({ path: relative, base64: Buffer.from(text).toString('base64') });
const skeleton = () => [
  file('project.json', '{"name":"Demo"}'),
  file('ui/DemoMain.hml', '<hml/>'),
  file('assets/conversion.json', '{}'),
  file('README.md', '# Demo'),
  file('src/.gitkeep'),
];

function withTemp(run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-create-'));
  try {
    run(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('在父目录下新建工程文件夹并写入骨架', () => {
  withTemp(root => {
    const result = createProject({ parent: root, name: 'Demo', files: skeleton() });
    assert.equal(result.ok, true);
    const target = path.join(fs.realpathSync(root), 'Demo');
    assert.equal(result.path, target);
    assert.equal(fs.readFileSync(path.join(target, 'project.json'), 'utf8'), '{"name":"Demo"}');
    assert.equal(fs.readFileSync(path.join(target, 'ui', 'DemoMain.hml'), 'utf8'), '<hml/>');
    assert.ok(fs.existsSync(path.join(target, 'README.md')));
    assert.ok(fs.existsSync(path.join(target, 'src', '.gitkeep')));
    assert.deepEqual(result.written.sort(), ['README.md', 'assets/conversion.json', 'project.json', 'src/.gitkeep', 'ui/DemoMain.hml']);
  });
});

test('同名文件夹已存在时拒绝，且不动原有内容', () => {
  withTemp(root => {
    const existing = path.join(root, 'Demo');
    fs.mkdirSync(existing);
    fs.writeFileSync(path.join(existing, 'keep.txt'), 'mine');
    const result = createProject({ parent: root, name: 'Demo', files: skeleton() });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'ALREADY_EXISTS');
    assert.equal(fs.readFileSync(path.join(existing, 'keep.txt'), 'utf8'), 'mine');
    assert.ok(!fs.existsSync(path.join(existing, 'project.json')));
  });
});

test('拒绝不合法的工程名（也是文件夹名，不能带路径）', () => {
  withTemp(root => {
    for (const name of ['../escape', 'a/b', '1abc', '', 'with space', 'C:']) {
      const result = createProject({ parent: root, name, files: skeleton() });
      assert.equal(result.code, 'BAD_NAME', `name ${JSON.stringify(name)}`);
    }
    assert.deepEqual(fs.readdirSync(root), []);
  });
});

test('文件越界或不在骨架白名单时整体拒绝，什么都不建', () => {
  withTemp(root => {
    const cases = [
      [file('../outside.txt', 'x')],
      [file('ui/../../outside.hml', 'x')],
      [file('.vscode/settings.json', '{}')],
      [file('build/out.bin', 'x')],
    ];
    for (const extra of cases) {
      const result = createProject({ parent: root, name: 'Demo', files: [...skeleton(), ...extra] });
      assert.equal(result.ok, false, extra[0].path);
      assert.ok(['WRITE_OUTSIDE_PROJECT', 'BAD_PATH'].includes(result.code), `${extra[0].path}: ${result.code}`);
    }
    assert.deepEqual(fs.readdirSync(root), [], '拒绝时不应留下文件夹');
    assert.ok(!fs.existsSync(path.join(path.dirname(root), 'outside.txt')));
  });
});

test('缺 project.json、父目录不存在或不是绝对路径时拒绝', () => {
  withTemp(root => {
    assert.equal(createProject({ parent: root, name: 'Demo', files: [file('ui/a.hml')] }).code, 'NO_PROJECT_JSON');
    assert.equal(createProject({ parent: path.join(root, 'missing'), name: 'Demo', files: skeleton() }).code, 'NOT_FOUND');
    assert.equal(createProject({ parent: 'relative/dir', name: 'Demo', files: skeleton() }).code, 'BAD_PARENT');
    assert.equal(createProject({ parent: root, name: 'Demo', files: [] }).code, 'NO_FILES');
    assert.equal(createProject({}).code, 'BAD_PARENT');
    assert.deepEqual(fs.readdirSync(root), []);
  });
});
