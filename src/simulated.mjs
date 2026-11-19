import { definitions, nativeRequest } from "./controls.mjs";

// Entirely in-memory transport. No native process, operating system API or fallback.
export class SimulatedBridge {
  constructor() {
    this.simulated = true;
    this.process = null;
    this.history = [];
    this.failures = [];
    this.idleSeconds = 0;
    this.foreground = "desktop";
    this.screens = [this.createScreen(false, 0), this.createScreen(true, 1)];
  }
  createScreen(oled, index) {
    const values = new Map(),
      hex = (n) => n.toString(16).toUpperCase().padStart(2, "0");
    const base = {
      OP_10_Luminance: [36, 100],
      OP_12_Contrast: [50, 100],
      OP_0C_ColorTemperatureRequest: [35, 63],
      OP_14_SelectColorPreset: [5, 11],
      Gamma: [2, 5],
      HDRMode: [0, 4],
      LowBlueMode: [0, 4],
      OP_DC_DisplayApplication: [0, 16],
      OverDrive: [2, 4],
      ShadowControl: [50, 100],
      GameColor: [10, 20],
      FrameCounter: [0, 4],
      OP_60_InputSource: [15, 18],
      OP_62_AudioSpeakerVolume: [30, 100],
      OP_8D_AudioMute: [2, 2],
      OP_86_DisplayScaling: [2, 5],
      OP_CC_OSDLanguage: [13, 30],
      OP_CA_OSD: [2, 2],
      OP_D6_PowerMode: [1, 5],
      LightFXMode: [3, 14],
      Pattern: [4, 4],
      ECOMode: [0, 7],
    };
    const limited = new Set([
      "OP_0E_Clock",
      "OP_3E_ClockPhase",
      "OP_20_HorizontalPositionPhase",
      "OP_30_VerticalPositionPhase",
    ]);
    const standard = [];
    const extended = { F8E1: [], E2A0: [] };
    for (const d of definitions) {
      if (
        limited.has(d.key) ||
        (!oled &&
          (["lighting", "care"].includes(d.page) || d.protocol === "E2A0"))
      )
        continue;
      let pair =
        base[d.key] ||
        (/GainDrive/.test(d.key)
          ? [100, 100]
          : /^(Fore|Back)ground/.test(d.key)
            ? [128, 255]
            : /Saturation|Hue|BlackLevel|Sharpness/.test(d.key)
              ? [50, 100]
              : [0, 1]);
      if (d.key === "CleanVision") pair = [3, 3];
      if (d.protocol === "E2A0") pair = [0, 1];
      const enums = {
        6: [0, 1, 2, 3],
        18: [0, 1],
        24: [0, 1, 2, 3, 4],
        32: [0, 2, 4, 14],
        33: [0, 1, 2],
        52: [0, 1, 2, 3, 4],
        53: [0, 1, 2, 3],
        69: [0, 1, 2, 3, 4],
        76: [0, 1, 2, 3, 4],
        77: [0, 1, 2, 3, 4],
        78: [0, 1, 2, 3, 4],
        104: [0, 1, 2, 3],
        105: [0, 1, 2, 3],
      };
      const standardOptions = {
        20: [1, 5, 6, 8, 11],
        96: [15, 17, 18],
        134: [1, 2, 5],
        204: [1, 2, 6, 13, 20],
        214: [1, 4, 5],
        220: [0, 11, 12, 13, 14, 15, 16],
      };
      const options =
        d.protocol === "E2A0"
          ? enums[d.code] || [0, 1]
          : d.protocol === "standard"
            ? standardOptions[d.code]
            : d.key === "Gamma"
              ? [0, 1, 2, 3, 4, 5]
              : d.key === "OverDrive"
                ? [0, 1, 2, 3, 4]
                : null;
      if (d.protocol === "E2A0") pair = [options[0], Math.max(...options)];
      values.set(this.key(nativeRequest(d, index)), {
        Value: pair[0],
        MaxValue: pair[1],
      });
      if (d.key === "DCBMode") continue;
      (d.protocol === "standard" ? standard : extended[d.protocol]).push(
        hex(d.code) +
          (options?.length ? "(" + options.map(hex).join(" ") + ")" : ""),
      );
    }
    for (const code of [33, 34, 35, 36, 37, 38])
      values.set("F8E1:" + code, { Value: 0, MaxValue: 1 });
    const model = oled ? "QD-OLED 电竞实验屏" : "Q27G3Z 模拟屏";
    return {
      index,
      id: "sim:monitor-" + index,
      device: "SIMULATED-" + index,
      description: model,
      model,
      serial: "SIM-" + index,
      manufacturer: "AOC",
      primary: index === 0,
      physical: false,
      work: { left: 0, top: 0, right: 2560, bottom: 1400 },
      values,
      mask: oled ? 65535 : 56639,
      mode: "2560x1440-240Hz",
      orientation: 0,
      hdr: false,
      wideColor: true,
      pixelRefreshes: 0,
      capabilities:
        "(prot(monitor)model(SIMULATED)vcp(04 05 08 " +
        standard.join(" ") +
        " F8(E1(" +
        extended.F8E1.join(" ") +
        ")) E2(A0(" +
        extended.E2A0.join(" ") +
        "))))",
    };
  }
  key(c) {
    return (
      (c.extended ? (c.pre === 226 ? "E2A0" : "F8E1") : "standard") +
      ":" +
      c.code
    );
  }
  async start() {
    this.process = { simulated: true };
  }
  stop() {
    this.process = null;
  }
  failNext(match, error = "模拟通信失败") {
    this.failures.push({ match, error });
  }
  // Hot-plug fault injection. Like Windows re-enumeration, the remaining screens
  // are renumbered, so a stale display index may now point at another monitor.
  unplug(id) {
    const screen = this.screens.find((s) => s.id === id);
    if (!screen) throw Error("模拟显示器不存在");
    (this.detached ??= []).push(screen);
    this.screens = this.screens.filter((s) => s !== screen);
    this.reindex();
  }
  plug(id) {
    const screen = this.detached?.find((s) => s.id === id);
    if (!screen) throw Error("模拟显示器未拔出");
    this.detached = this.detached.filter((s) => s !== screen);
    this.screens.push(screen);
    this.reindex();
  }
  reorder(ids) {
    if (
      ids.length !== this.screens.length ||
      ids.some((id) => !this.screens.some((s) => s.id === id))
    )
      throw Error("模拟显示器顺序无效");
    this.screens = ids.map((id) => this.screens.find((s) => s.id === id));
    this.reindex();
  }
  reindex() {
    this.screens.forEach((s, i) => (s.index = i));
  }
  async request(c) {
    if (!this.process) throw Error("模拟通信未启动");
    this.history.push(structuredClone(c));
    const failed = this.failures.findIndex((f) =>
      Object.entries(f.match).every(([key, value]) => c[key] === value),
    );
    if (failed >= 0) throw Error(this.failures.splice(failed, 1)[0].error);
    if (c.action === "list")
      return {
        code: 0,
        backend: "simulated",
        devices: this.screens.map(
          ({
            values,
            capabilities,
            mask,
            mode,
            orientation,
            hdr,
            wideColor,
            pixelRefreshes,
            ...s
          }) => s,
        ),
      };
    if (c.action === "nvinfo")
      return { available: false, simulated: true, routes: [] };
    if (c.action === "idle") return { idleSeconds: this.idleSeconds };
    if (c.action === "foreground") return { name: this.foreground, pid: 100 };
    if (c.action === "windows")
      return {
        windows: [
          { handle: "101", pid: 100, name: "game-demo", title: "模拟游戏窗口" },
          { handle: "102", pid: 101, name: "editor-demo", title: "模拟编辑器" },
        ],
      };
    const s = this.screens[c.display];
    if (
      !s ||
      (c.identity && c.identity !== s.id) ||
      (this.boundIdentity && !c.identity && this.boundIdentity !== s.id)
    )
      throw Error("模拟显示器身份不匹配");
    if (c.action === "capabilities") return { code: 0, text: s.capabilities };
    if (c.action === "modes")
      return {
        current: s.mode,
        orientation: s.orientation,
        modes: [
          "2560x1440-240Hz",
          "2560x1440-200Hz",
          "2560x1440-144Hz",
          "1920x1080-240Hz",
          "1920x1080-60Hz",
        ],
      };
    if (c.action === "mode") {
      if (
        ![
          "2560x1440-240Hz",
          "2560x1440-200Hz",
          "2560x1440-144Hz",
          "1920x1080-240Hz",
          "1920x1080-60Hz",
        ].includes(c.value)
      )
        throw Error("模拟模式不存在");
      s.mode = c.value;
      return { code: 0, current: s.mode };
    }
    if (c.action === "orientation") {
      if (![0, 90, 180, 270].includes(Number(c.value))) throw Error("方向无效");
      s.orientation = Number(c.value);
      return { code: 0 };
    }
    if (c.action === "arrange") return { code: 0, simulated: true };
    if (c.action === "hdr") {
      if (c.value !== undefined) {
        s.hdr = Number(c.value) === 1;
        s.values.get("standard:16").Value = 100;
        s.values.get("F8E1:18").Value = 0;
        s.values.get("F8E1:82").Value = s.hdr ? 1 : 0;
      }
      return {
        Supported: true,
        Enabled: s.hdr,
        Active: s.hdr,
        WideColorEnabled: s.wideColor,
        BitsPerColorChannel: 10,
        api: "HDR state (15/16)",
        backend: "simulated",
      };
    }
    if (c.action === "get" && c.extended && c.code === 0)
      return { code: 0, Value: s.mask, MaxValue: 65535, backend: "simulated" };
    const raw = s.values.get(this.key(c));
    if (c.action === "get")
      return raw
        ? { code: 0, ...raw, backend: "simulated" }
        : { code: -1, Value: null, MaxValue: 0, backend: "simulated" };
    if (c.action === "set") {
      if (!raw && [4, 5, 8].includes(c.code) && !c.extended)
        return { code: 0, simulated: true };
      if (!raw) throw Error("模拟显示器不支持该参数");
      if (!Number.isInteger(c.value) || c.value < 0 || c.value > raw.MaxValue)
        throw Error("模拟参数越界");
      if (c.pre === 226 && c.code === 54) {
        s.pixelRefreshes++;
        raw.Value = 0;
      } else raw.Value = c.value;
      return { code: 0, backend: "simulated" };
    }
    throw Error("未知模拟命令");
  }
}
