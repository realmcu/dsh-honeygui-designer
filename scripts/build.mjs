#!/usr/bin/env node
/**
 * 从 HoneyDesigner 主仓同步设计器、无头引擎与仿真工具链到本仓库。
 *
 *   npm run build                                # 默认从 ../HoneyDesigner 同步（必要时先构建）
 *   npm run build -- --honeygui D:/src/HoneyDesigner
 *   npm run build -- --skip-web                  # 复用主仓已有 dist/web
 *   npm run build -- --skip-engine               # 复用主仓已有 dist/generate-tool
 *   npm run build -- --skip-lib-sim              # 不重新复制 lib/sim
 *   npm run build -- --with-toolchain            # 连浏览器内编译工具链一起带上（默认不带）
 *
 * 设计器、代码生成器和仿真工具链的源码都在 HoneyDesigner 主仓；本仓库只保存
 * DSH 适配层与分发用产物，产物随版本提交入库（git 来源分发需要）。
 *
 * 复制时跳过两类东西：
 *   1. sourcemap —— 插件里用不到，占 10MB 左右；
 *   2. 浏览器内「完整编译」用的工具链（sim/clang 100MB、sim/binaryen 14MB 与头文件包）。
 *      DSH 插件有宿主进程，honeygui_build 直接调本机 scons/gcc，所以默认不带，省 115MB 下载。
 *      要让面板里的「浏览器内编译」可用（例如只想用网页版），加 --with-toolchain。
 *      sim/engine 与 sim/videos 始终保留（快速预览仿真、视频预览）。
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeWebProvenance } from './web-provenance.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

/** 读取 `--name value` 或 `--name=value` 形式的参数 */
function option(name) {
    const index = process.argv.indexOf(name);
    if (index !== -1) {
        const value = process.argv[index + 1];
        return value && !value.startsWith('--') ? value : undefined;
    }
    const prefixed = process.argv.find(argument => argument.startsWith(`${name}=`));
    return prefixed ? prefixed.slice(name.length + 1) : undefined;
}

/** HoneyDesigner 源码仓库：--honeygui > HONEYGUI_REPO > 同级目录 ../HoneyDesigner */
const HONEYGUI = path.resolve(option('--honeygui') ?? process.env.HONEYGUI_REPO ?? path.join(REPO, '..', 'HoneyDesigner'));
const DIST = path.join(HONEYGUI, 'dist', 'web');
const TARGET = path.join(REPO, 'web');

const skipWeb = process.argv.includes('--skip-web');
const skipEngine = process.argv.includes('--skip-engine');
const skipLibSim = process.argv.includes('--skip-lib-sim');
/** 默认不带浏览器内编译工具链（DSH 里用本机 scons/gcc 编译）；--with-toolchain 才打包 */
const withToolchain = process.argv.includes('--with-toolchain');

/** 浏览器内「完整编译」的工具链：默认不带进包 */
const TOOLCHAIN_PATHS = ['sim/clang', 'sim/binaryen', 'sim/toolchain.json', 'sim/toolchain.pack'];

function sizeOf(dir) {
    let total = 0;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        total += entry.isDirectory() ? sizeOf(full) : statSync(full).size;
    }
    return total;
}

/**
 * cpSync 的 filter 在 Windows 上拿到的是 `\\?\C:\...` 长路径，直接和 DIST 做
 * path.relative 匹配不上（两份路径不同形），所以先去掉长路径前缀再比。
 */
function relativeOf(root, source) {
    const strip = value => String(value).replace(/^[\\/]{2}\?[\\/]/, '');
    return path.relative(strip(root), strip(source)).split(path.sep).join('/');
}

/** 复制过滤：sourcemap 默认跳过；工具链只在 --with-toolchain 时带上 */
function keepSource(root) {
    return source => {
        if (source.endsWith('.map')) return false;
        if (withToolchain) return true;
        const relative = relativeOf(root, source);
        if (relative.startsWith('../')) return true;
        return !TOOLCHAIN_PATHS.some(entry => relative === entry || relative.startsWith(`${entry}/`));
    };
}

function runNpm(script) {
    const isWindows = process.platform === 'win32';
    execFileSync(
        isWindows ? 'cmd.exe' : 'npm',
        isWindows ? ['/c', `npm run ${script}`] : ['run', script],
        { cwd: HONEYGUI, stdio: 'inherit' },
    );
}

if (!existsSync(path.join(HONEYGUI, 'package.json'))) {
    console.error(`build: 找不到 HoneyDesigner 仓库：${HONEYGUI}（用 --honeygui 指定，或设置 HONEYGUI_REPO）`);
    process.exit(1);
}

if (!skipWeb) {
    runNpm('build:web');
}

if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error(`build: ${DIST} 没有 index.html，先在 HoneyDesigner 里执行 npm run build:web（或去掉 --skip-web）`);
    process.exit(1);
}

rmSync(TARGET, { recursive: true, force: true });
cpSync(DIST, TARGET, { recursive: true, filter: keepSource(DIST) });
// 记录本次 web/ 的来源提交与内容摘要：发布前 npm run check:sync 据此校验有没有漏同步
const provenance = writeWebProvenance(path.join(REPO, 'designer-build.json'), HONEYGUI, TARGET);

const bytes = sizeOf(TARGET);
const note = withToolchain ? '已跳过 sourcemap（含浏览器内编译工具链）' : '已跳过 sourcemap 与浏览器内编译工具链';
console.log(`build: ${path.relative(REPO, TARGET)} (${(bytes / 1024 / 1024).toFixed(1)} MB，${note})`);
console.log(`build: designer-build.json (HoneyDesigner ${provenance.designer.commit ? provenance.designer.commit.slice(0, 8) : '未知提交'}${provenance.designer.dirty ? '，有未提交改动' : ''})`);

// 无头生成引擎：agent 工具用它校验/生成，不需要浏览器面板
if (!skipEngine) {
    runNpm('build:generate-tool');
}
const engineSource = path.join(HONEYGUI, 'dist', 'generate-tool', 'generate.mjs');
if (!existsSync(engineSource)) {
    console.error(`build: ${engineSource} 不存在，先在 HoneyDesigner 里执行 npm run build:generate-tool（或去掉 --skip-engine）`);
    process.exit(1);
}
const engineTargetDir = path.join(REPO, 'engine');
mkdirSync(engineTargetDir, { recursive: true });
const engineTarget = path.join(engineTargetDir, 'generate.mjs');
copyFileSync(engineSource, engineTarget);
console.log(`build: engine/generate.mjs (${(statSync(engineTarget).size / 1024 / 1024).toFixed(1)} MB)`);

// 仿真工具链：编译要用的 win32_sim 脚手架、引擎头文件与预编译库（约 17MB）。
// 只在调 honeygui_build 时才用到，但必须随包分发——用户机器上没有主仓。
if (!skipLibSim) {
    const libSimSource = path.join(HONEYGUI, 'lib', 'sim');
    if (!existsSync(libSimSource)) {
        console.error(`build: ${libSimSource} 不存在，无法打包仿真工具链`);
        process.exit(1);
    }
    const libSimTarget = path.join(REPO, 'lib', 'sim');
    rmSync(libSimTarget, { recursive: true, force: true });
    cpSync(libSimSource, libSimTarget, { recursive: true });
    console.log(`build: lib/sim (${(sizeOf(libSimTarget) / 1024 / 1024).toFixed(1)} MB，编译用，honeygui_build 读取)`);
}
