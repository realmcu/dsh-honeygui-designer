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

  return {
    normalizePath, samePath, findWorkspace, pickDedicatedSession, projectOfSession, dedicatedPrompt,
    readLocation, writeLocation, applyDesignerMessage, designerUrlFor,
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
