/**
 * 设计器问题诊断（纯函数，便于单测）。
 *
 * 根据宿主收集到的事实（缺哪些编译工具、project.json 摘要、用户要做的事、已装的 DSH 插件）
 * 预测用户接下来会卡在哪，并给出修复路径：
 * - kind: 'env'     本机环境配置步骤（缺 scons / gcc 等）
 * - kind: 'plugin'  推荐安装的 DSH 插件（附带是否已安装）
 * - kind: 'project' 工程类型或用法上的限制与替代方案
 */

/** 编译工具缺失时的本机配置步骤；按平台给出 */
export const ENV_SETUP = {
  scons: {
    summary: '安装 scons',
    steps: {
      win32: ['pip install scons'],
      default: ['pip install scons（或 apt install scons）'],
    },
  },
  gcc: {
    summary: '安装 C 编译器（gcc / g++）',
    steps: {
      win32: ['安装 MinGW-w64 8.1.0（posix-sjlj），把 bin 目录加入 PATH，重开终端后确认 gcc --version 可用'],
      default: ['apt install build-essential（或安装 gcc、g++），确认 gcc --version 可用'],
    },
  },
};

/** 推荐给用户的已有 DSH 插件：只放确定能解决对应问题的，包名固定 */
export const RECOMMENDED_PLUGINS = [
  {
    id: 'serial',
    package: 'dsh-serial-debugger',
    title: '串口调试（dsh-serial-debugger）',
    reason: '设计器不支持 UART 烧录；需要在右侧栏查看设备串口日志、收发指令时，可以安装 DSH 的串口调试插件。',
  },
];

function stepsOf(tool, platform) {
  const setup = ENV_SETUP[tool];
  if (!setup) {
    return [`安装 ${tool}：把 ${tool} 加入 PATH，重开终端后确认 ${tool} --version 可用`];
  }
  const list = setup.steps[platform] ?? setup.steps.default;
  return list.map(step => `${setup.summary}：${step}`);
}

function serialIssue(project, needs, installedPlugins) {
  const rec = RECOMMENDED_PLUGINS.find(item => item.id === 'serial');
  const state = installedPlugins[rec.package];
  const installed = Boolean(state && state.installed !== false);
  const enabled = Boolean(state && state.enabled === true);
  const uart = project && typeof project.uart === 'object' && project.uart !== null ? project.uart : undefined;
  const port = uart && typeof uart.port === 'string' && uart.port ? ` ${uart.port}` : '';
  const chip = uart && typeof uart.chipType === 'string' && uart.chipType ? `（${uart.chipType}）` : '';
  const steps = installed
    ? [enabled
      ? `插件 ${rec.package} 已安装并启用：直接打开它的面板使用`
      : `插件 ${rec.package} 已安装但未启用：在 DSH 插件页把它打开即可使用`]
    : [
      `在 DSH 左侧 Plugins → Discover 搜索并安装 ${rec.package}`,
      `或经用户同意后，由 agent 调用 plugin_manager 的 install_bundle 安装 ${rec.package}`,
      '安装完成后按 DSH 提示重启',
    ];
  return {
    id: 'plugin.serial',
    severity: 'info',
    title: installed ? `串口调试插件 ${rec.package} 已安装` : '需要串口调试：可以安装 DSH 串口插件',
    detail: `${rec.reason}${uart ? `工程配置 project.json 里已指定串口${port}${chip}。` : ''}`,
    fix: {
      kind: 'plugin',
      package: rec.package,
      installed,
      summary: `${rec.title}：${rec.reason}`,
      steps,
    },
  };
}

/**
 * 把诊断事实转成问题清单与修复步骤。
 *
 * @param {{
 *   missingTools?: string[],
 *   platform?: string,
 *   project?: { targetEngine?: string, uart?: { port?: string, chipType?: string, baudRate?: number } },
 *   projectMissing?: boolean,
 *   projectMessage?: string,
 *   needs?: string[],
 *   installedPlugins?: Record<string, { installed?: boolean, enabled?: boolean }>,
 * }} facts
 */
export function diagnose(facts = {}) {
  const missingTools = (Array.isArray(facts.missingTools) ? facts.missingTools : []).filter(tool => typeof tool === 'string' && tool !== '');
  const project = facts.project && typeof facts.project === 'object' ? facts.project : {};
  const installedPlugins = facts.installedPlugins && typeof facts.installedPlugins === 'object' ? facts.installedPlugins : {};
  const needs = (Array.isArray(facts.needs) ? facts.needs : []).filter(Boolean);
  const platform = typeof facts.platform === 'string' && facts.platform ? facts.platform : process.platform;
  const issues = [];

  if (facts.projectMissing) {
    issues.push({
      id: 'project.missing',
      severity: 'error',
      title: '没有可用的 HoneyGUI 工程',
      detail: typeof facts.projectMessage === 'string' && facts.projectMessage
        ? facts.projectMessage
        : '当前会话没有对应的 HoneyGUI 工程目录。',
      fix: {
        kind: 'project',
        summary: '先打开或指定一个含 project.json 的工程目录',
        steps: [
          '把 HoneyGUI 工程目录作为 DSH 工作区打开，或在设计器里打开该工程',
          '也可以在插件配置里设置 workspace 指向工程目录',
        ],
      },
    });
  }

  if (missingTools.length > 0) {
    const steps = missingTools.flatMap(tool => stepsOf(tool, platform));
    issues.push({
      id: 'env.missing-build-tools',
      severity: 'error',
      title: `本机缺少编译工具：${missingTools.join('、')}`,
      detail: '编译与仿真（honeygui_build / honeygui_simulate / 面板「完整仿真」）需要 PATH 上有 scons 和 gcc；装好后重开终端或重启 DSH 生效。',
      fix: { kind: 'env', summary: '配置本机编译环境', steps },
    });
  }

  const engine = typeof project.targetEngine === 'string' ? project.targetEngine.toLowerCase() : '';
  if (engine === 'lvgl') {
    issues.push({
      id: 'project.lvgl-engine',
      severity: 'warning',
      title: '这是 LVGL 工程：设计器的编译与仿真不支持',
      detail: 'honeygui_build / honeygui_simulate 与面板「完整仿真」只支持 targetEngine=honeygui；LVGL 工程要走 lvgl-pc 的 CMake 工程。',
      fix: {
        kind: 'project',
        summary: 'LVGL 工程改用 lvgl-pc 的 CMake 工程构建',
        steps: [
          '设计器仍可编辑界面与生成代码，但编译/仿真请在 lvgl-pc 的 CMake 工程里进行',
          '需要本机有 cmake 与 LVGL 用的 C 编译器',
        ],
      },
    });
  }

  const uart = project.uart && typeof project.uart === 'object' ? project.uart : undefined;
  if (uart || needs.includes('flash') || needs.includes('serial')) {
    issues.push(serialIssue(project, needs, installedPlugins));
  }

  return {
    ok: issues.every(issue => issue.severity !== 'error'),
    issues,
    guidance: renderGuidance(issues),
  };
}

/** 把问题清单压成给模型/用户看的文字摘要 */
export function renderGuidance(issues = []) {
  if (!Array.isArray(issues) || issues.length === 0) {
    return '没有发现环境或工程配置上的问题。';
  }
  return issues
    .map((issue, index) => {
      const lines = [`${index + 1}. [${issue.severity}] ${issue.title}`];
      if (issue.detail) {
        lines.push(`   ${issue.detail}`);
      }
      for (const step of issue.fix?.steps ?? []) {
        lines.push(`   - ${step}`);
      }
      return lines.join('\n');
    })
    .join('\n');
}
