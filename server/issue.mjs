/**
 * GitHub issue 草稿生成（纯函数，便于单测）。
 *
 * 设计器 / 固件 / 插件确认是代码 bug 时，生成预填标题与正文的 GitHub 「新建 issue」
 * 链接；本模块不联网、不提交，由用户在 GitHub 页面确认后提交。
 * 正文限制在常见 URL 长度以内：超长时保留环境信息、截断末尾日志并标记 truncated。
 */

/** 问题类别到上游仓库的固定映射；不要按报错出现的位置猜仓库，按根因选类别 */
export const ISSUE_TARGETS = {
  designer: { repo: 'realmcu/HoneyDesigner', label: 'HoneyDesigner 设计器' },
  firmware: { repo: 'realmcu/HoneyGUI', label: 'HoneyGUI 固件' },
  plugin: { repo: 'realmcu/dsh-honeygui-designer', label: 'DSH HoneyGUI 设计器插件' },
};

/** 预填链接长度上限（字符）；超过时浏览器/GitHub 服务端可能拒绝整条 URL */
export const ISSUE_URL_LIMIT = 8000;

// 各部分按 URL 编码后的长度分配预算；环境信息留在日志前面，截断时优先丢日志尾部
const TITLE_MAX_CHARS = 120;
const TITLE_BUDGET = 900;
const DESCRIPTION_BUDGET = 1700;
const STEPS_BUDGET = 1200;
const ENVIRONMENT_BUDGET = 900;
const ERROR_BUDGET = 2200;
const MAX_STEPS = 50;
const ELLIPSIS = '…';
const TRUNCATED_NOTE = '\n\n> 注：内容较长，草稿已自动截断；可在 GitHub 页面补充完整信息。';

// 尽量少误伤正常文本：只隐藏明确的令牌格式和 key=value 形式的凭据
const SECRET_PATTERNS = [
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, '[已隐藏令牌]'],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[已隐藏令牌]'],
  [/\bsk-[A-Za-z0-9_-]{16,}\b/g, '[已隐藏令牌]'],
  [/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, '$1[已隐藏]'],
  [/\b((?:api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|token|password|passwd|secret)\s*[:=]\s*)[^\s,;，；]+/gi, '$1[已隐藏]'],
];

export function redactSecrets(value) {
  let text = typeof value === 'string' ? value : '';
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

/** 与 URLSearchParams 生成链接时一致的编码（空格编码为 +） */
function encodeQueryValue(value) {
  return new URLSearchParams({ v: value }).toString().slice(2);
}

function normalizeText(value, singleLine = false) {
  if (typeof value !== 'string') return '';
  let text = value.replace(/\r\n?/g, '\n').trim();
  if (singleLine) {
    text = text.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return redactSecrets(text);
}

/**
 * 先隐藏令牌、压成单行（可选），再按字符数与 URL 编码后的长度截断。
 * @returns {{ text: string, truncated: boolean }}
 */
function fitText(value, maxEncoded, { singleLine = false, maxChars = Infinity } = {}) {
  const normalized = normalizeText(value, singleLine);
  if (!normalized) return { text: '', truncated: false };

  let chars = Array.from(normalized);
  let clipped = false;
  if (chars.length > maxChars) {
    chars = chars.slice(0, Math.max(0, maxChars - 1));
    clipped = true;
  }
  let text = chars.join('').trimEnd();
  if (clipped) text += ELLIPSIS;
  if (encodeQueryValue(text).length <= maxEncoded) {
    return { text, truncated: clipped };
  }

  // 按 Unicode 码点二分，避免截断代理对或把 URL 编得过长
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = chars.slice(0, mid).join('').trimEnd() + ELLIPSIS;
    if (encodeQueryValue(candidate).length <= maxEncoded) lo = mid;
    else hi = mid - 1;
  }
  return { text: chars.slice(0, lo).join('').trimEnd() + ELLIPSIS, truncated: true };
}

function formatSteps(steps) {
  const raw = Array.isArray(steps) ? steps : (typeof steps === 'string' ? [steps] : []);
  const valid = raw.filter(step => typeof step === 'string' && step.trim() !== '');
  const clippedList = valid.length > MAX_STEPS;
  const lines = valid.slice(0, MAX_STEPS).map((step, index) => {
    const line = normalizeText(step).replace(/\n+/g, '\n   ');
    return `${index + 1}. ${line}`;
  });
  const joined = lines.join('\n');
  const fitted = fitText(joined, STEPS_BUDGET);
  return { text: fitted.text, truncated: clippedList || fitted.truncated };
}

function formatEnvironment(environment) {
  if (typeof environment === 'string' && environment.trim()) {
    const fitted = fitText(environment, ENVIRONMENT_BUDGET);
    return fitted;
  }
  const env = environment && typeof environment === 'object' ? environment : {};
  const scalar = value => (typeof value === 'string' && value.trim() ? normalizeText(value, true) : '');
  const lines = [];
  const add = (label, value, transform = scalar) => {
    const text = transform(value);
    if (text) lines.push(`- ${label}：${text}`);
  };

  add('HoneyGUI 设计器插件', env.pluginVersion);
  add('DeepSeek Harness', env.dshVersion);
  add('设计器构建', env.designer);
  add('系统', env.os);
  add('Node.js', env.node);

  const project = env.project && typeof env.project === 'object' ? env.project : undefined;
  if (project) {
    const parts = [];
    const name = scalar(project.name);
    if (name) parts.push(name);
    for (const [key, label] of [['targetEngine', 'targetEngine'], ['resolution', 'resolution'], ['pixelMode', 'pixelMode']]) {
      const value = scalar(project[key]);
      if (value) parts.push(`${label}=${value}`);
    }
    const uart = project.uart && typeof project.uart === 'object' ? project.uart : undefined;
    if (uart) {
      const uartParts = [];
      const port = scalar(uart.port);
      const chip = scalar(uart.chipType);
      if (port) uartParts.push(port);
      if (chip) uartParts.push(`(${chip})`);
      if (typeof uart.baudRate === 'number' && Number.isFinite(uart.baudRate)) uartParts.push(`${uart.baudRate}bps`);
      if (uartParts.length > 0) parts.push(`UART ${uartParts.join(' ')}`);
    }
    if (parts.length > 0) lines.push(`- 工程：${parts.join('；')}`);
  }

  if (lines.length === 0) return { text: '未提供', truncated: false };
  return fitText(lines.join('\n'), ENVIRONMENT_BUDGET);
}

/** 动态选择代码围栏，日志本身含 ``` 时也不会提前闭合 */
function fenceFor(text) {
  const runs = text.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  return '`'.repeat(Math.max(3, longest + 1));
}

export function issueUrl(repo, title, body) {
  const params = new URLSearchParams({ title, body });
  return `https://github.com/${repo}/issues/new?${params.toString()}`;
}

/**
 * 生成 GitHub issue 草稿（不发送网络请求）。
 *
 * @param {{
 *   category?: 'designer' | 'firmware' | 'plugin',
 *   title?: string,
 *   description?: string,
 *   steps?: string[] | string,
 *   error?: string,
 *   environment?: object | string,
 * }} input
 * @returns {{ ok: true, category: string, repo: string, title: string, body: string, url: string, truncated: boolean }}
 */
export function buildIssue(input = {}) {
  const { category, description, steps, error, environment } = input ?? {};
  const target = Object.prototype.hasOwnProperty.call(ISSUE_TARGETS, category) ? ISSUE_TARGETS[category] : undefined;
  if (!target) {
    throw new Error(`未知的问题类别：${String(category)}；可选 designer（设计器）/ firmware（固件）/ plugin（DSH 插件）`);
  }

  const titleFit = fitText(input?.title, TITLE_BUDGET, { singleLine: true, maxChars: TITLE_MAX_CHARS });
  if (!titleFit.text) throw new Error('缺少 issue 标题（title）');
  const descFit = fitText(description, DESCRIPTION_BUDGET);
  if (!descFit.text) throw new Error('缺少问题描述（description）');
  const stepsFit = formatSteps(steps);
  const envFit = formatEnvironment(environment);
  const errorFit = fitText(error, ERROR_BUDGET);

  let truncated = titleFit.truncated || descFit.truncated || stepsFit.truncated || envFit.truncated || errorFit.truncated;
  const sections = [`### 问题描述\n\n${descFit.text}`];
  if (stepsFit.text) sections.push(`### 复现步骤\n\n${stepsFit.text}`);
  sections.push(`### 环境信息\n\n${envFit.text}`);
  if (errorFit.text) {
    const fence = fenceFor(errorFit.text);
    sections.push(`### 报错/日志\n\n${fence}text\n${errorFit.text}\n${fence}`);
  }
  sections.push('---\n_由 honeygui_report_issue 生成；提交前请确认内容完整且不含敏感信息。_');
  let body = sections.join('\n\n');
  if (truncated) body += TRUNCATED_NOTE;
  let url = issueUrl(target.repo, titleFit.text, body);

  // 兜底：极长的多字节内容仍超过上限时，从正文尾部截断
  if (url.length > ISSUE_URL_LIMIT) {
    truncated = true;
    const chars = Array.from(body);
    const note = TRUNCATED_NOTE;
    let lo = 0;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const candidate = chars.slice(0, mid).join('').trimEnd() + note;
      if (issueUrl(target.repo, titleFit.text, candidate).length <= ISSUE_URL_LIMIT) lo = mid;
      else hi = mid - 1;
    }
    body = chars.slice(0, lo).join('').trimEnd() + note;
    url = issueUrl(target.repo, titleFit.text, body);
  }

  return {
    ok: true,
    category,
    repo: target.repo,
    title: titleFit.text,
    body,
    url,
    truncated,
  };
}
