# Plot Editor · 2.0 开发版

M0 / M1 已实现可编辑源文件和旧图迁移。当前桌面版可用于编写与交换流程图。游戏 JSON 和 GD 的自动生成安排在 M3。

## 文件交接

- 编剧选择「导出可编辑流程图」，发送一个 `.plot.json` 即可。该操作保留当前工作路径。选项未连完、地图和事件 ID 为空时也能交付。
- 开发者选择「导入副本」并指定新文件，继续修改。直接「打开」会在原 v2 文件上自动保存。点击画布空白处可修改剧本名、地图和事件 ID。
- 旧版文件打开后先确认选项顺序、演出建议与迁移报告，迁移结果另存为新版。高版本只读，游戏对白 JSON 不作为源文件导入。
- Ctrl+S 保存，Ctrl+Shift+S 另存。退出前未保存的内容可在「恢复草稿」查看。上一版文件在源文件旁，扩展名为 `.bak`。
- 画布支持节点、连接、框选、拖动、复制粘贴和 PNG/SVG 导出。双击编辑文字，Enter 提交，Shift+Enter 换行。Ctrl+Z 和 Ctrl+Shift+Z 撤销与重做。

查看 [可编辑样例](./tests/fixtures/交接样例.plot.json)、[源文件格式与迁移说明](./docs/PLOT_V2.md)、[开发试验和测试命令](./docs/M0_M1.md)。1.1.0 旧格式保留在 [旧版格式说明](./FLOWCHART_JSON_FORMAT.md)。

## 开发环境

### 环境要求

- 建议 Node.js 22 或 24（本次测试使用 24）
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

## 打包（Windows 安装包）

### 标准打包

```bash
npm run dist
```

也可以只生成解压目录（不生成安装包）：

```bash
npm run pack
```

产物目录：`release/`
- 安装包：`release/Flowchart Json Editor Setup *.exe`
- 解压目录：`release/win-unpacked/Flowchart Json Editor.exe`

### 备用打包（避免旧目录被占用导致清理失败）

当 `release/win-unpacked` 被系统占用（常见于刚运行过打包后的 exe）导致 `EPERM unlink ...` 时，可用：

```bash
npm run dist:alt
```

产物目录：`release-alt/`

## 目录结构

- **`electron/`**：Electron 主进程与 preload（文件系统、导出、备份等 IPC）
- **`src/`**：React 渲染进程（画布、节点/连线、属性面板、文件树等）
- **`src/models/`**：画布模型与编辑操作
- **`src/domain/`**：v2 文件格式、校验与旧图迁移
- **`lab/`**：开发期画布对照试验
- **`tests/`**：单元、交互、桌面与样例测试
- **`dist/`**：主进程编译输出（由 `tsc -p tsconfig.electron.json` 生成）
- **`dist-react/`**：前端构建输出（由 Vite 生成）
- **`release/`**：electron-builder 打包输出（安装包与 win-unpacked）

## 常见问题（打包/运行）

- **打包时报 `EPERM: operation not permitted, unlink ... release\\win-unpacked\\...`**
  - 原因：旧的 `win-unpacked` 文件被占用（运行中的程序/资源管理器/杀软等）。
  - 处理：关闭占用进程后再打包，或直接使用 `npm run dist:alt` 输出到新目录。
- **打包后启动报 `Cannot find module 'archiver-utils'`**
  - 原因：主进程的 zip 备份功能依赖 `archiver`，其传递依赖在生产包中缺失。
  - 处理：确保 `archiver-utils` 在 `dependencies` 中，执行 `npm install` 后重新打包。

## License

MIT

