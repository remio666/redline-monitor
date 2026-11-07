# 架构与兼容范围

```text
Electron 主窗口 / 托盘快捷面板
  → 127.0.0.1 HTTP API（随机请求令牌、来源校验）
  → Controller（参数校验、请求合并、回读、事务恢复）
      ├ SimulatedBridge：两台虚拟设备，禁止启动硬件桥
      └ DirectBackend → 自有 DirectMonitorBridge.exe
          ├ Windows DDC/CI：标准 VCP
          ├ NVIDIA NVAPI I²C：标准回退及已确认的 AOC 扩展
          └ Windows API：显示模式、HDR、窗口、空闲状态
```

`src/control-queue.mjs` 合并同一设备同一参数的待发送请求，串行执行；`src/picture-history.mjs` 保存快照与历史。显示模式和方向采用确认倒计时，超时回退；批量参数在操作前保存恢复文件。

`--simulate` 强制设置 `REDLINE_NO_HARDWARE=1`。原生桥启动前再次检查该变量。模拟版与正式版分别保存数据，不能自动切换为真实控制。

硬件支持由能力字符串、厂商支持位和回读结果共同确定。参数定义数量、模拟参数数量均不代表某台显示器实际支持数量。标准 VCP 通过 Windows DDC/CI 控制；当前厂商扩展通道仅实现 NVIDIA，AMD/Intel 厂商扩展尚未实现。

协议互操作研究参考 G-MENU 3.37.0，并使用过 [REA](https://github.com/morluto/rea) 分析本地安装文件。本仓库提供自有控制实现、协议常量和接口目录，不分发原厂二进制、反编译源码或 REA 安装文件。运行软件不需要 G-MENU 服务或 DLL。

USB 固件刷写、云端固件下载、专用键鼠宏及音频外设工作流不在当前实现中。OLED、灯效和 AI Vision 的界面与协议已接入，尚无对应实机验证。项目与 AOC、TPV 或 G-MENU 无官方关联。
