/**
 * 发一版：改版本号 → 校验产物 → 提交 → 打 tag → 推送。
 * 推上去后 GitHub 的 publish 工作流会校验 tag、创建 Release（附 tarball）并刷新市场索引。
 *
 *   npm run release -- patch        // 0.1.1 → 0.1.2
 *   npm run release -- minor        // 0.1.1 → 0.2.0
 *   npm run release -- major        // 0.1.1 → 1.0.0
 *   npm run release -- 0.2.0-rc.1   // 指定版本号
 *   npm run release -- patch --no-push   // 只提交和打 tag，不推送
 *
 * 要求：当前在 master 分支，已跟踪的文件没有未提交的改动。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = path.join(ROOT, 'package.json');
const SEMVER = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;

function git(args, options = {}) {
  const out = execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: options.stdio ?? 'pipe' });
  return out == null ? '' : String(out).trim();
}

function fail(message) {
  console.error(`release: ${message}`);
  process.exit(1);
}

function nextVersion(current, spec) {
  const match = SEMVER.exec(current);
  if (!match) fail(`package.json 的 version 不是合法版本号：${current}`);
  const [, major, minor, patch] = match;
  if (spec === 'major') return `${Number(major) + 1}.0.0`;
  if (spec === 'minor') return `${major}.${Number(minor) + 1}.0`;
  if (spec === 'patch') return `${major}.${minor}.${Number(patch) + 1}`;
  if (SEMVER.test(spec)) return spec;
  fail('用法：npm run release -- <patch|minor|major|x.y.z> [--no-push]');
}

const argv = process.argv.slice(2);
const noPush = argv.includes('--no-push');
const args = argv.filter(arg => !arg.startsWith('--'));
if (args.length !== 1) fail('用法：npm run release -- <patch|minor|major|x.y.z> [--no-push]');

const pkg = JSON.parse(fs.readFileSync(PACKAGE, 'utf8'));
const current = pkg.version;
const next = nextVersion(current, args[0]);
const tag = `v${next}`;

const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
if (branch !== 'master') fail(`请在 master 分支发版（当前是 ${branch}）`);
if (git(['status', '--porcelain', '--untracked-files=no']) !== '') {
  fail('有未提交的改动，先提交或暂存再发版');
}
if (git(['tag', '-l', tag]) !== '') fail(`tag ${tag} 已存在`);
try {
  if (git(['ls-remote', '--tags', 'origin', tag]) !== '') fail(`远端已有 tag ${tag}`);
} catch (error) {
  fail(`连不上远端，无法确认 tag ${tag} 是否已存在：${error.message}`);
}

// 产物一致性：web/ 必须与 designer-build.json 记录的来源构建一致
console.log('release: 校验构建产物…');
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'check-sync.mjs')], { cwd: ROOT, stdio: 'inherit' });

// 只替换 package.json 里的 version 字段，保留其余格式
const text = fs.readFileSync(PACKAGE, 'utf8');
const updated = text.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${next}"`);
if (updated === text) fail('没找到 package.json 里的 version 字段');
fs.writeFileSync(PACKAGE, updated);

console.log(`release: ${current} → ${next}`);
git(['add', 'package.json']);
git(['commit', '-m', `chore: release ${next}`], { stdio: 'inherit' });
git(['tag', tag]);
console.log(`release: 已提交并打 tag ${tag}`);

if (noPush) {
  console.log('release: 未推送（--no-push）。推送方法：');
  console.log('  git push origin master && git push origin ' + tag);
} else {
  git(['push', 'origin', 'master'], { stdio: 'inherit' });
  git(['push', 'origin', tag], { stdio: 'inherit' });
  console.log(`release: 已推送。GitHub Actions 会创建 Release ${tag} 并刷新市场索引：`);
  console.log('  https://github.com/realmcu/dsh-honeygui-designer/actions');
}
