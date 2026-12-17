/**
 * 发布前一致性校验（scripts/check-sync.mjs）：web/ 摘要与主仓构建的比对。
 * 用临时目录里的假产物验证，不依赖真实 HoneyDesigner 仓库。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import { checkWebSync } from '../scripts/check-sync.mjs';
import { webDigest, writeWebProvenance } from '../scripts/web-provenance.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'honeygui-check-sync-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function makeProject(name, files) {
    const root = path.join(tmp, name);
    const web = path.join(root, 'web');
    fs.mkdirSync(path.join(web, 'assets'), { recursive: true });
    for (const [relative, content] of Object.entries(files)) {
        const target = path.join(web, relative);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content);
    }
    return root;
}

function makeMain(name, files) {
    const repo = path.join(tmp, name);
    fs.mkdirSync(path.join(repo, 'dist', 'web'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package.json'), '{"name":"fake-designer"}\n');
    for (const [relative, content] of Object.entries(files)) {
        const target = path.join(repo, 'dist', 'web', relative);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content);
    }
    return repo;
}

const BASE = { 'index.html': '<main.js>', 'main.js': 'console.log(1);', 'sw.js': '// sw' };

test('摘要忽略 sourcemap 与浏览器内编译工具链', () => {
    const root = makeProject('digest', { ...BASE, 'main.js.map': '{}', 'sim/clang/clang': 'big' });
    const a = webDigest(path.join(root, 'web'));
    const clean = makeProject('digest-clean', BASE);
    const b = webDigest(path.join(clean, 'web'));
    assert.equal(a.digest, b.digest);
    assert.equal(a.files, 3);
});

test('摘要忽略 CRLF / LF 换行差异（Windows 工作区与 GitHub Actions 检出）', () => {
    const lf = makeProject('eol-lf', { 'index.html': '<a>\n<b>\n', 'main.js': 'x\ny\n' });
    const crlf = makeProject('eol-crlf', { 'index.html': '<a>\r\n<b>\r\n', 'main.js': 'x\r\ny\r\n' });
    assert.equal(webDigest(path.join(lf, 'web')).digest, webDigest(path.join(crlf, 'web')).digest);
});

test('没有主仓时：摘要一致通过，篡改 web 会失败', () => {
    const root = makeProject('no-main', BASE);
    writeWebProvenance(path.join(root, 'designer-build.json'), path.join(tmp, 'missing-repo'), path.join(root, 'web'));

    const pass = checkWebSync({ repoRoot: root });
    assert.equal(pass.ok, true, pass.errors.join('\n'));
    assert.match(pass.notes.join('\n'), /未找到 HoneyDesigner 主仓/);

    fs.writeFileSync(path.join(root, 'web', 'main.js'), 'tampered');
    const fail = checkWebSync({ repoRoot: root });
    assert.equal(fail.ok, false);
    assert.match(fail.errors.join('\n'), /web\/ 内容与 designer-build\.json 记录的构建产物不一致/);
});

test('找到主仓时：dist/web 与 web/ 一致才通过，不一致会指出差异', () => {
    const main = makeMain('main-a', BASE);
    const root = makeProject('with-main', BASE);
    writeWebProvenance(path.join(root, 'designer-build.json'), main, path.join(root, 'web'));

    const pass = checkWebSync({ repoRoot: root, honeygui: main });
    assert.equal(pass.ok, true, pass.errors.join('\n'));

    fs.writeFileSync(path.join(main, 'dist', 'web', 'main.js'), 'console.log(2);');
    const fail = checkWebSync({ repoRoot: root, honeygui: main });
    assert.equal(fail.ok, false);
    assert.match(fail.errors.join('\n'), /与主仓 dist\/web 不一致/);
    assert.match(fail.errors.join('\n'), /不同 main\.js/);
});

test('缺少 designer-build.json 或主仓构建产物时报错', () => {
    const root = makeProject('no-provenance', BASE);
    const noProvenance = checkWebSync({ repoRoot: root, honeygui: path.join(tmp, 'missing-repo') });
    assert.equal(noProvenance.ok, false);
    assert.match(noProvenance.errors.join('\n'), /缺少有效的 designer-build\.json/);

    const main = path.join(tmp, 'main-unbuilt');
    fs.mkdirSync(main, { recursive: true });
    fs.writeFileSync(path.join(main, 'package.json'), '{}');
    writeWebProvenance(path.join(root, 'designer-build.json'), main, path.join(root, 'web'));
    const unbuilt = checkWebSync({ repoRoot: root, honeygui: main });
    assert.equal(unbuilt.ok, false);
    assert.match(unbuilt.errors.join('\n'), /主仓缺少最新构建产物/);
});
