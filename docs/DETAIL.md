# HoneyDesigner

在 DSH 右侧面板里打开 HoneyGUI 浏览器设计器，画布编辑的就是本机工程目录里的
`ui/*.hml`。对话留在中间，设计器在右边：agent 改文件后面板自动刷新，反之亦然。
不想开面板也能让 agent 校验 HML、生成 C 代码。

## 安装

从插件市场索引装（不用构建）：**Plugins → Experimental plugins** 打开
**Custom plugin indexes**，在 **Discover** 里添加
`https://realmcu.github.io/dsh-honeygui-designer/market/index.json`，再安装 **HoneyDesigner**。

也可以从本仓库根目录安装（改插件代码时用）。

## 前置

- 插件启动一个只监听 `127.0.0.1` 的本机服务（默认端口 39300），提供设计器静态站点
  和工程文件 API。每次启动生成随机访问令牌；已登录 DSH 的 `/plugins/honeygui/url`
  （`auth: 'required'`）才会下发带令牌的 iframe 地址，首次响应同时设置
  HttpOnly、SameSite=None; Secure 的 Cookie，供跨站 iframe 内的后续脚本与接口请求使用。
  所有页面、文件 API、SSE 和方案/仿真面板没有
  令牌或 Cookie 都返回 401。
- 设计器静态站点随包分发（包内 `web/`）；本地开发时可以用配置 `distDir` 或环境变量
  `HONEYGUI_DIST` 指向 HoneyDesigner 主仓的 `dist/web`（先执行 `npm run build:web`）。
- 包内的 `web/` 不含浏览器内编译工具链（`sim/clang`、`sim/binaryen`，约 115MB），
  控制包体积用；画布编辑、HML 读写、校验、代码生成、视频预览不需要它。
- `honeygui_build` 需要本机 `scons` 与 `gcc` 在 PATH 上（Windows：MinGW-w64 8.1.0 posix-sjlj）。
  插件自带编译用的仿真工具链，但不自带编译器。
- 需要 DSH `>=0.2.3`（不设上限）。0.2.3 前的版本不保证 WebServer 对 `auth: 'required'` 路由执行默认的请求准入校验。

## 配置

行配置（`cordis.patch.yml`）：

| 字段 | 说明 |
|---|---|
| `port` | 本机服务端口，默认 39300 |
| `workspace` | 默认工程目录（必须包含 `project.json`）。不填时页面停在启动页 |
| `distDir` | 设计器静态站点目录，默认插件内 `web/`；本地开发可指向主仓 `dist/web` |

## 用法

点左侧栏的 HoneyDesigner，右列会打开插件自己的设计器面板，加载
`http://127.0.0.1:<port>/?embed=1&ws=<workspace>`。

面板里的「完整仿真」走宿主：界面把请求发给 `POST /api/simulate`，插件用本机的
`scons` + `gcc` 编译工程（与 `honeygui_build` 同一条链路），成功后启动原生仿真窗口，
面板里显示产物路径与进程号。**不再下载浏览器内编译工具链**——那是给没有后端的纯静态
网页版用的，插件有宿主进程，直接用本机编译器更快也更真实。
`GET /api/simulate/status` 是同一个编译任务的状态（面板轮询它）。

也可以在「插件」页打开本插件，点页头的「打开设计器」。

工程目录按这个顺序确定，不需要额外配置：当前会话所在的工作区或工作目录（它本身是 HoneyGUI
工程时）→ 插件配置的 `workspace` → 任一把工程目录当根的工作区。

### 每个会话一个设计器

切到别的会话再切回来，设计器保持原样：打开的工程、正在编辑的文件、撤销历史都还在。
在设计器里打开别的工程或切换文件，插件会按会话记住，DSH 重启后同一会话回到原来的工程和文件；
面板里打开过的本地文件夹也会出现在启动页的「最近工程」里。

要在同一个会话里换工程或新建工程：点设计器左上角的工程名，选 **返回工程列表** 回到启动页。
新建工程时保存位置选「本地文件夹」，然后在面板里选父目录、点「在这里新建」，工程会建在以工程名
命名的新文件夹里（同名文件夹已存在时不会覆盖）。

### 每个工程一个专属会话

在一个还没用过设计器的会话里打开它时，工程目录会自动登记为左侧的工作区，并切到这个工程的
专属会话；还没有的话，就在该工作区里新建一个，输入框预填一句「这个会话负责 HoneyGUI 工程…」，
发出后 DSH 按它起标题。在已经用着设计器的会话里再点「打开设计器」，原地继续，不换会话。

专属会话就是该工作区里**置顶**的会话（没有置顶时取最近发过消息的那个）。新会话发出第一条
消息后，再切回它时会被自动置顶。想换一个会话负责这个工程，把它置顶即可；把专属会话归档后，
下次打开设计器会再新建一个。

面板宽度不足以显示三栏时，设计器自己会在 768px 以下隐去左右面板，只留画布；
对话头部的展开按钮可以把面板放大到全屏再编辑。

## 工具

插件还注册四个不需要打开面板的工具。前三个跑的是 npm 依赖 `@realmcu/honeydesigner`
提供的无头引擎（`generate.mjs`），第四个读面板的实时选区：

| 工具 | 作用 |
|---|---|
| `honeygui_validate` | 校验 `ui/` 下全部 HML（结构、引擎支持、资源存在性、点击目标尺寸/出屏/遮挡），只读 |
| `honeygui_codegen` | 按 HML 生成 `src/` 下的 C 代码，并转换 `assets/`、打包 romfs（`assets: false` 可只生成代码） |
| `honeygui_build` | 调用本机 SCons + gcc/g++ 编译，产出仿真可执行文件（与 VS Code 扩展「仿真」前的构建同一条链路） |
| `honeygui_selection` | 读面板里的实时选区：当前 HML、选中控件的 id/类型/父级/画布坐标，以及工程是否有未保存改动 |

`honeygui_build` 需要本机 PATH 上有 `scons` 与 `gcc`（Windows 上是 MinGW-w64 8.1.0 posix-sjlj）。
编译用的仿真工具链（`win32_sim` 脚手架、引擎头文件与预编译库，约 17MB）随包分发，
路径由插件传给引擎（`--lib-sim`）；缺依赖时工具直接返回可执行的安装提示，不会只抛一个隐晦错误。
编译目前只支持 `honeygui` 引擎，LVGL 工程走 `lvgl-pc` 的 CMake 工程。

`honeygui_selection` 的数据来自设计器**内存态**（面板变化后主动上报到同源 `/api/selection`），
所以刚拖动还没保存的坐标也能读到，并且会带上 `ageMs` 提示快照的新鲜度。
面板没打开、或打开后还没点选任何控件时返回 `available: false`。

工具参数 `project` 只能落在 DSH 已注册的工作区、插件配置的 `workspace`，或本次设计服务
实例里用户通过已认证设计器打开过的工程内；模型不能指定工作区之外的任意路径。不传时
仍按上面的顺序解析默认工程。`honeygui_codegen` 默认与 VS Code
扩展一致：生成代码后再转换 `assets/`、打包 romfs（`assets: false` 才是只生成代码）；
`honeygui_build` 在此基础上再调本机编译器。

## 当前限制

- 支持：画布编辑、组件与属性、HML 读写、代码生成、资源转换与 romfs、本机编译（`honeygui_build`），
  以及仿真（面板「完整仿真」= 宿主编译 + 原生 SDL 窗口）。
- 不支持：UART 烧录；LVGL 工程的编译与仿真（走 `lvgl-pc` 的 CMake 工程）。
- 面板不下载浏览器内 WASM 编译器（`sim/clang`、`binaryen`）：DSH 里直接用本机 scons/gcc，
  更快也更真实；纯静态网页版仍保留原来那条 WASM 路径。
- 回写白名单为 `ui/`、`i18n/`、`assets/`、`src/`、`project.json`、`styles.json`、`CMakeLists.txt`。
- 文件路径必须留在所选工程根目录内，包含 `..` 或经过符号链接 / Windows junction 的路径会被
  拒绝；`/api/project` 的快照也不跟随符号链接。`/api/browse`、`/api/create-project`、
  `/api/check-projects` 为了选父目录、新建工程和清理最近工程可以访问工程目录之外，但都要求
  同一个 owner 访问令牌。
- 端口被占用时自动顺延（默认 39300，最多往后试 10 个），页面地址始终取 `/plugins/honeygui/url` 返回的那个。
