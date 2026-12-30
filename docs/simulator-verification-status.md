# 仿真验证能力：实现现状与后续开发对照

> 用途：对照 ESP-GSP 那类「AI 辅助嵌入式 UI 开发」功能，记录我们（HoneyDesigner 主仓 +
> dsh-honeygui-designer 插件仓）已经落地了什么、还缺什么，以及后续开发的落点、约定和验收方式。
> 最后更新：2026-12-18。

## 1. 两仓分工

| 仓库 | 角色 | 关键文件 |
|---|---|---|
| HoneyDesigner（主仓） | 引擎工具链、VS Code 扩展、MCP 转发 | `lib/sim/inspect/hd_inspect.c`、`lib/sim/inspect/README.md`、`src/simulation/BuildCore.ts`、`src/simulation/SConstructTemplate.ts`、`src/simulation/SimulationRunner.ts`、`src/simulation/SimulationService.ts`、`src/services/ExtensionApiService.ts`、`scripts/honeydesigner-mcp.js` |
| dsh-honeygui-designer（插件仓） | DSH 插件宿主、设计服务、仿真工具与仿真视图 | `index.js`、`server/server.mjs`、`server/sim-panel.html`、`client.js`、`lib/sim/inspect/`、`tests/sim-panel-routes.test.mjs` |

数据流：

```
工程 HML ──generate/build──▶ build/gui.exe（编入 hd_inspect.c）
                                │  HONEYGUI_INSPECT_PORT=<port>（0 = 自动选）
                                ▼
                    127.0.0.1:<port>  hd_inspect HTTP 服务
                    底层：gui_register_server_hook / tp_get_data 包装 /
                          lcd_update 包装 / customSurface
        ┌───────────────────────┼───────────────────────┐
        ▼                       ▼                       ▼
 DSH 工具（index.js）    VS Code 扩展 / MCP         仿真视图（/sim-panel）
 honeygui_sim_*          /api/simulation/inspect/*   画面镜像 + 点击/拖动 + 日志 + 控件树
```

## 2. 已实现

### 2.1 仿真侧运行时检查模块（主仓）

- `lib/sim/inspect/hd_inspect.c`（+ `README.md`）：编译进仿真可执行文件，**不改引擎**，
  只用公开头文件和接口：
  - `GUI_INIT_APP_EXPORT` 在 GUI server 线程初始化；
  - `gui_register_server_hook` 每轮服务器循环在 GUI 线程执行命令；
  - 替换 `gui_get_indev()->tp_get_data` 注入触摸（与真实触摸同一条路径）；
  - 包装 `gui_get_dc()->lcd_update` 统计实际绘制帧（稳定判定）；
  - 读 `customSurface` 取帧，`gui_obj_absolute_xy` / `last_render_rect` 算屏上矩形；
  - `gui_view_get_current()` 读当前页面名；
  - 请求头校验：带 `Origin` 头、或 `Host` 不是 `127.0.0.1:<port>` / `localhost:<port>` 的请求返回 403。
- 开关：环境变量 `HONEYGUI_INSPECT_PORT`；不设 / 空 / `off` 时不挂钩子、不监听，行为与以前一样。
- 端口：`0` 自动分配，`1..65535` 指定端口；就绪后 stdout 打 `[hd_inspect] port=<n>`，
  并写 `./hd_inspect.port`（仿真工作目录，即 `build/`）。
- 协议（详见 `lib/sim/inspect/README.md`）：
  `GET /health`、`GET /state[?id=&depth=&visibleOnly=]`、`POST /tap`、`POST /drag`、
  `POST /wait`、`GET /screenshot[?id=|rect=x,y,w,h]`（原始 RGBA8888 + `X-Width`/`X-Height`）。
- 节点字段：`id`、`type`、`rect`（屏上绝对矩形）、`rel`、`hidden`、`active`、`opacity`、
  `text`（UTF-8 文本控件）、`children`（绘制顺序）。`GUI_VENDOR_TYPE` 等自绘控件没有 `text`。
- 稳定判定：动作结束后连续 3 轮循环无重绘 → `settled.stable=true`；默认超时 1000ms。

### 2.2 编译与启动注入（主仓）

- `BuildCore.setupBuildDir`：每次构建把 `lib/sim/inspect/hd_inspect.c` 拷贝到 build 目录；
  脚手架自带的 `SConscript` 用 `Glob('*.c')` 自动编译它，**不要重写 build/SConscript**。
- `SConstructTemplate`：Windows 链接库加 `ws2_32`。
- `SimulationRunner.run()` / 调试启动：设置 `HONEYGUI_INSPECT_PORT=0`、`SDL_STDIO_REDIRECT=0`，
  启动前删除旧的 `build/hd_inspect.port`。
- `SimulationService.getRunningBuildDir()`：供扩展 API 找到正在运行的仿真的 build 目录。
- 改完 `BuildCore.ts` / `SConstructTemplate.ts` 后需 `npm run build:generate-tool`，
  并把 `dist/generate-tool/generate.mjs` 同步到插件仓 `engine/generate.mjs`（插件 `npm run build` 也会做）。

### 2.3 宿主侧：DSH 插件（插件仓）

- 启动仿真（`index.js` `launchSimulation`）：
  - 挑空闲端口通过 `HONEYGUI_INSPECT_PORT` 传入；`spawn` 用管道接 stdout/stderr；
  - stdin 接不写数据的管道（仿真里的命令行 shell 读 stdin，接空设备会刷「Command is too long」）；
  - 输出按行进内存环形缓冲（最近 2000 行，记录被截断行号）并追加到 `build/sim.log`
    （超 2MB 保后半段），去掉 ANSI 颜色控制符；
  - 进程退出追加 `[honeygui] simulator exited (...)` 并记退出码。
- 端口查找：先看插件记录的端口，没有则读 `build/hd_inspect.port`，因此**终端里手动
  `HONEYGUI_INSPECT_PORT=0 ./gui.exe` 启动的仿真也能被工具找到**。
- DSH 工具（`index.js`）：
  - `honeygui_simulate`：编译 + 启动；
  - `honeygui_sim_state`：控件树（`id`/`depth`/`visibleOnly`）；
  - `honeygui_sim_tap` / `honeygui_sim_drag`：state(前) → 动作 → state(后) → diff，
    返回命中的控件、稳定信息、页面切换、增删改节点；
  - `honeygui_sim_wait`、`honeygui_sim_screenshot`（PNG 存 `<project>/.honeygui/sim/shot-*.png`）、
    `honeygui_sim_log`（最近 N 行 / 关键字过滤，返回运行状态与退出码）。
- 设计服务（`server/server.mjs`）：
  - `/api/sim/{health,state,frame,tap,drag,log}`：转发到仿真检查服务；`/api/*` 复用跨站写拦截；
  - `/sim-panel`：仿真视图页面（`server/sim-panel.html`）。
- 仿真视图（`client.js` + `server/sim-panel.html`）：
  - 右侧栏「仿真」tab（`honeygui-sim`）：画面约 4 帧/秒镜像；画面内单击 → tap，按住拖动 → drag；
    下方可切换日志（增量拉取、可过滤、错误高亮）与控件树（悬停高亮位置）；可暂停刷新；
  - 会话头部「仿真视图」按钮**只在当前会话有设计器工程且该工程仿真在运行时出现**（2 秒轮询
    `/plugins/honeygui/sim-status`，绿点 + 标题提示）；
  - 设计器切/新建工程时通过位置订阅重新渲染，方案栏 iframe 与仿真视图都跟着换工程。

### 2.4 宿主侧：VS Code 扩展 / MCP（主仓）

- `ExtensionApiService`：`/api/simulation/inspect/{state,tap,drag,wait,screenshot}`，
  统一返回 `{ success, data | error }`，仿真未运行 503 `SIM_NOT_RUNNING`、连不上 502 `SIM_UNREACHABLE`；
  截图在扩展进程编码 PNG 并写到 `<project>/.honeygui/sim/`。
- `scripts/honeydesigner-mcp.js`：新增 MCP 工具 `sim_state`、`sim_tap`、`sim_drag`、`sim_wait`、
  `sim_screenshot`（tap/drag 同样做前后快照 diff）。

### 2.5 既有能力（非本轮实现，可用于闭环）

- HML 声明式 UI + 生成 C 代码 + `honeygui_validate`（结构/引擎支持/资源/点击目标尺寸/出屏/遮挡）
  + 编译诊断解析（AI 可读）；
- `honeygui_build`、`honeygui_codegen`、`get_component_info`（工程内控件定位）；
- 方案（variants）快照保存/列表/采用/对比，设计模式三栏；
- 官方 skill：主仓 `vibe-designer/skills/honeygui-designer`（同步到 realmcu/skills）。

## 3. 协作保护现状（重要缺口）

- 主仓 VS Code 设计器**已有**写冲突保护：
  - `src/designer/writeConflict.ts`：`decideWrite` 用「面板已知磁盘内容 hash（baseline）」判断
    可写/无需写/冲突；冲突时设计器版本另存到 `.honeygui/conflicts/`；
  - `src/designer/FileManager.ts` 写盘前调用它；
  - `src/designer/PendingWriteRegistry.ts`：宿主自写登记，避免自己写盘触发面板重载，
    且带内容 hash 校验防止吞掉外部（AI）改动。
- **DSH 插件 / 浏览器版没有共用这套保护**：
  - 浏览器版 `ProjectSync`（主仓 `src/web/host/projectStore.ts`）通过 `/api/files`
    （`src/web/host/remoteProject.ts`）回写，无 baseline / 版本校验；
  - 插件 `server/server.mjs` 的 `/api/files` 直接覆盖或删除文件；
  - 浏览器版 `RemoteWatcher` 收到 SSE 外部变更时直接写进内存 VFS，没有「有未保存改动」的保护，
    理论上可能冲掉用户正在编辑的内容；用户保存时也可能覆盖 AI 刚写入的内容。
- 接入建议（后续）：
  1. `/api/files` 请求体带每个文件的 `baseHash`（或 `etag`/`base64` 上一次内容摘要），服务端比对
     磁盘现值：一致则写、已是目标内容则跳过、不一致返回 409 与冲突信息；
  2. 前端 `ProjectSync` 记录打开/上次读写时的文件 hash 作为 baseline，复用/移植
     `decideWrite` 纯函数的规则；
  3. 冲突时把设计器版本另存到 `.honeygui/conflicts/`，UI 提示用户选择保留哪一版；
  4. SSE 外部变更到达时检查 `sync.hasPendingChanges`，有待回写改动先提示/暂缓应用；
  5. 冲突测试：参考主仓 `src/test/jest/fileManagerWriteConflict.test.ts`、`writeConflict.test.ts`。

## 4. 对照 ESP-GSP 的差距总表

| 主题 | 状态 | 说明 / 落点 | 优先级 |
|---|---|---|---|
| 声明式 UI + 类型化 C 接口 | 已有 | HML + 代码生成 | — |
| AI 可读诊断 | 已有 | `honeygui_validate` + 编译诊断 | — |
| DSH 插件 / MCP 集成 | 已有 | 两仓工具均可接入 | — |
| 同源 PC 仿真 | 已有 | `win32_sim` SDL；浏览器 WASM 仿真不含工程 C 逻辑 | — |
| AI 自动化交互验证（点击/拖拽/状态/截图/稳定判定） | 已实现 | `hd_inspect.c` + 两仓工具 + 仿真视图 | — |
| C 业务逻辑仿真 | 已有（原生仿真天然覆盖） | 点击回调/定时器/打印；用 `honeygui_sim_log` 查打桩日志 | — |
| 仿真日志 | DSH 已实现；VS Code 未接 | 主仓扩展目前不收集仿真 stdout/stderr，MCP 没有 `sim_log` | 中 |
| 交互记录 / 回放（录制点击脚本做回归） | 未做（暂缓） | 可在 `hd_touch_get_data` 记录操作，新增 `/events` 与工具 | 低（用户暂缓） |
| 协作保护（避免 AI 与用户同时改） | VS Code 有；DSH/网页无 | 见第 3 节 | 高 |
| 方案/批次对比与恢复 | 部分 | 方案快照、对比、采用已有；缺单次 AI 修改的批次 diff 预览与一键回滚 | 中 |
| 按需查询控件文档 / Schema | 部分 | 有 `get_component_info`（工程内控件定位）；缺控件/属性/示例文档查询 | 中 |
| Skill / 文档 / AGENTS 规则 | 部分 | skill 已有，但未写「改完用仿真验证」流程；主仓 MCP 说明未更新 | 高（成本低） |
| VS Code 仿真视图 | 无 | 目前只有 DSH 侧仿真视图 | 低 |
| USB 热更新 UI 资源（免烧录） | 未做 | 需要 SDK/引擎资源与固件分离传输 | 大项 |
| 真机联动 / 模拟器嵌产品外壳 | 未做 | 仿真视图仅镜像桌面仿真，不接真机 | 大项 |
| 编译期优化 / 硬件加速 / 裁剪基准 | 属引擎能力 | 未整理对外可复现 benchmark 与分芯片 demo | 材料 |
| LVGL 迁移指南 | 无 | 对外材料 | 材料 |
| 浏览器 WASM 仿真联动 | 无 | `lib/web-sim` 不运行 C 回调；如需预览级验证另做 | 低 |

## 5. 测试与验证缺口

- `hd_inspect.c` 仅在 Windows（MinGW 8.1）编译验证；Linux 未验证（每日仿真资产同步要求两平台都编过）。
- 真实页面跳转后的非空 diff、`drag` 滑动/翻页未用实际工程验证过。
- 主仓 MCP `sim_*` 与扩展转发端点的端到端测试脚本被自动模式拦截，只有 `tsc`/语法检查与单元测试覆盖。
- 仿真视图 UI 未自动化测试；插件侧 `diffSnapshots`、PNG 编码等纯函数没有单测。
- 插件仓 `npm test` 全跑时偶发 Windows 临时目录占用导致的已有测试抖动（`web-sync` ENOTEMPTY、`variants` EPERM），
  单独跑可稳定通过。
- 主仓 `lib/sim/inspect/hd_inspect.c` 的 `7c0bfd26`（请求 id 直接解析进固定缓冲区）清理尚未同步到插件仓
  `lib/sim/inspect/hd_inspect.c`（行为一致）。

## 6. 开发约定（改代码前先看）

- `lib/sim/win32_sim`、`lib/sim/include`、`lib/sim/{win32,linux}` 由 `.github/workflows/update-sim-assets.yml`
  每日从 realmcu/HoneyGUI 上游同步并整目录覆盖：**不要在主仓手改**，需要改去上游提 PR。
- `lib/sim/inspect/` 不在同步覆盖列表里，可长期维护；主仓是源，改后要同步到插件仓 `lib/sim/inspect/`，
  并按插件发布流程更新 `engine/generate.mjs`（主仓 `npm run build:generate-tool`）。
- `hd_inspect.c` 只用引擎公开头文件与接口，不改引擎；依赖 `customSurface`（全局非 static）、
  indev/dc 结构体布局，上游升级后以「编译仿真」能否通过为哨兵。
- 仿真检查服务只监听 `127.0.0.1` 并校验 Origin/Host；新增接口沿用同一校验。
- `HONEYGUI_INSPECT_PORT` 不设时模块必须完全惰性。
- `lib/sim/inspect/hd_inspect.c` 的 `parse_query_into` / `parse_body_into` 直接把 id 写进固定缓冲区，
  不要退回临时数组复制写法。
- 提交信息用英文 conventional commit，不加 Co-Authored-By / Claude 署名；不要提交 `.vscode/`、`.workbuddy/`；
  代码/注释/测试/文档里不要写本机路径或本地工程名。

## 7. 建议的下一步顺序

1. **协作保护接入 DSH/网页路径**（第 3 节方案）+ 测试；
2. **补文档与 Skill**：把「validate → build → simulate → tap → state/log → screenshot」写成
   skill / AGENTS.md 约定和主仓 MCP 的 SERVER_INSTRUCTIONS；
3. **覆盖测试**：Linux 编译 `hd_inspect.c`、带跳转工程的 diff 与 drag、MCP 端到端、仿真视图冒烟；
   同步 `7c0bfd26` 到插件；
4. **VS Code 侧日志**（主仓 SimulationRunner/扩展 API/MCP 补 `sim_log`）；
5. **按需查询控件文档**、**单次 AI 修改批次 diff/回滚**；
6. 再评估 **热更新 / 真机联动**（需引擎/SDK 配合）与对外性能基准、LVGL 迁移指南。
