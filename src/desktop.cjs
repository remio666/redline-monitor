const {
  app,
  BrowserWindow,
  Menu,
  globalShortcut,
  dialog,
  ipcMain,
  Tray,
  screen,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs");
let runtime, window, quickWindow, tray;
let quitting = false;
const simulated = process.argv.includes("--simulate");
if (simulated) {
  process.env.REDLINE_NO_HARDWARE = "1";
  const folder =
    process.env.REDLINE_SIMULATION_DATA ||
    path.join(app.getPath("userData"), "simulation");
  fs.mkdirSync(folder, { recursive: true });
  app.setPath("userData", folder);
}
app.setName("Redline Monitor");
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (window?.isMinimized()) window.restore();
    window?.show();
    window?.focus();
  });
  app
    .whenReady()
    .then(async () => {
      const { createApp } = await import("./server.mjs");
      runtime = await createApp({
        simulate: simulated,
        root: path.join(__dirname, ".."),
        dataPath: simulated
          ? path.join(app.getPath("userData"), "data")
          : app.isPackaged
            ? path.join(app.getPath("userData"), "data")
            : path.join(__dirname, "../data"),
        port: 0,
      });
      runtime.controller.desktop = true;
      Menu.setApplicationMenu(null);
      window = new BrowserWindow({
        title: simulated ? "Redline Monitor · 模拟模式" : "Redline Monitor",
        width: 1250,
        height: 900,
        minWidth: 920,
        minHeight: 650,
        backgroundColor: "#202024",
        frame: false,
        icon: path.join(__dirname, "../public/icon.ico"),
        alwaysOnTop: !!runtime.controller.config.appSettings?.alwaysOnTop,
        autoHideMenuBar: true,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          preload: path.join(__dirname, "preload.cjs"),
        },
      });
      const appearancePath = path.join(
        app.getPath("userData"),
        "appearance.json",
      );
      quickWindow = new BrowserWindow({
        title: simulated ? "Redline 快捷面板 · 模拟模式" : "Redline 快捷面板",
        width: 392,
        height: 720,
        resizable: false,
        frame: false,
        show: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        backgroundColor: "#202024",
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          preload: path.join(__dirname, "preload.cjs"),
        },
      });
      quickWindow.on("blur", () => quickWindow?.hide());
      quickWindow.on("close", (event) => {
        if (!quitting) {
          event.preventDefault();
          quickWindow.hide();
        }
      });
      quickWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      quickWindow.webContents.on("will-navigate", (event, url) => {
        if (!url.startsWith(runtime.url + "/")) event.preventDefault();
      });
      const showMain = (history = false) => {
        quickWindow?.hide();
        if (window?.isMinimized()) window.restore();
        window?.show();
        window?.focus();
        if (history) window?.webContents.send("redline:navigate", "history");
      };
      const showQuick = () => {
        const bounds = tray?.getBounds();
        const cursor = screen.getCursorScreenPoint();
        const area = screen.getDisplayNearestPoint(
          bounds?.width ? { x: bounds.x, y: bounds.y } : cursor,
        ).workArea;
        const width = Math.min(392, area.width),
          height = Math.min(720, area.height);
        const x = Math.max(
          area.x,
          Math.min(
            (bounds?.width
              ? bounds.x + bounds.width / 2
              : area.x + area.width) -
              width / 2,
            area.x + area.width - width,
          ),
        );
        const y = Math.max(
          area.y,
          Math.min(
            bounds?.height
              ? bounds.y - height - 10
              : area.y + area.height - height,
            area.y + area.height - height,
          ),
        );
        quickWindow.setBounds({
          x: Math.round(x),
          y: Math.round(y),
          width,
          height,
        });
        quickWindow.show();
        quickWindow.focus();
        quickWindow.webContents.send("redline:quick-open");
      };
      tray = new Tray(path.join(__dirname, "../public/icon.ico"));
      tray.setToolTip(
        simulated ? "Redline Monitor · 模拟模式" : "Redline Monitor",
      );
      tray.on("click", () =>
        quickWindow.isVisible() ? quickWindow.hide() : showQuick(),
      );
      tray.on("double-click", () => showMain());
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: "打开快捷面板", click: showQuick },
          { label: "打开控制中心", click: () => showMain() },
          { label: "画面快照与撤销", click: () => showMain(true) },
          { type: "separator" },
          { label: "完全退出 Redline", click: () => app.quit() },
        ]),
      );
      const validSender = (event) =>
        [window, quickWindow].some(
          (win) =>
            win &&
            event.sender === win.webContents &&
            event.senderFrame === win.webContents.mainFrame,
        );
      ipcMain.on("redline:window", (event, action) => {
        if (!validSender(event)) return;
        if (action === "quick") showQuick();
        if (action === "main" || action === "history")
          showMain(action === "history");
        if (action === "quit") app.quit();
        if (action === "close")
          BrowserWindow.fromWebContents(event.sender)?.close();
        if (action === "minimize" && event.sender === window.webContents)
          window.minimize();
        if (action === "maximize" && event.sender === window.webContents)
          window.isMaximized() ? window.unmaximize() : window.maximize();
      });
      ipcMain.handle("redline:appearance:get", (event) => {
        if (!validSender(event)) return null;
        try {
          return JSON.parse(fs.readFileSync(appearancePath, "utf8")).appearance;
        } catch {
          return "dark";
        }
      });
      ipcMain.on("redline:appearance:set", (event, appearance) => {
        if (
          validSender(event) &&
          ["dark", "light", "system"].includes(appearance)
        ) {
          fs.mkdirSync(path.dirname(appearancePath), { recursive: true });
          fs.writeFileSync(appearancePath, JSON.stringify({ appearance }));
          for (const win of [window, quickWindow])
            win?.webContents.send("redline:appearance", appearance);
        }
      });
      runtime.controller.on("appSetting", ({ key, value }) => {
        if (simulated) return;
        if (key === "alwaysOnTop") window?.setAlwaysOnTop(value);
        if (key === "runAtStartup")
          app.setLoginItemSettings({
            openAtLogin: value,
            path: process.env.PORTABLE_EXECUTABLE_FILE || app.getPath("exe"),
          });
      });
      window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      window.webContents.on("will-navigate", (event, url) => {
        if (!url.startsWith(runtime.url + "/")) event.preventDefault();
      });
      await window.loadURL(runtime.url);
      await quickWindow.loadURL(runtime.url + "/quick");
      window.on("close", (event) => {
        if (!quitting && runtime?.controller.config.appSettings?.closeToTray) {
          event.preventDefault();
          quickWindow?.hide();
          window.hide();
        }
      });
      window.on("closed", () => {
        window = null;
        app.quit();
      });
      const customKeys = new Set();
      let keySignature = "";
      runtime.controller.on("update", () => {
        const hot = runtime?.controller.backend.data.GetHotKey?.Tag;
        if (!hot) return;
        const signature = JSON.stringify(hot);
        if (signature === keySignature) return;
        keySignature = signature;
        for (const key of customKeys) globalShortcut.unregister(key);
        customKeys.clear();
        if (simulated || !hot.HotKeyOn?.Value) return;
        for (const data of Object.values(hot)) {
          const v = data.Value;
          if (!v?.HotKeyValue || v.HotKeyType === undefined) continue;
          try {
            const registered = globalShortcut.register(v.HotKeyValue, () =>
              runtime?.controller
                .exclusive(async () => {
                  await runtime.controller.backend.call(
                    "HotKeyRun",
                    [v.HotKeyValue],
                    false,
                  );
                  await runtime.controller.backend.refresh();
                  await runtime.controller.readNative();
                })
                .catch(() => {}),
            );
            if (registered) customKeys.add(v.HotKeyValue);
            else runtime.controller.log("快捷键注册失败", v.HotKeyValue);
          } catch (error) {
            runtime.controller.log("快捷键格式无效", error.message);
          }
        }
      });
      for (const [shortcut, delta] of [
        ["CommandOrControl+Alt+Up", 5],
        ["CommandOrControl+Alt+Down", -5],
      ])
        if (!simulated)
          globalShortcut.register(shortcut, async () => {
            const c = runtime.controller
              .controls()
              .find((c) => c.key === "OP_10_Luminance");
            if (c?.editable)
              try {
                await runtime.controller.write(
                  c.key,
                  Math.max(0, Math.min(c.max, c.value + delta)),
                );
              } catch {}
          });
    })
    .catch((e) => {
      dialog.showErrorBox("Redline Monitor", e.message);
      app.quit();
    });
  app.on("before-quit", (e) => {
    quitting = true;
    if (runtime) {
      e.preventDefault();
      const instance = runtime;
      runtime = null;
      globalShortcut.unregisterAll();
      instance
        .close()
        .catch((error) => console.error("关闭时恢复未完成：", error.message))
        .finally(() => {
          tray?.destroy();
          quickWindow?.destroy();
          app.quit();
        });
    }
  });
}
