# HoneyDesigner（DeepSeek Harness 插件）

在 DSH 右侧面板里打开 HoneyGUI 浏览器设计器，画布编辑的就是本机工程目录里的 `ui/*.hml`。
对话留在中间、设计器在右边：agent 改文件后面板自动刷新，拖控件改完自动写回磁盘。
另外注册一组工具：不开面板也能校验、生成 C（含资源转换与 romfs）、调用本机编译器编译、
读面板里的实时选区、诊断环境并生成问题反馈草稿，以及读取和操作仿真。

npm 包名 `dsh-honeygui-designer`。DSH 插件市场索引优先列已发布的 npm 版本，没有时保留 git 来源兜底（见「发布」）。
设计器、HML 解析、代码生成与仿真工具链的源码在 [HoneyDesigner](https://github.com/realmcu/HoneyDesigner)
主仓；本仓库只包含 DSH 适配层和分发用产物。

## 组成

| 部分 | 文件 | 作用 |
|---|---|---|
| Host 半边 | `index.js`、`server/server.mjs` | 起本机服务（默认 `127.0.0.1:39300`），提供设计器静态站点与工程文件 API；注册 `honeygui_validate` / `honeygui_codegen` / `honeygui_build` / `honeygui_selection` 与三个方案工具 |
| 方案 | `server/variants.mjs`、`server/variants-panel.html` | 方案快照的保存 / 列出 / 采用 / 删除，以及设计模式左栏的方案面板页 |
| 编译工具链 | `lib/sim`（约 17MB） | `win32_sim` 脚手架、引擎头文件与预编译库；`honeygui_build` 编译时传给引擎（`--lib-sim`），本机仍需装 scons + gcc |
| Client 半边 | `client.js` | 侧栏脚部图标 + 插件页「打开设计器」按钮，让右侧面板加载设计器；每会话一个设计器与工程的专属会话；会话头部「设计模式」三栏外壳 |
| 单测 | `tests/` | 工程 ↔ 会话关联规则、工程目录解析、面板新建工程、方案、设计模式：`npm test` |
| 设计器 | `web/` | HoneyDesigner 主仓 `npm run build:web` 的产物副本（由 `npm run build` 同步，随版本提交入库；默认不含浏览器内编译工具链，见「构建」） |
| 无头引擎 | `engine/generate.mjs` | HoneyDesigner 主仓 `npm run build:generate-tool` 的产物副本（同上） |
| 市场索引 | `scripts/market-index.mjs` | 生成 DSH 插件市场索引（format 1） |

## 安装

**从插件市场索引装**（推荐，用户侧不需要构建）：

1. DSH 左侧 **Plugins**（插件）页 → **Experimental plugins** 打开 **Custom plugin indexes**
2. 切到 **Discover** → 添加索引地址：
   `https://realmcu.github.io/dsh-honeygui-designer/market/index.json`
3. 列表里点 **HoneyDesigner** → 安装 → 按提示重启 DSH

**命令行安装（Git 源码）**：

```sh
dsh plugin --profile web add github:realmcu/dsh-honeygui-designer
```

桌面端把 `--profile web` 换成 `--profile desktop`。

**从本地目录装**（改插件代码时用）：

- DSH 的 **插件** 页 → **添加插件** → 选本仓库根目录，或让 DSH 用
  `plugin_manager` 的 `install_bundle`，target 指向同一目录。

本地目录是链接安装：改插件文件后在插件页把开关关掉再打开即可重载；`server/server.mjs`
每次激活都会重新加载，`web/` 的改动需要重新跑 `npm run build` 同步产物。

## 构建

设计器、代码生成器、仿真工具链的源码都在 HoneyDesigner 主仓，本仓库只消费构建产物：

| 本仓库 | 来源（HoneyDesigner 主仓） |
|---|---|
| `web/` | `dist/web`（`npm run build:web`） |
| `engine/generate.mjs` | `dist/generate-tool/generate.mjs`（`npm run build:generate-tool`） |
| `lib/sim/` | `lib/sim` |

先准备主仓（默认同级目录 `../HoneyDesigner`，也可以用 `--honeygui` 或 `HONEYGUI_REPO` 指定），在主仓装好依赖；然后在插件仓执行：

```cmd
:: 主仓在 ../HoneyDesigner（默认）
npm run build

:: 或显式指定主仓位置
npm run build -- --honeygui ../HoneyDesigner
```

`npm run build` 会调用主仓的 `build:web` 与 `build:generate-tool`，再复制产物到本仓库；
复制完 `web/` 后会生成 `designer-build.json`，记录本次同步对应的 HoneyDesigner 提交与产物摘要。
`--skip-web` / `--skip-engine` 复用主仓已有构建，`--skip-lib-sim` 复用本仓库已有工具链。

发布前一致性校验（`npm run check:sync`，`npm publish` 的 `prepublishOnly` 与 CI 也会跑）：

- 校验 `web/` 内容与 `designer-build.json` 记录的摘要一致，没被手工改过或漏同步；
- 本机找得到 HoneyDesigner 主仓时（默认同级 `../HoneyDesigner`，或 `--honeygui` / `HONEYGUI_REPO`），
  再比对主仓 `dist/web` 与 `web/` 逐文件一致、主仓提交就是记录里的提交，且构建相关源码没有未提交改动；
- 找不到主仓时（如 `test.yml` 里）只做摘要校验并给出提示；`publish.yml` 会在 CI 里检出
  `realmcu/HoneyDesigner` master 构建并同步产物，再做上面的完整校验。

默认复制会跳过 sourcemap 和浏览器内「完整编译」用的工具链（`sim/clang` 约 100MB、
`sim/binaryen` 约 14MB 与头文件包），`web/` 约 18MB、npm 包 12.8MB；带上则是
133MB / 一次装插件多下 115MB。画布编辑、HML 读写、校验、代码生成、视频预览、内置示例都不
依赖它，只有面板里点「编译/仿真」需要。要在面板里跑浏览器内编译：

```cmd
npm run build -- --skip-web --with-toolchain
```

或者把插件的 `distDir` 指向主仓的 `dist/web`（那份是完整产物）。

## 发布（维护者）

分发优先用 **npm 包** `dsh-honeygui-designer`，索引同时保留 **git 来源**兜底：`web/`、`engine/`、`lib/`
是构建产物，仍随版本提交进 master；Pages 上的 `/market/index.json` 由
`.github/workflows/market.yml` 用 `--source auto` 生成——npm 上有该版本就列 npm
（用户装得快），没有就补一个 git 条目 pin 到 master 的 commit，用户从本仓库根目录装插件。

发一次版本（在 master 上、改动都已提交之后）：

```cmd
npm run build
npm run release -- patch        :: 0.1.1 → 0.1.2；也可以 minor / major / 指定版本号（如 0.2.0-rc.1）
```

`npm run release`（`scripts/release.mjs`）依次：改 `package.json` 的 version → 提交
`chore: release <版本>` → 打 tag `v<版本>` → 推送 master 和 tag。
加 `--no-push` 可以只提交和打 tag、先不推。

`.github/workflows/publish.yml` 在 tag 推送后自动：校验 tag 与 master 上 `package.json` 的
version 一致 → 检出 `realmcu/HoneyDesigner` master 并构建（`npm ci`、`build:web`、
`prepare-web-sim.js --preview-only`、`prebuild-web-videos.js`、`build:generate-tool`）→
`npm run build -- --skip-web --skip-engine` 把 `web/`、`engine/`、`lib/sim` 同步进来并写
`designer-build.json` → `check-sync` 完整校验 → 通过 npm trusted publishing（OIDC，不需要
NPM_TOKEN）执行 `npm publish --access public --provenance` → 创建 GitHub Release（标题
`HoneyDesigner <版本>`，附 `npm pack` 打好的 tarball）→ 触发 `.github/workflows/market.yml`
重新生成并部署索引。`market.yml` 在 master 的产物或索引脚本发生变化时也会自动重新部署。
Release 也可以手动补建：Releases → Draft a new release，选已有的 tag 即可（工作流会更新已存在的 Release）。

发版前不再要求本地同步主仓：CI 里总是从 HoneyDesigner master 重新构建。master 里提交的
`web/`/`engine/`/`lib/sim` 只作为 git 来源兜底和离线开发用，`npm run check:sync` 仍可在本地手动跑。

npm 发布成功后，索引会自动改列 npm 版本；没发到 npm 的版本仍由 git 条目兜底。切回纯 npm 时
把 `market.yml` 的 `--source auto` 改成 `--source npm`、产物不再入库即可。

注意：

- 产物每次发版都进 git 历史（约 40MB/次），仓库会持续变大；非发版的提交不要带上产物。
- 灰度：把 `version` 写成预发布版（如 `0.2.0-dev.1`）照样走上面的流程；索引里只列当前这一个
  版本，DSH 的版本列表里能看到它。
- 回退：把 version 和产物恢复到上一个版本再发一版即可。

索引生成器本身：

```cmd
node scripts/market-index.mjs --source auto --commit <40位SHA> --out dist/market/index.json :: 有 npm 用 npm，否则 git（当前使用）
node scripts/market-index.mjs --source git --commit <40位SHA> --out x.json                  :: 强制 git 来源
node scripts/market-index.mjs --out dist/market/index.json                                  :: 只读 npm 已发布版本
```

产出用 `@deepseek-ai/dsh-plugin-market-index` 的 `parseMarketIndex` 校验；CI 会先安装该包，
本地没装时退回内置校验。

## 配置

行配置（`cordis.patch.yml`）：

| 字段 | 说明 |
|---|---|
| `port` | 本机服务端口，默认 39300；被占用时自动顺延到后面 10 个里的空闲端口，实际端口见 `/plugins/honeygui/url` |
| `workspace` | 兜底工程目录（必须含 `project.json`） |
| `distDir` | 设计器静态站点目录，默认插件内 `web/`；本地开发可指向 HoneyDesigner 的 `dist/web` |

工程目录按顺序解析，通常不需要配 `workspace`：

1. 当前会话所在的工作区或工作目录（它本身是 HoneyGUI 工程时）
2. 插件配置的 `workspace`
3. 任一把工程目录当根的工作区
4. 都没有 → 面板停在设计器的启动页

## 用法

- **侧栏脚部图标**：对话随时点，右侧打开设计器（docked，对话不消失）。面板窄时只留画布；
  用对话头部的展开按钮放大，设计器会恢复完整三栏。
- **插件页「打开设计器」**：从插件详情页进入。
- **只开设计器（命令行）**：运行 `node server/server.mjs --workspace <工程目录>`，打开终端打印的
  `open: http://127.0.0.1:<port>/?...&hg_auth=...` 地址。地址里的令牌只在本次服务启动有效，
  不要发给别人；直接访问不带令牌的 `http://127.0.0.1:39300/` 会返回 401。

### 每个会话一个设计器

右侧面板本来就是每个会话一份，设计器 tab 声明了 `keepMounted`：切到别的会话再切回来，
iframe 不重建，画布、打开的文件、撤销历史都还在。

设计器在面板里打开别的工程（启动页「打开本地文件夹」）、切换 HML、回到启动页时，会
`postMessage` 告诉插件；插件按会话记进 `localStorage`（`dsh-honeygui-designer.location.<会话 id>`），
DSH 重启后同一会话的设计器回到原来的工程和文件。面板里打开过的本地文件夹也会记进启动页的
「最近工程」。这一侧的上报在 HoneyDesigner 主仓的 `src/web/host/embedBridge.ts`。

面板隐藏了网页版的顶部工程栏，回到启动页（新建、打开别的工程）用设计器左上角工程菜单里的
**返回工程列表**。在面板里新建工程时，保存位置选「本地文件夹」，再在面板里选一个父目录，
插件会在那里新建以工程名命名的文件夹（`POST /api/create-project`：只建新文件夹，同名已存在就拒绝，
不覆盖任何已有内容）。

### 工程与专属会话

一个 HoneyGUI 工程对应一个 DSH 工作区（工程目录）和一个专属会话：

- **在已经用着设计器的会话里打开**：原地继续，不换会话。
- **在没用过设计器的会话里打开**：会话目录是 HoneyGUI 工程就用它，否则用插件配置或任一工程
  工作区；工程目录自动登记为工作区，并切到它的专属会话。没有就在该工作区里新建一个，输入框
  预填一句「这个会话负责 HoneyGUI 工程…」，发出后 DSH 按它起标题。
- **专属会话怎么认**：该工作区里置顶、未归档的会话；没有置顶的，取最近更新、发过消息的会话。
  新建的会话发出第一条消息后，再切回它时会被自动置顶（DSH 不允许置顶还没发过消息的空白会话）。

专属会话不另外存储，来自 DSH 的工作区、会话、置顶与归档数据：在 DSH 里取消置顶、归档或
重命名会话，插件都会照此判断。想换一个会话负责这个工程，把它置顶即可；归档后再打开设计器
会新建一个。

### 设计模式

会话头部的 **设计模式** 按钮进入三栏布局（参考 dsh-remote 的 IDE 模式），**返回普通模式**（或 Esc）退出：

| 左栏 | 中间 | 右栏 |
|---|---|---|
| 方案：保存当前设计为一版、线框缩略图、一键采用 | 设计器（就是右侧面板里那个，整块叠放过来） | 对话（DSH 原生会话界面，整块叠放过来） |

设计器和对话都不重新实现：外壳只摆格位，把原生节点用 `position: fixed` 叠上去，退出时原样
还原，所以 iframe 不重建、编辑状态和对话都不丢。分隔条可拖动（双击恢复默认），宽度记在
`localStorage`；方案栏可以隐藏；窗口窄于 960px 时改为单栏切换（方案 / 设计器 / 对话）。

### 方案管理

一个方案 = 工程界面相关文件的一份快照，存在工程目录的 `.honeygui/variants/<id>/` 下
（`ui/`、`i18n/`、`assets/`、`project.json`、`styles.json`；`src/`、`build/` 是生成物，不进快照）。

- **保存**：方案栏填名称点保存，或对 AI 说「把现在这版存一下」。同名的方案已经有了就更新它、不新建，
  所以每次让 AI 出方案时存的基线「原版」始终只有一个。
- **切换 / 对比**：**点方案卡片就切换**，设计器自动重新加载这一版；在几张卡片之间来回点就能对比真实效果，
  正在用的那张标「当前」。`ui/`、`i18n/` 整体换成快照内容，`assets/` 只补不删。设计器有未保存改动时不让切换（先 Ctrl+S）。
- **备份**：当前设计还没存成任何方案时，切换前自动备份一版，所以不会丢东西；已经存过（例如在方案之间来回切）就不备份。
  自动备份只保留最近 5 个，底部「清理自动备份」可以一键删掉（正在用的那份保留）；手动和 AI 存的方案从不自动删。
- **让 AI 出几版**：方案栏选数量、可选填方向，点「填到对话框」。提示词按工程生成：带上屏幕分辨率、像素格式、入口页，
  并按识别到的设备类型（手表、仪表盘、耳机、聊天机器人、电子胸牌）给出该场景的设计要点；认不出就让 AI 先看页面用途。
  AI 每改完一版就存一版，回到基线再改下一版，不用回退重写。

方案栏是设计服务提供的 `/variants-panel` 页面，和 `/api/variants` 同源；设计服务不开 CORS，
并拒绝浏览器标记为跨站的写请求（防止别的网页借本机端口改工程文件）。

## 工具

| 工具 | 作用 |
|---|---|
| `honeygui_validate` | 校验 `ui/` 下全部 HML（结构、引擎支持、资源存在性、点击目标尺寸/出屏/遮挡），只读 |
| `honeygui_codegen` | 按 HML 生成 `src/` 下的 C 代码，并转换 `assets/`、打包 romfs（`assets: false` 只生成代码） |
| `honeygui_build` | 调用本机 SCons + gcc/g++ 编译，产出仿真可执行文件（需要 PATH 上有 `scons` 与 `gcc`） |
| `honeygui_diagnose` | 诊断工程与本机环境：缺哪些编译工具（scons/gcc）及安装步骤、LVGL 工程不支持编译/仿真、串口/烧录需求推荐已有 DSH 插件（区分未装 / 已装未启用 / 已启用）、工程目录缺失；返回问题清单与修复步骤，只读 |
| `honeygui_report_issue` | 对确认的设计器 / 固件 / 插件 bug 生成预填标题和 Markdown 正文的 GitHub issue 草稿与新建链接；按根因选仓库，附加版本与工程摘要，隐藏常见令牌、超长时截断；只生成不提交 |
| `honeygui_selection` | 读面板里的实时选区（文件、选中控件的 id/类型/父级/坐标、是否有未保存改动） |
| `honeygui_variant_save` | 把当前工程存成一个命名方案（快照） |
| `honeygui_variant_list` | 列出工程的全部方案（最新在前） |
| `honeygui_variant_apply` | 采用某个方案：写回快照，采用前自动备份当前状态 |
| `honeygui_simulate` | 编译并启动仿真窗口，同时打开仿真检查服务（下面几个工具都靠它） |
| `honeygui_sim_state` | 读正在运行的仿真的控件树：当前页面、每个控件的屏上位置、显隐、透明度、文字 |
| `honeygui_sim_tap` | 按控件 id 或坐标点击，等画面稳定，返回命中的控件、页面是否切换、控件树变化 |
| `honeygui_sim_drag` | 从一点拖到另一点（滑动、拖滑块、翻页），返回同上 |
| `honeygui_sim_wait` | 固定等待，或等画面不再重绘（动画、定时器走完） |
| `honeygui_sim_screenshot` | 截整屏 / 某个控件 / 某个矩形，存成 `.honeygui/sim/shot-*.png` |
| `honeygui_sim_log` | 读仿真输出（引擎日志、断言、工程里的打印），可按关键字过滤 |

模型能传的 `project` 只允许落在以下位置：DSH 已注册的工作区、插件配置的 `workspace`，或本次
设计服务实例里用户通过已认证设计器实际打开过的工程（三者都是用户授权过的本地目录）。不在这些
边界内的路径会被拒绝；不传 `project` 时仍按上面的顺序解析默认工程。这个参数边界约束的是 agent
工具，不是操作系统沙箱：已授权的工程内仍会调用本机引擎、编译器和仿真程序。

`project` 参数缺省用解析到的工程目录。`honeygui_build` 用包里自带的 `lib/sim`
（`win32_sim` 脚手架 + 头文件 + 预编译库）加本机编译器，走的是和 VS Code 扩展
「仿真」前完全相同的构建链路；LVGL 工程仍走 `lvgl-pc` 的 CMake 工程，不在其中。

### 问题诊断与引导

插件会在问题出现前/出现时自己判断，并在**配置本机环境**、**安装已有 DSH 插件**与**记录 GitHub issue** 之间分流：

- `honeygui_diagnose`（规则在 `server/diagnose.mjs`）汇总缺的编译工具（`scons` / `gcc`）、
  `project.json` 摘要（`targetEngine`、`uart` 等）和已装插件情况，返回问题清单与修复步骤：
  - `env`：缺工具时给出本机安装命令；
  - `plugin`：需要串口调试（用户要做烧录/串口，或工程配置了 `uart`）时推荐
    `dsh-serial-debugger`，并通过宿主 `pluginManager.listBundles` 判断是未装、已装未启用还是已启用，
    未装时引导到 DSH 插件页安装（用户同意后才由 agent 用 `plugin_manager` 装）；
  - `project`：LVGL 工程不支持编译/仿真、工程目录缺失等给出替代做法。
- 确认是设计器、HoneyGUI 固件或本插件自身的 bug（环境步骤已做仍失败、用法正确且可复现）时，用
  `honeygui_report_issue`（规则在 `server/issue.mjs`）生成预填标题、Markdown 正文与 GitHub 新建 issue 链接：
  - `designer` → [realmcu/HoneyDesigner](https://github.com/realmcu/HoneyDesigner)：设计器界面、HML 解析/校验、代码生成、资源转换、画布/预览/仿真界面等；
  - `firmware` → [realmcu/HoneyGUI](https://github.com/realmcu/HoneyGUI)：HoneyGUI 固件/SDK 的运行时、驱动、渲染、组件库等；
  - `plugin` → [realmcu/dsh-honeygui-designer](https://github.com/realmcu/dsh-honeygui-designer)：本 DSH 插件的面板加载、服务/API、工具、方案快照等集成问题。
  工具会附带插件/DSH/设计器版本、系统与 Node 版本、可选工程摘要，自动隐藏常见令牌，超长内容会截断并标记
  `truncated`。它只生成草稿和链接，**不会自动提交**，由用户复核后在 GitHub 页面提交；环境问题、用法限制、
  缺少已有插件不应报成 bug。
- 插件同时注册内嵌 skill `honeygui-troubleshoot`，告诉 agent 先调 `honeygui_diagnose`，按 `fix.kind`
  讲解并引导配置环境或安装插件，确认是 bug 才调用 `honeygui_report_issue`；模型按需加载，不常驻系统提示。
- 普通建模、校验、生成 C 不依赖编译器，也不受影响。

### 仿真检查与仿真视图

编译时会把 `lib/sim/inspect/hd_inspect.c` 编进仿真程序。它只在环境变量 `HONEYGUI_INSPECT_PORT`
设置时启用（`0` = 自动选端口），监听 `127.0.0.1`，端口写进 `build/hd_inspect.port`；不设置时仿真
行为与以前完全一样。插件启动仿真时自动设置它，也会把仿真的输出写进 `build/sim.log`。
在终端里手动运行 `HONEYGUI_INSPECT_PORT=0 ./gui.exe` 启动的仿真，`honeygui_sim_*` 工具同样能用。
协议见 `lib/sim/inspect/README.md`。

会话头部的 **仿真视图** 按钮在右侧栏打开「仿真」tab（设计服务的 `/sim-panel`）：显示正在运行的
仿真画面（约 4 帧/秒刷新），在画面上单击 = 点击、按住拖动 = 滑动，与 AI 走同一条注入路径；
下方可切换仿真日志和运行时控件树（悬停节点会在画面上框出它）。桌面上的 SDL 窗口照常存在。

## 访问控制与文件边界

- **DSH 宿主只给 owner**：`/plugins/honeygui/url` 和 `/plugins/honeygui/sim-status` 都显式设置
  `auth: 'required'`，由 DSH 的 WebServer 验证 owner 会话。匿名请求拿不到设计器地址、端口和
  访问令牌，也查不到工程路径。
- **设计器本机服务**：每个服务实例启动时生成一个 256 位随机令牌，只监听 `127.0.0.1`。已经登录的
  DSH 从 `/plugins/honeygui/url` 拿到带 `?hg_auth=` 的 iframe 地址；首次响应同时设置
  `HttpOnly; SameSite=None; Secure; Path=/` 的 Cookie，供 DSH 跨站 iframe 中设计器的后续脚本、
  资源和接口请求使用。静态页、所有
  `/api/*`（包括只读接口和 SSE）、方案面板和仿真面板都要求令牌或这个 Cookie，没有就返回 401；
  非 `127.0.0.1` / `localhost` 的 `Host` 返回 403。设计器不开 CORS；Origin 或 Sec-Fetch-Site
  表明写请求来自跨站页面时返回 403（`isCrossSiteWrite`）。重载插件或重启 DSH 会换新令牌，旧页面
  随即失效。
- **项目目录**：`ws` 必须是真实存在、包含 `project.json` 的目录。`/api/file` 的 `path` 和
  `/api/files` 的写入路径是相对工程根的路径，不能包含 `..`；逐级检查后拒绝经过符号链接或
  Windows junction 的路径，工程快照也不跟随符号链接。`/api/files` 只会写
  `ui/`、`i18n/`、`assets/`、`src/` 下的白名单位置，以及 `project.json`、`styles.json`、
  `CMakeLists.txt`。`/api/browse`、`/api/create-project`、`/api/check-projects` 为了选择父目录、
  新建工程和清理最近工程，必须能访问工程目录之外的路径，但它们受同样的 owner 令牌保护。
- **边界**：这是 DSH 的单 owner 本机服务，不是面向多租户或公网的服务。获授权的 owner 可以通过
  设计器的文件夹选择器明确授权任意本地目录；请勿把 DSH Web 端口、设计器端口或带 `hg_auth` 的
  地址暴露给不可信的人。

## 限制

- 支持：画布编辑、组件与属性、HML 读写、代码生成、资源转换与 romfs、本机编译（`honeygui_build`），
  以及仿真（面板「完整仿真」= 宿主编译 + 原生 SDL 窗口）。
- 不支持：UART 烧录；LVGL 工程的编译与仿真（走 `lvgl-pc` 的 CMake 工程）。
- 面板不下载浏览器内 WASM 编译器（`sim/clang`、`binaryen`）：DSH 里直接用本机 scons/gcc。
- 回写白名单：`ui/`、`i18n/`、`assets/`、`src/`、`project.json`、`styles.json`、`CMakeLists.txt`。
- 设计器服务只监听 `127.0.0.1`，且所有请求都要带每次启动的访问令牌或换来的 Cookie；端口被
  占用时顺延；改 `port` 后重载插件。
- 需要 DSH `>=0.2.3`（不设上限；`package.json` 的 `engines.dsh`，索引里同样声明，安装前会判兼容）。该底线保证 WebServer 对 `auth: 'required'` 路由执行默认的请求准入校验。

工程文件 API（`/api/project`、`/api/file`、`/api/files`、`/api/events`）的回写规则见主仓的
[开发指南](https://github.com/realmcu/HoneyDesigner/blob/master/docs/开发指南.md)「浏览器版 / 远端工程与面板模式」；
插件另外提供 `/api/selection`（设计器上报选区）、`/api/simulate`（宿主编译与启动仿真）、
`/api/browse`（面板里选文件夹）、`/api/create-project`（面板里新建工程）、`/api/convert`（转换资源）、
`/api/check-projects`（最近工程去掉已删除的）、`/api/variants*`（方案）与 `/api/sim/*`（仿真视图：
`health`、`state`、`frame`、`tap`、`drag`、`log`，转发到仿真检查服务）。

## 收录声明

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。
