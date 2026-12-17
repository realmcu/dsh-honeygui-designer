#!/usr/bin/env node
/**
 * 发布前一致性校验：插件 web/ 必须与 HoneyDesigner 主仓的最新构建一致。
 *
 *   npm run check:sync                     # 在插件仓库根目录执行
 *   npm run check:sync -- --honeygui ../HoneyDesigner
 *
 * 校验三件事：
 *   1. web/ 实际内容与 designer-build.json 记录的摘要一致（没被手工改过/漏同步）；
 *   2. 找得到主仓时：dist/web 与 web/ 逐文件一致，且主仓提交就是构建时记录的提交、
 *      构建相关源码没有未提交改动（防止「主仓改了但插件没重新 build」发出去）；
 *   3. 找不到主仓时（如 CI）：只做第 1 项并给出提示。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffWebDirs, designerGitInfo, readWebProvenance, webDigest } from './web-provenance.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..');
export const PROVENANCE_FILE = path.join(REPO_ROOT, 'designer-build.json');
export const WEB_DIR = path.join(REPO_ROOT, 'web');

function short(sha) {
    return sha ? String(sha).slice(0, 8) : '(未知)';
}

/** 解析 --honeygui 或环境变量或同级目录 ../HoneyDesigner */
export function resolveHoneyguiRepo(repoRoot, explicit) {
    const candidates = [explicit, process.env.HONEYGUI_REPO, path.resolve(repoRoot, '..', 'HoneyDesigner')].filter(Boolean);
    return candidates.map(dir => path.resolve(dir)).find(dir => fs.existsSync(path.join(dir, 'package.json')));
}

/**
 * 校验 web/ 与主仓构建的一致性。
 * @returns {{ ok: boolean, errors: string[], notes: string[] }}
 */
export function checkWebSync(options = {}) {
    const repoRoot = options.repoRoot ?? REPO_ROOT;
    const webDir = options.webDir ?? path.join(repoRoot, 'web');
    const provenanceFile = options.provenanceFile ?? path.join(repoRoot, 'designer-build.json');
    const errors = [];
    const notes = [];

    if (!fs.existsSync(path.join(webDir, 'index.html'))) {
        errors.push(`插件 web/ 不存在或缺少 index.html：${webDir}（先执行 npm run build）`);
        return { ok: false, errors, notes };
    }

    const provenance = readWebProvenance(provenanceFile);
    const current = webDigest(webDir);
    if (!provenance?.web?.digest) {
        errors.push(`缺少有效的 designer-build.json（${provenanceFile}）：先执行 npm run build 同步产物并提交该文件`);
    } else if (provenance.web.digest !== current.digest) {
        errors.push(`web/ 内容与 designer-build.json 记录的构建产物不一致（记录 ${provenance.web.files} 个文件 / ${provenance.web.bytes} 字节，实际 ${current.files} 个 / ${current.bytes} 字节）：请重新执行 npm run build`);
    }

    const honeygui = resolveHoneyguiRepo(repoRoot, options.honeygui);
    if (!honeygui) {
        notes.push(`未找到 HoneyDesigner 主仓（默认同级目录 ../HoneyDesigner，可用 --honeygui 或 HONEYGUI_REPO 指定）：仅校验了 web/ 与构建记录的摘要`);
        return { ok: errors.length === 0, errors, notes };
    }

    const mainWeb = path.join(honeygui, 'dist', 'web');
    if (!fs.existsSync(path.join(mainWeb, 'index.html'))) {
        errors.push(`主仓缺少最新构建产物 ${mainWeb}：先在 HoneyDesigner 里执行 npm run build:web，再回本仓库执行 npm run build`);
    } else {
        const mainSummary = webDigest(mainWeb);
        if (mainSummary.digest !== current.digest) {
            const differences = diffWebDirs(mainWeb, webDir);
            errors.push(`插件 web/ 与主仓 dist/web 不一致（${differences.join('；') || '文件内容不同'}）：先在 HoneyDesigner 里重新构建，再执行 npm run build 同步`);
        }
    }

    const git = designerGitInfo(honeygui);
    if (git.commit && provenance?.designer?.commit && provenance.designer.commit !== git.commit) {
        errors.push(`web/ 是从主仓 ${short(provenance.designer.commit)} 构建同步的，主仓当前提交是 ${short(git.commit)}：同步到新提交后重新 npm run build`);
    }
    if (git.dirty) {
        errors.push('主仓构建相关源码有未提交改动：先提交主仓（保证发布产物对应一个确定的提交），再重新 npm run build 同步');
    }
    if (provenance?.designer?.dirty) {
        errors.push('designer-build.json 记录这次同步时主仓源码带有未提交改动：提交主仓后重新 build 同步');
    }
    if (!git.commit) {
        notes.push(`主仓不是 git 仓库或无法读取提交信息（${honeygui}）：跳过提交一致性检查`);
    }

    return { ok: errors.length === 0, errors, notes };
}

function parseArgs(argv) {
    const options = {};
    for (let index = 0; index < argv.length; index++) {
        const argument = argv[index];
        switch (argument) {
            case '--honeygui': {
                const value = argv[++index];
                if (!value) {
                    console.error('check-sync: --honeygui 缺少主仓路径');
                    process.exit(1);
                }
                options.honeygui = value;
                break;
            }
            case '--help':
            case '-h':
                console.log('用法: check-sync.mjs [--honeygui <HoneyDesigner 主仓路径>]');
                process.exit(0);
                break;
            default:
                console.error(`check-sync: 不认识的参数 ${argument}`);
                process.exit(1);
        }
    }
    return options;
}

// 被测试 import 时不执行 CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = checkWebSync(parseArgs(process.argv.slice(2)));
    for (const note of result.notes) console.log(`check-sync: ${note}`);
    if (result.ok) {
        console.log(`check-sync: 通过，web/ 与设计器构建产物一致（${readWebProvenance(PROVENANCE_FILE)?.designer?.commit?.slice(0, 8) ?? '未知提交'}）`);
    } else {
        for (const error of result.errors) console.error(`check-sync: ${error}`);
        process.exit(1);
    }
}
