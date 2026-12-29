/**
 * HoneyGUI 浏览器设计器（DSH Host 半边）
 *
 * 两件事：
 * 1. 在本机 127.0.0.1 上起一个静态服务 + 工程文件 API，把 web/（设计器）挂出来；
 *    面板里打开的是 http://127.0.0.1:<port>/?embed=1&ws=<工程目录>。
 * 2. 注册 honeygui_validate / honeygui_codegen / honeygui_build / honeygui_selection /
 *    honeygui_variant_save / honeygui_variant_list / honeygui_variant_apply 工具：
 *    前三个跑的是打包出来的无头引擎（engine/generate.mjs），第四个读面板实时选区，
 *    后三个管理方案快照（保存 / 列出 / 采用）；都不需要打开 VS Code。
 *
 * 页面和 API 同源，所以设计器直接读写本地工程目录，不需要 CORS。
 */
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { listVariants, saveVariant, applyVariant } from './server/variants.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.join(HERE, 'engine', 'generate.mjs');
/** 编译用的仿真工具链（win32_sim 脚手架、引擎头文件与预编译库），随包分发 */
const LIB_SIM = path.join(HERE, 'lib', 'sim');
/** 编译要在 PATH 上找到的工具；缺失时给出可执行的安装提示 */
const BUILD_TOOLS = ['scons', 'gcc'];

/**
 * 编译前先把仿真脚手架（lib/sim/win32_sim）放进 build/，只补缺的文件、不删任何东西。
 *
 * 引擎 --build 的顺序是：先转换资源（写 build/assets 与 romfs），再准备编译目录。
 * 准备编译目录时如果看到 build/ 在但 build/port 不在，会把整个 build/ 删掉重建——
 * 刚生成的 romfs 跟着被删，编译照样报成功，但程序启动就显示「ROMFS NOT MATCH」；
 * 在 Windows 上删完立刻往同一路径复制还可能报 EPERM: mkdir build。build/ 只有资源
 * 没有脚手架的情况很常见（单独转换过资源、切换过方案），所以先把脚手架补齐，引擎就不会去删。
 * @returns {boolean} 是否补了脚手架
 */
export function ensureSimScaffold(dir, libSim) {
  const buildDir = path.join(dir, 'build');
  const source = path.join(libSim, 'win32_sim');
  if (!fs.existsSync(source) || fs.existsSync(path.join(buildDir, 'port'))) {
    return false;
  }
  fs.mkdirSync(buildDir, { recursive: true });
  // force:false + errorOnExist:false：已有的文件（例如转换好的资源）一律不覆盖
  fs.cpSync(source, buildDir, { recursive: true, force: false, errorOnExist: false });
  return true;
}

/** 目录是不是 HoneyGUI 工程 */
function isProject(dir) {
  return typeof dir === 'string' && dir !== '' && fs.existsSync(path.join(dir, 'project.json'));
}

function canonicalPath(value) {
  try {
    return fs.realpathSync(path.resolve(String(value)));
  } catch {
    return undefined;
  }
}

function isPathWithin(root, target) {
  const relative = path.relative(root, target);
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

/**
 * 模型可传的 project 只能落在已经交给 DSH 的工作区、插件配置的 workspace，或本次设计服务
 * 实例中用户实际打开过的工程里。设计器打开任意目录要经过 owner 认证；模型没有这个令牌，
 * 不能自己编一个 project 路径读取/生成工作区外的工程。
 *
 * 这是工具参数的边界，不是操作系统沙箱：已授权的工程内仍会调用本机引擎和编译器。
 */
export function isWithinAuthorizedWorkspace(project, { configured, workspaces = [], opened = [] } = {}) {
  const target = canonicalPath(project);
  if (!target) return false;
  const roots = [
    configured,
    ...workspaces.map(workspace => (typeof workspace === 'string' ? workspace : workspace?.path)),
    ...opened,
  ];
  for (const root of roots) {
    if (!root) continue;
    const realRoot = canonicalPath(root);
    if (realRoot && isPathWithin(realRoot, target)) return true;
  }
  return false;
}

/**
 * 解析要打开的工程目录（纯函数，便于单测）。
 *
 * 优先级：显式指定的工程（Client 已知该会话的工作目录时直接传过来）→ 当前会话所属的
 * 工作区（它本身是 HoneyGUI 工程时）→ 插件配置 → 任一已注册工作区里的 HoneyGUI 工程。
 * 这样用户把工程目录当 DSH 工作区打开时不用改配置，而配置里的默认工程仍然是兜底。
 *
 * @param {{ project?: string, sessionId?: string, configured?: string, workspaces?: Array<{ path: string, sessionIds?: readonly string[] }> }} input
 */
export function resolveWorkspace({ project, sessionId, configured, workspaces = [] } = {}) {
  if (isProject(project)) {
    return { path: project, source: 'session' };
  }
  if (sessionId) {
    const owner = workspaces.find(workspace => (workspace.sessionIds ?? []).includes(sessionId));
    if (owner && isProject(owner.path)) {
      return { path: owner.path, source: 'session' };
    }
  }
  if (configured) {
    return { path: configured, source: 'config' };
  }
  const discovered = workspaces.map(workspace => workspace.path).find(isProject);
  return discovered ? { path: discovered, source: 'workspace' } : undefined;
}

/** 设计器静态站点：插件自带 web/ 优先；本地开发可用 distDir / HONEYGUI_DIST 指向 HoneyDesigner 的 dist/web */
function resolveDist(config) {
  const candidates = [
    config.distDir ? String(config.distDir) : undefined,
    process.env.HONEYGUI_DIST,
    path.join(HERE, 'web'),
  ].filter(Boolean);
  return candidates.find(dir => fs.existsSync(path.join(dir, 'index.html')));
}

/** 把引擎报告压成工具结果：只带必要字段，避免把整份 JSON 塞进上下文 */
function summarizeValidation(report) {
  const files = Array.isArray(report?.validation?.files) ? report.validation.files : [];
  return {
    ok: report?.ok !== false,
    errors: Number(report?.validation?.errors ?? 0),
    warnings: Number(report?.validation?.warnings ?? 0),
    files: files
      .filter(file => (file?.errors?.length ?? 0) + (file?.warnings?.length ?? 0) > 0)
      .slice(0, 40)
      .map(file => ({
        file: file.file,
        errors: (file.errors ?? []).slice(0, 20).map(item => (item.componentId ? `[${item.componentId}] ${item.message}` : item.message)),
        warnings: (file.warnings ?? []).slice(0, 20).map(item => (item.componentId ? `[${item.componentId}] ${item.message}` : item.message)),
      })),
  };
}

export const inject = ['webServer', 'tools', 'workspaceRegistry'];

/**
 * @param ctx DSH Host 上下文
 * @param config 行配置：port / workspace / distDir
 */
export function apply(ctx, config = {}) {
  const port = Number(config.port ?? process.env.HONEYGUI_PORT ?? 39300);
  const dist = resolveDist(config);
  const configuredWorkspace = config.workspace ? path.resolve(String(config.workspace)) : undefined;
  const listWorkspaces = () => {
    try {
      return ctx.workspaceRegistry.list();
    } catch {
      return [];
    }
  };

  const handle = { ready: false };
  (async () => {
    // 每次激活都重新加载服务模块：改完 server.mjs 重载插件即可生效，
    // 不必重启 DSH（ESM 默认按 URL 缓存，加版本参数绕开）
    const moduleUrl = new URL('./server/server.mjs', import.meta.url);
    moduleUrl.searchParams.set('v', String(Date.now()));
    const { startDesignerServer } = await import(moduleUrl.href);
    return startDesignerServer({
      port,
      dist,
      workspace: configuredWorkspace,
      // 面板里的「完整仿真」走宿主：编译用本机 scons/gcc，成功后启动原生窗口
      simulation: { start: startSimulation, status: simulationStatus, launch: launchSimulation, stop: stopSimulation },
      // 面板里的「转换资源」走宿主：无头引擎转 assets/、打包 romfs，不需要编译器
      convertResources,
      // 面板里「打开本地文件夹」走宿主原生对话框（跨源 iframe 用不了浏览器 API）
      pickDirectory: pickProjectDirectory,
      // 清理生成物（普通清理 / 深度清理）：删磁盘上的 build/ 与生成物，保留用户代码
      cleanProject,
      // 仿真视图（/sim-panel）：转发到仿真进程内的检查服务，读日志
      simInspect: {
        request: (dir, method, urlPath, payload) => simRequest(dir, method, urlPath, payload),
        running: dir => runningSimulators.has(dir) || inspectPortOf(dir) > 0,
        log: (dir, sinceLine) => readSimLog(dir, sinceLine),
      },
    });
  })()
    .then(started => {
      Object.assign(handle, started, { ready: true });
    })
    .catch(error => {
      console.warn(`[honeygui] designer server failed to start: ${error instanceof Error ? error.message : String(error)}`);
    });

  ctx.effect(() => () => {
    void handle.close?.();
  }, 'honeygui: designer server');

  // 侧栏按钮要打开的地址；由 Host 决定端口和默认工程，Client 只负责打开
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/honeygui/url',
    // 只有已登录 DSH 的 owner 能拿到设计器地址和本次实例的访问令牌。
    // WebServer 的默认策略也是 required，这里显式写出，避免再被改成 anonymous。
    auth: 'required',
    handler(_req, res) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (!handle.ready) {
        res.statusCode = 503;
        res.end(JSON.stringify({ ok: false, error: 'designer server is starting' }));
        return;
      }
      const params = new URL(_req.url || '/', 'http://127.0.0.1').searchParams;
      const sessionId = params.get('session') || undefined;
      const project = params.get('project') ? path.resolve(params.get('project')) : undefined;
      const resolved = resolveWorkspace({ project, sessionId, configured: configuredWorkspace, workspaces: listWorkspaces() });
      const target = new URL(handle.url);
      target.searchParams.set('embed', '1');
      if (resolved) target.searchParams.set('ws', resolved.path);
      res.end(JSON.stringify({
        ok: true,
        url: handle.authorize(target),
        workspace: resolved ? resolved.path : null,
        source: resolved ? resolved.source : 'none',
      }));
    },
  }), 'honeygui: open-url route');

  // 会话头部「仿真视图」按钮据此决定显不显示：只有这个工程的仿真在运行时才有意义
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/plugins/honeygui/sim-status',
    auth: 'required',
    async handler(req, res) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      const params = new URL(req.url || '/', 'http://127.0.0.1').searchParams;
      const project = params.get('project') ? path.resolve(params.get('project')) : undefined;
      if (!project || !isProject(project)) {
        res.end(JSON.stringify({ ok: true, running: false }));
        return;
      }
      res.end(JSON.stringify({ ok: true, running: await isSimRunning(project) }));
    },
  }), 'honeygui: sim-status route');

  /** 工程目录：工具参数优先，其次行配置 */
  function projectOf(requested) {
    const resolved = resolveWorkspace({ configured: configuredWorkspace, workspaces: listWorkspaces() });
    const dir = requested ? path.resolve(String(requested)) : resolved ? resolved.path : undefined;
    if (!dir) {
      throw new Error('没有指定工程目录：传参 project，或在插件配置里设置 workspace，或把工程目录作为 DSH 工作区打开');
    }
    if (!fs.existsSync(path.join(dir, 'project.json'))) {
      throw new Error(`${dir} 下没有 project.json，不是 HoneyGUI 工程目录`);
    }
    if (requested && !isWithinAuthorizedWorkspace(dir, {
      configured: configuredWorkspace,
      workspaces: listWorkspaces(),
      opened: handle.openedWorkspaces?.() ?? [],
    })) {
      throw new Error(
        `工程目录不在已授权的工作区中：${dir}。请先在 DSH 中把它作为工作区打开，或先在 HoneyGUI 设计器里打开它`
      );
    }
    return dir;
  }

  /** 跑无头引擎，读回它输出的 JSON 报告 */
  function runEngine(dir, flags, timeoutMs = 180000) {
    return new Promise((resolve, reject) => {
      execFile(
        process.execPath,
        [ENGINE, dir, '--json', ...flags],
        {
          // 桌面版宿主进程是 Electron：带这个变量才会按 Node 运行
          env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
          maxBuffer: 64 * 1024 * 1024,
          timeout: timeoutMs,
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          const text = String(stdout || '').trim();
          const line = text.split('\n').filter(Boolean).pop();
          if (line) {
            try {
              resolve(JSON.parse(line));
              return;
            } catch {
              // 落到下面的错误分支
            }
          }
          const detail = String(stderr || '').trim().split('\n').slice(-4).join(' / ');
          reject(new Error(error ? `${error.message}${detail ? `：${detail}` : ''}` : '引擎没有返回 JSON'));
        },
      );
    });
  }

  const text = value => [{ type: 'text', text: value }];

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_validate',
    description:
      'Validate every HML file in a HoneyGUI project: structure, target-engine support, referenced images and fonts, '
      + 'touch-target size, out-of-view and covered click targets. Read-only; returns per-file errors and warnings.',
    parameters: {
      type: 'object',
      properties: {
        project: {
          type: 'string',
          description: 'Absolute project directory containing project.json. Defaults to the plugin workspace.',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          errors: { type: 'number' },
          warnings: { type: 'number' },
          files: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                file: { type: 'string' },
                errors: { type: 'array', items: { type: 'string' } },
                warnings: { type: 'array', items: { type: 'string' } },
              },
              additionalProperties: false,
            },
          },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        const result = value && typeof value === 'object' ? value : { errors: 0, warnings: 0, files: [] };
        if (result.errors === 0 && result.warnings === 0) {
          return text('HoneyGUI: 所有 HML 通过校验，没有错误或警告。');
        }
        const lines = [`HoneyGUI: ${result.errors} 个错误，${result.warnings} 个警告`];
        for (const file of result.files) {
          lines.push(`- ${file.file}`);
          for (const error of file.errors) lines.push(`    E ${error}`);
          for (const warning of file.warnings) lines.push(`    W ${warning}`);
        }
        return text(lines.join('\n'));
      },
    },
    timeoutMs: 120000,
    async execute(args) {
      const dir = projectOf(args?.project);
      const report = await runEngine(dir, ['--no-code', '--no-romfs']);
      return summarizeValidation(report);
    },
  }), 'honeygui: validate tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_codegen',
    description:
      'Generate the C sources for a HoneyGUI project from its HML files (same generator as the designer\'s Generate Code). '
      + 'Writes src/ in the project directory and returns the file count plus any project-level issues.',
    parameters: {
      type: 'object',
      properties: {
        project: {
          type: 'string',
          description: 'Absolute project directory containing project.json. Defaults to the plugin workspace.',
        },
        assets: {
          type: 'boolean',
          description: 'Also convert assets/ and pack romfs into build/ (same as the VS Code extension). Defaults to true; '
            + 'set false for code only, which is faster and leaves build/ untouched.',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          files: { type: 'number' },
          durationMs: { type: 'number' },
          issues: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        const issues = value?.issues ?? [];
        const head = `HoneyGUI: 生成 ${value?.files ?? 0} 个文件（${value?.durationMs ?? 0} ms）`;
        return text(issues.length === 0 ? head : `${head}\n- 工程问题：\n  ${issues.slice(0, 10).join('\n  ')}`);
      },
    },
    timeoutMs: 180000,
    async execute(args) {
      const dir = projectOf(args?.project);
      // 默认与 VS Code 扩展一致：生成代码之后再转资源、打包 romfs；assets:false 只要代码
      const flags = args?.assets === false ? ['--no-romfs'] : [];
      const report = await runEngine(dir, flags);
      const codegen = report?.codegen ?? {};
      return {
        ok: report?.ok !== false && codegen.success !== false,
        files: Number(codegen.files ?? 0),
        durationMs: Number(codegen.durationMs ?? 0),
        issues: (codegen.issues ?? []).slice(0, 20).map(issue => `${issue.file}: ${issue.message}`),
      };
    },
  }), 'honeygui: codegen tool');

  /** 逐个探测编译依赖，返回缺失的工具名（空数组表示都就绪） */
  function missingBuildTools() {
    const probe = name => new Promise(resolve => {
      execFile(name, ['--version'], { windowsHide: true, timeout: 15000 }, error => resolve(!error));
    });
    return Promise.all(BUILD_TOOLS.map(name => probe(name).then(ok => (ok ? null : name))))
      .then(results => results.filter(Boolean));
  }

  /** 每个工程的编译/仿真任务状态，面板轮询 /api/simulate/status 读它 */
  const simulationJobs = new Map();

  function simulationStatus(dir) {
    const job = simulationJobs.get(dir);
    return job ? { ok: true, ...job } : { ok: true, state: 'idle' };
  }

  /**
   * 面板里「打开本地文件夹」：用 DSH 的 directoryPicker 服务弹系统原生对话框。
   *
   * 为什么不能像网页版那样调浏览器的 showDirectoryPicker：面板里的设计器是**跨源 iframe**
   * （DSH 在 58063，设计器在 39300+），Chrome 明确禁止在跨源子框架里弹文件选择器；就算能弹，
   * 浏览器给的是 FileSystemDirectoryHandle，拿不到宿主需要的绝对路径。所以由宿主编译器侧来选。
   */
  async function pickProjectDirectory() {
    let picker;
    try {
      picker = ctx.get('directoryPicker');
    } catch {
      picker = undefined;
    }
    if (!picker) {
      return { ok: false, error: '宿主没有提供目录选择能力（directoryPicker 未挂载）' };
    }
    if (typeof picker.capability !== 'function') {
      return { ok: false, error: '宿主的目录选择器接口不可用' };
    }
    const capability = picker.capability();
    if (!capability || capability.kind !== 'native') {
      return { ok: false, error: '当前目录选择器不是原生对话框，无法返回真实路径' };
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 180000);
      const picked = await capability.pick(controller.signal);
      clearTimeout(timer);
      if (!picked) {
        return { ok: false, error: '已取消选择' };
      }
      const resolved = path.resolve(String(picked));
      if (!isProject(resolved)) {
        return { ok: false, error: `${resolved} 下没有 project.json，不是 HoneyGUI 工程目录` };
      }
      return { ok: true, path: resolved };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 清理工程的生成物：普通清理删 build/ 和 src/ui；深度清理再删 src 下其余生成物，
   * 保留 src/user、src/callbacks 和入口文件（与 VS Code 版 SimulationRunner.clean 同规则）。
   * 清理前先停掉这个工程的仿真窗口，避免 Windows 上 gui.exe 占着 build/ 删不掉。
   */
  async function cleanProject(dir, options = {}) {
    if (!isProject(dir)) {
      return { ok: false, error: `${dir} 下没有 project.json，不是 HoneyGUI 工程目录` };
    }
    const deep = options.deep === true;
    stopSimulation(dir);
    const removed = [];
    const errors = [];
    const remove = (target, label) => {
      if (!fs.existsSync(target)) return;
      try {
        fs.rmSync(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
        removed.push(label);
      } catch (error) {
        errors.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    remove(path.join(dir, 'build'), 'build');
    const srcDir = path.join(dir, 'src');
    if (deep) {
      let entryFile = 'HoneyGUIEntry.c';
      try {
        const config = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
        if (config && typeof config.name === 'string' && config.name) entryFile = `${config.name}Entry.c`;
      } catch {
        // 用默认入口文件名
      }
      const preserve = new Set(['user', 'callbacks', entryFile]);
      if (fs.existsSync(srcDir)) {
        for (const name of fs.readdirSync(srcDir)) {
          if (preserve.has(name)) continue;
          remove(path.join(srcDir, name), `src/${name}`);
        }
      }
    } else {
      remove(path.join(srcDir, 'ui'), 'src/ui');
    }
    if (errors.length > 0) {
      return { ok: false, error: `部分文件删除失败：${errors.join('；')}`, removed };
    }
    return { ok: true, removed };
  }

  /** 正在转换资源的工程目录：同一工程同时只跑一次，重复点击直接拒绝 */
  const converting = new Set();

  /**
   * 面板「转换资源」：用包里的无头引擎把 assets/ 转成 build/ 下的二进制资源并打包 romfs，
   * 和 VS Code 扩展的 Convert Resource 一样，不生成代码、不编译。不需要 scons/gcc。
   */
  async function convertResources(dir) {
    if (!isProject(dir)) {
      return { ok: false, error: `${dir} 下没有 project.json，不是 HoneyGUI 工程目录` };
    }
    if (converting.has(dir)) {
      return { ok: false, error: '这个工程已经在转换资源' };
    }
    converting.add(dir);
    try {
      const report = await runEngine(dir, ['--no-code']);
      if (report?.ok === false) {
        return { ok: false, error: String(report.error ?? '资源转换失败') };
      }
      const assets = report?.assets ?? {};
      return {
        ok: true,
        artifacts: Array.isArray(assets.artifacts) ? assets.artifacts.length : 0,
        durationMs: Number(assets.durationMs ?? 0),
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    } finally {
      converting.delete(dir);
    }
  }

  /** 跑引擎的编译：先补脚手架，避免引擎把刚转换好的资源删掉（见 ensureSimScaffold） */
  function runBuild(dir) {
    ensureSimScaffold(dir, LIB_SIM);
    return runEngine(dir, ['--build', '--lib-sim', LIB_SIM], 900000);
  }

  /**
   * 面板「完整仿真」：用本机工具链编译，成功后启动原生仿真窗口（SDL）。
   * 等价于 VS Code 扩展里的构建 + 仿真；区别只是窗口开在桌面上，不嵌进面板。
   */
  async function startSimulation(dir, options = {}) {
    const running = simulationJobs.get(dir);
    if (running && running.state === 'building') {
      return { ok: false, state: 'building', error: '这个工程已经有编译在进行' };
    }
    if (!isProject(dir)) {
      throw new Error(`${dir} 下没有 project.json，不是 HoneyGUI 工程目录`);
    }
    const job = {
      state: 'building',
      startedAt: Date.now(),
      launch: options.launch !== false,
    };
    simulationJobs.set(dir, job);

    void (async () => {
      try {
        const missing = await missingBuildTools();
        if (missing.length > 0) {
          job.state = 'failed';
          job.error = `本机缺少 ${missing.join('、')}：`
            + missing.map(name => (name === 'scons' ? 'pip install scons' : '装 MinGW-w64 8.1.0 posix-sjlj 并加入 PATH')).join('；');
          return;
        }
        const report = await runBuild(dir);
        const build = report?.build ?? {};
        job.errors = Number(build.errors ?? 0);
        job.warnings = Number(build.warnings ?? 0);
        job.executable = String(build.executable ?? '');
        job.diagnostics = (build.diagnostics ?? [])
          .filter(item => item.severity === 'error')
          .slice(0, 10)
          .map(item => ({ file: String(item.file ?? ''), line: Number(item.line ?? 0), message: String(item.message ?? '') }));
        if (build.ok !== true) {
          job.state = 'failed';
          job.error = build.error ? String(build.error) : `编译失败：${job.errors} 个错误`;
          return;
        }
        // 编译途中点了停止：编完也不启动窗口
        job.state = job.cancelled ? 'stopped' : 'built';
      } catch (error) {
        job.state = 'failed';
        job.error = error instanceof Error ? error.message : String(error);
      } finally {
        job.finishedAt = Date.now();
      }
    })();

    return { ok: true, state: 'building', startedAt: job.startedAt };
  }

  /** 每个工程正在运行的仿真窗口 pid */
  const runningSimulators = new Map();
  /** 每个工程正在运行的仿真检查服务端口（hd_inspect.c 监听在 127.0.0.1） */
  const inspectPorts = new Map();
  /** 每个工程最近一次仿真的输出（内存里只留最后若干行，同时写 build/sim.log） */
  const simLogs = new Map();

  /** 内存里保留的日志行数；落盘的 sim.log 超过上限时只保留后半段 */
  const SIM_LOG_LINES = 2000;
  const SIM_LOG_FILE_MAX = 2 * 1024 * 1024;

  /** 去掉终端颜色控制符，给模型看的日志不需要它们 */
  const stripAnsi = value => String(value).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');

  /**
   * 收集仿真进程输出：按行进内存环形缓冲，并追加到 build/sim.log。
   * 文件超过上限时截掉前半段，防止长时间运行把磁盘写满。
   */
  function createSimLog(logPath) {
    // dropped：环形缓冲截掉的行数，让仿真视图按绝对行号增量取日志
    const log = { lines: [], partial: '', path: logPath, bytes: 0, dropped: 0, startedAt: Date.now() };
    try {
      fs.writeFileSync(logPath, '');
    } catch {
      log.path = '';
    }
    log.push = chunk => {
      const textChunk = stripAnsi(chunk.toString('utf8'));
      const parts = (log.partial + textChunk).split(/\r?\n/);
      log.partial = parts.pop() ?? '';
      for (const line of parts) {
        log.lines.push(line);
      }
      if (log.lines.length > SIM_LOG_LINES) {
        const excess = log.lines.length - SIM_LOG_LINES;
        log.lines.splice(0, excess);
        log.dropped += excess;
      }
      if (!log.path) return;
      try {
        fs.appendFileSync(log.path, textChunk);
        log.bytes += Buffer.byteLength(textChunk);
        if (log.bytes > SIM_LOG_FILE_MAX) {
          const content = fs.readFileSync(log.path);
          const kept = content.subarray(Math.floor(content.length / 2));
          fs.writeFileSync(log.path, kept);
          log.bytes = kept.length;
        }
      } catch {
        // 写日志失败不影响仿真
      }
    };
    return log;
  }

  /**
   * 仿真视图增量取日志：返回第 sinceLine 行之后的内容和新的行号。
   * 内存缓冲按行数截断过时，sinceLine 落在已丢弃的范围就从缓冲开头给。
   */
  function readSimLog(dir, sinceLine = 0) {
    const log = simLogs.get(dir);
    if (!log) {
      return { lines: [], next: 0, running: runningSimulators.has(dir), exitCode: -1 };
    }
    const all = log.lines;
    const first = log.dropped;
    const start = Math.max(0, Number(sinceLine) - first);
    return {
      lines: all.slice(start).slice(-500),
      next: first + all.length,
      running: runningSimulators.has(dir),
      exitCode: typeof log.exitCode === 'number' ? log.exitCode : -1,
    };
  }

  /**
   * 这个工程的仿真是否在运行：本插件启动的看进程表；手动启动的只有端口文件，
   * 文件可能是上次留下的，所以再问一次 /health 确认。
   */
  async function isSimRunning(dir) {
    if (runningSimulators.has(dir)) return true;
    if (!inspectPortOf(dir)) return false;
    try {
      const res = await simRequest(dir, 'GET', '/health', undefined, 800);
      return res.status === 200;
    } catch {
      return false;
    }
  }

  /**
   * 工程的仿真检查端口：先用本插件启动时记下的，没有就读 build/hd_inspect.port
   * （在终端里手动运行 HONEYGUI_INSPECT_PORT=0 ./gui.exe 时也能找到）。
   */
  function inspectPortOf(dir) {
    const known = inspectPorts.get(dir);
    if (known) return known;
    try {
      const value = Number(fs.readFileSync(path.join(dir, 'build', 'hd_inspect.port'), 'utf8').trim());
      return Number.isInteger(value) && value > 0 && value < 65536 ? value : 0;
    } catch {
      return 0;
    }
  }

  /** 挑一个本机空闲端口给仿真检查服务，仿真进程通过 HONEYGUI_INSPECT_PORT 读它 */
  function pickFreePort() {
    return new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        const port = address && typeof address === 'object' ? address.port : 0;
        server.close(() => resolve(port));
      });
    });
  }

  /**
   * 启动已编译好的仿真窗口。拆成两步是为了让"取消"真的有效：
   * 面板停止时不再调这里，就不会有窗口冒出来。
   */
  async function launchSimulation(dir) {
    const job = simulationJobs.get(dir);
    if (!job || job.state !== 'built' || !job.executable) {
      return { ok: false, error: '还没有可启动的产物，先编译' };
    }
    const exePath = path.join(dir, job.executable);
    if (!fs.existsSync(exePath)) {
      return { ok: false, error: `找不到产物 ${exePath}` };
    }
    // 同一个工程同时只开一个仿真窗口：上一次的先关掉（和 VS Code 扩展一致）
    killSimulator(dir);
    const inspectPort = await pickFreePort().catch(() => 0);
    const cwd = path.dirname(exePath);
    if (inspectPort > 0) {
      try { fs.rmSync(path.join(cwd, 'hd_inspect.port'), { force: true }); } catch { /* ignore */ }
    }
    // 原生窗口：detached，关掉插件后窗口仍可继续。
    // stdout/stderr 接到插件里收日志；stdin 保持一个不写数据的管道——仿真里的命令行
    // shell 会读 stdin，给它空设备会读到 EOF 后不停输出「Command is too long」刷屏。
    const log = createSimLog(path.join(cwd, 'sim.log'));
    simLogs.set(dir, log);
    const child = spawn(exePath, [], {
      cwd,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: false,
      env: inspectPort > 0
        ? { ...process.env, HONEYGUI_INSPECT_PORT: String(inspectPort), SDL_STDIO_REDIRECT: '0' }
        : { ...process.env, SDL_STDIO_REDIRECT: '0' },
    });
    child.stdout?.on('data', log.push);
    child.stderr?.on('data', log.push);
    child.stdin?.on('error', () => undefined);
    child.on('error', error => log.push(Buffer.from(`[honeygui] failed to start simulator: ${error.message}\n`)));
    child.unref();
    job.state = 'running';
    job.pid = child.pid ?? null;
    job.inspectPort = inspectPort > 0 ? inspectPort : 0;
    runningSimulators.set(dir, job.pid);
    if (inspectPort > 0) inspectPorts.set(dir, inspectPort);
    child.on('exit', (code, signal) => {
      log.push(Buffer.from(`\n[honeygui] simulator exited (${signal ? `signal ${signal}` : `code ${code}`})\n`));
      log.exitedAt = Date.now();
      log.exitCode = code;
      if (runningSimulators.get(dir) === job.pid) {
        runningSimulators.delete(dir);
        inspectPorts.delete(dir);
      }
      if (job.state === 'running') job.state = 'exited';
    });
    return {
      ok: true,
      state: 'running',
      pid: job.pid,
      executable: job.executable,
      inspectPort: job.inspectPort,
    };
  }

  /**
   * 关掉工程的仿真窗口。Windows 用 taskkill /T 连子进程一起结束（SDL 窗口进程），
   * 其他平台发 SIGTERM。进程已经退出时什么都不做。
   * @returns {boolean} 是否找到了正在运行的窗口
   */
  function killSimulator(dir) {
    const pid = runningSimulators.get(dir);
    if (!pid) return false;
    runningSimulators.delete(dir);
    inspectPorts.delete(dir);
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => undefined);
      } else {
        process.kill(pid, 'SIGTERM');
      }
    } catch {
      // 已经退出
    }
    return true;
  }

  /** 面板点「停止」：关掉仿真窗口；还在编译时标记取消，编译完不再启动 */
  function stopSimulation(dir) {
    const job = simulationJobs.get(dir);
    if (job && job.state === 'building') job.cancelled = true;
    const stopped = killSimulator(dir);
    if (job && (job.state === 'running' || job.state === 'built')) job.state = 'stopped';
    return { ok: true, stopped };
  }

  // ---------------------------------------------------------------------------
  // 运行时检查（hd_inspect.c）：仿真进程内的本机 HTTP 服务，读控件树 / 注入触摸 / 截图
  // ---------------------------------------------------------------------------

  /** 向仿真检查服务发一次 HTTP 请求；返回 { status, headers, body:Buffer } */
  function simRequest(dir, method, urlPath, payload, timeoutMs = 15000) {
    const port = inspectPortOf(dir);
    if (!port) {
      return Promise.reject(new Error('仿真没有在运行（检查端口未开启）：先启动仿真'));
    }
    return new Promise((resolve, reject) => {
      const data = payload === undefined ? null : Buffer.from(JSON.stringify(payload), 'utf8');
      const headers = data
        ? { 'Content-Type': 'application/json', 'Content-Length': String(data.length) }
        : {};
      const req = http.request({ host: '127.0.0.1', port, path: urlPath, method, headers, timeout: timeoutMs }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('timeout', () => req.destroy(new Error('仿真检查服务响应超时')));
      req.on('error', reject);
      if (data) req.write(data);
      req.end();
    });
  }

  /** 等仿真检查服务就绪（进程刚启动时需要几百毫秒）并返回 /health 结果 */
  async function ensureSimReady(dir, timeoutMs = 8000) {
    if (!inspectPortOf(dir)) {
      throw new Error('仿真没有在运行：先调用 honeygui_simulate 编译并启动仿真');
    }
    // 端口只来自 build/hd_inspect.port（不是本插件启动的）时，文件可能是上次留下的：
    // 连不上就别等满超时
    if (!inspectPorts.get(dir)) timeoutMs = Math.min(timeoutMs, 2000);
    const deadline = Date.now() + timeoutMs;
    let lastError;
    while (Date.now() < deadline) {
      try {
        const res = await simRequest(dir, 'GET', '/health', undefined, 1500);
        if (res.status === 200) return JSON.parse(res.body.toString('utf8'));
      } catch (error) {
        lastError = error;
      }
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error(`连不上仿真检查服务：${lastError instanceof Error ? lastError.message : '超时'}`);
  }

  /** 发 JSON 请求并解开响应；非 200 或带 error 字段时抛错 */
  async function simJson(dir, method, urlPath, payload) {
    const res = await simRequest(dir, method, urlPath, payload);
    const textBody = res.body.toString('utf8');
    let parsed;
    try { parsed = JSON.parse(textBody); } catch { parsed = undefined; }
    if (res.status !== 200 || !parsed || parsed.error) {
      const code = parsed?.error?.code ?? `HTTP_${res.status}`;
      const message = parsed?.error?.message ?? textBody.slice(0, 200);
      const error = new Error(`${code}: ${message}`);
      error.code = code;
      throw error;
    }
    return parsed;
  }

  /** 从仿真读一份完整控件树快照 */
  async function simStateSnapshot(dir, query = '') {
    const state = await simJson(dir, 'GET', `/state${query ? `?${query}` : ''}`);
    return state;
  }

  /** 把树拍平成 key → 节点，用于对比动作前后的变化 */
  function snapshotIndex(snapshot) {
    const map = new Map();
    const rootNode = snapshot?.root;
    if (!rootNode || typeof rootNode !== 'object') return map;
    const counts = new Map();
    const walk = (node, nodePath) => {
      if (!node || typeof node !== 'object') return;
      const id = typeof node.id === 'string' ? node.id : '';
      const base = id ? `id:${id}` : `path:${nodePath}`;
      const seen = counts.get(base) ?? 0;
      counts.set(base, seen + 1);
      const key = seen === 0 ? base : `${base}#${seen}`;
      map.set(key, { node, path: nodePath });
      const children = Array.isArray(node.children) ? node.children : [];
      children.forEach((child, index) => walk(child, nodePath ? `${nodePath}.${index}` : String(index)));
    };
    walk(rootNode, '');
    return map;
  }

  function summaryOfNode(entry) {
    const node = entry.node ?? {};
    const rect = Array.isArray(node.rect) ? node.rect.map(Number) : [0, 0, 0, 0];
    return {
      key: entry.path ? `${entry.path}|${String(node.id ?? '')}` : String(node.id ?? ''),
      id: String(node.id ?? ''),
      type: String(node.type ?? ''),
      rect,
      text: String(node.text ?? ''),
    };
  }

  function diffSnapshots(before, after, limit = 40) {
    const a = snapshotIndex(before);
    const b = snapshotIndex(after);
    const added = [];
    const removed = [];
    const changed = [];
    for (const [key, entry] of b) {
      if (!a.has(key) && added.length < limit) added.push(summaryOfNode(entry));
    }
    for (const [key, entry] of a) {
      if (!b.has(key)) {
        if (removed.length < limit) removed.push(summaryOfNode(entry));
        continue;
      }
      const na = entry.node;
      const nb = b.get(key).node;
      const fields = [
        ['rect', JSON.stringify(na.rect ?? []), JSON.stringify(nb.rect ?? [])],
        ['hidden', String(na.hidden === true), String(nb.hidden === true)],
        ['active', String(na.active === true), String(nb.active === true)],
        ['text', String(na.text ?? ''), String(nb.text ?? '')],
        ['opacity', String(na.opacity ?? ''), String(nb.opacity ?? '')],
      ];
      const changes = fields.filter(([, p, q]) => p !== q).map(([field, p, q]) => ({
        key: entry.path ? `${entry.path}|${String(na.id ?? '')}` : String(na.id ?? ''),
        id: String(na.id ?? ''),
        field,
        before: p,
        after: q,
      }));
      for (const change of changes) {
        if (changed.length >= limit) break;
        changed.push(change);
      }
    }
    return { added, removed, changed };
  }

  /** 最小 PNG 编码：逐行 filter=0 + zlib 压缩（RGBA8888 输入） */
  function encodePng(width, height, rgba) {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c;
    }
    const crc32 = buffer => {
      let c = 0xFFFFFFFF;
      for (let i = 0; i < buffer.length; i++) {
        c = table[(c ^ buffer[i]) & 0xFF] ^ (c >>> 8);
      }
      return (c ^ 0xFFFFFFFF) >>> 0;
    };
    const chunk = (type, data) => {
      const typeBuf = Buffer.from(type, 'ascii');
      const length = Buffer.alloc(4);
      length.writeUInt32BE(data.length, 0);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
      return Buffer.concat([length, typeBuf, data, crc]);
    };
    const stride = width * 4;
    const raw = Buffer.alloc((stride + 1) * height);
    for (let y = 0; y < height; y++) {
      raw[y * (stride + 1)] = 0;
      rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;   // bit depth
    ihdr[9] = 6;   // RGBA
    const signature = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    return Buffer.concat([
      signature,
      chunk('IHDR', ihdr),
      chunk('IDAT', zlib.deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  }

  /** 编译并启动仿真（和面板「完整仿真」同一条链路），返回 pid 与检查端口 */
  async function buildAndLaunch(dir) {
    const missing = await missingBuildTools();
    if (missing.length > 0) {
      const hints = {
        scons: 'pip install scons',
        gcc: process.platform === 'win32' ? '装 MinGW-w64 8.1.0（posix-sjlj）并把 bin 加入 PATH' : 'apt install build-essential',
      };
      return {
        ok: false,
        state: 'failed',
        error: `本机缺少 ${missing.join('、')}：${missing.map(name => hints[name] ?? name).join('；')}`,
        hint: `本机缺少 ${missing.join('、')}：${missing.map(name => hints[name] ?? name).join('；')}`,
      };
    }
    const running = simulationJobs.get(dir);
    if (running && running.state === 'building') {
      return { ok: false, state: 'building', error: '这个工程已经有编译在进行', hint: '' };
    }
    const job = { state: 'building', startedAt: Date.now(), launch: false };
    simulationJobs.set(dir, job);
    try {
      const report = await runBuild(dir);
      const build = report?.build ?? {};
      job.errors = Number(build.errors ?? 0);
      job.warnings = Number(build.warnings ?? 0);
      job.executable = String(build.executable ?? '');
      if (build.ok !== true) {
        job.state = 'failed';
        job.error = build.error ? String(build.error) : `编译失败：${job.errors} 个错误`;
        return {
          ok: false,
          state: 'failed',
          error: job.error,
          hint: job.error,
        };
      }
      job.state = 'built';
      const launched = await launchSimulation(dir);
      if (!launched.ok) {
        return { ok: false, state: 'failed', error: String(launched.error ?? '启动仿真失败'), hint: String(launched.error ?? '') };
      }
      return { ok: true, state: 'running', error: '', hint: '' };
    } catch (error) {
      job.state = 'failed';
      job.error = error instanceof Error ? error.message : String(error);
      return { ok: false, state: 'failed', error: job.error, hint: job.error };
    } finally {
      job.finishedAt = Date.now();
    }
  }

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_build',
    description:
      'Compile a HoneyGUI project with the local toolchain (SCons + gcc/g++), the same build the VS Code extension runs '
      + 'before its simulation: generate C, convert assets into build/, then link the simulator executable. Both scons and '
      + 'gcc must be on PATH; the result reports missing tools instead of failing obscurely. Diagnostics are parsed from '
      + 'the compiler output with the same parser the extension uses.',
    parameters: {
      type: 'object',
      properties: {
        project: {
          type: 'string',
          description: 'Absolute project directory containing project.json. Defaults to the plugin workspace.',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          errors: { type: 'number' },
          warnings: { type: 'number' },
          durationMs: { type: 'number' },
          executable: { type: 'string' },
          diagnostics: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                file: { type: 'string' },
                line: { type: 'number' },
                severity: { type: 'string' },
                message: { type: 'string' },
              },
              additionalProperties: false,
            },
          },
          hint: { type: 'string' },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        if (value?.hint) {
          return text(`HoneyGUI: 没法编译——${value.hint}`);
        }
        const head = value?.ok
          ? `HoneyGUI: 编译成功（${value.errors ?? 0} 错误 / ${value.warnings ?? 0} 警告，${value.durationMs ?? 0} ms）`
          : `HoneyGUI: 编译失败（${value?.errors ?? 0} 错误 / ${value?.warnings ?? 0} 警告）`;
        const lines = [head];
        if (value?.executable) {
          lines.push(`- 产物：${value.executable}`);
        }
        const problems = (value?.diagnostics ?? []).filter(item => item.severity !== 'note');
        for (const item of problems.slice(0, 12)) {
          lines.push(`- ${item.severity === 'error' ? 'E' : 'W'} ${item.file || '(未知文件)'}:${item.line ?? 0} ${item.message}`);
        }
        if (problems.length > 12) {
          lines.push(`- …… 其余 ${problems.length - 12} 条略`);
        }
        return text(lines.join('\n'));
      },
    },
    timeoutMs: 900000,
    async execute(args) {
      const dir = projectOf(args?.project);
      if (!handle.ready) {
        throw new Error('设计服务还在启动，稍后重试');
      }
      if (!fs.existsSync(LIB_SIM)) {
        return { ok: false, errors: 0, warnings: 0, durationMs: 0, executable: '', diagnostics: [], hint: `包里缺少仿真工具链目录 ${LIB_SIM}（重新 npm run build 同步产物）` };
      }
      const missing = await missingBuildTools();
      if (missing.length > 0) {
        const hints = {
          scons: 'pip install scons',
          gcc: process.platform === 'win32' ? '装 MinGW-w64 8.1.0（posix-sjlj）并把 bin 加入 PATH' : 'apt install build-essential',
        };
        return {
          ok: false, errors: 0, warnings: 0, durationMs: 0, executable: '', diagnostics: [],
          hint: `本机缺少 ${missing.join('、')}：${missing.map(name => hints[name] ?? name).join('；')}`,
        };
      }
      const report = await runBuild(dir);
      const build = report?.build ?? {};
      return {
        ok: build.ok === true,
        errors: Number(build.errors ?? 0),
        warnings: Number(build.warnings ?? 0),
        durationMs: Number(build.durationMs ?? 0),
        executable: String(build.executable ?? ''),
        diagnostics: (build.diagnostics ?? []).slice(0, 40).map(item => ({
          file: String(item.file ?? ''),
          line: Number(item.line ?? 0),
          severity: String(item.severity ?? 'error'),
          message: String(item.message ?? ''),
        })),
        hint: build.error ? String(build.error) : '',
      };
    },
  }), 'honeygui: build tool');

  // ---------------------------------------------------------------------------
  // 运行时检查工具：让 AI 自己在仿真里验证（读控件树 / 点击 / 等稳定 / 截图）
  // ---------------------------------------------------------------------------

  const projectParam = {
    type: 'string',
    description: 'Absolute project directory containing project.json. Defaults to the plugin workspace.',
  };

  const diffNodeSchema = {
    type: 'object',
    properties: {
      key: { type: 'string' },
      id: { type: 'string' },
      type: { type: 'string' },
      rect: { type: 'array', items: { type: 'number' } },
      text: { type: 'string' },
    },
    additionalProperties: false,
  };

  const gestureOutputSchema = {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      viewBefore: { type: 'string' },
      viewAfter: { type: 'string' },
      viewChanged: { type: 'boolean' },
      targetId: { type: 'string' },
      targetHit: { type: 'string' },
      targetCenter: { type: 'array', items: { type: 'number' } },
      settledStable: { type: 'boolean' },
      settledFrames: { type: 'number' },
      settledMs: { type: 'number' },
      settledFps: { type: 'number' },
      added: { type: 'array', items: diffNodeSchema },
      removed: { type: 'array', items: diffNodeSchema },
      changed: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            key: { type: 'string' },
            id: { type: 'string' },
            field: { type: 'string' },
            before: { type: 'string' },
            after: { type: 'string' },
          },
          additionalProperties: false,
        },
      },
    },
    additionalProperties: false,
  };

  function renderGesture(label, value) {
    const lines = [`HoneyGUI: ${label}完成${value?.targetHit ? `（命中 ${value.targetHit}）` : ''}`];
    if (value?.viewChanged) {
      lines.push(`- 页面切换：${value.viewBefore || '(空)'} → ${value.viewAfter || '(空)'}`);
    } else {
      lines.push(`- 当前页面：${value?.viewAfter || '(空)'}`);
    }
    lines.push(`- 稳定：${value?.settledStable ? '是' : '否'}（${value?.settledMs ?? 0} ms，${value?.settledFrames ?? 0} 帧）`);
    const added = value?.added ?? [];
    const removed = value?.removed ?? [];
    const changed = value?.changed ?? [];
    if (added.length === 0 && removed.length === 0 && changed.length === 0) {
      lines.push('- 画面控件树没有变化');
    }
    for (const item of added.slice(0, 12)) lines.push(`+ 新增 ${item.id || '(无名)'} · ${item.type} @ [${item.rect.join(',')}]${item.text ? ` "${item.text}"` : ''}`);
    for (const item of removed.slice(0, 12)) lines.push(`- 移除 ${item.id || '(无名)'} · ${item.type}`);
    for (const item of changed.slice(0, 20)) lines.push(`~ ${item.id || '(无名)'} ${item.field}: ${item.before} → ${item.after}`);
    return text(lines.join('\n'));
  }

  async function runGestureCommand(dir, pathUrl, payload) {
    await ensureSimReady(dir);
    const before = await simStateSnapshot(dir);
    const result = await simJson(dir, 'POST', pathUrl, payload);
    const after = await simStateSnapshot(dir);
    const diff = diffSnapshots(before, after);
    return {
      ok: true,
      viewBefore: String(before.view ?? ''),
      viewAfter: String(after.view ?? ''),
      viewChanged: String(before.view ?? '') !== String(after.view ?? ''),
      targetId: String(result.target?.id ?? ''),
      targetHit: String(result.target?.hit ?? ''),
      targetCenter: Array.isArray(result.target?.center) ? result.target.center.map(Number) : [0, 0],
      settledStable: result.settled?.stable === true,
      settledFrames: Number(result.settled?.frames ?? 0),
      settledMs: Number(result.settled?.ms ?? 0),
      settledFps: Number(result.settled?.fps ?? 0),
      added: diff.added,
      removed: diff.removed,
      changed: diff.changed,
    };
  }

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_simulate',
    description:
      'Compile a HoneyGUI project with the local toolchain and launch the simulator window with its runtime inspect server. '
      + 'After this succeeds, honeygui_sim_state / tap / drag / screenshot work against the running simulator. '
      + 'Use it to verify runtime behaviour (layout, navigation, callbacks) instead of only compiling.',
    parameters: {
      type: 'object',
      properties: { project: projectParam },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          state: { type: 'string' },
          error: { type: 'string' },
          hint: { type: 'string' },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        if (value?.ok) return text('HoneyGUI: 仿真已启动，可以读取控件树、注入点击或截图。');
        return text(`HoneyGUI: 仿真没有启动——${value?.hint || value?.error || '未知错误'}`);
      },
    },
    timeoutMs: 900000,
    async execute(args) {
      const dir = projectOf(args?.project);
      return buildAndLaunch(dir);
    },
  }), 'honeygui: simulate tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_sim_state',
    description:
      'Read the live widget tree from the running simulator: current view, screen size, draw frame counter, whether the screen '
      + 'is stable, and every widget with its absolute screen rect, parent-relative rect, hidden/active flags, opacity and text. '
      + 'Optional id returns the matching subtree(s); depth limits the levels; visibleOnly=1 drops hidden subtrees. '
      + 'Use it to check what the running UI really shows instead of guessing from HML.',
    parameters: {
      type: 'object',
      properties: {
        project: projectParam,
        id: { type: 'string', description: 'Only return widgets whose id matches this name (all matches under matches).' },
        depth: { type: 'number', description: 'Maximum levels to include below the returned nodes; omit for the whole tree.' },
        visibleOnly: { type: 'boolean', description: 'Skip hidden widgets and their subtrees. Default false.' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          view: { type: 'string' },
          width: { type: 'number' },
          height: { type: 'number' },
          frame: { type: 'number' },
          stable: { type: 'boolean' },
          state: { type: 'string' },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        const count = typeof value?.state === 'string' ? (value.state.match(/"type":/g) ?? []).length : 0;
        return text(`HoneyGUI: 仿真状态（页面 ${value?.view || '(空)'}，${value?.width ?? 0}×${value?.height ?? 0}，帧 ${value?.frame ?? 0}，`
          + `${value?.stable ? '画面稳定' : '画面在变化'}，${count} 个节点）`);
      },
    },
    timeoutMs: 30000,
    async execute(args) {
      const dir = projectOf(args?.project);
      await ensureSimReady(dir);
      const query = new URLSearchParams();
      if (args?.id) query.set('id', String(args.id));
      if (Number.isFinite(args?.depth) && args.depth >= 0) query.set('depth', String(Math.floor(args.depth)));
      if (args?.visibleOnly === true) query.set('visibleOnly', '1');
      const state = await simStateSnapshot(dir, query.toString());
      return {
        ok: true,
        view: String(state.view ?? ''),
        width: Number(state.screen?.width ?? 0),
        height: Number(state.screen?.height ?? 0),
        frame: Number(state.frame ?? 0),
        stable: state.stable === true,
        state: JSON.stringify(state),
      };
    },
  }), 'honeygui: sim state tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_sim_tap',
    description:
      'Tap a widget in the running simulator: give its id (center of its absolute rect) or x/y screen coordinates. '
      + 'Sends touch down/up through the same path as real touch input, waits for the screen to settle, and returns the target, '
      + 'settle info, current view and the widget-tree diff (added/removed/changed nodes) caused by the tap. '
      + 'Use it to verify navigation, callbacks and layout changes after editing HML.',
    parameters: {
      type: 'object',
      properties: {
        project: projectParam,
        id: { type: 'string', description: 'Widget id to tap (center of its on-screen rect).' },
        x: { type: 'number', description: 'Screen x coordinate, used with y when id is omitted.' },
        y: { type: 'number', description: 'Screen y coordinate, used with x when id is omitted.' },
        holdMs: { type: 'number', description: 'Optional hold duration between touch down and up, in ms.' },
      },
      additionalProperties: false,
    },
    output: { schema: gestureOutputSchema, render(_args, value) { return renderGesture('点击', value); } },
    timeoutMs: 30000,
    async execute(args) {
      const dir = projectOf(args?.project);
      const payload = {};
      if (args?.id) payload.id = String(args.id);
      const hasXY = Number.isFinite(args?.x) && Number.isFinite(args?.y);
      if (hasXY) {
        payload.x = Math.round(Number(args.x));
        payload.y = Math.round(Number(args.y));
      }
      if (!payload.id && !hasXY) {
        throw new Error('honeygui_sim_tap 需要 id，或同时给出 x 和 y');
      }
      if (Number.isFinite(args?.holdMs)) payload.holdMs = Math.round(Number(args.holdMs));
      return runGestureCommand(dir, '/tap', payload);
    },
  }), 'honeygui: sim tap tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_sim_drag',
    description:
      'Drag in the running simulator from one point (widget id or x/y) to another, waiting for the screen to settle. '
      + 'Returns the target, settle info, current view and the widget-tree diff. Use it to verify sliders, lists, swipes and swipe-to-switch views.',
    parameters: {
      type: 'object',
      properties: {
        project: projectParam,
        fromId: { type: 'string', description: 'Widget id to start the drag from (its center).' },
        fromX: { type: 'number', description: 'Start x (with fromY) when fromId is omitted.' },
        fromY: { type: 'number', description: 'Start y (with fromX) when fromId is omitted.' },
        toId: { type: 'string', description: 'Widget id to end the drag on (its center).' },
        toX: { type: 'number', description: 'End x (with toY) when toId is omitted.' },
        toY: { type: 'number', description: 'End y (with toX) when toId is omitted.' },
        durationMs: { type: 'number', description: 'Drag duration in ms. Default 200.' },
      },
      additionalProperties: false,
    },
    output: { schema: gestureOutputSchema, render(_args, value) { return renderGesture('拖拽', value); } },
    timeoutMs: 30000,
    async execute(args) {
      const dir = projectOf(args?.project);
      let from;
      if (args?.fromId) from = { id: String(args.fromId) };
      else if (Number.isFinite(args?.fromX) && Number.isFinite(args?.fromY)) from = { x: Math.round(Number(args.fromX)), y: Math.round(Number(args.fromY)) };
      else throw new Error('honeygui_sim_drag 需要 fromId，或同时给出 fromX 和 fromY');
      let to;
      if (args?.toId) to = { id: String(args.toId) };
      else if (Number.isFinite(args?.toX) && Number.isFinite(args?.toY)) to = { x: Math.round(Number(args.toX)), y: Math.round(Number(args.toY)) };
      else throw new Error('honeygui_sim_drag 需要 toId，或同时给出 toX 和 toY');
      const payload = { from, to };
      if (Number.isFinite(args?.durationMs)) payload.durationMs = Math.max(1, Math.round(Number(args.durationMs)));
      return runGestureCommand(dir, '/drag', payload);
    },
  }), 'honeygui: sim drag tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_sim_wait',
    description:
      'Wait in the running simulator: either a fixed number of milliseconds, or until the screen stops changing (settle) '
      + 'with a timeout. Use settle to let animations or timers finish before reading state or taking a screenshot.',
    parameters: {
      type: 'object',
      properties: {
        project: projectParam,
        ms: { type: 'number', description: 'Fixed wait in milliseconds.' },
        settle: { type: 'boolean', description: 'Wait until the screen stops redrawing.' },
        timeoutMs: { type: 'number', description: 'Timeout for settle in ms. Default 2000.' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          waitedMs: { type: 'number' },
          settledStable: { type: 'boolean' },
          settledFrames: { type: 'number' },
          settledMs: { type: 'number' },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        return text(`HoneyGUI: 等待完成（${value?.waitedMs ?? value?.settledMs ?? 0} ms${value?.settledStable === false ? '，画面仍在变化' : ''}）`);
      },
    },
    timeoutMs: 30000,
    async execute(args) {
      const dir = projectOf(args?.project);
      await ensureSimReady(dir);
      const payload = args?.settle === true
        ? { settle: true, timeoutMs: Number.isFinite(args?.timeoutMs) ? Math.max(1, Math.round(Number(args.timeoutMs))) : 2000 }
        : { ms: Number.isFinite(args?.ms) ? Math.max(0, Math.round(Number(args.ms))) : 0 };
      const result = await simJson(dir, 'POST', '/wait', payload);
      const settled = result.settled;
      return {
        ok: true,
        waitedMs: Number(result.waitedMs ?? settled?.ms ?? 0),
        settledStable: settled ? settled.stable === true : true,
        settledFrames: Number(settled?.frames ?? 0),
        settledMs: Number(settled?.ms ?? 0),
      };
    },
  }), 'honeygui: sim wait tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_sim_screenshot',
    description:
      'Capture the running simulator frame (whole screen, one widget by id, or an x,y,w,h rect) and save it as a PNG file '
      + 'under the project. Prefer honeygui_sim_state for layout/logic checks (text only); use a screenshot when pixels matter: '
      + 'custom drawing, images, fonts, styles, effects. The returned path can be opened with the Read tool.',
    parameters: {
      type: 'object',
      properties: {
        project: projectParam,
        id: { type: 'string', description: 'Capture only the on-screen rect of this widget.' },
        rect: { type: 'string', description: 'Capture only this rect, formatted as x,y,w,h.' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          path: { type: 'string' },
          width: { type: 'number' },
          height: { type: 'number' },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        return text(`HoneyGUI: 已截图 ${value?.width ?? 0}×${value?.height ?? 0} → ${value?.path ?? ''}`);
      },
    },
    timeoutMs: 30000,
    async execute(args) {
      const dir = projectOf(args?.project);
      await ensureSimReady(dir);
      const query = new URLSearchParams();
      if (args?.id) query.set('id', String(args.id));
      if (args?.rect) query.set('rect', String(args.rect));
      const urlPath = `/screenshot${query.toString() ? `?${query.toString()}` : ''}`;
      const res = await simRequest(dir, 'GET', urlPath);
      if (res.status !== 200 || !String(res.headers['content-type'] ?? '').startsWith('application/octet-stream')) {
        let message = `HTTP_${res.status}`;
        try {
          const parsed = JSON.parse(res.body.toString('utf8'));
          message = `${parsed?.error?.code ?? message}: ${parsed?.error?.message ?? ''}`;
        } catch { /* not JSON */ }
        throw new Error(message);
      }
      const width = Number(res.headers['x-width'] ?? 0);
      const height = Number(res.headers['x-height'] ?? 0);
      if (!(width > 0 && height > 0) || res.body.length < width * height * 4) {
        throw new Error('仿真返回的帧数据不完整');
      }
      const png = encodePng(width, height, res.body);
      const outDir = path.join(dir, '.honeygui', 'sim');
      fs.mkdirSync(outDir, { recursive: true });
      const file = path.join(outDir, `shot-${Date.now()}.png`);
      fs.writeFileSync(file, png);
      return { ok: true, path: file, width, height };
    },
  }), 'honeygui: sim screenshot tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_sim_log',
    description:
      'Read the output of the simulator started by this plugin (gui_log / printf from the engine and the project C code): '
      + 'the last lines, optionally filtered by a substring, plus whether the simulator is still running and its exit code. '
      + 'Use it to check runtime errors, assertions ("assertion failed"), missing views or resources, and your own debug prints '
      + 'after honeygui_simulate, a tap or a drag.',
    parameters: {
      type: 'object',
      properties: {
        project: projectParam,
        lines: { type: 'number', description: 'How many of the last lines to return. Default 80, max 500.' },
        grep: { type: 'string', description: 'Only return lines containing this text (case-insensitive).' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          running: { type: 'boolean' },
          exitCode: { type: 'number' },
          total: { type: 'number' },
          path: { type: 'string' },
          lines: { type: 'array', items: { type: 'string' } },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        const lines = value?.lines ?? [];
        const state = value?.running ? '运行中' : (typeof value?.exitCode === 'number' && value.exitCode >= 0 ? `已退出（code ${value.exitCode}）` : '未运行');
        const head = `HoneyGUI: 仿真日志（${state}，返回 ${lines.length} / ${value?.total ?? 0} 行）`;
        return text(lines.length > 0 ? `${head}\n${lines.join('\n')}` : `${head}\n（没有日志）`);
      },
    },
    timeoutMs: 15000,
    async execute(args) {
      const dir = projectOf(args?.project);
      const limit = Math.max(1, Math.min(500, Number.isFinite(args?.lines) ? Math.floor(Number(args.lines)) : 80));
      const needle = args?.grep ? String(args.grep).toLowerCase() : '';
      const log = simLogs.get(dir);
      let all;
      let logPath = path.join(dir, 'build', 'sim.log');
      if (log) {
        all = log.partial ? [...log.lines, log.partial] : [...log.lines];
        logPath = log.path || logPath;
      } else {
        // 插件重载后内存里没有了：退回读上一次落盘的日志
        try {
          all = stripAnsi(fs.readFileSync(logPath, 'utf8')).split(/\r?\n/);
        } catch {
          all = [];
        }
      }
      const filtered = (needle ? all.filter(line => line.toLowerCase().includes(needle)) : all)
        .filter(line => line.trim() !== '');
      return {
        ok: true,
        running: runningSimulators.has(dir),
        exitCode: log && typeof log.exitCode === 'number' ? log.exitCode : -1,
        total: filtered.length,
        path: fs.existsSync(logPath) ? logPath : '',
        lines: filtered.slice(-limit).map(line => (line.length > 400 ? `${line.slice(0, 400)}…` : line)),
      };
    },
  }), 'honeygui: sim log tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_selection',
    description:
      'Read the live selection in the HoneyDesigner panel: the open HML file, every selected component with its type, '
      + 'name, parent and on-canvas geometry, and whether the project has unsaved changes. The snapshot comes from the '
      + 'designer’s in-memory state, so it includes edits that are not saved yet. Returns available=false when the panel '
      + 'has not reported anything (panel closed, or nothing clicked since it opened).',
    parameters: {
      type: 'object',
      properties: {
        project: {
          type: 'string',
          description: 'Absolute project directory containing project.json. Defaults to the plugin workspace.',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          available: { type: 'boolean' },
          project: { type: 'string' },
          file: { type: 'string' },
          page: {
            type: 'object',
            properties: {
              // 空串表示「没有页面 / 不是入口页」：工具 schema 不接受 null 类型数组
              viewId: { type: 'string' },
              entry: { type: 'boolean' },
            },
            additionalProperties: false,
          },
          selected: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                type: { type: 'string' },
                // 顶层控件的父级是空串
                parent: { type: 'string' },
                x: { type: 'number' },
                y: { type: 'number' },
                width: { type: 'number' },
                height: { type: 'number' },
              },
              additionalProperties: false,
            },
          },
          dirty: { type: 'boolean' },
          ageMs: { type: 'number' },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        if (!value?.available) {
          return text('HoneyGUI: 还没拿到选区——面板没打开，或打开后还没点选任何控件。');
        }
        const selected = value.selected ?? [];
        if (selected.length === 0) {
          return text(`HoneyGUI: 当前没有选中控件（文件 ${value.file || '未知'}${value.dirty ? '，有未保存改动' : ''}）。`);
        }
        const lines = [
          `HoneyGUI: 选中 ${selected.length} 个控件（文件 ${value.file || '未知'}${value.dirty ? '，有未保存改动' : ''}）`,
        ];
        for (const item of selected) {
          lines.push(`- ${item.id} · ${item.type}${item.name && item.name !== item.id ? ` · ${item.name}` : ''}`
            + ` @ (${item.x},${item.y}) ${item.width}×${item.height}`
            + `${item.parent ? ` · 父级 ${item.parent}` : ''}`);
        }
        if (typeof value.ageMs === 'number' && value.ageMs > 30000) {
          lines.push(`（注意：这份选区是 ${Math.round(value.ageMs / 1000)} 秒前的，面板可能已经变化）`);
        }
        return text(lines.join('\n'));
      },
    },
    timeoutMs: 15000,
    async execute(args) {
      // 工程参数是可选的：不传就回退到"最近一次上报的选区"，用户不必报路径
      let dir;
      try {
        dir = projectOf(args?.project);
      } catch {
        dir = undefined;
      }
      if (!handle.ready) {
        throw new Error('设计服务还在启动，稍后重试');
      }
      let snapshot = dir && typeof handle.readSelection === 'function' ? handle.readSelection(dir) : undefined;
      if (!snapshot && typeof handle.readLatestSelection === 'function') {
        const latest = handle.readLatestSelection();
        if (latest) {
          dir = latest.ws;
          snapshot = latest.snapshot;
        }
      }
      if (!snapshot) {
        return { available: false, project: dir ?? '' };
      }
      const capturedAt = Number(snapshot.capturedAt ?? snapshot.receivedAt ?? 0);
      return {
        available: true,
        project: String(dir ?? snapshot.workspace ?? ''),
        file: String(snapshot.file?.relativePath ?? ''),
        page: {
          viewId: snapshot.page?.viewId ?? '',
          entry: snapshot.page?.entry === true,
        },
        selected: (snapshot.selection?.components ?? []).map(item => ({
          id: String(item.id ?? ''),
          name: String(item.name ?? ''),
          type: String(item.type ?? ''),
          parent: item.parent ?? '',
          x: Number(item.position?.x ?? 0),
          y: Number(item.position?.y ?? 0),
          width: Number(item.position?.width ?? 0),
          height: Number(item.position?.height ?? 0),
        })),
        dirty: snapshot.dirty === true,
        ageMs: capturedAt > 0 ? Math.max(0, Date.now() - capturedAt) : 0,
      };
    },
  }), 'honeygui: selection tool');

  // ---------------------------------------------------------------------------
  // 方案管理（variants）：把工程存成快照，AI 可以并行改出几版供用户挑选
  // ---------------------------------------------------------------------------

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_variant_save',
    description:
      'Save the current state of a HoneyGUI project as a named design variant (a snapshot of ui/, i18n/, assets/, '
      + 'project.json and styles.json under .honeygui/variants). Use it to keep several design options side by side: '
      + 'save a baseline first, then save each AI-changed version as its own variant instead of overwriting the previous one. '
      + 'Saving under a name that already exists updates that variant in place (so there is only ever one baseline); '
      + 'reuse the same name to refresh it, never add suffixes like "原版2". '
      + 'Call it whenever the user asks to keep, save or snapshot the current design, or asks for several design options or '
      + 'versions to compare (e.g. 「存一版」「保存这个方案」「做几个方案」「出 3 版给我挑」).',
    parameters: {
      type: 'object',
      properties: {
        project: {
          type: 'string',
          description: 'Absolute project directory containing project.json. Defaults to the plugin workspace.',
        },
        name: { type: 'string', description: 'Short name shown in the variants list, e.g. "Dark theme" or "v2".' },
        note: { type: 'string', description: 'Optional one-line description of what changed in this variant.' },
        basedOn: { type: 'string', description: 'Optional id of the variant this one was derived from.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          id: { type: 'string' },
          name: { type: 'string' },
          createdAt: { type: 'number' },
          files: { type: 'number' },
          bytes: { type: 'number' },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        return text(`HoneyGUI: 已保存方案「${value?.name ?? ''}」（${value?.id ?? ''}，${value?.files ?? 0} 个文件）`);
      },
    },
    timeoutMs: 120000,
    async execute(args) {
      const dir = projectOf(args?.project);
      const meta = saveVariant(dir, {
        name: args?.name,
        note: args?.note,
        source: 'ai',
        basedOn: args?.basedOn,
      });
      return {
        ok: true,
        id: meta.id,
        name: meta.name,
        createdAt: meta.createdAt,
        files: meta.files,
        bytes: meta.bytes,
      };
    },
  }), 'honeygui: variant save tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_variant_list',
    description:
      'List the saved design variants of a HoneyGUI project (newest first) with their id, name, note, source and time. '
      + 'Use the returned id with honeygui_variant_apply. Call it when the user asks which versions exist '
      + '(e.g. 「有哪些方案」「之前存了哪几版」) or refers to a variant by name or order.',
    parameters: {
      type: 'object',
      properties: {
        project: {
          type: 'string',
          description: 'Absolute project directory containing project.json. Defaults to the plugin workspace.',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          variants: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                note: { type: 'string' },
                source: { type: 'string' },
                createdAt: { type: 'number' },
                entryHml: { type: 'string' },
              },
              additionalProperties: false,
            },
          },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        const variants = value?.variants ?? [];
        if (variants.length === 0) {
          return text('HoneyGUI: 还没有保存过方案');
        }
        const lines = [`HoneyGUI: 共 ${variants.length} 个方案`];
        for (const variant of variants) {
          lines.push(`- ${variant.id} · ${variant.name}${variant.note ? ` — ${variant.note}` : ''}（${variant.source}）`);
        }
        return text(lines.join('\n'));
      },
    },
    timeoutMs: 15000,
    async execute(args) {
      const dir = projectOf(args?.project);
      return {
        ok: true,
        variants: listVariants(dir).map(variant => ({
          id: variant.id,
          name: variant.name,
          note: variant.note ?? '',
          source: variant.source,
          createdAt: variant.createdAt ?? 0,
          entryHml: variant.entryHml ?? '',
        })),
      };
    },
  }), 'honeygui: variant list tool');

  ctx.effect(() => ctx.tools.register({
    name: 'honeygui_variant_apply',
    description:
      'Adopt a saved design variant: writes its snapshot back into the project (ui/, i18n/, assets/, project.json, '
      + 'styles.json). The current state is first saved as an automatic backup variant unless backup is false, so '
      + 'applying never loses the existing design. Call it when the user picks a variant or wants to go back to an earlier '
      + 'version (e.g. 「用第二版」「就要深色那版」「回到原版」「撤回刚才的方案」), and between variants when building several from one baseline.',
    parameters: {
      type: 'object',
      properties: {
        project: {
          type: 'string',
          description: 'Absolute project directory containing project.json. Defaults to the plugin workspace.',
        },
        id: { type: 'string', description: 'Variant id from honeygui_variant_list.' },
        backup: {
          type: 'boolean',
          description: 'Save the current state as an automatic backup variant before applying. Defaults to true.',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          appliedId: { type: 'string' },
          appliedName: { type: 'string' },
          backupId: { type: 'string' },
          error: { type: 'string' },
        },
        additionalProperties: false,
      },
      render(_args, value) {
        if (!value?.ok) {
          return text(`HoneyGUI: 采用方案失败——${value?.error ?? '未知错误'}`);
        }
        return text(`HoneyGUI: 已采用方案「${value.appliedName}」${value.backupId ? `；采用前的状态已自动存为方案 ${value.backupId}` : ''}`);
      },
    },
    timeoutMs: 120000,
    async execute(args) {
      const dir = projectOf(args?.project);
      // 换了设计，开着的仿真窗口显示的就是旧的了；而且设计器重载后停止按钮会消失，先关掉
      stopSimulation(dir);
      const result = applyVariant(dir, String(args?.id ?? ''), { backup: args?.backup !== false });
      if (!result.ok) {
        return { ok: false, appliedId: '', appliedName: '', backupId: '', error: result.message };
      }
      return {
        ok: true,
        appliedId: result.applied.id,
        appliedName: result.applied.name,
        backupId: result.backup ? result.backup.id : '',
      };
    },
  }), 'honeygui: variant apply tool');
}
