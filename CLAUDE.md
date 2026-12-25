# Claude Code 接手入口

先阅读 [完整交接文档](docs/CLAUDE_CODE_HANDOFF.md)，再查看当前 `git status` 和相关源码。本文件适用于 Redline Monitor 显示器控制项目。

## 当前开发约束

- 用户要求所有开发测试仅使用模拟设备，不连接、不读取或改动当前真实显示器。此约束持续有效，直到用户明确授权实机测试。
- 启动、调试和测试进程时设置 `REDLINE_NO_HARDWARE=1`，并使用 `--simulate` 或 `npm run simulate:desktop`。两者同时使用。不要直接打开未带模拟参数的 EXE 做验收。
- 模拟状态应同时满足 `state.simulated === true` 和 `state.backend.transport === 'simulated'`。`driverConnected` 为真不能用来判断是否启动了真实桥。
- 模拟数据与正式数据隔离；不要修改 `data/`、正式版用户目录或删除未完成的恢复文件来绕过问题。
- 保留 macOS 风格、深浅色、红色强调色、独立电竞页面和流畅动画；支持系统减少动态效果。
- 保留参数校验、显示器身份校验、回读确认、请求串行化、失败回退及退出清理。不要以恢复 G-MENU 服务依赖的方式补功能。
- 本地有不属于公开仓库的逆向资料、个人数据、原型和演示文件。只暂存明确属于本次任务的文件，不要直接 `git add .`。
- 新增 `scripts/` 文件会受 `.gitignore` 白名单限制，需要明确添加例外。不要放宽整个研究目录的忽略规则。
- `src/host/*.cs` 用系统 `csc.exe` 编译，只支持 C# 5 语法。控制核心同时在 Node 和 Jint 中运行，改动后两套测试都要跑。
- 完成代码改动后按影响范围运行模拟测试。提交、推送和发布以当前用户授权范围为准；旧版本发布记录不等于每次改动都应自动上传。

## 常用安全命令

```powershell
$env:REDLINE_NO_HARDWARE = '1'
npm test
npm run test:host
npm run build
npm run test:desktop
npm run simulate:desktop
```

完整命令、文件地图、数据和恢复格式、测试证据与待办见交接文档。
