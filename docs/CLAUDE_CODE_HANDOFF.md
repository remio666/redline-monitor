# Redline Monitor → Claude Code 交接文档

交接日期：2026-11-19（Asia/Singapore）。本文根据本地源码、Git 状态、构建脚本及已有验证记录编写。此次仅整理文档，没有启动应用、访问显示器或重新运行测试。

## 1. 接手结论

项目已有可运行、已公开发布的 v0.5.1。它是 Windows Electron 桌面显示器控制软件，采用自有控制后端；继续开发应从现有实现补齐能力和测试，不需要重新从 G-MENU 服务桥起步。

| 项目 | 当前基线 |
| --- | --- |
| 本地工作区 | `C:\Users\666\Documents\ChatGPT\REA逆向` |
| GitHub | https://github.com/remio666/redline-monitor |
| 分支 / 本地 HEAD | `main` / `9bf2046`（Initial public release: Redline Monitor v0.5.1） |
| 包版本 / 许可证 | `0.5.1` / MIT |
| 发行页 | https://github.com/remio666/redline-monitor/releases/tag/v0.5.1 |
| 技术栈 | Electron、原生 HTML/CSS/JavaScript、Node.js ESM、Windows C# x64 桥 |
| UI 框架 | 无 React/Vue；直接渲染 DOM |
| 开发和 CI | Node.js ≥22；Windows 构建；GitHub Actions |

以上 Git 信息是本地当前状态；本次未 fetch 或重新核对远端 HEAD。交接开始时没有已跟踪文件的修改，但有未跟踪的 `artifacts/`、`prototypes/` 和一份点云技术综述 PPTX。它们不属于这个公开版本，不能顺手纳入显示器项目提交。本文和根目录 `CLAUDE.md` 是本次新增文件。

## 2. 用户要求与测试边界

用户最初希望研究 G-MENU，重建其显示器控制功能，并加入底层可确认的隐藏参数。界面从参考图发展为 macOS 风格的桌面控制中心，保留黑红电竞主题、浅色外观、顺滑切换和独立电竞页面。

**后续开发只用模拟设备，不连接、读取或改动当前真实显示器，直到用户另行明确授权。** 这包括亮度、Gamma、显示器 HDR、Windows HDR、分辨率、刷新率、输入源、电源、自动化和面板护理命令。

这项约束有实际背景：早期实机 HDR 测试曾遗留状态，使画面灰蒙；随后关闭 Windows HDR，恢复当时的硬件 HDR、Gamma、亮度并得到用户确认。历史记录中的亮度 36、Gamma 2、硬件 HDR 关闭等值只是当时基线，不能当成现在应写入的恢复值。后来的所有开发验收都改用模拟器。

每次新启动测试进程都应同时使用模拟参数和 `REDLINE_NO_HARDWARE=1`。不要运行无 `--simulate` 的桌面程序、普通 `npm start` 或 `npm run serve`。不要以“只读检测”为由启动真实桥，也不要运行本地遗留的实机测试脚本。

## 3. 已实现与未完成范围

### 已实现的软件能力

- 九个主页面：概览、画面与色彩、显示与声音、电竞中心、氛围灯效、面板护理、场景配置、使用统计、系统设置。
- 页内分组、Ctrl+K 搜索、侧栏折叠、深浅色及跟随系统、页面和选项过渡、减少动态效果。
- 97 个硬件参数定义；标准和扩展能力判断、数值范围和枚举校验，按设备能力开放控制。
- 画面、色彩、游戏响应与辅助、声音、输入源、灯光、OLED 护理等统一参数入口。
- Windows 显示模式、旋转、HDR；显示模式与旋转有 20 秒确认与超时回退。
- 场景保存、差异预览、应用、重命名、JSON 导入导出。
- 游戏进程联动、退出游戏后恢复、空闲待机/关屏、分钟级每周关屏计划、自定义快捷键、窗口分区、使用统计。
- 托盘快控：亮度、音量、输入源、场景、快照与撤销入口；主窗口与快控共享状态和外观。
- 每台显示器最多 20 份快照、60 条历史；预览差异、恢复、按最近顺序撤销，快照恢复本身也有历史。
- 连续调节合并、串行通信、目标值预览，以及等待应用、等待回读、已确认、失败状态。
- v0.5.1 默认关闭主窗口后隐藏到托盘；设置中可切换直接退出并持久保存。完全退出始终结束程序。

### 兼容性和功能缺口

- 不依赖 G-MENU 服务、厂商 DLL 或安装目录。正式运行仍依赖 Windows 和正常工作的显卡驱动。
- 标准控制优先走 Windows DDC/CI；标准回退与 AOC 扩展当前通过系统 NVIDIA NVAPI I²C 实现。AMD/Intel 厂商扩展通道尚未实现。
- OLED、灯效和 AI Vision 已有界面、定义及模拟覆盖，尚无对应实机效果验证。
- 复杂多屏克隆、热插拔与设备重枚举还需要专门适配和回归验证。
- USB 固件刷写、云端固件下载、专用键鼠宏和音频外设工作流尚未实现。
- 固件刷写没有提供可执行按钮；不要把接口名或参数定义数量宣传为完整兼容 G-MENU 所有型号和功能。
- 两台虚拟设备覆盖的参数数量仅用于测试，不能作为真实显示器支持数量。

## 4. 安全启动与工作流程

在本机可直接使用现有工作区；新机器从 GitHub 克隆。依赖以 `package-lock.json` 为准，不要为了开始开发先无差别升级依赖。

```powershell
Set-Location 'C:\Users\666\Documents\ChatGPT\REA逆向'
git status --short
git log -3 --oneline
$env:REDLINE_NO_HARDWARE = '1'
npm ci
npm test
npm run simulate:desktop
```

若现有依赖已经可用，无须为了阅读代码重装。网页模拟预览为 `npm run simulate`，地址 `http://127.0.0.1:17323`；Electron 桌面会使用随机回环端口，托盘功能应在桌面版验证。

需要隔离一次新的桌面演示数据时，在启动前设置：

```powershell
$env:REDLINE_NO_HARDWARE = '1'
$env:REDLINE_SIMULATION_DATA = Join-Path $PWD 'output/claude-simulation'
npm run simulate:desktop
```

通过回环 `/api/state` 确认 `simulated === true`、`backend.transport === 'simulated'`。`driverConnected` 在模拟器中也可能为真，不能据此判断是真实进程。不要把 GET 状态响应里的随机 token 写入文档、截图日志或公开 Issue。

本地现成模拟启动器为 `dist/Redline-Monitor-0.5.1-Simulation.cmd`；ZIP 解压目录中的入口是 `Start-Simulation.cmd`。直接打开 EXE 会进入真实模式。旧的 `output/*session.json` 只是历史端口/PID记录，不能当作当前运行状态或照抄 PID 结束进程。

## 5. 架构和源码地图

```text
Electron 主进程 src/desktop.cjs
  ├ 主窗口 public/index.html + app.js
  ├ 托盘快控 public/quick.html + quick.js
  └ 受限 preload IPC
          ↓ 回环 HTTP API / SSE
src/server.mjs → src/controller.mjs
  ├ 参数校验 / 操作排他 / 请求队列 / 快照 / 事务恢复
  └ src/direct.mjs（统一数据结构及本地自动化配置）
       ├ SimulatedBridge（内存设备）
       └ NativeBridge → 自有 DirectMonitorBridge.exe
            ├ Windows DDC/CI
            ├ NVIDIA NVAPI I²C
            └ Windows 显示、HDR、窗口和空闲状态 API
```

| 文件 | 修改入口与职责 |
| --- | --- |
| `src/desktop.cjs` | 主/快控窗口、托盘、单实例、快捷键、关闭与退出、外观持久化 |
| `src/preload.cjs` | 窗口动作白名单、外观同步、历史页面导航事件 |
| `src/server.mjs` | 仅绑定 127.0.0.1；静态文件、状态、SSE、POST token 与 Origin 检查 |
| `src/controller.mjs` | 调节、快照、HDR、显示模式、场景事务、恢复、自动化与关闭清理的核心 |
| `src/controls.mjs` | 参数定义、页面归属、范围与枚举校验、原生请求映射 |
| `src/protocol.mjs` / `protocol-data.json` | MCCS 能力字符串、嵌套扩展命名空间、支持位及协议数据 |
| `src/direct.mjs` | 原生/模拟响应适配为统一视图；部分历史字段名保留 G-MENU 命名，不代表服务依赖 |
| `src/native.mjs` | JSON 行协议子进程通信、身份绑定、串行化、超时和禁止硬件启动检查 |
| `src/native/DirectMonitorBridge.cs` | 自有 Windows x64 DDC/NVAPI 与系统 API 桥 |
| `src/native/WindowsHdr.cs` | Windows HDR 专用接口及旧系统回退 |
| `src/simulated.mjs` | 两台虚拟显示器、HDR 联动、设备隔离、故障注入、模式与进程状态 |
| `src/control-queue.mjs` | 设备+参数维度待发送值合并，串行执行、失败取消、确认状态 |
| `src/picture-history.mjs` | 画面快照、历史、1.8 秒连续操作合并、按设备最近顺序撤销 |
| `src/profiles.mjs` | 场景安全键、应用顺序、差异、导入校验 |
| `src/game.mjs` | 游戏进程绑定、进入应用、离开恢复 |
| `public/app.js` | 主页面渲染、表单、API、搜索与交互状态；目前文件较大 |
| `public/workspace.js` | 九页导航、页内标签、参数分组 |
| `public/panels.js` | 场景和游戏联动等面板 |
| `public/control-edits.js` | 前端 120ms 合并、释放即提交、乐观目标值、过期响应抑制 |
| `public/picture-history.js` | 快照卡片、历史与撤销视图 |
| `public/quick.js` / `quick.css` | 快控操作、状态共享、确认弹窗和面板外观 |
| `public/styles.css` / `motion.css` | 主界面主题、布局、动画与减少动态效果支持 |
| `research/api-catalog.json` | 运行必需的接口目录；构造 Controller 时加载并过滤，不能因目录叫 research 就删除 |

`server.mjs` 使用静态文件白名单。拆出新的前端模块后必须同时补路由，否则浏览器加载会 404。

## 6. 必须保留的行为与数据约定

### 调节链路

`/api/control` → `Controller.write()` → 普通安全参数进入 `ControlQueue` → `writeTracked()` 读取操作前状态 → `writeOne()` 写入并回读 → 记录历史。

队列默认等待 90ms 以合并待发送目标。同一设备同一参数只保留最后待发送值；正在执行的写入完成后继续处理最终目标。被替代的调用返回 `superseded`，不能向旧调用谎报其目标已确认。单项失败会取消排队中的写入。不能仅通过增大防抖时间或并发写入来解决响应问题。

普通参数等待通信期间仍允许继续导航和调节；批量事务、显示器切换与显示模式确认有更严格的互斥。读取或写入时校验显示器身份，不能仅凭列表下标在设备变化后继续发送。

### 快照、场景与恢复

- 快照按设备身份保存硬件参数与真实 Windows HDR 状态；不包含分辨率、旋转、输入源、电源、OSD 语言/菜单及一次性命令。
- 恢复流程先新读当前画面，写恢复日志，再应用目标并回读。失败时回退操作前状态；回退失败保留日志供重启处理。
- 一台设备的撤销必须从最近未撤销记录开始。1.8 秒内连续同参数调节可合并；保存快照会打断合并。
- 改 Windows HDR 时可能联动硬件亮度、Gamma 和硬件 HDR 模式，不能只恢复一个布尔值。不要混淆 WCG 与 HDR。
- 一次性 OLED 刷新只能反馈请求已发送，不应宣称面板护理已完成。
- `Controller.close()` 等待队列和活动操作，再回退未确认模式、恢复游戏前画面并停止后端。不要直接 kill 子进程来代替正常退出。

### 数据位置

| 运行方式 | 数据位置 |
| --- | --- |
| 网页模拟 | 工作区 `output/simulation-data/` |
| 正式源码运行 | 工作区 `data/` |
| Electron 模拟 | `REDLINE_SIMULATION_DATA` 指定目录，或 Electron userData 下 `simulation/`；控制数据在其 `data/` 子目录 |
| 便携正式版 | Electron `app.getPath('userData')/data/`，具体以运行时解析结果为准 |

关键文件：`settings.json`（场景、自动化、应用设置、统计等）、`picture-history.json`（快照与历史）、`appearance.json`（桌面外观，位于 userData 根）、`actions.jsonl`（操作日志）。恢复日志包括 `mode-recovery.json`、`hdr-recovery.json`、`profile-recovery.json`、`game-recovery.json`、`picture-recovery.json`。不要跨真实/模拟目录复制这些文件，不要为清除报错直接删除它们。

`closeToTray` 缺省或非显式 false 时为 true；已有 false 保留。收起主窗口不停止自动化；托盘或快控“完全退出”始终调用退出路径。模拟模式允许改这一应用内关闭选项，但禁止改 Windows 登录启动、窗口置顶等受限选项。

## 7. API 定位与前端注意点

常用只读入口：`GET /api/state`、`GET /api/events`（SSE）、`GET /api/profile/export`、`GET /api/export`。POST 使用 `Content-Type: application/json` 和当前状态中的 `X-Redline-Token`，并遵守来源校验。

主要写入口：`/api/control`、`/api/picture/{save,preview,restore,delete}`、`/api/profile/{save,apply,preview,import,rename,delete}`、`/api/controls/apply`、`/api/select`、`/api/mode`、`/api/orientation`、`/api/mode/{confirm,revert}`、`/api/game-binding`、`/api/app-setting`。完整请求字段以 `src/server.mjs` 和现有测试为准。

快照 API 必须提供与当前选择一致的 `monitor`。接口目录中的旧方法名不等于任意调用权限，不能通过 `/api/invoke` 或 `/api/service` 放开未经实现的厂商操作。

主窗口和快控是两个 Electron 页面。快控失焦自动隐藏；自动化只切换调试 tab 不一定让原生窗口可见。遇到按钮稳定性/截图超时时先检查窗口是否隐藏或最小化，使用现有受限窗口动作恢复。不要反复强制点击隐藏页面。UI 更新应保留滑块焦点、输入中的文本和未提交的颜色，旧响应不能覆盖新操作。

## 8. 测试、构建与既有证据

### 命令与执行边界

```powershell
$env:REDLINE_NO_HARDWARE = '1'
npm test                 # Node 测试；runner 再次强制硬件禁用
npm run test:desktop     # Playwright Electron；隔离模拟数据
npm run build            # prebuild 编译自有桥，然后生成便携 EXE；不运行桥
npm run verify:package   # 校验 asar 源码一致、排除原厂组件，生成启动器和哈希
npm run release:package  # 生成 Windows x64 ZIP 与 SHA-256
```

Windows 原生编译依赖 `%WINDIR%/Microsoft.NET/Framework64/v4.0.30319/csc.exe` 和系统 `System.Web.Extensions.dll`。原生协议测试选择独立测试 Main，只验证编解码，不进入桥程序的硬件入口。

桌面测试位于 `scripts/ui-v05-desktop.mjs`，目前通过 `@playwright/cli` 的依赖获得 `playwright`。它创建 `output/desktop-ui-v05-*`，可用 `REDLINE_TEST_EXECUTABLE` 指定打包后的 Electron 可执行文件；不要把 NSIS 便携启动壳随意当作 Electron 测试可执行文件。

测试重点：参数能力与枚举空洞、支持位、错误回读、模拟隔离、HDR 联动与失败恢复、跨设备保护、场景全量回退、游戏进入/离开恢复、快照/撤销、队列合并与取消、退出等待、HTTP 陈旧设备拒绝，以及托盘生命周期。

### 已完成的历史验证

2026-11-07 发布时：本地 40 项逻辑/协议/API 测试、9 项桌面模拟检查、从 Git 提交导出的干净源码副本测试均通过；Windows 构建、包校验和 ZIP 打包通过。GitHub 的 [Simulation CI](https://github.com/remio666/redline-monitor/actions/runs/42326423927) 与 [Release](https://github.com/remio666/redline-monitor/actions/runs/42326423944) 当时均成功。

本地证据：`research/ui-v051-desktop.json`、`research/package-verification.json`。`research/verification-v05.json` 对应旧的 **0.5.0**，其 49 项浏览器/6 项桌面数据不能替代本次 0.5.1 验证。研究目录证据多数未提交到 GitHub，新克隆没有这些文件是预期情况。

v0.5.1 公开 ZIP 的历史 SHA-256：

```text
f35b40c467cb043086b966d8698b98c448ef96ae6f22044d76874385404fffe6
```

这不是要求未来重构建必须得到相同哈希。便携 EXE 与编译产物可能受构建环境和时间影响。当前交接未重跑以上测试，也未检查历史进程是否仍运行。

## 9. Git、发布和本地研究资料

公开仓库只收录自有源码、必要协议/接口事实、文档、模拟测试与构建脚本。原厂反编译源码、DLL、REA 分析大文件、真实设备数据、工具下载、`dist/` 和 `node_modules/` 不上传。

`.gitignore` 对 `research/*` 和 `scripts/*` 使用排除后再逐个放行的规则。新增模拟脚本需要添加明确例外，并用 `git check-ignore -v 路径`、`git diff --cached --stat` 检查。不要为了让新文件出现而整体取消研究目录忽略。根目录未跟踪的原型、点云演示等内容也不会自动变成该项目资产。

CI：`.github/workflows/ci.yml`，在 main push、PR 或手动运行时测试、构建并上传 artifact。Release：`.github/workflows/release.yml`，在 `v*` tag 或手动指定 tag 时校验包版本、模拟测试、构建和发布。tag 必须匹配 `package.json` 版本；已有 Release 会保留原附件。首轮运行曾出现 Actions v4 的 Node 20 运行时弃用提示，后续可按官方支持版本维护；不要在未检查时写成已升级。

需要新发布时同步版本元数据、锁文件、界面版本文案、README 与 CHANGELOG，先完成模拟验收和打包；提交/推送/发布遵守当次用户授权。GitHub CLI 的登录凭据不属于交接内容，不要读取、复制或写入文档。

本地有 `research/protocol.md`、`feature-matrix.md`、反编译结果与 `tools/`，可用于理解既有实现，但不是全部都能再分发。旧 `src/gmenu.mjs`、`src/native/MonitorBridge.cs` 和旧测试脚本仍可能存在于磁盘，已被 Git/发布排除；不要把它们当作当前生产调用链。

普通源码阅读不需要启动 REA。确需继续逆向时读取当前 `reverse-engineer-anything` skill，使用实际安装服务版本；本交接没有核验当前 REA 版本。用户另有维护约定：更新 REA 包后运行 `tools/sync-rea-magpie-skill.ps1`，同步 magpie 托管 skill，保留 MCP 路由和 agent 分配；不要使用 `--client codex` 改回独立直连，也不要直接编辑 magpie 配置 JSON。更新后分别经 Codex、DSH 的 magpie 路由查询 `binary_session` 核对服务、skill 版本及 alignment。

## 10. 后续开发建议

以下是建议，尚未作为本轮开发任务执行。接手后先确认用户的新需求，不要直接大范围重写。

1. **补强模拟场景覆盖**：热插拔、重枚举、设备消失、相同型号多屏、睡眠恢复、陈旧响应，验证错误时不跨设备写入。
2. **按行为拆分核心文件**：`controller.mjs` 与 `app.js` 较大，可先抽出 HDR/恢复、快照事务、自动化、页面视图；维持原 API 与失败处理，逐步迁移。
3. **维护可重复的 UI 验收**：将本地旧版浏览器验证中有价值的流程整理为明确可运行脚本；补强焦点、连续调节、无障碍及减少动态效果。不要仅靠截图判断通信正确。
4. **提高设备能力可解释性**：区分“不支持”“暂时读不到”“当前模式锁定”；不要扩大写入范围来让 UI 看似完整。
5. **维护工程依赖与发布体验**：核对 Electron/Actions 支持状态、显式声明桌面测试依赖、版本文案统一、签名和升级策略；升级后重新模拟验证。
6. **扩展兼容通道**：AMD/Intel 或新型号需要协议依据和独立实现，先用录制响应/模拟夹具验证；实机试验另行取得用户明确授权。

## 11. 给 Claude Code 的接手提示

可以把下面这段连同本文件路径发给 Claude Code：

> 请接手当前目录中的 Redline Monitor。先读根目录 CLAUDE.md、docs/CLAUDE_CODE_HANDOFF.md 和 README.md，再核对 git status 与源码。当前本地基线是 v0.5.1 / 9bf2046。所有测试继续仅用模拟设备，启动时同时设置 REDLINE_NO_HARDWARE=1 和 --simulate，不要连接、读取或改变我的真实显示器，不要运行普通 npm start、npm run serve 或无模拟参数的 EXE。保留 macOS 风格、深浅色、红色强调色、电竞页和动画，保留独立后端、回读、身份校验和事务恢复。先说明你核对到的状态与具体改动范围，再按我接下来给的功能需求开发。目录中未跟踪的原型/演示文件与本任务无关，不要顺手提交；本轮没有要求自动推送或发布。
