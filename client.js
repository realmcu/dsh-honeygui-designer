/**
 * HoneyDesigner（DSH Client 半边）
 *
 * 左侧栏面板列表里一行「HoneyDesigner」：点它让右列打开一个自己的面板（iframe 指向本机
 * 设计服务），然后把中间切回对话——设计器是右侧 dock，不是中央面板。
 *
 * 用自己的 tab 类型（kind 单页、非 multiple）而不是内置 browser：重复点击不会叠一堆
 * 同样的标签页，也没有地址栏。
 *
 * 另一个入口：插件详情页头部的「打开设计器」，只在本插件页渲染。
 *
 * 每个会话一个设计器：右侧面板本来就是每会话一份，tab 声明 keepMounted，切会话时 iframe
 * 保留，回来时画布、打开的文件、撤销历史都还在。设计器在 iframe 里打开别的工程或切文件时
 * postMessage 上报，插件按会话记进 localStorage，DSH 重启后同一会话回到原处。
 *
 * 工程与会话的关联：一个 HoneyGUI 工程 = 一个 DSH 工作区（工程目录）+ 一个专属会话。
 * 在没用过设计器的会话里打开它时，切到该工程的专属会话（没有就在工作区里新建并置顶）；
 * 在已经用着设计器的会话里打开，原地继续。专属会话不另外存储，从 DSH 的工作区、会话、
 * 置顶与归档数据推导，见下面的 binding 区块。
 */

/*
 * 整份脚本放进块作用域：DSH 预加载或热重载时可能再次执行同一段 classic script。
 * 顶层 const/let/class 会落在全局词法环境，重复求值会报 "Identifier ... has already
 * been declared"；块作用域让每次求值各自持有一份 binding，已注册的工厂仍可正常使用。
 */
{
// ---- binding：工程 ↔ 会话的关联规则（纯函数，tests/binding.test.mjs 直接加载这一段）----
// binding-start
const binding = (() => {
  /** 统一路径写法再比较：DSH 存的是 realpath，设计器传来的可能大小写、分隔符不同 */
  function normalizePath(value) {
    if (typeof value !== 'string' || value === '') {
      return '';
    }
    let text = value.replace(/\\/g, '/');
    if (text.length > 1) {
      text = text.replace(/\/+$/, '');
    }
    // Windows 盘符路径大小写不敏感
    if (/^[A-Za-z]:(\/|$)/.test(text)) {
      text = text.toLowerCase();
    }
    return text;
  }

  function samePath(left, right) {
    const a = normalizePath(left);
    return a !== '' && a === normalizePath(right);
  }

  /** 工程目录对应的工作区 */
  function findWorkspace(workspaces, projectPath) {
    return (workspaces || []).find(workspace => samePath(workspace.path, projectPath));
  }

  /**
   * 在工作区里挑出工程的专属会话：置顶的优先（多个取最近置顶），其次最近更新、
   * 已经开始过的会话；空白会话（没发过消息）不算，它可能只是点了「新会话」留下的。
   * 归档的、子代理的、会话列表里找不到的都跳过。
   */
  function pickDedicatedSession({ workspace, sessions, pinnedSessionIds = [], archivedSessionIds = [] }) {
    if (!workspace) {
      return undefined;
    }
    const archived = new Set(archivedSessionIds);
    const candidates = (workspace.sessionIds || []).filter(id => {
      const summary = sessions && sessions[id];
      return summary && summary.origin !== 'subagent' && !archived.has(id);
    });
    if (candidates.length === 0) {
      return undefined;
    }
    const pinned = pinnedSessionIds.find(id => candidates.includes(id));
    if (pinned) {
      return { sessionId: pinned, reason: 'pinned' };
    }
    const started = candidates
      .filter(id => !sessions[id].blank)
      .sort((a, b) => (sessions[b].updatedAt || 0) - (sessions[a].updatedAt || 0));
    return started.length > 0 ? { sessionId: started[0], reason: 'recent' } : undefined;
  }

  /** 会话所在的工程目录：它所属工作区的目录，没有记账的（例如刚建的空白会话）看自己的 cwd */
  function projectOfSession(sessionId, { sessions, workspaces }) {
    if (!sessionId) {
      return undefined;
    }
    const owner = (workspaces || []).find(workspace => (workspace.sessionIds || []).includes(sessionId));
    if (owner) {
      return owner.path;
    }
    const summary = sessions && sessions[sessionId];
    return summary && summary.cwd ? summary.cwd : undefined;
  }

  /** 新建专属会话时预填进输入框的话：DSH 按首条消息起标题，agent 也知道它负责哪个工程 */
  function dedicatedPrompt(projectPath) {
    // 取名字用原始写法：normalizePath 会把 Windows 路径转小写
    const name = String(projectPath).split(/[\\/]+/).filter(Boolean).pop() || projectPath;
    return `这个会话负责 HoneyGUI 工程「${name}」（${projectPath}）的界面设计。`;
  }

  /**
   * 每个会话记住设计器开到了哪里：{ ws: 工程目录 | null, file?: ui 下的 HML }。
   * 存在 localStorage，DSH 重启后同一会话回到原处。
   */
  const LOCATION_PREFIX = 'dsh-honeygui-designer.location.';

  function readLocation(storage, sessionId) {
    if (!storage || !sessionId) {
      return undefined;
    }
    try {
      const value = JSON.parse(storage.getItem(LOCATION_PREFIX + sessionId) || 'null');
      if (!value || typeof value !== 'object') {
        return undefined;
      }
      const ws = typeof value.ws === 'string' && value.ws !== '' ? value.ws : null;
      const file = ws && typeof value.file === 'string' && value.file !== '' ? value.file : undefined;
      return file ? { ws, file } : { ws };
    } catch {
      return undefined;
    }
  }

  function writeLocation(storage, sessionId, location) {
    if (!storage || !sessionId) {
      return;
    }
    try {
      storage.setItem(LOCATION_PREFIX + sessionId, JSON.stringify(location));
    } catch {
      // 存储满或被禁用：只影响重启后的恢复
    }
  }

  /**
   * 合并设计器发来的通知：换了工程就丢掉旧文件；file 消息只在工程一致时生效
   * （防止切工程过程中旧页面迟到的消息把新工程记成旧文件）。
   */
  function applyDesignerMessage(previous, message) {
    if (!message || typeof message !== 'object') {
      return previous;
    }
    if (message.type === 'honeygui:project') {
      const ws = typeof message.ws === 'string' && message.ws !== '' ? message.ws : null;
      if (previous && samePath(previous.ws, ws)) {
        return previous;
      }
      return { ws };
    }
    if (message.type === 'honeygui:file' && typeof message.file === 'string' && message.file !== '') {
      if (!previous || !samePath(previous.ws, message.ws)) {
        return previous;
      }
      return previous.file === message.file ? previous : { ws: previous.ws, file: message.file };
    }
    return previous;
  }

  /** 由记住的位置拼设计器地址；baseUrl 是 Host 给的地址（可能已带 ws） */
  function designerUrlFor(baseUrl, location) {
    let url;
    try {
      url = new URL(baseUrl);
    } catch {
      return baseUrl;
    }
    url.searchParams.set('embed', '1');
    if (location && location.ws) {
      url.searchParams.set('ws', location.ws);
      if (location.file) {
        url.searchParams.set('file', location.file);
      } else {
        url.searchParams.delete('file');
      }
    } else if (location) {
      // 用户回到了启动页：不带工程
      url.searchParams.delete('ws');
      url.searchParams.delete('file');
    }
    return url.toString();
  }

  /**
   * 由 Host 给的已认证入口 URL 派生方案栏/仿真 iframe 地址。
   * 它们和设计器是同一个本机服务，必须继承 serviceUrl 里的实例访问令牌；
   * 不能依赖加载顺序（先打开的面板可能还没收到服务端设置的 Cookie）。
   */
  function designerPanelUrl(pathname, baseUrl, ws) {
    try {
      const url = new URL(pathname, baseUrl);
      const token = new URL(baseUrl).searchParams.get('hg_auth');
      if (token) url.searchParams.set('hg_auth', token);
      if (ws) url.searchParams.set('ws', ws);
      return url.toString();
    } catch {
      return baseUrl;
    }
  }

  /**
   * 设计模式三栏宽度：左栏方案、中间设计器、右栏对话。
   * 偏好宽度不会被临时变窄的窗口改写，只在这里按可用宽度收紧；窗口太窄时改为单栏切换。
   * @param {number} width 窗口宽度
   * @param {{ left?: number, right?: number, variants?: boolean }} preferred 记住的偏好
   */
  const DESIGN_LEFT = { min: 200, max: 420, initial: 260 };
  const DESIGN_RIGHT = { min: 320, max: 720, initial: 420 };
  const DESIGN_CENTER_MIN = 360;
  const DESIGN_DIVIDER = 6;
  function designModeWidths(width, preferred = {}) {
    const available = Math.max(0, Number(width) || 0);
    const narrow = available < 960;
    const showLeft = preferred.variants !== false;
    const dividers = DESIGN_DIVIDER * (showLeft ? 2 : 1);
    const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
    const leftWanted = clamp(Number(preferred.left) || DESIGN_LEFT.initial, DESIGN_LEFT.min, DESIGN_LEFT.max);
    const rightWanted = clamp(Number(preferred.right) || DESIGN_RIGHT.initial, DESIGN_RIGHT.min, DESIGN_RIGHT.max);
    const left = showLeft
      ? clamp(Math.min(leftWanted, available - DESIGN_RIGHT.min - DESIGN_CENTER_MIN - dividers), DESIGN_LEFT.min, DESIGN_LEFT.max)
      : 0;
    const right = clamp(Math.min(rightWanted, available - left - DESIGN_CENTER_MIN - dividers), DESIGN_RIGHT.min, DESIGN_RIGHT.max);
    return { left, right, narrow, showLeft };
  }

  /** 设计模式拖动分隔条后的新宽度（左栏向右拖变宽，右栏向左拖变宽） */
  function designModeResize(side, start, delta) {
    const limits = side === 'left' ? DESIGN_LEFT : DESIGN_RIGHT;
    const next = start + (side === 'left' ? delta : -delta);
    return Math.max(limits.min, Math.min(limits.max, Math.round(next)));
  }

  return {
    normalizePath, samePath, findWorkspace, pickDedicatedSession, projectOfSession, dedicatedPrompt,
    readLocation, writeLocation, applyDesignerMessage, designerUrlFor, designerPanelUrl,
    designModeWidths, designModeResize, DESIGN_LEFT, DESIGN_RIGHT,
  };
})();
// binding-end

window.__ModuleLoader__.load({
  id: 'dsh-honeygui-designer',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const PACKAGE_NAME = 'dsh-honeygui-designer';
    const TAB_ID = 'dsh-honeygui-designer/tab';
    const TAB_KIND = 'honeygui-designer';
    /** 仿真视图：右侧栏第二种 tab，显示正在运行的仿真画面、日志与控件树 */
    const SIM_TAB_ID = 'dsh-honeygui-designer/sim-tab';
    const SIM_TAB_KIND = 'honeygui-sim';

    /**
     * 每个会话一份设计器：右侧面板本来就是每会话一个，tab 声明了 keepMounted，
     * 切会话时 iframe 保留、编辑状态不丢。这里只记两件事：
     *   - 设计服务的地址（Host 给的，所有会话共用同一个服务）；
     *   - 每个会话的设计器开在哪个工程、哪个文件（iframe 里导航时由设计器 postMessage 上报），
     *     DSH 重启后 tab 重建时据此回到原处。
     */
    let serviceUrl = null;
    const storage = (() => {
      try {
        return window.localStorage;
      } catch {
        return undefined;
      }
    })();
    const locations = new Map();
    /** 位置变化（设计器里打开 / 新建 / 返回启动页）的订阅者：方案栏、仿真视图等据此换工程 */
    const locationListeners = new Set();
    function onLocationChange(listener) {
      locationListeners.add(listener);
      return () => locationListeners.delete(listener);
    }
    function locationOf(sessionId) {
      if (!locations.has(sessionId)) {
        locations.set(sessionId, binding.readLocation(storage, sessionId));
      }
      return locations.get(sessionId);
    }
    function rememberLocation(sessionId, location) {
      if (!sessionId || !location) {
        return;
      }
      locations.set(sessionId, location);
      binding.writeLocation(storage, sessionId, location);
      for (const listener of locationListeners) {
        try {
          listener(sessionId, location);
        } catch {
          // 某个订阅者出错不影响记录位置
        }
      }
    }
    /** 会话设计器所在的工程目录（还没打开过返回 undefined） */
    function projectOfDesigner(sessionId) {
      const location = locationOf(sessionId);
      return location && location.ws ? location.ws : undefined;
    }
    /** 最近一次打开失败的原因；切面板会让组件重新挂载，所以放在模块里 */
    let openFailure = null;

    function Glyph(props) {
      const size = props && props.size ? props.size : 18;
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block' },
      },
        h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }),
        h('path', { d: 'M3 9h18' }),
        h('path', { d: 'M9 9v11' }),
        h('path', { d: 'M12.5 12.5l4 1.2-1.7 1.1 1.4 2.2-1.2.8-1.4-2.2-1.4 1z' }),
      );
    }

    /** 仿真视图图标：一块屏幕 + 播放三角 */
    function SimGlyph(props) {
      const size = props && props.size ? props.size : 18;
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block' },
      },
        h('rect', { x: 4, y: 3, width: 16, height: 14, rx: 2.5 }),
        h('path', { d: 'M10.5 7.5v5l4-2.5z' }),
        h('path', { d: 'M9 21h6M12 17v4' }),
      );
    }

    /** 仿真视图页面地址：设计服务的 /sim-panel，按工程目录区分 */
    function simPanelUrl(baseUrl, ws) {
      return binding.designerPanelUrl('/sim-panel', baseUrl, ws);
    }

    /** 按需取 DSH 服务：某个服务缺席时关联功能退化成「只开设计器」，插件本身照常加载 */
    function service(ctx, name) {
      try {
        return ctx.get(name) || undefined;
      } catch {
        return undefined;
      }
    }

    /** 当前屏幕上的会话 id */
    function currentSessionId(ctx) {
      try {
        const key = service(ctx, 'uiSession')?.adapter?.current?.getSnapshot?.()?.key;
        return key ? String(key) : undefined;
      } catch {
        return undefined;
      }
    }

    /** DSH 已有数据的快照：会话列表、工作区列表、置顶与归档集合 */
    function readState(ctx) {
      const sessionList = service(ctx, 'sessions')?.list?.getSnapshot?.();
      const workspaceList = service(ctx, 'workspaces')?.list?.getSnapshot?.();
      return {
        sessions: (sessionList && sessionList.byId) || {},
        workspaces: (workspaceList && workspaceList.items) || [],
        pinnedSessionIds: (workspaceList && workspaceList.pinnedSessionIds) || [],
        archivedSessionIds: (workspaceList && workspaceList.archivedSessionIds) || [],
      };
    }

    /**
     * 向 Host 要设计器地址。project 是 Client 已知的工程目录（当前会话的工作目录），
     * 没有时退回 session，由 Host 按工作区和配置兜底。
     * 只取地址，不改任何 iframe：每个会话的 iframe 由它自己的 tab 体决定开在哪里。
     */
    async function fetchDesignerUrl(ctx, project) {
      const query = new URLSearchParams();
      if (project) {
        query.set('project', project);
      } else {
        const sessionId = currentSessionId(ctx);
        if (sessionId) {
          query.set('session', sessionId);
        }
      }
      const endpoint = `/plugins/honeygui/url${query.toString() ? `?${query.toString()}` : ''}`;
      let reason = '设计服务没有响应';
      for (let attempt = 0; attempt < 6; attempt++) {
        try {
          const response = await fetch(endpoint, { cache: 'no-store' });
          if (response.ok) {
            const data = await response.json();
            if (data && data.ok && typeof data.url === 'string') {
              return { ok: true, url: data.url, workspace: data.workspace || null };
            }
            reason = (data && data.error) || '设计服务还在启动';
          } else {
            reason = `设计服务返回 ${response.status}`;
          }
        } catch (error) {
          reason = error && error.message ? String(error.message) : '设计服务不可达';
        }
        await new Promise(resolve => setTimeout(resolve, 350));
      }
      return { ok: false, reason };
    }

    /** 等会话列表里出现某个会话（新建后 Host 列表推送有延迟） */
    function waitForSession(ctx, sessionId, timeoutMs = 4000) {
      const list = service(ctx, 'sessions')?.list;
      if (!list || readState(ctx).sessions[sessionId]) {
        return Promise.resolve();
      }
      return new Promise(resolve => {
        let unsubscribe = () => undefined;
        const timer = setTimeout(() => { unsubscribe(); resolve(); }, timeoutMs);
        unsubscribe = list.subscribe(() => {
          if (readState(ctx).sessions[sessionId]) {
            clearTimeout(timer);
            unsubscribe();
            resolve();
          }
        });
      });
    }

    /**
     * 切到工程的专属会话：工程目录先登记成工作区（已登记的 DSH 直接返回原工作区），
     * 已有专属会话就打开它，没有就在工作区里新建一个、置顶，并预填一句说明。
     * 任何一步失败都不阻止打开设计器，只在控制台留诊断。
     * @returns 打开的会话 id，或 undefined（关联不可用时）
     */
    async function focusDedicatedSession(ctx, projectPath) {
      const workspaces = service(ctx, 'workspaces');
      const uiWorkspace = service(ctx, 'uiWorkspace');
      if (!projectPath || !workspaces || !uiWorkspace) {
        return undefined;
      }
      try {
        const registered = binding.findWorkspace(readState(ctx).workspaces, projectPath)
          || await workspaces.create({ path: projectPath });
        const state = readState(ctx);
        const workspace = binding.findWorkspace(state.workspaces, projectPath) || registered;
        const existing = binding.pickDedicatedSession({ workspace, ...state });
        if (existing) {
          if (currentSessionId(ctx) !== existing.sessionId) {
            uiWorkspace.openSession(existing.sessionId);
          }
          return existing.sessionId;
        }
        // 新建：startSession 复用工作区里的空白会话（不会叠一堆空会话），并带上预填文字
        const sessionId = await uiWorkspace.connectWorkspace(workspace.workspaceId);
        uiWorkspace.startSession(workspace.workspaceId, {
          prompt: binding.dedicatedPrompt(projectPath),
          whenDraftExists: 'keep',
        });
        // 空白会话不能置顶（还不在工作区记账里）：等它出现在列表里再试，失败就算了
        await waitForSession(ctx, sessionId);
        try {
          await uiWorkspace.pinSession(sessionId);
        } catch (error) {
          console.info('[honeygui] 专属会话暂不能置顶，发出第一条消息后再打开设计器会自动置顶', error);
        }
        return sessionId;
      } catch (error) {
        console.warn('[honeygui] 关联工程会话失败，只打开设计器', error);
        return undefined;
      }
    }

    /**
     * 已有专属会话但还没置顶（例如刚发完第一条消息）时补上置顶，
     * 让它下次也能被认出来。
     */
    async function pinIfDedicated(ctx, sessionId, projectPath) {
      const uiWorkspace = service(ctx, 'uiWorkspace');
      if (!uiWorkspace || !sessionId || !projectPath) {
        return;
      }
      const state = readState(ctx);
      const workspace = binding.findWorkspace(state.workspaces, projectPath);
      if (!workspace || state.pinnedSessionIds.includes(sessionId)) {
        return;
      }
      const picked = binding.pickDedicatedSession({ workspace, ...state });
      // 工作区里已经有别的置顶会话，说明专属会话是它，不抢
      if (picked && picked.reason === 'pinned') {
        return;
      }
      const summary = state.sessions[sessionId];
      if (!summary || summary.blank || !workspace.sessionIds.includes(sessionId)) {
        return;
      }
      try {
        await uiWorkspace.pinSession(sessionId);
      } catch {
        // 置顶失败不影响使用
      }
    }

    /** 在当前会话的右侧打开设计器 tab；kind 非 multiple，已开着就只是切过去 */
    async function revealTab(ctx) {
      try {
        // 切会话后右侧 dock 要等新会话挂上，等一帧再开
        await new Promise(resolve => setTimeout(resolve, 150));
        ctx.sidebarRight.openTab(TAB_KIND);
        return { ok: true };
      } catch (error) {
        const message = error && error.message ? String(error.message) : String(error);
        if (message.includes('no session surface')) {
          return { ok: false, reason: '当前没有打开的会话' };
        }
        return { ok: false, reason: message };
      }
    }

    /**
     * 打开设计器：
     *   - 当前会话已经用过设计器：只把它的 tab 切出来，原地继续（不换会话、不重载）；
     *   - 还没用过：按会话所在工程（或 Host 兜底的工程）切到该工程的专属会话，
     *     没有就新建一个，然后在那个会话里打开设计器。
     */
    async function openDesigner(ctx) {
      const sessionId = currentSessionId(ctx);
      // 这个会话用过设计器：tab 体自己知道开在哪里，只要把它切出来
      if (sessionId && locationOf(sessionId) && serviceUrl) {
        return revealTab(ctx);
      }
      // 会话的工作目录只是候选：Host 确认它有 project.json 才算工程，否则退回配置或别的工程
      const candidate = binding.projectOfSession(sessionId, readState(ctx));
      const result = await fetchDesignerUrl(ctx, candidate);
      if (!result.ok) {
        return result;
      }
      serviceUrl = result.url;
      if (sessionId && locationOf(sessionId)) {
        return revealTab(ctx);
      }
      const project = result.workspace || undefined;
      let target = sessionId;
      if (project) {
        const dedicated = await focusDedicatedSession(ctx, project);
        target = dedicated || sessionId;
      }
      // 新开的会话：设计器从这个工程开始；目标会话已有记录（专属会话用过设计器）就保持原样
      if (target && !locationOf(target)) {
        rememberLocation(target, { ws: project || null });
      }
      return revealTab(ctx);
    }

    /** 切回某个工程的会话时，顺手把它认作该工程的专属会话（补置顶） */
    function pinOnReturn(ctx) {
      const adapter = service(ctx, 'uiSession')?.adapter?.current;
      if (!adapter || typeof adapter.subscribe !== 'function') {
        return () => undefined;
      }
      let lastSessionId = currentSessionId(ctx);
      return adapter.subscribe(() => {
        const sessionId = currentSessionId(ctx);
        if (!sessionId || sessionId === lastSessionId) {
          return;
        }
        lastSessionId = sessionId;
        const project = projectOfDesigner(sessionId);
        if (project) {
          void pinIfDedicated(ctx, sessionId, project);
        }
      });
    }

    /**
     * 接收设计器 iframe 的导航通知（打开本地文件夹、切换 HML、回到启动页），
     * 记到发出消息的那个 iframe 所属的会话上。
     */
    function listenDesignerMessages() {
      const onMessage = event => {
        const data = event && event.data;
        if (!data || typeof data.type !== 'string' || !data.type.startsWith('honeygui:')) {
          return;
        }
        // 只认我们自己挂的 iframe，按 iframe 找回它所属的会话
        const sessionId = frameSessions.get(event.source);
        if (!sessionId) {
          return;
        }
        const next = binding.applyDesignerMessage(locationOf(sessionId), data);
        if (next && next !== locationOf(sessionId)) {
          rememberLocation(sessionId, next);
        }
      };
      window.addEventListener('message', onMessage);
      return () => window.removeEventListener('message', onMessage);
    }

    /** iframe 的 contentWindow → 会话 id：postMessage 只告诉我们来源窗口 */
    const frameSessions = new WeakMap();
    /** 会话 id → 它的设计器 iframe（采用方案后要重载它） */
    const sessionFrames = new Map();

    // -------------------------------------------------------------------------
    // 设计模式：参考 dsh-remote 的 IDE 模式。全屏外壳分三栏：
    //   左栏  方案面板（设计服务 /variants-panel，iframe）
    //   中间  设计器 —— 就是 DSH 原生右侧面板，整块叠放到这一格
    //   右栏  对话 —— 就是 DSH 原生的会话界面，整块叠放到这一格
    // 设计器和对话都不重新实现：外壳只摆格位，把原生节点用 position:fixed 叠上去
    // （dock），退出时把原来的属性和样式还原。iframe 不会被移动或重建，编辑状态不丢。
    // -------------------------------------------------------------------------

    const DESIGN_MODE_KEY = 'dsh-honeygui-designer.design-mode';
    let designMode = (() => {
      try {
        const saved = JSON.parse((storage && storage.getItem(DESIGN_MODE_KEY)) || 'null');
        // 进入状态不跨重启保留：重启后回到普通布局，宽度偏好保留
        return saved && typeof saved === 'object' ? { ...saved, enabled: false } : { enabled: false };
      } catch {
        return { enabled: false };
      }
    })();
    const designModeWatchers = new Set();
    function setDesignMode(change) {
      designMode = { ...designMode, ...change };
      try {
        storage && storage.setItem(DESIGN_MODE_KEY, JSON.stringify(designMode));
      } catch {
        // 存不下只影响宽度记忆
      }
      designModeWatchers.forEach(fn => fn());
    }
    function useDesignMode() {
      const [state, setState] = React.useState(designMode);
      React.useEffect(() => {
        const update = () => setState(designMode);
        designModeWatchers.add(update);
        update();
        return () => designModeWatchers.delete(update);
      }, []);
      return state;
    }

    const DESIGN_MODE_CSS = `
[data-hg-design-shell]{position:fixed;inset:var(--dsh-windows-titlebar-height,0px) 0 0;z-index:24;display:flex;flex-direction:column;min-width:0;min-height:0;font-size:12px;
  background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#222)}
[data-hg-design-header]{height:38px;min-height:38px;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--dsw-alias-border-l2,#ddd);
  background:var(--dsw-specific-sidebar-fill,var(--dsw-alias-bg-base,#fff))}
[data-hg-design-title]{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1;display:flex;align-items:center;gap:6px}
[data-hg-design-title] small{font-weight:400;color:var(--dsw-alias-label-tertiary,#888)}
[data-hg-design-header] button{-webkit-app-region:no-drag;font:inherit;font-size:12px;padding:4px 9px;border-radius:6px;cursor:pointer;
  border:1px solid var(--dsw-alias-border-l2,#ddd);background:transparent;color:inherit;white-space:nowrap}
[data-hg-design-header] button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
[data-hg-design-header] button[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));font-weight:600}
[data-hg-design-body]{flex:1;min-height:0;min-width:0;display:grid}
[data-hg-design-variants]{min-width:0;min-height:0;display:flex;flex-direction:column;border-right:1px solid var(--dsw-alias-border-l2,#ddd)}
[data-hg-design-variants] iframe{flex:1;width:100%;border:0;display:block;background:#15181d}
[data-hg-design-seat]{min-width:0;min-height:0;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden}
[data-hg-design-placeholder]{max-width:340px;padding:24px;line-height:1.7;text-align:center;color:var(--dsw-alias-label-tertiary,#777)}
[data-hg-design-placeholder] button{margin-top:10px;font:inherit;padding:5px 12px;border-radius:6px;cursor:pointer;border:1px solid var(--dsw-alias-border-l2,#ddd);background:transparent;color:inherit}
[data-hg-design-divider]{width:6px;cursor:col-resize;touch-action:none;outline:none;z-index:1;background:var(--dsw-alias-bg-base,#fff)}
[data-hg-design-divider]:hover,[data-hg-design-divider]:focus-visible{background:var(--dsw-static-blue-500,#3b82f6)}
[data-hg-design-designer],[data-hg-design-chat]{position:fixed!important;top:var(--hg-design-y)!important;left:var(--hg-design-x)!important;right:auto!important;bottom:auto!important;
  width:var(--hg-design-w)!important;height:var(--hg-design-h)!important;max-width:none!important;max-height:none!important;margin:0!important;z-index:36!important;
  box-sizing:border-box!important;background:var(--dsw-alias-bg-base,#fff);border-radius:0!important;overflow:hidden!important;transition:none!important}
[data-hg-design-designer]{--dsh-sidebar-width:var(--hg-design-w)!important}
[data-hg-design-designer] [data-sidebar-right-mode],[data-hg-design-designer] [data-sidebar-right-toggle]{display:none!important}
[data-hg-design-chat]{--dsh-chat-user-width:calc(var(--hg-design-w) - 48px)!important;--dsh-conversation-column-width:var(--hg-design-w)!important;border-left:1px solid var(--dsw-alias-border-l2,#ddd)}
[data-hg-design-chat] [data-conversation-content]{--dsh-chat-content-width:calc(var(--hg-design-w) - 48px)!important;--dsh-composer-card-max-width:calc(var(--hg-design-w) - 16px)!important}
[data-hg-design-chat] [data-conversation-header-leading]{display:none!important}
[data-hg-design-chat] [data-hg-design-toggle]{display:none!important}
[data-hg-design-designer][data-hg-design-hidden],[data-hg-design-chat][data-hg-design-hidden]{visibility:hidden!important;pointer-events:none!important}
html[data-platform='darwin'] [data-hg-design-header]{height:48px;min-height:48px;padding-left:88px}
html[data-platform='darwin'][data-fullscreen] [data-hg-design-header]{height:38px;min-height:38px;padding-left:12px}
@media(max-width:600px){[data-hg-design-header]{gap:5px;padding:0 6px}[data-hg-design-title] small{display:none}}
`;

    /**
     * 把一个原生节点叠放到外壳的格位上；记下原来的属性与样式，dispose 时原样还原。
     * 节点本身不移动（不 appendChild），React 树和 iframe 都不受影响。
     */
    function dockNode(node, kind) {
      const marker = `data-hg-design-${kind}`;
      const names = [marker, 'data-hg-design-hidden', 'inert'];
      const attrs = names.map(name => [name, node.getAttribute(name)]);
      const vars = ['--hg-design-x', '--hg-design-y', '--hg-design-w', '--hg-design-h'];
      const values = vars.map(name => [name, node.style.getPropertyValue(name), node.style.getPropertyPriority(name)]);
      node.setAttribute(marker, '');
      return {
        node,
        position(rect, visible) {
          node.toggleAttribute('data-hg-design-hidden', !visible);
          if (visible) {
            const original = attrs.find(([name]) => name === 'inert')[1];
            if (original == null) node.removeAttribute('inert');
            else node.setAttribute('inert', original);
          } else {
            node.setAttribute('inert', '');
          }
          [rect.left, rect.top, rect.width, rect.height].forEach((value, index) => {
            const text = `${Math.max(0, value)}px`;
            if (node.style.getPropertyValue(vars[index]) !== text) node.style.setProperty(vars[index], text);
          });
        },
        dispose() {
          for (const [name, value] of attrs) {
            if (value == null) node.removeAttribute(name);
            else node.setAttribute(name, value);
          }
          for (const [name, value, priority] of values) {
            if (value) node.style.setProperty(name, value, priority);
            else node.style.removeProperty(name);
          }
        },
      };
    }

    /**
     * 把一句话填进当前会话的输入框（不发送），并把光标放到末尾，用户可以先改再发。
     * 输入框没有公开接口，按会话找到对话里的 textarea，用 execCommand('insertText')
     * 插入：这样走的是真实的编辑事务，React 能收到 input 事件，撤销也正常。
     */
    /** 找当前会话的输入框：设计模式里叠放的对话优先，其次按会话找，最后全页面找 */
    function findComposer(sessionId) {
      const roots = [];
      const docked = document.querySelector('[data-hg-design-chat]');
      if (docked) roots.push(docked);
      const content = [...document.querySelectorAll('[data-conversation-content][data-conversation-session]')]
        .find(node => node.getAttribute('data-conversation-session') === sessionId);
      if (content) roots.push(content.closest('[data-phase]') || content);
      roots.push(document);
      const selector = 'textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';
      for (const root of roots) {
        const fields = [...root.querySelectorAll(selector)].filter(node => {
          if (node.closest('[data-hg-design-variants]') || node.disabled || node.readOnly) return false;
          // 叠放后的祖先是 position:fixed，offsetParent 不可靠，用实际尺寸判断是否可见
          const rect = node.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
        if (fields.length === 0) continue;
        // 输入框在对话底部：带「发消息」类占位文字的优先，否则取最靠下的那个
        const hint = node => `${node.getAttribute('placeholder') || ''} ${node.getAttribute('aria-placeholder') || ''} ${node.getAttribute('data-placeholder') || ''} ${node.getAttribute('aria-label') || ''}`;
        const labelled = fields.find(node => /消息|任务|message|prompt|ask/i.test(hint(node)));
        if (labelled) return labelled;
        return fields.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
      }
      return undefined;
    }

    function composerText(field) {
      return field.tagName === 'TEXTAREA' || field.tagName === 'INPUT' ? field.value : field.textContent || '';
    }

    /** 光标放到末尾 */
    function caretToEnd(field) {
      if (field.tagName === 'TEXTAREA' || field.tagName === 'INPUT') {
        field.setSelectionRange(field.value.length, field.value.length);
        return;
      }
      const range = document.createRange();
      range.selectNodeContents(field);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }

    /**
     * 把一句话填进当前会话的输入框（不发送），光标放到末尾，用户可以先改再发。
     * 输入框没有公开接口，按页面结构找到它，依次试：
     *   1. execCommand('insertText') —— 真实的编辑事务，React / 富文本编辑器都能收到；
     *   2. 模拟一次粘贴 —— 富文本编辑器（Lexical / ProseMirror）会按粘贴处理；
     *   3. textarea 用原生 setter 写值并补发 input 事件。
     * 每一步之后都等一下再检查文字是否真的进去了：富文本编辑器拦下输入后，
     * 下一帧才把内容画进 DOM，马上检查会误判失败，接着再试下一种就会填两遍。
     * @returns {Promise<{ ok: boolean, reason?: string }>}
     */
    async function fillComposer(sessionId, text) {
      if (!text) return { ok: false, reason: '没有要填的文字' };
      const field = findComposer(sessionId);
      if (!field) return { ok: false, reason: '没找到对话输入框' };
      try {
        window.focus();
      } catch {
        // 焦点在方案栏 iframe 里时先把焦点拿回主页面
      }
      field.focus();
      const before = composerText(field);
      const insert = before.trim() ? `\n${text}` : text;
      const probe = text.slice(0, 24);
      const landed = () => composerText(field).includes(probe);
      /** 最多等 400ms，看文字是否出现（编辑器异步更新 DOM） */
      const settled = async () => {
        const deadline = Date.now() + 400;
        while (Date.now() < deadline) {
          if (landed()) return true;
          await new Promise(resolve => setTimeout(resolve, 40));
        }
        return landed();
      };
      // 输入框里本来就有这段话（例如重复点按钮）：不再填第二遍
      if (landed()) return { ok: true };

      caretToEnd(field);
      try {
        document.execCommand('insertText', false, insert);
      } catch {
        // 不支持就试下一种
      }
      if (await settled()) return { ok: true };

      try {
        const data = new DataTransfer();
        data.setData('text/plain', insert);
        caretToEnd(field);
        field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      } catch {
        // 构造不了 ClipboardEvent 就试下一种
      }
      if (await settled()) return { ok: true };

      if (field.tagName === 'TEXTAREA') {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
        setter?.call(field, field.value + insert);
        field.dispatchEvent(new Event('input', { bubbles: true }));
        if (await settled()) return { ok: true };
      }
      console.warn('[honeygui] 填入对话框失败，输入框：', field);
      return { ok: false, reason: '输入框不接受程序填入' };
    }

    /** 会话头部的「设计模式」按钮：只在这个会话用过设计器（或会话目录就是工程）时出现 */
    function DesignModeToggle(ctx) {
      return function DesignModeToggleButton(props) {
        const state = useDesignMode();
        const sessionId = props && props.sessionId ? String(props.sessionId) : currentSessionId(ctx);
        const supported = !!(ctx.sidebarRight && ctx.sidebarRight.mounted && typeof ctx.sidebarRight.mounted.getSnapshot === 'function');
        if (!sessionId || !supported) {
          return null;
        }
        const enter = async () => {
          if (state.enabled) {
            setDesignMode({ enabled: false });
            return;
          }
          // 先确保这个会话的设计器 tab 开着，再进入外壳
          const result = await openDesigner(ctx);
          if (result && result.ok === false) {
            console.warn('[honeygui] 进入设计模式前打开设计器失败：', result.reason);
          }
          setDesignMode({ enabled: true });
        };
        return h('button', {
          type: 'button',
          'data-hg-design-toggle': '',
          'aria-pressed': state.enabled,
          title: '设计模式：左边方案、中间设计器、右边对话',
          onClick: () => void enter(),
          style: {
            display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 7px', fontSize: 11, whiteSpace: 'nowrap',
            border: '1px solid var(--dsw-alias-border-l2,#ddd)', borderRadius: 6, background: 'transparent', color: 'inherit', cursor: 'pointer',
          },
        }, h(Glyph, { size: 14 }), '设计模式');
      };
    }

    /** 设计模式外壳：在 shell.overlay 里渲染，进入时把原生设计器面板与对话叠放到格位上 */
    function DesignModeShell(ctx) {
      return function DesignModeShellView() {
        const state = useDesignMode();
        const controller = ctx.sidebarRight;
        const [sessionId, setSessionId] = React.useState(() => String(controller?.mounted?.getSnapshot?.() || ''));
        const [width, setWidth] = React.useState(() => (typeof window.innerWidth === 'number' ? window.innerWidth : 1280));
        const [pane, setPane] = React.useState('designer');
        const [availability, setAvailability] = React.useState({ chat: true, designer: true });
        const designerSeat = React.useRef(null);
        const chatSeat = React.useRef(null);
        const variantsFrame = React.useRef(null);
        const dragCleanup = React.useRef(null);
        const sizes = binding.designModeWidths(width, state);
        const project = sessionId ? projectOfDesigner(sessionId) : undefined;
        const active = !!(state.enabled && sessionId && controller);

        // 设计器里新建 / 打开别的工程时 location 会更新：重新渲染，让方案栏的 ws 跟着换
        // （否则方案栏 iframe 一直停在旧工程的地址上，看到的是旧工程的方案）
        const [, setLocationVersion] = React.useState(0);
        React.useEffect(() => onLocationChange(changedSessionId => {
          if (changedSessionId === sessionId) {
            setLocationVersion(version => version + 1);
          }
        }), [sessionId]);

        // 跟随当前会话与窗口尺寸
        React.useEffect(() => {
          const update = () => setSessionId(String(controller?.mounted?.getSnapshot?.() || ''));
          const unsubscribe = controller?.mounted?.subscribe ? controller.mounted.subscribe(update) : undefined;
          const adapter = service(ctx, 'uiSession')?.adapter?.current;
          const unsubscribeSession = adapter && typeof adapter.subscribe === 'function' ? adapter.subscribe(update) : undefined;
          const onResize = () => setWidth(window.innerWidth);
          window.addEventListener('resize', onResize);
          update();
          return () => {
            if (typeof unsubscribe === 'function') unsubscribe();
            if (typeof unsubscribeSession === 'function') unsubscribeSession();
            window.removeEventListener('resize', onResize);
            dragCleanup.current?.();
          };
        }, [controller]);

        // Esc 退出设计模式（焦点在输入框里时不拦，免得打断输入）
        React.useEffect(() => {
          if (!active) return undefined;
          const onKey = event => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            const target = event.target;
            if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
            setDesignMode({ enabled: false });
          };
          window.addEventListener('keydown', onKey);
          return () => window.removeEventListener('keydown', onKey);
        }, [active]);

        // 样式只在设计模式里挂
        React.useEffect(() => {
          if (!active) return undefined;
          const node = document.createElement('style');
          node.setAttribute('data-hg-design-css', '');
          node.textContent = DESIGN_MODE_CSS;
          document.head.appendChild(node);
          return () => node.remove();
        }, [active]);

        // 方案面板的消息：采用方案后重载设计器；「让 AI 做 3 版」把话填进右边对话框
        React.useEffect(() => {
          if (!active) return undefined;
          const onMessage = event => {
            const data = event && event.data;
            if (!data || typeof data.type !== 'string') return;
            if (!variantsFrame.current || event.source !== variantsFrame.current.contentWindow) return;
            if (data.type === 'honeygui:compose') {
              const source = event.source;
              // 告诉方案栏结果：失败时它会把这段话显示出来，让用户复制
              const reply = result => {
                try {
                  source.postMessage({ type: 'honeygui:compose-result', ...result }, '*');
                } catch {
                  // 方案栏已关闭
                }
              };
              fillComposer(sessionId, typeof data.text === 'string' ? data.text : '')
                .then(reply, error => reply({ ok: false, reason: error && error.message ? String(error.message) : '填入出错' }));
              return;
            }
            if (data.type !== 'honeygui:variant-applied') return;
            const frame = sessionFrames.get(sessionId);
            if (frame && frame.isConnected) {
              // 按记住的工程和文件重新拼地址再加载。不能直接 reload() 或重设原来的 src：
              // 如果用户是在启动页里打开工程（页内切换、没改过 URL），iframe 原地址里没有
              // ws，重载后会回到启动页。locationOf 记录着当前真正的工程和文件。
              const location = locationOf(sessionId);
              const target = serviceUrl && location
                ? binding.designerUrlFor(serviceUrl, location)
                : frame.src;
              try {
                frame.contentWindow.location.href = target;
              } catch {
                // 跨源时改 iframe 的 src
                frame.src = target;
              }
            }
          };
          window.addEventListener('message', onMessage);
          return () => window.removeEventListener('message', onMessage);
        }, [active, sessionId]);

        // 把原生设计器面板与对话叠放到格位上
        React.useEffect(() => {
          if (!active || !designerSeat.current || !chatSeat.current) return undefined;
          let stopped = false;
          let frame = 0;
          let dockChat = null;
          let dockDesigner = null;
          const wasExpanded = typeof controller.isExpanded === 'function' ? controller.isExpanded() : true;
          if (!wasExpanded && typeof controller.toggleExpanded === 'function') controller.toggleExpanded();
          const find = (selector, attribute) => [...document.querySelectorAll(selector)].find(node => node.getAttribute(attribute) === sessionId);
          const update = () => {
            frame = 0;
            if (stopped) return;
            if (!dockChat || !dockChat.node.isConnected) {
              dockChat?.dispose();
              const content = find('[data-conversation-content][data-conversation-session]', 'data-conversation-session');
              const root = content ? content.closest('[data-phase]') : null;
              dockChat = root ? dockNode(root, 'chat') : null;
            }
            if (!dockDesigner || !dockDesigner.node.isConnected) {
              dockDesigner?.dispose();
              const panel = find('[data-sidebar-right-panel][data-sidebar-right-session]', 'data-sidebar-right-session');
              dockDesigner = panel ? dockNode(panel, 'designer') : null;
            }
            const chatRect = chatSeat.current?.getBoundingClientRect();
            const designerRect = designerSeat.current?.getBoundingClientRect();
            if (dockChat && chatRect) dockChat.position(chatRect, chatRect.width > 0 && chatRect.height > 0);
            if (dockDesigner && designerRect) dockDesigner.position(designerRect, designerRect.width > 0 && designerRect.height > 0);
            const chat = !!dockChat;
            const designer = !!dockDesigner && dockDesigner.node.getAttribute('aria-hidden') !== 'true';
            setAvailability(old => (old.chat === chat && old.designer === designer ? old : { chat, designer }));
          };
          const schedule = () => {
            if (!stopped && !frame) frame = window.requestAnimationFrame(update);
          };
          const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
          observer?.observe(designerSeat.current);
          observer?.observe(chatSeat.current);
          // 切会话时 React 会替换节点：只观察子节点增删（不观察文本，流式输出不触发）
          const mutations = typeof MutationObserver === 'function' ? new MutationObserver(schedule) : null;
          mutations?.observe(document.body, { childList: true, subtree: true });
          const unsubscribeTabs = controller.openTabs?.subscribe?.(schedule);
          window.addEventListener('resize', schedule);
          update();
          return () => {
            stopped = true;
            if (frame) window.cancelAnimationFrame(frame);
            observer?.disconnect();
            mutations?.disconnect();
            if (typeof unsubscribeTabs === 'function') unsubscribeTabs();
            window.removeEventListener('resize', schedule);
            dockChat?.dispose();
            dockDesigner?.dispose();
            if (!wasExpanded && controller.mounted?.getSnapshot?.() === sessionId && controller.isExpanded?.()) controller.toggleExpanded?.();
          };
        }, [active, sessionId, controller, pane, sizes.narrow, sizes.showLeft]);

        if (!active) {
          return null;
        }

        const divider = side => h('div', {
          key: `divider-${side}`,
          role: 'separator',
          tabIndex: 0,
          'aria-orientation': 'vertical',
          'aria-label': side === 'left' ? '调整方案栏宽度' : '调整对话栏宽度',
          'data-hg-design-divider': side,
          onDoubleClick: () => setDesignMode({ [side]: side === 'left' ? binding.DESIGN_LEFT.initial : binding.DESIGN_RIGHT.initial }),
          onKeyDown: event => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault();
            setDesignMode({ [side]: binding.designModeResize(side, sizes[side], event.key === 'ArrowLeft' ? -16 : 16) });
          },
          onPointerDown: event => {
            if (event.button !== 0) return;
            event.preventDefault();
            dragCleanup.current?.();
            const start = event.clientX;
            const initial = sizes[side];
            const move = e => setDesignMode({ [side]: binding.designModeResize(side, initial, e.clientX - start) });
            const end = () => {
              window.removeEventListener('pointermove', move);
              window.removeEventListener('pointerup', end);
              window.removeEventListener('pointercancel', end);
              dragCleanup.current = null;
            };
            dragCleanup.current = end;
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', end);
            window.addEventListener('pointercancel', end);
          },
        });

        const showLeft = sizes.showLeft && (!sizes.narrow || pane === 'variants');
        const columns = sizes.narrow
          ? 'minmax(0,1fr)'
          : sizes.showLeft
            ? `${sizes.left}px 6px minmax(360px,1fr) 6px ${sizes.right}px`
            : `minmax(360px,1fr) 6px ${sizes.right}px`;
        const projectName = project ? String(project).split(/[\\/]+/).filter(Boolean).pop() : '';
        const variantsSrc = serviceUrl && project ? (() => {
          try {
            return binding.designerPanelUrl('/variants-panel', serviceUrl, project);
          } catch {
            return null;
          }
        })() : null;
        const button = (label, onClick, extra = {}) => h('button', { type: 'button', onClick, ...extra }, label);

        return h('section', { 'data-hg-design-shell': sessionId, 'aria-label': '设计模式' },
          h('header', { 'data-hg-design-header': '' },
            h('span', { 'data-hg-design-title': '', title: project || '' },
              h(Glyph, { size: 15 }), 'HoneyDesigner',
              projectName ? h('small', null, `· ${projectName}`) : null),
            sizes.narrow
              ? h('nav', { style: { display: 'flex', gap: 3 } },
                [['variants', '方案'], ['designer', '设计器'], ['chat', '对话']]
                  .filter(([key]) => key !== 'variants' || sizes.showLeft)
                  .map(([key, label]) => button(label, () => setPane(key), { key, 'aria-pressed': pane === key })))
              : null,
            button(sizes.showLeft ? '隐藏方案栏' : '显示方案栏', () => setDesignMode({ variants: !sizes.showLeft }), {
              title: '方案栏：保存当前设计为一版、对比缩略图、一键采用',
              'aria-pressed': sizes.showLeft,
            }),
            button('返回普通模式', () => setDesignMode({ enabled: false }), { title: '退出设计模式（Esc）' })),
          h('div', { 'data-hg-design-body': '', style: { gridTemplateColumns: columns } },
            sizes.showLeft
              ? h('aside', {
                'data-hg-design-variants': '',
                'aria-label': '方案',
                style: { display: showLeft ? undefined : 'none' },
              },
              variantsSrc
                ? h('iframe', { ref: variantsFrame, src: variantsSrc, title: '方案', allow: 'clipboard-write' })
                : h('div', { 'data-hg-design-placeholder': '' }, '设计器里打开工程后，这里管理它的方案。'))
              : null,
            sizes.narrow || !sizes.showLeft ? null : divider('left'),
            h('main', {
              ref: designerSeat,
              'data-hg-design-seat': 'designer',
              style: { display: sizes.narrow && pane !== 'designer' ? 'none' : undefined },
            },
            h('div', { 'data-hg-design-placeholder': '' },
              availability.designer ? '正在打开设计器…' : '设计器面板没有展开。',
              availability.designer ? null : h('button', {
                type: 'button',
                onClick: () => {
                  if (!controller.isExpanded?.()) controller.toggleExpanded?.();
                  void openDesigner(ctx);
                },
              }, '打开设计器'))),
            sizes.narrow ? null : divider('right'),
            h('aside', {
              ref: chatSeat,
              'data-hg-design-seat': 'chat',
              'aria-label': '对话',
              style: { display: sizes.narrow && pane !== 'chat' ? 'none' : undefined },
            },
            availability.chat ? null : h('p', { 'data-hg-design-placeholder': '' }, '对话界面还没准备好，切换一下会话再试。'))));
      };
    }

    return {
      inject: ['slots', 'sidebarRight', 'sidebarRightTabs', 'layout'],
      apply(ctx) {
        // 设计器 iframe 里的导航（打开本地文件夹、切换文件）记到它所属的会话
        ctx.effect(() => listenDesignerMessages(), 'honeygui: designer navigation');
        // 切回工程会话时补置顶，让它被认作专属会话
        ctx.effect(() => pinOnReturn(ctx), 'honeygui: pin dedicated session');

        // 自己的 tab 类型：单页，没有地址栏。keepMounted：切会话、收起面板时 iframe 保留，
        // 正在编辑的画布、撤销历史都不丢（每个会话一个 iframe，各开各的工程）
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          priority: 'extension',
          keepMounted: true,
          title: () => 'HoneyDesigner',
        }), 'honeygui: tab type');

        /** 面板标题 */
        function TabTitle() {
          return h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
            h(Glyph, { size: 14 }), 'HoneyDesigner');
        }

        /**
         * 面板体：每个会话一个 iframe，开在该会话记住的工程和文件上。
         *
         * iframe 地址只在挂载时算一次：之后 iframe 自己导航（打开别的工程、切文件），
         * 我们只记下位置、不再改 src，否则每切一次文件就整页重载。keepMounted 让它在
         * 切会话时保留；只有 DSH 重启或 tab 被关掉再打开时才按记住的位置重建。
         */
        function TabBody(props) {
          const sessionId = props && props.sessionId ? String(props.sessionId) : currentSessionId(ctx);
          const [src, setSrc] = React.useState(() => (serviceUrl ? binding.designerUrlFor(serviceUrl, locationOf(sessionId)) : null));
          const frameRef = React.useRef(null);
          React.useEffect(() => {
            if (src) {
              return undefined;
            }
            // DSH 重启后 tab 先于用户点击恢复：问 Host 要服务地址，再按记住的位置打开
            let cancelled = false;
            const remembered = locationOf(sessionId);
            const project = remembered && remembered.ws
              ? remembered.ws
              : binding.projectOfSession(sessionId, readState(ctx));
            fetchDesignerUrl(ctx, project).then(result => {
              if (cancelled || !result.ok) {
                return;
              }
              serviceUrl = serviceUrl || result.url;
              const location = remembered || (result.workspace ? { ws: result.workspace } : undefined);
              if (!remembered && location) {
                rememberLocation(sessionId, location);
              }
              setSrc(location ? binding.designerUrlFor(serviceUrl, location) : result.url);
            });
            return () => {
              cancelled = true;
            };
          }, []);
          // iframe 换 contentWindow（首次加载）时登记它属于哪个会话
          const register = React.useCallback(element => {
            frameRef.current = element;
            if (element && element.contentWindow && sessionId) {
              frameSessions.set(element.contentWindow, sessionId);
            }
            // 设计模式采用方案后按会话找到这个 iframe 重载
            if (element && sessionId) {
              sessionFrames.set(sessionId, element);
            }
          }, [sessionId]);
          React.useEffect(() => () => {
            if (sessionFrames.get(sessionId) === frameRef.current) {
              sessionFrames.delete(sessionId);
            }
          }, [sessionId]);
          if (!src) {
            return h('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', opacity: 0.7, fontSize: 13 },
            }, '正在加载设计器…');
          }
          return h('iframe', {
            ref: register,
            src,
            title: 'HoneyDesigner',
            onLoad: () => register(frameRef.current),
            style: { width: '100%', height: '100%', border: '0', display: 'block', background: '#1e1e1e' },
          });
        }

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
        }, TabBody)), 'honeygui: tab body');

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: TAB_ID,
        }, TabTitle)), 'honeygui: tab title');

        // ---- 仿真视图 tab：画面镜像 + 点击/拖动注入 + 日志 + 控件树（/sim-panel）----
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: SIM_TAB_ID,
          kind: SIM_TAB_KIND,
          priority: 'extension',
          keepMounted: true,
          title: () => '仿真',
        }), 'honeygui: sim tab type');

        function SimTabTitle() {
          return h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
            h(SimGlyph, { size: 14 }), '仿真');
        }

        /** 仿真视图：开在该会话设计器所在的工程上；还没打开过设计器时问 Host 要工程 */
        function SimTabBody(props) {
          const sessionId = props && props.sessionId ? String(props.sessionId) : currentSessionId(ctx);
          const [, setLocationVersion] = React.useState(0);
          React.useEffect(() => onLocationChange(changedSessionId => {
            if (changedSessionId === sessionId) {
              setLocationVersion(version => version + 1);
            }
          }), [sessionId]);
          const remembered = projectOfDesigner(sessionId);
          const initial = serviceUrl && remembered ? simPanelUrl(serviceUrl, remembered) : null;
          const [src, setSrc] = React.useState(initial);
          React.useEffect(() => {
            if (serviceUrl && remembered) {
              setSrc(simPanelUrl(serviceUrl, remembered));
            }
          }, [remembered]);
          React.useEffect(() => {
            if (src) return undefined;
            let cancelled = false;
            // 设计器记住的工程优先；没有就把会话工作目录交给 Host，由它确认是不是工程并兜底
            const candidate = remembered || binding.projectOfSession(sessionId, readState(ctx));
            fetchDesignerUrl(ctx, candidate).then(result => {
              if (cancelled || !result.ok) return;
              serviceUrl = serviceUrl || result.url;
              setSrc(simPanelUrl(serviceUrl, projectOfDesigner(sessionId) || result.workspace || candidate));
            });
            return () => { cancelled = true; };
          }, []);
          if (!src) {
            return h('div', {
              style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', opacity: 0.7, fontSize: 13 },
            }, '正在加载仿真视图…');
          }
          return h('iframe', {
            src,
            title: 'HoneyGUI 仿真',
            style: { width: '100%', height: '100%', border: '0', display: 'block', background: '#15181d' },
          });
        }

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: SIM_TAB_ID,
        }, SimTabBody)), 'honeygui: sim tab body');

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title',
          key: SIM_TAB_ID,
        }, SimTabTitle)), 'honeygui: sim tab title');

        /**
         * 会话头部「仿真视图」按钮：在右侧栏打开（或切到）仿真 tab。
         * 它依附于设计器：只在这个会话用过设计器、且该工程的仿真正在运行时出现，
         * 仿真没开时不占位置，免得用户点进去只看到「仿真没有在运行」。
         */
        function SimViewToggle(props) {
          const sessionId = props && props.sessionId ? String(props.sessionId) : currentSessionId(ctx);
          const project = sessionId ? projectOfDesigner(sessionId) : undefined;
          const [, setLocationVersion] = React.useState(0);
          React.useEffect(() => onLocationChange(changedSessionId => {
            if (changedSessionId === sessionId) {
              setLocationVersion(version => version + 1);
            }
          }), [sessionId]);
          const [running, setRunning] = React.useState(false);
          React.useEffect(() => {
            if (!project) {
              setRunning(false);
              return undefined;
            }
            let cancelled = false;
            const check = async () => {
              try {
                const response = await fetch(`/plugins/honeygui/sim-status?project=${encodeURIComponent(project)}`, { cache: 'no-store' });
                const data = response.ok ? await response.json() : null;
                if (!cancelled) setRunning(Boolean(data && data.running));
              } catch {
                if (!cancelled) setRunning(false);
              }
            };
            void check();
            const timer = setInterval(() => {
              if (!document.hidden) void check();
            }, 2000);
            return () => {
              cancelled = true;
              clearInterval(timer);
            };
          }, [project]);
          if (!running || !ctx.sidebarRight || typeof ctx.sidebarRight.openTab !== 'function') {
            return null;
          }
          return h('button', {
            type: 'button',
            title: '仿真正在运行：在右侧栏查看并操作它（画面、日志、控件树）',
            onClick: () => {
              try {
                ctx.sidebarRight.openTab(SIM_TAB_KIND);
              } catch (error) {
                console.warn('[honeygui] 打开仿真视图失败', error);
              }
            },
            style: {
              display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', fontSize: 12,
              border: '1px solid var(--border-color, rgba(127,127,127,.35))', borderRadius: 6,
              background: 'transparent', color: 'inherit', cursor: 'pointer',
            },
          },
            h('span', {
              'aria-hidden': true,
              style: { width: 6, height: 6, borderRadius: '50%', background: '#6fcf97', flex: 'none' },
            }),
            h(SimGlyph, { size: 13 }),
            '仿真视图');
        }

        ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'honeygui-sim-view-toggle',
          order: 46,
        }, SimViewToggle)), 'honeygui: sim view toggle');

        /** 左侧栏那一行的图标；size/active 由侧栏给 */
        function PanelIcon(props) {
          const size = props && typeof props.size === 'number' ? props.size : 16;
          return h(Glyph, { size });
        }

        /**
         * 点左侧栏那行会切到本面板。它不是设计器本身：切回对话、等会话挂上，
         * 再打开右侧设计器；失败才停在这里显示原因和重试。
         */
        function OpenPanel() {
          const [failed, setFailed] = React.useState(openFailure);
          const [attempt, setAttempt] = React.useState(0);

          React.useEffect(() => {
            if (openFailure) {
              setFailed(openFailure);
              return undefined;
            }
            // 右侧 dock 需要「会话已挂载」，所以先切回对话，等一帧再去开。
            ctx.layout.selectPanel(null);
            const timer = setTimeout(() => {
              openDesigner(ctx).then(result => {
                if (result.ok) {
                  openFailure = null;
                  return;
                }
                openFailure = result.reason || '设计服务不可用';
                ctx.layout.selectPanel('honeygui-designer');
              });
            }, 150);
            // 刻意不清理 timer：切回对话会卸载本组件，但打开流程必须继续。
            return () => {
              void timer;
            };
          }, [attempt]);

          if (failed) {
            return h('div', {
              style: {
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', gap: 12, height: '100%', padding: 24,
              },
            },
              h('div', { style: { opacity: 0.8 } }, `设计器打开失败：${failed}`),
              h('button', {
                type: 'button',
                onClick: () => {
                  openFailure = null;
                  setFailed(null);
                  setAttempt(n => n + 1);
                },
              }, '重试'),
            );
          }

          return h('div', {
            style: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', opacity: 0.7, fontSize: 13 },
          }, '正在打开设计器…');
        }

        /** 插件详情页头部的按钮：只对我们自己的页面渲染 */
        function DetailAction(props) {
          const subject = props ? props.subject : undefined;
          const pkgName = subject && subject.pkg ? subject.pkg.name : undefined;
          if (pkgName !== PACKAGE_NAME) {
            return null;
          }
          const [busy, setBusy] = React.useState(false);
          const [error, setError] = React.useState(null);
          const open = async () => {
            setBusy(true);
            setError(null);
            try {
              const result = await openDesigner(ctx);
              if (!result.ok) {
                setError(result.reason);
              }
            } catch (failure) {
              setError(failure && failure.message ? String(failure.message) : '打开面板失败');
            } finally {
              setBusy(false);
            }
          };
          return h('button', {
            type: 'button',
            className: 'plugins-detail-action',
            onClick: open,
            disabled: busy,
            title: error ? `HoneyDesigner — ${error}` : 'HoneyDesigner',
          }, h('span', {
            style: { display: 'inline-flex', alignItems: 'center', gap: 6 },
          }, h(Glyph, { size: 14 }), error ? '设计器不可用' : '打开设计器'));
        }

        // 左侧栏面板列表的一行
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'honeygui-designer',
          order: 60,
          label: 'HoneyDesigner',
        }, PanelIcon)), 'honeygui: sidebar row');

        // 点那行后落到的中央面板：打开右侧设计器并切回对话
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'honeygui-designer',
        }, OpenPanel)), 'honeygui: opener panel');

        // 设计模式：会话头部的切换按钮 + 全屏外壳（左方案 / 中设计器 / 右对话）
        ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'honeygui-design-mode-toggle',
          order: 45,
        }, DesignModeToggle(ctx))), 'honeygui: design mode toggle');
        ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'honeygui-design-mode-shell',
          order: 12,
        }, DesignModeShell(ctx))), 'honeygui: design mode shell');
        // 卸载插件时退出设计模式，别把原生节点留在叠放状态
        ctx.effect(() => () => {
          if (designMode.enabled) setDesignMode({ enabled: false });
        }, 'honeygui: design mode reset');

        // 插件详情页入口
        ctx.effect(() => ctx.slots.inject('plugins.detail.actions', () => ctx.slots.register({
          name: 'plugins.detail.actions',
          id: 'honeygui-designer',
          order: 20,
          label: 'HoneyDesigner',
        }, DetailAction)), 'honeygui: plugin page action');
      },
    };
  },
});
}
