# Redline Monitor

Windows 显示器控制软件，采用 macOS 风格的深浅色界面与红色强调色，提供独立电竞页面、托盘快控、画面快照和撤销。

[下载 Windows x64 版](https://github.com/remio666/redline-monitor/releases/latest) · [问题反馈](https://github.com/remio666/redline-monitor/issues) · [更新记录](CHANGELOG.md) · [架构说明](docs/architecture.md)

![应用设置与托盘关闭行为](docs/images/settings.png)

## 下载与体验

在 Releases 下载 `Redline-Monitor-0.5.1-Windows-x64.zip` 并解压。

- **模拟体验**：双击 `Start-Simulation.cmd`，所有调节只作用于两台虚拟显示器，禁止启动真实硬件通信程序。
- **真实控制**：直接运行 `Redline-Monitor-0.5.1.exe`。需要 Windows x64、正常工作的显卡驱动、支持 DDC/CI 的显示器与可传输控制信号的连接。
- **托盘行为**：「系统设置 → 应用设置 → 关闭主窗口时」可选择「隐藏到托盘」或「直接退出」。默认隐藏，选择会记住；托盘菜单和快捷面板的「完全退出」始终结束程序。

便携版无需安装 Node.js，当前发行文件未做代码签名。ZIP 附带 EXE 的 `SHA256SUMS.txt`；Release 同时提供 ZIP 的 SHA-256 校验文件。

## 功能

- 画面与色彩：亮度、对比度、色温、RGB、Gamma、锐度、HDR、低蓝光、色域、局部调光等。
- 电竞中心：游戏模式、Overdrive、暗部增强、游戏色彩、低输入延迟、准星、计数器，以及支持设备上的 Adaptive-Sync、狙击辅助和 AI Vision。
- 显示与声音：输入源、音量、静音、分辨率、刷新率、旋转与 Windows HDR。
- 灯效与面板护理：LightFX、RGB、OLED 位移、屏保和刷新等设备支持的选项。
- 托盘快捷面板：亮度、音量、输入源、场景及快照入口。
- 每台显示器最多保存 20 份画面快照和 60 条调整记录；恢复前预览差异，完成后回读，失败尝试回退。最近调整可逆序撤销。
- 调节请求合并与串行通信，拖动时先预览目标值，再反馈回读状态。
- 本地场景、游戏进程联动、空闲与每周定时关屏、自定义快捷键、窗口分区和使用统计。
- 分组导航、Ctrl+K 搜索、页面及选项过渡动画，支持系统减少动态效果。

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
npm run simulate:desktop
```

网页模拟预览：

```powershell
npm run simulate
# http://127.0.0.1:17323
```

模拟版数据与真实版分别保存。模拟模式强制 `REDLINE_NO_HARDWARE=1`，不注册全局快捷键或更改 Windows 登录启动项。

需要真实控制时，先编译自有桥接程序，再启动：

```powershell
npm run build:native
npm start
```

## 测试与构建

```powershell
npm test
npm run test:desktop
npm run build
npm run verify:package
npm run release:package
```

`npm test` 自动强制禁止硬件通信；原生协议测试只测试编解码。桌面测试使用隔离的虚拟设备数据，不修改真实显示器。构建只编译和打包，不运行硬件后端。

`dist/` 内生成便携 EXE、模拟启动器、Windows x64 ZIP 和 SHA-256 文件。GitHub Actions 在 Windows 上运行模拟检查及构建；推送与 package.json 版本一致的 `v*` 标签可创建 Release。

## 项目结构

```text
public/          主界面、快捷面板、样式与动画
src/             控制器、独立后端、模拟器、队列与快照
src/native/      自有 Windows x64 C# 通信程序源码
research/        运行所需的接口目录（不含反编译源码或实机记录）
tests/           模拟、协议、事务与恢复测试
scripts/         模拟验收、构建、打包与包内容验证
.github/         CI、Release 流程与反馈模板
docs/            架构说明与模拟截图
```

发布包不携带厂商二进制、原厂反编译源码或下载工具。配置、场景、快照和日志保存在本机，不能提交到公开仓库。参与开发和问题反馈见 [CONTRIBUTING.md](CONTRIBUTING.md)，安全问题见 [SECURITY.md](SECURITY.md)。

## 许可证

自有代码采用 [MIT License](LICENSE)。Electron 与构建依赖保留各自许可证。互操作研究使用过 [REA](https://github.com/morluto/rea)；工具和原厂程序均不随本项目分发。
