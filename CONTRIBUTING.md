# 参与开发

请先阅读 README 和 [架构说明](docs/architecture.md)。提交问题时说明 Windows 版本、连接方式、显示器型号、版本号和复现步骤；上传诊断前删除设备序列号、用户名、路径和个人场景。

开发默认使用模拟设备：

```powershell
npm ci
npm run deps
npm test
npm run build
npm run simulate:desktop
```

新增参数需要明确 VCP 地址、范围、设备能力判断与回读方式。不要通过穷举写入探测未知命令。涉及批量设置时，应验证失败回退与恢复记录；不要把请求已发送视作硬件已经完成操作。

提交 PR 前运行 `npm test` 和 `npm run test:host`。涉及桌面窗口交互时再运行 `npm run test:desktop`；所有自动化检查必须设置 `REDLINE_NO_HARDWARE=1` 并使用隔离模拟数据。真实硬件验证需要另行明确授权，不能加入 CI。

提交中不要包含厂商程序或 DLL、反编译源码、用户配置、令牌、实机诊断、依赖目录或编译产物。发布包通过 GitHub Releases 分发。
