# Redline Monitor

Windows 显示器控制软件。单个 EXE，不到 2 MB；收进托盘后只剩一个进程。macOS 风格的深浅色界面，用刻度尺和红色指针调节，画面预览随参数实时变化。

[下载 Windows x64 版](https://github.com/remio666/redline-monitor/releases/latest) · [问题反馈](https://github.com/remio666/redline-monitor/issues) · [更新记录](CHANGELOG.md) · [架构说明](docs/architecture.md)

![控制中心：画面预览、刻度尺与场景](docs/images/home.png)

## 下载与体验

在 Releases 下载 `Redline-Monitor-0.6.0-Windows-x64.zip` 并解压。

- **模拟体验**：双击 `Start-Simulation.cmd`，所有调节只作用于两台虚拟显示器，禁止启动真实硬件通信程序。
- **真实控制**：直接运行 `Redline-Monitor-0.6.0.exe`。需要 Windows x64、[WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)（Windows 11 自带）、正常工作的显卡驱动、支持 DDC/CI 的显示器与可传输控制信号的连接。
- **托盘**：单击图标打开快捷面板，双击打开控制中心。关闭窗口默认收到托盘，联动和定时继续工作，界面引擎在 30 秒后释放。「设置 → 应用」里可以改为直接退出。
- **从 0.5.x 升级**：先从托盘完全退出旧版。设置、场景和快照会沿用；登录启动会改为指向新文件。

无需安装，当前发行文件未做代码签名。ZIP 附带 EXE 的 `SHA256SUMS.txt`；Release 同时提供 ZIP 的 SHA-256 校验文件。

## 功能

- 画面与色彩：亮度、对比度、色温、RGB、Gamma、锐度、HDR、低蓝光、色域、局部调光等。
- 电竞中心：游戏模式、Overdrive、暗部增强、游戏色彩、低输入延迟、准星、计数器，以及支持设备上的 Adaptive-Sync、狙击辅助和 AI Vision。
- 显示与声音：输入源、音量、静音、分辨率、刷新率、旋转与 Windows HDR。
- 灯效与面板护理：LightFX、RGB、OLED 位移、屏保和刷新等设备支持的选项。
- 托盘快捷面板：亮度、音量、输入源、场景及快照入口。
- 每台显示器最多保存 20 份画面快照和 60 条调整记录；恢复后回读，失败尝试回退。最近的调整可以逐步撤销，每条记录都能展开看改了什么。
- 调节请求合并与串行通信，拖动时先预览目标值，再反馈回读状态。
- 本地场景、游戏进程联动、空闲与每周定时关屏、自定义快捷键、窗口分区和使用统计。
- Ctrl+K 搜索、Ctrl+Z 撤销、完整键盘操作，支持系统减少动态效果。
- 只显示当前显示器支持的设置；不支持的项目列在「设置 → 设备 → 诊断」。

画面快照不包含分辨率、刷新率、旋转、输入源、电源、OSD 语言或一次性护理命令。显示模式和旋转采用确认倒计时，超时回退。

## 兼容范围

日常运行使用自有后端，不需要 G-MENU 服务、DLL 或安装目录。标准控制优先使用 Windows DDC/CI；AOC 扩展与标准控制回退通过系统 NVIDIA NVAPI I²C 实现。AMD/Intel 厂商扩展通道尚未实现。

代码包含 97 个硬件参数定义，界面按设备声明和实际回读显示可用状态。模拟器覆盖数量不等于实机能力。早期在 AOC Q27G3Z 上验证过部分标准及电竞控制；当前发布整理与自动化验收仅使用模拟设备。OLED、灯效、AI Vision 与复杂多屏热插拔仍需实机验证。

USB 固件刷写、云端固件下载、专用键鼠宏和音频外设工作流尚未实现。项目与 AOC、TPV 或 G-MENU 无官方关联。

## 源码开发

需要 Git、Node.js 22 或以上版本。构建桌面包需要 Windows x64 与 .NET Framework 4.x C# 编译器（脚本使用系统 `csc.exe`）。

```powershell
git clone https://github.com/remio666/redline-monitor.git
cd redline-monitor
npm ci
npm run deps              # 从 nuget.org 下载并校验固定版本的构建依赖
npm run build
npm run simulate:desktop
```

网页模拟预览：

```powershell
npm run simulate
# http://127.0.0.1:17323
```

模拟版数据与真实版分别保存。模拟模式强制 `REDLINE_NO_HARDWARE=1`，不注册全局快捷键或更改 Windows 登录启动项。

需要真实控制时，直接运行 `dist/` 中的 EXE。

## 测试与构建

```powershell
npm test
npm run test:host
npm run build
npm run test:desktop
npm run verify:package
npm run release:package
```

`npm test` 自动强制禁止硬件通信；`test:host` 在发行版使用的脚本引擎里再跑一遍同样的核心测试；原生协议测试只测试编解码。桌面测试使用隔离的虚拟设备数据，不修改真实显示器。构建只编译和打包，不运行硬件后端。

`dist/` 内生成便携 EXE、模拟启动器、Windows x64 ZIP 和 SHA-256 文件。GitHub Actions 在 Windows 上运行模拟检查及构建；推送与 package.json 版本一致的 `v*` 标签可创建 Release。

## 项目结构

```text
public/          主界面、快捷面板、样式与动画
src/             控制器、独立后端、模拟器、队列与快照
src/host/        原生外壳：窗口、托盘、脚本宿主
src/native/      自有 Windows x64 C# 通信程序源码
research/        运行所需的接口目录（不含反编译源码或实机记录）
tests/           模拟、协议、事务与恢复测试
scripts/         模拟验收、构建、打包与包内容验证
.github/         CI、Release 流程与反馈模板
docs/            架构说明与模拟截图
```

发布包不携带厂商二进制、原厂反编译源码或下载工具。配置、场景、快照和日志保存在本机，不能提交到公开仓库。参与开发和问题反馈见 [CONTRIBUTING.md](CONTRIBUTING.md)，安全问题见 [SECURITY.md](SECURITY.md)。

## 许可证

自有代码采用 [MIT License](LICENSE)。内嵌组件的许可证见 [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)。互操作研究使用过 [REA](https://github.com/morluto/rea)；工具和原厂程序均不随本项目分发。
