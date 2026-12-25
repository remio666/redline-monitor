// The single entry point for both user interfaces. The desktop shell calls it
// through in-process messages, the Node preview server through HTTP.
import { hotkeyNames } from "./direct.mjs";

const appSettings = ["alwaysOnTop", "runAtStartup", "closeToTray"];
const samePicture = (c, data) => {
  if (data.monitor !== c.selected) throw new Error("显示器已切换，请重新操作");
};
const routes = {
  control: (c, d) => c.write(d.key, d.value, d.monitor),
  "picture/save": (c, d) => (samePicture(c, d), c.savePicture(d.name)),
  "picture/preview": (c, d) => (
    samePicture(c, d),
    c.picturePreview(d.kind, d.id)
  ),
  "picture/restore": (c, d) => (
    samePicture(c, d),
    c.restorePicture(d.kind, d.id)
  ),
  "picture/delete": (c, d) => (
    samePicture(c, d),
    c.exclusive(() => c.pictures.remove(d.id, d.monitor))
  ),
  "monitor-action": (c, d) => c.monitorAction(d.key, d.confirm),
  "factory-reset": (c, d) => {
    if (d.confirm !== "RESET") throw new Error("需要输入 RESET");
    return c.factoryReset();
  },
  refresh: (c) => c.refresh(),
  select: (c, d) => c.select(d.name),
  mode: (c, d) => c.mode(d.value),
  orientation: (c, d) => c.orientation(d.value),
  "mode/confirm": (c) => c.confirmMode(),
  "mode/revert": (c) => c.revertMode(),
  "game-binding": (c, d) => c.setGameBinding(d),
  "profile/save": (c, d) => c.saveProfile(d.name),
  "profile/apply": (c, d) => c.applyProfile(d.id),
  "profile/preview": (c, d) => c.profilePreview(d.id),
  "profile/import": (c, d) => c.importProfiles(d.document),
  "profile/export": (c, d) => c.exportProfiles(d.id),
  "profile/rename": (c, d) => c.renameProfile(d.id, d.name),
  "profile/delete": (c, d) => c.deleteProfile(d.id),
  "controls/apply": (c, d) =>
    c.exclusive(() => c.applyValues(d.values, "灯光配色")),
  invoke: (c, d) => c.invoke(d.method, d.args || []),
  service: (c, d) => c.serviceSetting(d.method, d.args || []),
  async windows(c) {
    await c.invoke("GetFancyZonesData", []);
    return c.backend.data.GetFancyZonesData?.Tag?.windows || [];
  },
  diagnostics(c) {
    const { catalog, profiles, pictures, usage, ...view } = structuredClone(
      c.view(),
    );
    delete view.monitor.sSerialNumber;
    return view;
  },
  "app-setting"(c, d) {
    if (c.simulated && d.key !== "closeToTray")
      throw new Error("模拟模式不修改系统设置");
    if (!c.desktop) throw new Error("此设置需要使用桌面版");
    if (!appSettings.includes(d.key) || typeof d.value !== "boolean")
      throw new Error("设置无效");
    c.emit("appSetting", d);
    c.config.appSettings = { ...c.config.appSettings, [d.key]: d.value };
    c.save();
    c.emit("update");
  },
};

export async function handle(controller, route, data = {}) {
  if (!Object.hasOwn(routes, route)) {
    const error = new Error("Unknown endpoint");
    error.status = 404;
    throw error;
  }
  return routes[route](controller, data);
}

// What the interface needs to draw itself. Raw replies, capability strings and
// logs stay behind the `diagnostics` route instead of travelling every update.
export function uiState(c) {
  const data = c.backend.data,
    display = data.GetDisPlay?.Tag?.DisPlay,
    edid = data.GetDisPlay?.Tag?.MonitorEDID || {},
    eco = data.GetECOModeData?.Tag || {},
    hot = data.GetHotKey?.Tag || {},
    sync = data.GameSync?.Tag || {},
    hdr = display?.MonitorHDR?.Value;
  return {
    simulated: c.simulated,
    backend: { transport: c.backend.health.transport },
    connected: c.backend.connected,
    busy: c.busy,
    busyKind: c.busyKind || (c.busy ? "operation" : null),
    error: c.error,
    selected: c.selected,
    monitor: { name: edid.sMonitorName, maker: edid.sManufacturer },
    devices: (data.MonitorName?.Tag || []).map((d) => ({
      id: d.MonitorName,
      name: d.DisplayName || d.MonitorName,
    })),
    mode: {
      current: display?.curResolutionDisplayFrequency?.Value || null,
      list: display?.curResolutionDisplayList?.Value || [],
      orientation: parseInt(display?.curOrientation?.Value) || 0,
      hdr: { supported: !!hdr?.Supported, enabled: !!hdr?.Enabled },
    },
    controls: c
      .controls()
      .filter((v) => v.supported)
      .map((v) => ({
        key: v.key,
        label: v.label,
        page: v.page,
        value: v.value,
        max: v.max,
        step: v.step,
        options: v.options,
        editable: v.editable,
        reason: v.reason,
        command: !!v.command,
        confirm: !!v.confirm,
      })),
    pendingControls: c.controlQueue.view(),
    pendingMode: c.pendingMode
      ? {
          kind: c.pendingMode.kind || "mode",
          previous: c.pendingMode.previous,
          next: c.pendingMode.next,
          deadline: c.pendingMode.deadline,
        }
      : null,
    profiles: c.config.profiles
      .filter((p) => p.monitor === c.selected)
      .map((p) => ({
        id: p.id,
        name: p.name,
        createdAt: p.createdAt,
        values: p.values,
      })),
    otherProfiles: c.config.profiles.filter((p) => p.monitor !== c.selected)
      .length,
    pictures: c.pictures.view(c.selected),
    sync: {
      enabled: !!sync.GameSyncChgMode?.Value,
      games: (sync.GameSyncList?.Value || []).map((g) => ({
        process: g.ProccessName,
        enabled: !!g.bOpen,
        bound: !!g.bound,
        target: g.profileId
          ? "p:" + g.profileId
          : g.sApplicationUseMode !== "" && g.sApplicationUseMode !== undefined
            ? "m:" + g.sApplicationUseMode
            : "",
      })),
    },
    eco: {
      idle: !!eco.ActivationTimer?.Value,
      standby: Number(eco.StandbyTimer?.Value || 0),
      shutdown: Number(eco.ShutdownTimer?.Value || 0),
      schedule: !!eco.ActivationShutdown?.Value,
      time: Number(eco.HourMinute?.Value || 0),
      days: (eco.DayOfWeeks?.Value || []).map(Number),
    },
    hotkeys: {
      enabled: !!hot.HotKeyOn?.Value,
      items: hotkeyNames
        .filter((k) => hot[k])
        .map((k) => ({
          name: k,
          label: hot[k].Value.HotKeyTxt,
          keys: hot[k].Value.HotKeyValue,
        })),
    },
    actions: c.backend.actions || [],
    factoryReset: !!c
      .support()
      .find((s) => s.Name === "OP_04_RestoreFactoryDefaults")?.IsSupport,
    usage: c.config.usage,
    desktop: !!c.desktop,
    appSettings: c.config.appSettings || {},
  };
}
