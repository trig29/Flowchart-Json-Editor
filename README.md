# Plot Editor 2.0.0-rc.4 · M10

支持 macOS 和 Windows x64 的离线剧情编辑器。编剧使用画布或剧本视图写作、预演并交付一个 .plot.json。开发者用同一版本改稿、导出 JSON 和 GD，最后在游戏项目里接入事件。

## 离线帮助中心

点击左下角「帮助中心」、选择「项目 → 帮助中心」或按 F1。用 Ctrl+F（Mac 用 ⌘F）在帮助中心内搜索文章、示例和常见问题。可放大截图，切换示意图中的条件，或打开独立的教学副本。新写的示例不依赖用户文件，首次保存时选择新位置。

手册内容、示意图、截图与示例位于 `src/help/`。运行 `npm run test:help` 以无头浏览器断网验证生产页面、示例预演和草稿恢复。

## M10 写作工作区

- 首次打开直接写第一句。新建稿件沿用最近主动选择的视图。稿件路径、阅读位置和画布视角分别管理，纯平移缩放不会更新源稿或上一版备份。
- 段末「添加选择」可接着写或连接已有段。有原下文时先选择继承它的选项。普通对白和选项没有后续时，预演与游戏导出均会自然结束。
- 顶栏「项目」集中管理剧本信息、资料、变量、版本对比和小地图。「交付」提供可编辑副本、审阅图片和游戏文件。侧栏可收起，工具提示显示快捷键。
- `npm run test:m10` 使用无头浏览器运行生产页面，文件操作限定在临时目录。下方 M6 安装包和验收记录对应之前发布的候选版本。

## 第一次使用

1. 按系统选择版本。日常使用无需安装 Node.js、Python 或 Godot。
   - **macOS**：解压对应架构的 ZIP，把 `PlotEditor.app` 拖到「应用程序」后打开。Apple Silicon 使用 `mac-arm64` 版。当前构建仅作本地临时签名，未做 Apple 公证，其他机器上可能遇到系统拦截。
   - **Windows**：运行安装包 `PlotEditor-2.0.0-rc.4-win-x64-Setup.exe`，或将同版本 ZIP 完整解压到新目录后运行 `PlotEditor/PlotEditor.exe`。Windows 候选版未签名。
2. 左下角「帮助中心」或 F1 打开离线功能手册。进入「示例剧本」打开《天台上的纸飞机》的副本，按 ⌘S（Windows 用 Ctrl+S）保存到自己的目录。依次试走两个选项，核对纸飞机的落点。
3. 阅读[编剧快速上手](./docs/指南/编剧快速上手.txt)、[开发者接收与合入](./docs/指南/开发者接收与合入.txt)及[迁移与恢复](./docs/指南/迁移与恢复.txt)。[教学源稿](./docs/教学剧本/source/plot_lesson.plot.json)对应 [roof.json](./docs/教学剧本/game/roof.json) 和 [plot_lesson.gd](./docs/教学剧本/game/plot_lesson.gd)。

参见[发行记录](./docs/RELEASE_NOTES.md)、[验收记录表](./docs/验收记录.md)。本轮保留旧版及 M3 至 M5 试用包，工作稿请保存在程序目录之外。

### Mac 快捷键

下文的 Ctrl 在 Mac 上对应 ⌘。按 ⌘N 新建、⌘O 打开、⌘S 保存、⇧⌘S 另存为、⌘F 搜索、⌘Z 撤回、⇧⌘Z 重做。按住 ⌘ 点击可多选节点。关闭最后一个窗口后可点 Dock 图标重新打开，⌘Q 退出应用。

## 文件交接

- 编剧选择「导出可编辑副本」，发送一个 `.plot.json` 即可。该操作保留当前工作路径。选项未连完、地图和事件 ID 为空时也能交付。
- 开发者选择「打开为副本」并指定新文件，继续修改。直接「打开」会在原 v2 文件上自动保存。点击「项目 → 剧本与游戏信息」可修改剧本名、地图和事件 ID。
- 旧版文件打开后先确认选项顺序、演出建议与迁移报告，迁移结果另存为新版。高版本只读，游戏对白 JSON 不作为源文件导入。
- Ctrl+S 保存，Ctrl+Shift+S 另存。退出前未保存的内容可在「恢复草稿」查看。上一版文件在源文件旁，扩展名为 `.bak`。

## 在画布上写作

1. 点击「添加首段对白」，直接在卡片里写。说话人留空即旁白。Tab 切换输入框，Enter 续写下一句并沿用角色，Shift+Enter 在句内换行。空白行按 / 可切为演出或备注。拖动行左侧的点阵改变位置。
2. 右键点击行或点行末的「⋯」插入、拆分、移行或删除。拖动左侧点阵，用紫色插入线确认位置。整块删除用剧本段标题右侧的垃圾桶，Ctrl+Z 可撤销。粘贴文本保留在当前行。
3. 选中行后，在右侧从该行拆分。只要下段没有其他入口，就可在上段选择「合并下一段」。点连线上的加号能在两节点之间插入新段。
4. 点击「选择」创建选择卡片。每项都有自己的出口，可拖到已有节点或空白处，也可在右侧指定目标，留空即结束。多项可指向同一目标。点击「跳入来源」下的条目可回到对应的选项。
5. 拖动画布空白处平移，按 Shift 拖动框选，Ctrl+C / Ctrl+V 一起复制节点和内部连线。旧图若因卡片增高而重叠，点「整理」重新排布。底部「检查」能定位到问题所在。
6. 右上角下拉菜单可导出供审阅的 PNG 和 SVG，折叠段会完整展开。交接改稿请使用「导出可编辑副本」。

查看 [天台改稿样例](./tests/fixtures/天台改稿.plot.json)（多行对白段、演出、选择和汇合）、[M1 交接样例](./tests/fixtures/交接样例.plot.json)、[源文件格式与迁移说明](./docs/PLOT_V2.md)、[开发试验和测试命令](./docs/M0_M1.md)。1.1.0 旧格式保留在 [旧版格式说明](./FLOWCHART_JSON_FORMAT.md)。

## 条件与多图

- 用「项目 → 变量与对白图」添加整数、开关或外部条件。选中一条选项，设置「只选一次」、显示条件和选择后动作。用「判断」按顺序分流，用「状态」在任意位置修改局部变量。
- 每张图有一个入口。在「跳转」的后续节点中选另一张图，事件内的变量与已选记录会保留。额外对白键和外部条件的游戏 ID 可交接后再填。
- 选中节点可从这里按初值预演。在「变量与模拟背包」修改初值，应用并重演。点击「上一步」回退，点击「编辑此处」返回对应原文。模拟期间的修改不会写入稿件。
- 试用包附带以下分支样例。用[天台话题](./tests/fixtures/天台话题.plot.json)检查第 4 次解锁和回退，用[天台随身物品](./tests/fixtures/天台随身物品.plot.json)试跨图判断，用[花园水壶](./tests/fixtures/花园水壶.plot.json)试出示物品的三种结果。

## 长篇写作与演出

- 打开[夜班电台](./tests/fixtures/夜班电台.plot.json)，点击「剧本」。该排版样例含一段 74 句的编号对白和两条各 26 句的支线。点分支切换下文，回环处可跳回。剧本与画布共用一份稿件和撤销记录。Ctrl+F 搜索所有对白图，点击结果定位。
- 在大纲按住 Ctrl 多选节点，右侧可局部整理或创建折叠分组。缩小画布查看摘要，左栏可开启小地图。打开过的文件在顶部以标签显示，重启后点标签重新读取文件。草稿恢复仍可用。
- 打开[走廊回声](./tests/fixtures/走廊回声.plot.json)，选中台词，在右侧修改整段模式、单句时长、cue 和提示。样例键供验证格式，实际接入时按游戏资料修改。
- 「项目」中的「角色与物品」管理角色和物品，可从旧稿或本机资料库合入。冲突默认保留当前稿件。物品在「项目 → 变量与对白图」中绑定。游戏 ID 可以后补。
- 「版本对比」以当前内存稿为新版，选择旧源稿对照。导出预览中展开演出与待绑定资料，点击条目定位。

## 预演与导出

- 点击「预演」从入口开始。画布标出正在播放的行和经过的连接。选错分支时可回退，再点另一项。演出行等待确认，点击「继续」前进。箭头键左右切换步骤，Esc 退出。
- 地图与事件 ID 留空时可以预演。请先补全从入口可达的台词、演出和分支，普通对白与选项没有后续时会自动结束。作品中的无入口草稿会保留在源文件中。
- 开发者在「项目 → 剧本与游戏信息」填写地图与事件 ID，再打开「交付」。预览中的文件名可切换 JSON 与 GD，点击有标记的行可返回源节点。只有游戏文件需要有效 ID。
- 「保存游戏文件」在所选目录下新建事件目录。重名时另建带序号的版本。将当前事件的所有对白键合入游戏已有地图 JSON，按项目流程接入事件脚本并补写演出 TODO。不要用单事件输出替换整张地图的对白。
- 「保存交付包」将可编辑源文件放在 ZIP 的 `source/`，两份游戏文件放在 `game/`。备注只随可编辑源稿交付，不进入游戏文件或审阅图片。

## 开发环境

### 环境要求

- 建议使用 Node.js 24（`.nvmrc`）。本机使用 Node.js 26 安装时遇到 Electron 解压不完整，若提示 `Electron failed to install correctly`，请切换到 24 后重新执行 `npm ci`。
- npm

### 安装依赖

```bash
npm ci
```

### 本地开发（热更新）

```bash
npm run dev
```

说明：会启动 Vite（默认 `http://localhost:5173`）并在其就绪后拉起 Electron。

### 仅启动前端（浏览器预览，可用于调 UI）

```bash
npm run dev:react
```

注意：此模式下没有 Electron 的文件系统能力（`window.electronAPI` 不可用），保存/加载/导出/备份等会受限。

### 构建

```bash
npm run build
```

输出：
- 前端构建产物：`dist-react/`
- 主进程编译产物：`dist/`

## 打包与验证

打包前关闭输出目录中正在运行的编辑器。构建脚本使用本机安装的 Electron，禁用自动发布。

### macOS

在 Mac 上用目标架构的 Node.js 安装依赖。以下命令生成本机架构的应用，使用系统自带的 `codesign` 做本地签名并校验。

```bash
npm ci
npm run dist:mac
npm run test:mac
```

- 在 Apple Silicon 上，应用位于 `release/m6/mac-arm64/PlotEditor.app`，压缩包为 `release/m6/PlotEditor-2.0.0-rc.4-mac-arm64.zip`。只需生成应用时运行 `npm run pack:mac`。
- `test:mac` 解压 ZIP 并验证签名，再用六个临时用户目录验证离线写作、交接、导出和恢复。测试会自动代选文件对话框。
- 在 Finder 中右键点击应用，选择「显示包内容」，可在 `Contents/Resources/` 找到使用指南、教学剧本及样例。请将样例复制到工作目录后再编辑，以免自动保存改动应用包。

### 通用验证

| 命令 | 工作内容 |
|---|---|
| `npm run typecheck`、`npm test` | 类型、编译器、源稿、教学输出与备份恢复，ZIP 归档测试使用项目内的 7-Zip |
| `npm run test:ui` | 构建并回归写作流程，Mac 默认使用 Chrome，Windows 默认使用 Edge，可用 `PLOT_BROWSER` 指定浏览器通道 |
| `npm run test:desktop` | 构建并验证 Electron 真实文件读写、备份和图片导出 |

### Windows x64

使用 64 位 Node.js 24 和 npm。使用者只需要安装包或完整解压的 ZIP。安装版按用户安装，无需提升权限。候选版没有代码签名。按 Alt 调出系统菜单，Ctrl+Y 或 Ctrl+Shift+Z 重做，F1 打开离线帮助。

```powershell
npm ci
npm run typecheck
npm test
npm run dist:win
npm run test:release
```

| 命令 | 工作内容 |
|---|---|
| `npm run pack:win` 或 `npm run pack` | 生成 `release/windows/win-unpacked/PlotEditor.exe` 和配套资源 |
| `npm run trial` | 生成 `release/windows/PlotEditor-2.0.0-rc.4-win-x64.zip` |
| `npm run dist:win` 或 `npm run dist` | 生成同一份应用的 NSIS 安装包与免安装 ZIP |
| `npm run test:trial` | 在 Windows 上解压 ZIP，在六个临时用户目录中验证离线使用 |
| `npm run test:release` | 解出 NSIS 内的应用并逐文件对比 ZIP，校验程序架构、图标、版本、应用资源和帮助截图。Windows 验证机需安装完整版 7-Zip，可用 `SEVEN_ZIP` 指定 7z.exe |

在 macOS 上交叉构建时，打包脚本会让 electron-builder 获取锁定版本的 Windows Electron。若已下载并校验官方 win32-x64 ZIP，可将环境变量 `PLOT_WINDOWS_DIST` 设为含 electron.exe 的解压目录。首次生成安装包还需要下载 NSIS 工具。在 macOS 上运行 `test:release` 使用系统 tar 提取应用，模拟 Windows 键盘和路径界面并执行无头回归。

GitHub Actions 的 Windows x64 任务在 Windows 上运行类型、单元、界面、Electron 文件读写和打包测试。原生测试实际启动提取出的应用，以临时文件代选文件对话框。它不会运行安装向导。发布前仍需用实体中文输入法验证，并确认安装、升级和卸载体验。

## 目录结构

- **`electron/`**：Electron 主进程与 preload（文件系统、导出、备份等 IPC）
- **`src/`**：React 渲染进程（画布、节点/连线、属性面板、文件树等）
- **`src/editor/`** 包含画布卡片、属性面板、图编辑、排版和图片导出
- **`src/compiler/`** 校验入口和出口，编排对白段、演出、选择和跳转
- **`src/preview/`** 根据编译结果推进剧情与回退
- **`src/exporters/godot/`** 生成游戏文件和输出行定位信息
- **`src/models/`** 定义共享数据结构和基础操作
- **`src/domain/`**：v2 文件格式、校验与旧图迁移
- **`lab/`**：开发期画布对照试验
- **`tests/`**：单元、交互、桌面与样例测试
- **`dist/`**：主进程编译输出（由 `tsc -p tsconfig.electron.json` 生成）
- **`dist-react/`**：前端构建输出（由 Vite 生成）
- **`release/`**：electron-builder 打包输出（macOS 应用、Windows 安装包与免安装包）

## 常见问题（打包/运行）

- **打包时报 `EPERM: operation not permitted, unlink ... release\\m6\\win-unpacked\\...`**
  - 原因：旧的 `win-unpacked` 文件被占用（运行中的程序/资源管理器/杀软等）。
  - 处理：关闭占用进程后再打包。
- **打包后启动报 `Cannot find module 'archiver-utils'`**
  - 原因：主进程的 zip 备份功能依赖 `archiver`，其传递依赖在生产包中缺失。
  - 处理：确保 `archiver-utils` 在 `dependencies` 中，执行 `npm install` 后重新打包。

## License

MIT

