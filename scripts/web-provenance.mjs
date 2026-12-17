/**
 * 设计器前端产物（插件 web/）的来源记录与摘要。
 *
 * 发布前一致性校验（scripts/check-sync.mjs）靠这里读写 designer-build.json，
 * 构建同步（scripts/build.mjs）在复制完 web/ 后调用 writeWebProvenance 落记录。
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** 浏览器内「完整编译」用的工具链：插件 web/ 默认不带（与 build.mjs 的过滤保持一致） */
export const TOOLCHAIN_PATHS = ['sim/clang', 'sim/binaryen', 'sim/toolchain.json', 'sim/toolchain.pack'];

/** 复制与摘要都按这套规则过滤：sourcemap 与工具链不算插件产物的一部分 */
export function keepWebFile(relative) {
    const normalized = relative.split(path.sep).join('/');
    if (normalized.endsWith('.map')) return false;
    return !TOOLCHAIN_PATHS.some(entry => normalized === entry || normalized.startsWith(`${entry}/`));
}

function listFiles(root, prefix = '') {
    const out = [];
    let entries;
    try {
        entries = fs.readdirSync(path.join(root, prefix), { withFileTypes: true });
    } catch {
        return out;
    }
    for (const entry of entries) {
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
            out.push(...listFiles(root, relative));
        } else if (entry.isFile() && keepWebFile(relative)) {
            out.push(relative);
        }
    }
    return out.sort();
}

/**
 * 摘要前把 CRLF 统一成 LF：Windows 工作区与 GitHub Actions 检出的换行不同，
 * 但 webpack 产物本身没有版本意义，不归一化会让同一份提交在两边的摘要对不上。
 * 按 latin1 逐字节处理，二进制文件里碰巧出现的 \r\n 也做同样的确定性归一化。
 */
function normalizeEol(data) {
    if (!data.includes(0x0d) || !data.includes(0x0a)) return data;
    const bytes = Buffer.from(data);
    const chunks = [];
    const lf = Buffer.from('\n');
    let start = 0;
    for (let index = 0; index < bytes.length - 1; index++) {
        if (bytes[index] === 0x0d && bytes[index + 1] === 0x0a) {
            chunks.push(bytes.subarray(start, index), lf);
            start = index + 2;
            index++;
        }
    }
    chunks.push(bytes.subarray(start));
    return Buffer.concat(chunks);
}

/** 产物摘要：相对路径 + 内容（按路径排序；换行归一化后）全部计入，文件增删改都会改变结果 */
export function webDigest(root) {
    const hash = createHash('sha256');
    const files = listFiles(root);
    let bytes = 0;
    for (const relative of files) {
        const data = normalizeEol(fs.readFileSync(path.join(root, relative)));
        bytes += data.length;
        hash.update(relative);
        hash.update('\0');
        hash.update(data);
        hash.update('\0');
    }
    return { digest: `sha256:${hash.digest('hex')}`, files: files.length, bytes };
}

/** 两份 web 目录的差异（最多列出 limit 条，方便报错时定位） */
export function diffWebDirs(expectedRoot, actualRoot, limit = 8) {
    const expected = listFiles(expectedRoot);
    const actual = listFiles(actualRoot);
    const actualSet = new Set(actual);
    const expectedSet = new Set(expected);
    const differences = [];
    for (const relative of expected) {
        if (!actualSet.has(relative)) {
            differences.push(`缺失 ${relative}`);
        } else {
            const a = normalizeEol(fs.readFileSync(path.join(expectedRoot, relative)));
            const b = normalizeEol(fs.readFileSync(path.join(actualRoot, relative)));
            if (!a.equals(b)) differences.push(`不同 ${relative}`);
        }
        if (differences.length >= limit) return differences;
    }
    for (const relative of actual) {
        if (!expectedSet.has(relative)) {
            differences.push(`多出 ${relative}`);
            if (differences.length >= limit) return differences;
        }
    }
    return differences;
}

/** 主仓影响 web 构建的路径；.vscode 等无关改动不算脏 */
const DESIGNER_SOURCE_PATHS = ['src', 'public', 'webpack.web.config.js', 'package.json', 'tsconfig.json', 'tsconfig.web.json'];

/** 读 HoneyDesigner 主仓当前的提交与构建相关源码是否有未提交改动 */
export function designerGitInfo(repoDir) {
    try {
        const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        const dirty = execFileSync('git', ['status', '--porcelain', '--', ...DESIGNER_SOURCE_PATHS], {
            cwd: repoDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
        }).trim() !== '';
        return { commit, dirty };
    } catch {
        return { commit: null, dirty: null };
    }
}

/** 写出 designer-build.json：记录 web/ 的来源提交与内容摘要 */
export function writeWebProvenance(file, honeyguiRepo, webDir, builtAt = new Date().toISOString()) {
    const git = designerGitInfo(honeyguiRepo);
    const summary = webDigest(webDir);
    const record = {
        designer: {
            repo: 'HoneyDesigner',
            commit: git.commit,
            dirty: git.dirty,
            builtAt,
        },
        web: summary,
    };
    fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
    return record;
}

export function readWebProvenance(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return undefined;
    }
}
