import { EventEmitter } from "node:events";
import { definitions, nativeRequest } from "./controls.mjs";
import { parseCapabilities, supportFor, supportBits } from "./protocol.mjs";

const value = (Value) => ({ Value });
export const hotkeyNames = [
  "GameModelUp",
  "GameModelDown",
  "LuminanceUp",
  "LuminanceDown",
  "ShadowUp",
  "ShadowDown",
  "VolumeUp",
  "VolumeDown",
];
const hotkeyLabels = [
  "前一个游戏模式",
  "后一个游戏模式",
  "亮度增加",
  "亮度减少",
  "暗部增加",
  "暗部减少",
  "音量增加",
  "音量减少",
];
export const monitorActions = [
  { key: "luminance-reset", code: 5, label: "重置亮度与对比度" },
  { key: "geometry-reset", code: 6, label: "重置几何参数" },
  { key: "color-reset", code: 8, label: "重置色彩参数" },
  { key: "tv-reset", code: 10, label: "重置电视参数" },
  { key: "auto-setup", code: 30, label: "VGA 自动调整" },
  { key: "auto-color", code: 31, label: "VGA 自动色彩" },
];
export class DirectBackend extends EventEmitter {
  constructor(native, config, save) {
    super();
    this.native = native;
    this.config = config;
    this.save = save;
    this.data = {};
    this.values = {};
    this.selected = null;
    this.health = {
      backend: native.simulated
        ? "模拟显示器（内存通信）"
        : "Windows DDC/CI + NVAPI I²C",
      gmenuRequired: false,
      simulated: !!native.simulated,
    };
  }
  get connected() {
    return !!this.native.process && !!this.selected;
  }
  async connect() {
    await this.native.start();
  }
  get local() {
    this.config.monitors ??= {};
    return (this.config.monitors[this.selected] ??= {
      eco: {},
      hotkeys: {},
      games: [],
      gameSync: false,
    });
  }
  async request(command) {
    if (!this.target) throw new Error("没有可用的显示器");
    try {
      return await this.native.request({
        display: this.target.index,
        identity: this.selected,
        ...command,
      });
    } catch (e) {
      if (command.action === "get")
        return { code: -10004, Value: null, MaxValue: 0, error: e.message };
      throw e;
    }
  }
  publish(name, Tag) {
    this.data[name] = { Tag };
    this.emit("message", { name, value: this.data[name] });
    return { confirmed: true, value: Tag };
  }
  async refresh() {
    const list = await this.native.request({ action: "list" });
    this.devices = list.devices || [];
    const selected =
      this.devices.find((d) => d.id === this.selected) ||
      this.devices.find((d) => d.id === this.config.selectedMonitor) ||
      this.devices.find((d) => d.primary) ||
      this.devices[0];
    if (!selected) {
      this.selected = null;
      throw new Error("Windows 未报告已连接的显示器");
    }
    this.target = selected;
    this.selected = selected.id;
    this.config.selectedMonitor = this.selected;
    this.publish(
      "MonitorName",
      this.devices.map((d) => ({
        MonitorName: d.id,
        DisplayName: d.model || d.description,
        IsCurMonitor: d.id === this.selected,
      })),
    );
    const cap = await this.request({ action: "capabilities" });
    this.capabilities = cap.code === 0 ? cap.text : "";
    if (!this.capabilities)
      throw new Error(
        "无法读取显示器 DDC/CI 能力；请开启显示器 OSD 中的 DDC/CI",
      );
    const caps = parseCapabilities(this.capabilities);
    this.parsed = caps;
    let mask = 0;
    this.values = {};
    // The legacy TPV support word is a documented reverse-engineered read, not an opcode sweep.
    if (/^(AOC|PHL|TPV)$/i.test(selected.manufacturer || "")) {
      const support = await this.request({
        action: "get",
        extended: true,
        pre: 248,
        command: 225,
        code: 0,
      });
      if (support.code === 0) mask = support.Value;
      this.health.supportWord = support;
      this.values.CleanVision = await this.request(
        nativeRequest(
          definitions.find((d) => d.key === "CleanVision"),
          selected.index,
        ),
      );
    }
    let support = supportFor(caps, mask, this.values);
    for (const def of definitions) {
      if (
        !support.find((s) => s.Name === def.key)?.IsSupport ||
        def.key === "CleanVision"
      )
        continue;
      if (def.key === "DCBMode") {
        let active = 0,
          failed = null;
        for (const code of [33, 34, 35, 36, 37, 38]) {
          const r = await this.request({ action: "get", extended: true, code });
          if (r.code !== 0) {
            failed = r;
            break;
          }
          if (r.Value === 1) active = code;
        }
        this.values[def.key] = failed || {
          code: 0,
          Value: active,
          MaxValue: 38,
        };
      } else
        this.values[def.key] = await this.request(
          nativeRequest(def, selected.index),
        );
    }
    support = supportFor(caps, mask, this.values);
    this.publish("Support", JSON.stringify(support));
    this.publish(
      "GameModeData",
      Object.fromEntries(
        Object.entries(this.values).map(([key, r]) => [
          key,
          { ...r, EVCPOpCode: key },
        ]),
      ),
    );
    this.health.transport =
      Object.values(this.values).find((r) => r.code === 0 && r.backend)
        ?.backend || "unavailable";
    this.health.native = await this.native.request({ action: "nvinfo" });
    this.health.unmappedAdvertised = [...caps.standard.keys()]
      .filter(
        (code) =>
          !definitions.some(
            (d) => d.protocol === "standard" && d.code === code,
          ),
      )
      .map((code) => "0x" + code.toString(16).toUpperCase().padStart(2, "0"));
    this.actions = monitorActions.filter((a) => caps.standard.has(a.code));
    this.diagnostics = [];
    for (const [code, label] of [
      [0x0b, "色温单位增量"],
      [0x52, "活动控制"],
      [0xac, "水平频率"],
      [0xae, "垂直频率"],
      [0xb2, "子像素排列"],
      [0xb6, "显示技术"],
      [0xc0, "累计使用时间"],
      [0xc6, "应用使能键"],
      [0xc8, "控制器标识"],
      [0xc9, "固件版本"],
      [0xdf, "MCCS 版本"],
      [0xfd, "厂商扩展 FD"],
      [0xff, "厂商扩展 FF"],
    ]) {
      if (caps.standard.has(code))
        this.diagnostics.push({
          code,
          label,
          ...(await this.request({ action: "get", code })),
        });
    }
    await this.display();
    await this.localData();
    this.emit("status");
  }
  async display() {
    const modes = await this.request({ action: "modes" });
    let hdr;
    try {
      hdr = await this.request({ action: "hdr" });
    } catch (e) {
      hdr = { Supported: false, Enabled: false, reason: e.message };
    }
    const t = this.target,
      edid = {
        sMonitorName: t.model || this.parsed?.model || t.description,
        sManufacturer: t.manufacturer || "",
        sSerialNumber: t.serial || "",
        Device: t.device,
        Identity: t.id,
      };
    this.publish("Monitor", edid);
    this.publish("GetDisPlay", {
      MonitorEDID: edid,
      DisPlay: {
        curResolutionDisplayFrequency: value(modes.current),
        curResolutionDisplayList: value(modes.modes),
        curOrientation: value(modes.orientation + "°"),
        MonitorHDR: value(hdr),
      },
    });
  }
  async localData() {
    const local = this.local;
    this.publish(
      "GetECOModeData",
      Object.fromEntries(
        [
          "ActivationTimer",
          "StandbyTimer",
          "ShutdownTimer",
          "ActivationShutdown",
          "HourMinute",
          "DayOfWeeks",
        ].map((k) => [
          k,
          value(
            local.eco[k] ??
              (k === "DayOfWeeks"
                ? []
                : k.startsWith("Activation")
                  ? false
                  : 0),
          ),
        ]),
      ),
    );
    this.publish("GetHotKey", {
      HotKeyOn: value(!!local.hotkeys.enabled),
      ...Object.fromEntries(
        hotkeyNames.map((key, i) => [
          key,
          value({
            HotKeyName: key,
            HotKeyType: i,
            HotKeyTxt: hotkeyLabels[i],
            HotKeyValue: local.hotkeys[key] || "",
          }),
        ]),
      ),
    });
    const windows = await this.native.request({ action: "windows" });
    const processes = [
      ...new Set((windows.windows || []).map((w) => w.name).filter(Boolean)),
    ];
    const all = [
      ...new Set([...local.games.map((g) => g.ProccessName), ...processes]),
    ];
    this.publish("GameSync", {
      GameSyncChgMode: value(!!local.gameSync),
      GameSyncList: value(
        all.map(
          (name) =>
            (local.games.find((g) => g.ProccessName === name)
              ? {
                  ...local.games.find((g) => g.ProccessName === name),
                  bound: true,
                }
              : null) || {
              ProccessName: name,
              AppName: name,
              bOpen: false,
              sApplicationUseMode: "",
            },
        ),
      ),
    });
    this.publish("GetFancyZonesData", {
      backend: "redline-native",
      windows: windows.windows || [],
      layouts: ["halves", "thirds", "grid"],
    });
  }
  async call(method, args = []) {
    const booleanMethods = [
      "HotKeyEnable",
      "GameSyncStart",
      "SetActivationTimer",
      "SetActivationShutdown",
      "SetMonitorHDR",
    ];
    if (
      booleanMethods.includes(method) &&
      !["0", "1"].includes(String(args[0]))
    )
      throw new Error("开关值须为 0 或 1");
    if (
      ["SetStandbyTimer", "SetShutdownTimer"].includes(method) &&
      (!/^\d+$/.test(args[0]) || Number(args[0]) > 100)
    )
      throw new Error("等待时间须为 0–100 分钟");
    if (
      method === "SetHourMinute" &&
      (!/^\d+$/.test(args[0]) ||
        Number(args[0]) > 2359 ||
        Number(args[0]) % 100 > 59)
    )
      throw new Error("关屏时间必须是有效的时分（HHMM）");
    if (method === "SetDayOfWeeks") {
      const days = JSON.parse(args[0]);
      if (
        !Array.isArray(days) ||
        days.some((d) => !/^([0-6])$/.test(String(d)))
      )
        throw new Error("星期参数无效");
    }
    if (method === "ArrangeWindows") {
      const handles = String(args[1]).split(","),
        capacity = { halves: 2, thirds: 3, grid: 4 }[args[0]];
      if (
        !capacity ||
        handles.length > capacity ||
        handles.some((h) => !/^\d{1,19}$/.test(h))
      )
        throw new Error("窗口或布局参数无效");
      const current = await this.native.request({ action: "windows" });
      if (handles.some((h) => !current.windows.some((w) => w.handle === h)))
        throw new Error("窗口已关闭，请刷新列表");
    }
    if (method === "Start") return { confirmed: true };
    if (method === "MonitorChange") {
      if (!this.devices.some((d) => d.id === args[0]))
        throw new Error("显示器身份不存在");
      this.selected = args[0];
      this.config.selectedMonitor = args[0];
      this.save();
      return { confirmed: true };
    }
    if (method === "GetDisPlay" || method === "GetMonitorHDR") {
      await this.display();
      return { confirmed: true, value: this.data.GetDisPlay?.Tag };
    }
    if (
      method === "SetScreenDisplaySetting" ||
      method === "SetOrientation" ||
      method === "SetMonitorHDR"
    ) {
      const result = await this.request({
        action:
          method === "SetScreenDisplaySetting"
            ? "mode"
            : method === "SetOrientation"
              ? "orientation"
              : "hdr",
        value: args[0],
      });
      await this.display();
      return { confirmed: true, value: result };
    }
    if (
      [
        "GetMonitorName",
        "GetMonitor",
        "GetSupport",
        "GetGameModeData",
      ].includes(method)
    ) {
      await this.refresh();
      return {
        confirmed: true,
        value:
          this.data[
            {
              GetMonitorName: "MonitorName",
              GetMonitor: "Monitor",
              GetSupport: "Support",
              GetGameModeData: "GameModeData",
            }[method]
          ]?.Tag,
      };
    }
    if (
      [
        "GetGameSync",
        "GetECOModeData",
        "GetHotKey",
        "GetFancyZonesData",
        "GetProcess",
        "GetGameList",
      ].includes(method)
    ) {
      await this.localData();
      return {
        confirmed: true,
        value:
          this.data[
            {
              GetGameSync: "GameSync",
              GetProcess: "GameSync",
              GetGameList: "GameSync",
            }[method] || method
          ]?.Tag,
      };
    }
    const ecoKeys = {
      SetActivationTimer: "ActivationTimer",
      SetStandbyTimer: "StandbyTimer",
      SetShutdownTimer: "ShutdownTimer",
      SetActivationShutdown: "ActivationShutdown",
      SetHourMinute: "HourMinute",
      SetDayOfWeeks: "DayOfWeeks",
    };
    const local = this.local;
    if (ecoKeys[method]) {
      const key = ecoKeys[method];
      if (["HourMinute", "DayOfWeeks", "ActivationShutdown"].includes(key))
        delete local.eco.lastFired;
      local.eco[key] =
        key === "DayOfWeeks"
          ? JSON.parse(args[0])
          : key.startsWith("Activation")
            ? String(args[0]) === "1"
            : Number(args[0]);
    } else if (method === "HotKeyEnable")
      local.hotkeys.enabled = String(args[0]) === "1";
    else if (method === "SetHotKey") {
      if (!hotkeyNames.includes(args[0]) || args[1].length > 100)
        throw new Error("快捷键无效");
      local.hotkeys[args[0]] = args[1];
    } else if (method === "GameSyncStart")
      local.gameSync = String(args[0]) === "1";
    else if (method === "GameModeStart" || method === "GameModeSet") {
      const name = String(args[0])
        .replace(/\.exe$/i, "")
        .trim();
      if (!name || name.length > 120 || /[\x00-\x1f/\\]/.test(name))
        throw new Error("进程名称无效");
      let game = local.games.find((g) => g.ProccessName === name);
      if (!game) {
        game = {
          ProccessName: name,
          AppName: name,
          bOpen: false,
          sApplicationUseMode: "",
        };
        local.games.push(game);
      }
      if (method === "GameModeStart") game.bOpen = !game.bOpen;
      else {
        const options =
          JSON.parse(this.data.Support.Tag).find(
            (s) => s.Name === "OP_DC_DisplayApplication",
          )?.SupportChild || [];
        if (!options.some((o) => o.value === Number(args[1])))
          throw new Error("不支持的游戏模式");
        game.sApplicationUseMode = String(args[1]);
        game.profileId = null;
      }
    } else if (method === "HotKeyRun") {
      if (!this.onHotKey) throw new Error("快捷键尚未就绪");
      return this.onHotKey(args[0]);
    } else if (method === "GetNativeWindows")
      return this.native.request({ action: "windows" });
    else if (method === "ArrangeWindows")
      return this.request({
        action: "arrange",
        layout: args[0],
        handles: args[1],
      });
    else
      throw new Error("该接口尚无独立实现；原 G-MENU 接口仅保留在研究目录中");
    this.save();
    await this.localData();
    return { confirmed: true };
  }
  async stop() {
    this.emit("status");
  }
}
