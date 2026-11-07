const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("redlineWindow", {
  action: (action) => {
    if (
      [
        "close",
        "minimize",
        "maximize",
        "quick",
        "main",
        "history",
        "quit",
      ].includes(action)
    )
      ipcRenderer.send("redline:window", action);
  },
  getAppearance: () => ipcRenderer.invoke("redline:appearance:get"),
  setAppearance: (value) => {
    if (["light", "dark", "system"].includes(value))
      ipcRenderer.send("redline:appearance:set", value);
  },
  onAppearance: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on("redline:appearance", listener);
    return () => ipcRenderer.removeListener("redline:appearance", listener);
  },
  onNavigate: (callback) => {
    const listener = (_event, value) => {
      if (value === "history") callback(value);
    };
    ipcRenderer.on("redline:navigate", listener);
    return () => ipcRenderer.removeListener("redline:navigate", listener);
  },
  onQuickOpen: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("redline:quick-open", listener);
    return () => ipcRenderer.removeListener("redline:quick-open", listener);
  },
});
