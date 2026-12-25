import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { EventEmitter } from "node:events";
import { NativeBridge } from "./native.mjs";
import { SimulatedBridge } from "./simulated.mjs";
import { PictureHistory } from "./picture-history.mjs";
import { ControlQueue } from "./control-queue.mjs";
import {
  safeProfileKey,
  orderedValues,
  profileDiff,
  parseProfileImport,
} from "./profiles.mjs";
import { DirectBackend, hotkeyNames } from "./direct.mjs";
import {
  definitions,
  buildControls,
  nativeRequest,
  validateValue,
} from "./controls.mjs";
import {
  setGameBinding,
  finishGameState,
  updateGameAutomation,
} from "./game.mjs";
// Local calendar day as YYYY-MM-DD, independent of the runtime's locale data.
export const dayKey = (date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
export class Controller extends EventEmitter {
  constructor(root, dataPath, { simulate = false, native } = {}) {
    super();
    this.root = root;
    this.dataPath = dataPath;
    if (simulate) {
      process.env.REDLINE_NO_HARDWARE = "1";
      if (native && !native.simulated)
        throw new Error("模拟模式不能注入真实硬件通信");
    }
    fs.mkdirSync(dataPath, { recursive: true });
    this.catalog = JSON.parse(
      fs.readFileSync(path.join(root, "research/api-catalog.json")),
    );
    this.catalog.researchedCount = this.catalog.entries.length;
    const localMethods = [
      "GetMonitorName",
      "GetMonitor",
      "GetSupport",
      "GetGameModeData",
      "GetDisPlay",
      "GetMonitorHDR",
      "SetMonitorHDR",
      "SetOrientation",
      "GetGameSync",
      "GameSyncStart",
      "GameModeStart",
      "GameModeSet",
      "GetECOModeData",
      "SetActivationTimer",
      "SetStandbyTimer",
      "SetShutdownTimer",
      "SetActivationShutdown",
      "SetHourMinute",
      "SetDayOfWeeks",
      "GetHotKey",
      "HotKeyEnable",
      "SetHotKey",
      "GetFancyZonesData",
      "GetProcess",
      "GetGameList",
    ];
    this.catalog.entries = this.catalog.entries.filter((e) =>
      localMethods.includes(e.name),
    );
    this.catalog.entries.push(
      {
        name: "GetNativeWindows",
        parameters: [],
        kind: "read",
        uiReferenced: true,
        token: "local",
      },
      {
        name: "ArrangeWindows",
        parameters: ["string", "string"],
        kind: "write",
        uiReferenced: true,
        token: "local",
      },
    );
    this.nativeValues = {};
    this.logs = [];
    this.busy = false;
    this.error = null;
    this.driverNames = [];
    this.selected = null;
    this.config = this.load("settings.json", { profiles: [], usage: {} });
    this.config.appSettings = {
      ...this.config.appSettings,
      closeToTray: this.config.appSettings?.closeToTray !== false,
    };
    this.pictures = new PictureHistory(dataPath);
    this.controlQueue = new ControlQueue({
      execute: (job) => this.writeTracked(job),
      changed: () => {
        this.busy = !!(
          this.controlQueue.running || this.controlQueue.view().length
        );
        this.busyKind = this.busy ? "controls" : null;
        this.emit("update");
      },
    });
    this.bin = null;
    this.native =
      native ||
      (simulate ? new SimulatedBridge() : new NativeBridge(root, null));
    this.simulated = !!this.native.simulated;
    this.native.filename = "DirectMonitorBridge.exe";
    this.native.onExit = () => {
      if (!this.closing) {
        this.error = "硬件通信程序已退出，请刷新重新连接";
        this.emit("update");
      }
    };
    this.backend = new DirectBackend(this.native, this.config, () =>
      this.save(),
    );
    this.backend.onHotKey = (key) => this.hotKey(key);
    this.backend.on("message", () => this.emit("update"));
    this.backend.on("status", () => this.emit("update"));
  }
  load(name, fallback) {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.dataPath, name)));
    } catch {
      return fallback;
    }
  }
  save() {
    const target = path.join(this.dataPath, "settings.json");
    fs.writeFileSync(target + ".tmp", JSON.stringify(this.config, null, 2));
    fs.renameSync(target + ".tmp", target);
  }
  log(message, details) {
    this.logs.unshift({ time: new Date().toISOString(), message, details });
    this.logs = this.logs.slice(0, 150);
    fs.appendFileSync(
      path.join(this.dataPath, "actions.jsonl"),
      JSON.stringify(this.logs[0]) + "\n",
    );
    this.emit("update");
  }
  support() {
    try {
      return JSON.parse(this.backend.data.Support?.Tag || "[]");
    } catch {
      return [];
    }
  }
  records() {
    const result = {};
    function walk(value) {
      if (!value || typeof value !== "object") return;
      if (value.EVCPOpCode) result[value.EVCPOpCode] = value;
      for (const [k, v] of Object.entries(value)) {
        if (k === "Value") continue;
        walk(v);
      }
    }
    for (const d of Object.values(this.backend.data)) walk(d);
    return result;
  }
  controls() {
    const controls = buildControls(
      this.support(),
      this.records(),
      this.nativeValues,
    );
    const languages =
      this.capabilities
        ?.match(/\bCC\(([^)]*)\)/i)?.[1]
        ?.trim()
        .split(/\s+/)
        .map((v) => parseInt(v, 16))
        .filter(Number.isFinite) || [];
    const osd = controls.find((c) => c.key === "OP_CC_OSDLanguage");
    if (osd && languages.length)
      osd.options = languages.map((n) => ({
        value: n,
        label:
          {
            1: "繁体中文",
            2: "English",
            3: "Français",
            4: "Deutsch",
            5: "Italiano",
            6: "日本語",
            7: "한국어",
            9: "Русский",
            10: "Español",
            13: "简体中文",
            8: "Português (Portugal)",
            11: "Svenska",
            12: "Türkçe",
            14: "Português (Brasil)",
            18: "Čeština",
            20: "Nederlands",
            22: "Suomi",
            30: "Polski",
          }[n] || `语言 0x${n.toString(16).toUpperCase().padStart(2, "0")}`,
      }));
    return controls;
  }
  view() {
    const edid =
      this.backend.data.GetDisPlay?.Tag?.MonitorEDID ||
      this.backend.data.Monitor?.Tag ||
      {};
    return {
      connected: this.backend.connected,
      driverConnected: !!this.native.process,
      busy: this.busy,
      busyKind: this.busyKind || (this.busy ? "operation" : null),
      pendingControls: this.controlQueue.view(),
      pictures: this.pictures.view(this.selected),
      error: this.error,
      bin: this.bin,
      backend: this.backend.health,
      simulated: this.simulated,
      monitorActions: this.backend.actions || [],
      diagnostics: this.backend.diagnostics || [],
      selected: this.selected,
      monitor: edid,
      devices: this.backend.data.MonitorName?.Tag || [],
      controls: this.controls(),
      data: this.backend.data,
      desktop: !!this.desktop,
      appSettings: this.config.appSettings || {},
      capabilities: this.capabilities,
      profiles: this.config.profiles,
      usage: this.config.usage,
      logs: this.logs,
      pendingMode: this.pendingMode
        ? {
            kind: this.pendingMode.kind || "mode",
            previous: this.pendingMode.previous,
            next: this.pendingMode.next,
            deadline: this.pendingMode.deadline,
          }
        : null,
      catalog: this.catalog,
      driverNames: this.driverNames,
    };
  }
  async init() {
    this.busy = true;
    try {
      await this.backend.connect();
      await this.backend.refresh();
      this.selected =
        this.backend.data.MonitorName?.Tag?.find((m) => m.IsCurMonitor)
          ?.MonitorName || this.backend.data.MonitorName?.Tag?.[0]?.MonitorName;
      await this.native.start();
      await this.readNative();
      this.error = null;
      this.log("显示器已通过独立后端连接", {
        monitor: this.selected,
        backend: this.backend.health,
      });
      this.migrateProfiles();
      const recovery = this.load("mode-recovery.json", null);
      if (recovery) {
        const monitor = this.backend.devices.some(
          (d) => d.id === recovery.monitor,
        )
          ? recovery.monitor
          : this.config.profiles.find(
              (p) => p.legacyMonitor === recovery.monitor,
            )?.monitor;
        if (!monitor)
          throw new Error("待恢复显示模式的显示器身份无法匹配，请导出诊断检查");
        await this.backend.call("MonitorChange", [monitor]);
        await this.backend.refresh();
        await this.backend.call(
          recovery.kind === "orientation"
            ? "SetOrientation"
            : "SetScreenDisplaySetting",
          [recovery.previous],
          false,
        );
        fs.unlinkSync(path.join(this.dataPath, "mode-recovery.json"));
        await this.backend.refresh();
      }
      const hdrRecovery = this.load("hdr-recovery.json", null);
      if (hdrRecovery) await this.restoreHDRSnapshot(hdrRecovery);
      const profileRecovery = this.load("profile-recovery.json", null);
      if (profileRecovery)
        await this.restoreHDRSnapshot(profileRecovery, {
          file: "profile-recovery.json",
          label: "场景",
        });
      const gameRecovery = this.load("game-recovery.json", null);
      if (gameRecovery)
        await this.restoreHDRSnapshot(gameRecovery, {
          file: "game-recovery.json",
          label: "游戏场景",
        });
      const pictureRecovery = this.load("picture-recovery.json", null);
      if (pictureRecovery)
        await this.restoreHDRSnapshot(pictureRecovery, {
          file: "picture-recovery.json",
          label: "画面快照",
        });
    } catch (e) {
      this.error = e.message;
      this.log("连接失败", e.message);
    }
    this.busy = false;
    this.emit("update");
    this.usageTimer = setInterval(
      () => this.recordUsage().catch(() => {}),
      30000,
    );
    this.automationTimer = setInterval(
      () =>
        this.automationTick().catch((e) =>
          this.log("本地自动化执行失败", e.message),
        ),
      2000,
    );
  }
  async readNative() {
    if (!this.native.process) return;
    this.selected = this.backend.selected;
    this.native.boundIdentity = this.selected;
    this.nativeIndex = this.backend.target?.index ?? -1;
    this.driverNames =
      this.backend.devices?.map((d) => d.model || d.device) || [];
    this.capabilities = this.backend.capabilities;
    this.nativeValues = this.backend.values;
  }
  migrateProfiles() {
    // Migrate only a unique exact legacy model match; never guess across identical monitors.
    const model = this.backend.target?.model;
    if (
      !model ||
      this.backend.devices.filter((d) => d.model === model).length !== 1
    )
      return;
    let changed = false;
    for (const p of this.config.profiles) {
      if (p.monitor?.match(/^\d+-[A-Za-z0-9]+_(.+)$/)?.[1] === model) {
        p.legacyMonitor = p.monitor;
        p.monitor = this.selected;
        changed = true;
      }
    }
    if (changed) this.save();
  }
  async readDCB() {
    let active = 0;
    for (const code of [33, 34, 35, 36, 37, 38]) {
      const result = await this.native.request({
        action: "get",
        display: this.nativeIndex,
        extended: true,
        code,
      });
      if (result.code !== 0) return { ...result, Value: null };
      if (result.Value === 1) active = code;
    }
    return { code: 0, Value: active, MaxValue: 38 };
  }
  async exclusive(operation) {
    if (this.closing) throw new Error("程序正在退出");
    if (this.busy) throw new Error("正在与显示器通信，请稍候");
    this.busy = true;
    this.busyKind = "operation";
    this.emit("update");
    let done;
    this.activeOperation = new Promise((resolve) => {
      done = resolve;
    });
    try {
      return await operation();
    } finally {
      this.busy = false;
      this.busyKind = null;
      this.activeOperation = null;
      done();
      this.emit("update");
    }
  }
  async refresh() {
    return this.exclusive(async () => {
      if (this.pendingMode)
        throw new Error("请先确认或回退显示模式后再刷新连接");
      if (!this.backend.connected) {
        await this.backend.connect();
        await this.backend.call("Start");
      }
      await this.backend.refresh();
      if (!this.native.process) await this.native.start();
      await this.readNative();
      this.error = null;
      return this.view();
    });
  }
  async select(name) {
    return this.exclusive(async () => {
      if (
        !this.backend.data.MonitorName?.Tag?.some((d) => d.MonitorName === name)
      )
        throw new Error("显示器不存在");
      if (this.pendingMode) throw new Error("请先确认或回退分辨率");
      if (this.gameState?.monitor === this.selected)
        await this.finishGameState();
      await this.backend.call("MonitorChange", [name]);
      this.selected = name;
      await this.backend.refresh();
      await this.readNative();
      this.log("切换显示器", name);
    });
  }
  async write(key, value, monitor = this.selected) {
    if (this.closing) throw new Error("程序正在退出");
    if (monitor !== this.selected) throw new Error("显示器已切换，请重新操作");
    if (this.pendingMode) throw new Error("请先确认或回退显示模式");
    const control = this.controls().find((c) => c.key === key);
    if (!safeProfileKey(key) || control?.command)
      return this.exclusive(() => this.writeOne(key, value));
    if (this.busy && this.busyKind !== "controls")
      throw new Error("正在应用其他设置，请稍候");
    const number = validateValue(control, value);
    return this.controlQueue.enqueue(monitor, key, number);
  }
  async writeTracked({ monitor, key, value }) {
    if (monitor !== this.selected)
      throw new Error("显示器身份已变化，已取消调整");
    const coupled =
      /SelectColorPreset|DisplayApplication|HDRMode|ECOMode|DCBMode/.test(key);
    if (coupled) {
      await this.backend.refresh();
      await this.readNative();
      if (monitor !== this.selected)
        throw new Error("显示器身份已变化，已取消调整");
    } else {
      const control = this.controls().find((c) => c.key === key);
      const current = await this.native.request(
        nativeRequest(control, this.nativeIndex),
      );
      if (current.code !== 0 || !Number.isSafeInteger(current.Value))
        throw new Error("无法读取调整前的状态，已取消写入");
      this.nativeValues[key] = current;
    }
    const before = this.screenState();
    if (before.hardware[key] === value) return { confirmed: true, value };
    const result = await this.writeOne(key, value);
    this.pictures.record(
      before,
      this.screenState(),
      "调整" + this.controls().find((c) => c.key === key).label,
      coupled ? null : key,
    );
    return result;
  }
  screenState() {
    const windows =
      this.backend.data.GetDisPlay?.Tag?.DisPlay?.MonitorHDR?.Value;
    if (typeof windows?.Enabled !== "boolean")
      throw new Error("无法确认系统 HDR 状态");
    return {
      monitor: this.selected,
      windows: structuredClone(windows),
      hardware: this.hardwareSnapshot(),
    };
  }
  async capturePicture() {
    const monitor = this.selected;
    await this.backend.refresh();
    await this.readNative();
    if (this.selected !== monitor)
      throw new Error("显示器身份已变化，已取消画面操作");
    const state = this.screenState();
    if (!Object.keys(state.hardware).length)
      throw new Error("当前没有可保存的画面参数");
    return state;
  }
  savePicture(name) {
    return this.exclusive(async () => {
      if (this.pendingMode) throw new Error("请先确认显示模式");
      const saved = this.pictures.snapshot(name, await this.capturePicture());
      this.log("保存画面快照", saved.name);
      return saved;
    });
  }
  pictureTarget(kind, id) {
    if (kind === "undo")
      return this.pictures.undoTarget(id, this.selected, this.screenState());
    if (kind !== "snapshot") throw new Error("画面操作无效");
    const snapshot = this.pictures
      .view(this.selected)
      .snapshots.find((s) => s.id === id);
    if (!snapshot) throw new Error("快照与当前显示器不匹配");
    return { target: snapshot };
  }
  picturePreview(kind, id) {
    const { target } = this.pictureTarget(kind, id);
    const current = this.screenState();
    const changes = Object.entries(target.hardware)
      .filter(([key, value]) => current.hardware[key] !== value)
      .map(([key, next]) => ({
        key,
        previous: current.hardware[key] ?? null,
        next,
      }));
    if (current.windows.Enabled !== target.windows.Enabled)
      changes.unshift({
        key: "windowsHDR",
        previous: current.windows.Enabled,
        next: target.windows.Enabled,
      });
    return changes.map((d) => ({
      ...d,
      label:
        d.key === "windowsHDR"
          ? "Windows HDR"
          : this.controls().find((c) => c.key === d.key)?.label || d.key,
    }));
  }
  restorePicture(kind, id) {
    return this.exclusive(async () => {
      if (this.pendingMode) throw new Error("请先确认或回退显示模式");
      const before = await this.capturePicture();
      const { target, entry } = this.pictureTarget(kind, id);
      if (
        Object.entries(target.hardware).some(
          ([key, value]) =>
            !safeProfileKey(key) || !Number.isSafeInteger(value),
        )
      )
        throw new Error("快照包含无效画面参数");
      const file = path.join(this.dataPath, "picture-recovery.json");
      fs.writeFileSync(file, JSON.stringify(before, null, 2));
      try {
        await this.restoreHDRSnapshot(target, {
          file: "picture-restore-working.json",
          label: kind === "undo" ? "撤销调整" : "画面快照",
        });
        if (entry) this.pictures.undone(entry.id);
        else
          this.pictures.record(
            before,
            this.screenState(),
            "恢复快照 · " + target.name,
          );
        fs.rmSync(file, { force: true });
        return { confirmed: true };
      } catch (error) {
        try {
          await this.restoreHDRSnapshot(before, {
            file: "picture-recovery.json",
            label: "快照操作回退",
          });
        } catch (rollback) {
          throw new Error(error.message + "；恢复未完成：" + rollback.message);
        }
        throw new Error(error.message + "；已恢复操作前画面");
      }
    });
  }
  async readAfterWrite(control, expected) {
    let result;
    for (const delay of [250, 500, 900, 1400]) {
      if (!this.simulated) await new Promise((r) => setTimeout(r, delay));
      result = await this.native.request(
        nativeRequest(control, this.nativeIndex),
      );
      if (
        result.code === 0 &&
        result.Value !== null &&
        (result.MaxValue > 0 || control.options?.length) &&
        (expected === undefined || Number(result.Value) === expected)
      )
        return result;
    }
    return result;
  }
  async writeOne(key, value) {
    if (key === "OP_D6_PowerMode") return this.writePower(value);
    let control = this.controls().find((c) => c.key === key);
    if (control?.supported && !control.editable && this.native.process) {
      this.nativeValues[key] = await this.readAfterWrite(control);
      control = this.controls().find((c) => c.key === key);
    }
    const number = validateValue(control, value);
    if (control.command) {
      if (number !== 1) throw new Error("护理命令只接受运行请求");
      const sent = await this.native.request(
        nativeRequest(control, this.nativeIndex, "set", 1),
      );
      if (sent.code !== 0) throw new Error("显示器拒绝护理命令：" + sent.code);
      this.log("已发送 " + control.label, { sent: true });
      return {
        sent: true,
        confirmed: false,
        reason:
          "已发送像素刷新请求；完成状态由显示器固件决定，请勿把发送成功视为护理完成。",
      };
    }
    if (!this.native.process || this.nativeIndex < 0)
      throw new Error("硬件驱动未连接");
    const old = control.value;
    if (key === "DCBMode") {
      if (old > 0 && old !== number) {
        const result = await this.native.request({
          action: "set",
          display: this.nativeIndex,
          extended: true,
          code: old,
          value: 0,
        });
        if (result.code !== 0) throw new Error("无法关闭原 DCB 模式");
      }
      if (number > 0) {
        const result = await this.native.request({
          action: "set",
          display: this.nativeIndex,
          extended: true,
          code: number,
          value: 1,
        });
        if (result.code !== 0) throw new Error("无法开启 DCB 模式");
      }
      const read = await this.readDCB();
      this.nativeValues.DCBMode = read;
      this.log("调整 DCB 色彩增强", {
        previous: old,
        requested: number,
        readback: read.Value,
      });
      if (read.Value !== number) throw new Error("DCB 模式回读不一致");
      return { confirmed: true, value: read.Value };
    }
    const result = await this.native.request(
      nativeRequest(control, this.nativeIndex, "set", number),
    );
    if (result.code !== 0) throw new Error(`驱动拒绝写入 (${result.code})`);
    const read = await this.readAfterWrite(control, number);
    this.nativeValues[key] = read;
    this.log("调整 " + control.label, {
      previous: old,
      requested: number,
      readback: read.Value,
      code: read.code,
    });
    if (read.code !== 0 || Number(read.Value) !== number)
      throw new Error(
        "写入已发送，但显示器回读不一致；请检查 HDR、游戏模式或显示器限制",
      );
    // Color/game modes can change other settings and their limits.
    if (/SelectColorPreset|DisplayApplication|HDRMode|ECOMode/.test(key)) {
      await this.backend.refresh();
      await this.readNative();
    }
    return { confirmed: true, value: read.Value };
  }
  async writePower(value) {
    const n = Number(value),
      support = this.support().find((s) => s.Name === "OP_D6_PowerMode");
    if (
      !Number.isInteger(n) ||
      !support?.IsSupport ||
      !support.SupportChild?.some((o) => o.IsSupport && o.value === n)
    )
      throw new Error("不支持的电源状态");
    if (!this.native.process) {
      await this.native.start();
      const list = await this.native.request({ action: "list" });
      const target = list.devices.find((d) => d.id === this.selected);
      if (!target) throw new Error("待唤醒显示器的身份不在当前连接列表中");
      this.nativeIndex = target.index;
    }
    const sent = await this.native.request({
      action: "set",
      display: this.nativeIndex,
      code: 214,
      value: n,
    });
    if (sent.code !== 0) throw new Error("电源命令被拒绝：" + sent.code);
    let read;
    try {
      read = await this.readAfterWrite(
        {
          code: 214,
          protocol: "standard",
          options: support.SupportChild,
        },
        n,
      );
    } catch (e) {
      read = { code: -1, Value: null, MaxValue: 0, error: e.message };
    }
    this.nativeValues.OP_D6_PowerMode = read;
    const confirmed = read.code === 0 && read.Value === n;
    this.log("显示器电源命令", {
      requested: n,
      readback: read.Value,
      confirmed,
    });
    if (n === 1 && !confirmed)
      throw new Error("唤醒命令已发送，尚未收到显示器确认；请尝试实体键并刷新");
    return {
      sent: true,
      confirmed,
      value: confirmed ? n : null,
      reason: confirmed
        ? null
        : "画面熄灭后 DDC 通道可能停止响应，电源状态尚未确认",
    };
  }
  async mode(next) {
    return this.exclusive(async () => {
      if (this.pendingMode) throw new Error("已有待确认的显示模式");
      const d = this.backend.data.GetDisPlay?.Tag?.DisPlay;
      if (!d?.curResolutionDisplayList.Value.includes(next))
        throw new Error("不支持的显示模式");
      const previous = d.curResolutionDisplayFrequency.Value;
      if (previous === next) return;
      this.pendingMode = {
        previous,
        next,
        monitor: this.selected,
        deadline: Date.now() + 20000,
      };
      fs.writeFileSync(
        path.join(this.dataPath, "mode-recovery.json"),
        JSON.stringify(this.pendingMode),
      );
      this.modeTimer = setTimeout(
        () =>
          this.revertMode().catch((e) => {
            this.error = e.message;
            this.log("分辨率回退失败", e.message);
          }),
        20000,
      );
      try {
        await this.backend.call("SetScreenDisplaySetting", [next], false);
        await this.backend.call("GetDisPlay");
        this.log("显示模式已切换，等待确认", { previous, next });
      } catch (e) {
        await this.revertMode();
        throw e;
      }
    });
  }
  async orientation(value) {
    return this.exclusive(async () => {
      const next = Number(value);
      if (![0, 90, 180, 270].includes(next)) throw new Error("方向无效");
      if (this.pendingMode) throw new Error("已有待确认的显示模式");
      const previous = parseInt(
        this.backend.data.GetDisPlay.Tag.DisPlay.curOrientation.Value,
      );
      if (previous === next) return;
      this.pendingMode = {
        kind: "orientation",
        previous: String(previous),
        next: String(next),
        monitor: this.selected,
        deadline: Date.now() + 20000,
      };
      fs.writeFileSync(
        path.join(this.dataPath, "mode-recovery.json"),
        JSON.stringify(this.pendingMode),
      );
      this.modeTimer = setTimeout(
        () =>
          this.revertMode().catch((e) => {
            this.error = e.message;
            this.log("方向回退失败", e.message);
          }),
        20000,
      );
      try {
        await this.backend.call("SetOrientation", [String(next)]);
        this.log("显示方向已切换，等待确认", { previous, next });
      } catch (e) {
        await this.revertMode();
        throw e;
      }
    });
  }
  async confirmMode() {
    clearTimeout(this.modeTimer);
    this.pendingMode = null;
    fs.rmSync(path.join(this.dataPath, "mode-recovery.json"), { force: true });
    this.log("显示模式已保留");
  }
  async revertMode() {
    if (!this.pendingMode) return;
    if (this.pendingMode.monitor && this.selected !== this.pendingMode.monitor)
      throw new Error("待回退显示器身份不匹配，已保留磁盘恢复记录");
    const previous = this.pendingMode.previous;
    await this.backend.call(
      this.pendingMode.kind === "orientation"
        ? "SetOrientation"
        : "SetScreenDisplaySetting",
      [previous],
      false,
    );
    await this.backend.call("GetDisPlay");
    clearTimeout(this.modeTimer);
    this.pendingMode = null;
    fs.rmSync(path.join(this.dataPath, "mode-recovery.json"), { force: true });
    this.log("已回退显示模式", previous);
  }
  async saveProfile(name) {
    if (!name?.trim() || name.length > 50)
      throw new Error("请输入 1–50 字的配置名称");
    const values = Object.fromEntries(
      this.controls()
        .filter(
          (c) =>
            c.editable &&
            !/PowerMode|OSDLanguage|PixelRefresh|InputSource|OP_CA_OSD/.test(
              c.key,
            ),
        )
        .map((c) => [c.key, c.value]),
    );
    const profile = {
      id: crypto.randomUUID(),
      name: name.trim(),
      monitor: this.selected,
      values,
      createdAt: new Date().toISOString(),
    };
    this.config.profiles.push(profile);
    this.save();
    this.log("保存配置", name);
    return profile;
  }
  async applyProfile(id) {
    return this.exclusive(async () => {
      const p = this.config.profiles.find((p) => p.id === id);
      if (!p || p.monitor !== this.selected)
        throw new Error("配置与当前显示器不匹配");
      return this.applyValues(p.values, p.name);
    });
  }
  hardwareSnapshot() {
    return Object.fromEntries(
      this.controls()
        .filter((c) => c.editable && safeProfileKey(c.key))
        .map((c) => [c.key, c.value]),
    );
  }
  async applyValues(values, label = "设置组合") {
    if (
      !values ||
      typeof values !== "object" ||
      Array.isArray(values) ||
      !Object.keys(values).length
    )
      throw new Error("没有可应用的参数");
    if (
      Object.keys(values).length > definitions.length ||
      Object.values(values).some((value) => !Number.isSafeInteger(value))
    )
      throw new Error("批量设置只接受整数参数");
    await this.backend.refresh();
    await this.readNative();
    const differences = profileDiff(values, this.controls());
    if (differences.some((d) => !d.available))
      throw new Error(
        "当前模式不可用：" +
          differences
            .filter((d) => !d.available)
            .map((d) => d.label)
            .join("、"),
      );
    const snapshot = {
      monitor: this.selected,
      windows: structuredClone(
        this.backend.data.GetDisPlay.Tag.DisPlay.MonitorHDR.Value,
      ),
      hardware: this.hardwareSnapshot(),
    };
    fs.writeFileSync(
      path.join(this.dataPath, "profile-recovery.json"),
      JSON.stringify(snapshot, null, 2),
    );
    let active = null;
    try {
      for (const [key, value] of orderedValues(values)) {
        active = key;
        if (this.controls().find((c) => c.key === key)?.value !== value)
          await this.writeOne(key, value);
      }
      const final = profileDiff(values, this.controls()).filter(
        (d) => d.previous !== d.next,
      );
      if (final.length)
        throw new Error(
          "设置回读不一致：" + final.map((d) => d.label).join("、"),
        );
      fs.rmSync(path.join(this.dataPath, "profile-recovery.json"), {
        force: true,
      });
      this.log("应用 " + label, {
        changed: differences.filter((d) => d.changed).length,
      });
      this.pictures.record(snapshot, this.screenState(), "应用场景 · " + label);
      return {
        confirmed: true,
        changed: differences.filter((d) => d.changed).length,
        failures: [],
      };
    } catch (e) {
      try {
        await this.restoreHDRSnapshot(snapshot, {
          file: "profile-recovery.json",
          label: "场景",
        });
      } catch (rollback) {
        throw new Error(e.message + "；回退未完成：" + rollback.message);
      }
      this.log("应用失败，已恢复原参数", {
        label,
        key: active,
        error: e.message,
      });
      return {
        confirmed: false,
        rolledBack: true,
        failures: [{ key: active, error: e.message }],
      };
    }
  }
  profilePreview(id) {
    const p = this.config.profiles.find((p) => p.id === id);
    if (!p || p.monitor !== this.selected)
      throw new Error("场景与显示器不匹配");
    return profileDiff(p.values, this.controls());
  }
  exportProfiles(id) {
    const profiles = id
      ? this.config.profiles.filter((p) => p.id === id)
      : this.config.profiles.filter((p) => p.monitor === this.selected);
    return {
      format: "redline-profile",
      version: 1,
      profiles: profiles.map((p) => ({ name: p.name, values: p.values })),
    };
  }
  importProfiles(document) {
    return this.exclusive(async () => {
      const imported = parseProfileImport(document, this.controls()).map(
        (p) => ({
          ...p,
          id: crypto.randomUUID(),
          monitor: this.selected,
          createdAt: new Date().toISOString(),
        }),
      );
      this.config.profiles.push(...imported);
      this.save();
      this.log("导入场景", { count: imported.length });
      return { imported: imported.length };
    });
  }
  renameProfile(id, name) {
    if (typeof name !== "string" || !name.trim() || name.length > 50)
      throw new Error("请输入 1–50 字的场景名称");
    const p = this.config.profiles.find((p) => p.id === id);
    if (!p) throw new Error("场景不存在");
    p.name = name.trim();
    this.save();
    this.emit("update");
  }
  async factoryReset() {
    return this.exclusive(async () => {
      if (
        !this.support().find((s) => s.Name === "OP_04_RestoreFactoryDefaults")
          ?.IsSupport
      )
        throw new Error("当前显示器不支持恢复出厂设置");
      const result = await this.native.request({
        action: "set",
        display: this.nativeIndex,
        code: 4,
        value: 1,
      });
      if (result.code !== 0) throw new Error("显示器拒绝恢复出厂设置");
      this.log("已发送显示器恢复出厂设置命令", result);
      await new Promise((r) => setTimeout(r, 1000));
      await this.backend.refresh();
      await this.readNative();
      return { sent: true };
    });
  }
  async monitorAction(key, confirm) {
    return this.exclusive(async () => {
      if (confirm !== "APPLY") throw new Error("需要确认操作");
      const action = this.backend.actions?.find((a) => a.key === key);
      if (!action) throw new Error("显示器未报告支持此命令");
      const sent = await this.native.request({
        action: "set",
        display: this.nativeIndex,
        code: action.code,
        value: 1,
      });
      if (sent.code !== 0) throw new Error("显示器拒绝命令：" + sent.code);
      this.log("已发送 " + action.label, { code: action.code });
      await new Promise((r) => setTimeout(r, 1000));
      await this.backend.refresh();
      await this.readNative();
      return { sent: true };
    });
  }
  deleteProfile(id) {
    if (this.busy) throw new Error("正在应用设置，请稍候");
    for (const m of Object.values(this.config.monitors || {}))
      for (const game of m.games || [])
        if (game.profileId === id) {
          game.profileId = null;
          game.bOpen = false;
        }
    this.config.profiles = this.config.profiles.filter((p) => p.id !== id);
    this.save();
    this.emit("update");
  }
  async invoke(method, args) {
    if (method === "SetOrientation") {
      if (
        !Array.isArray(args) ||
        args.length !== 1 ||
        typeof args[0] !== "string"
      )
        throw new Error("方向参数无效");
      await this.orientation(args[0]);
      return { confirmed: false, confirmationRequired: !!this.pendingMode };
    }
    return this.exclusive(async () => {
      const entry = this.catalog.entries.find((e) => e.name === method);
      if (!entry || entry.parameters.length !== args.length)
        throw new Error("接口或参数数量不匹配");
      if (args.some((a) => typeof a !== "string"))
        throw new Error("接口表单参数须为文本");
      const values = args.map((arg, i) => {
        const type = entry.parameters[i];
        if (type === "string") return arg;
        const value = JSON.parse(arg);
        if (type === "bool" && typeof value !== "boolean")
          throw new Error("布尔参数须为 true 或 false");
        if (
          /^(u|i|native-int)/.test(type) &&
          (!Number.isInteger(value) || !Number.isSafeInteger(value))
        )
          throw new Error("整数参数无效");
        return value;
      });
      if (method === "SetMonitorHDR") return this.setSystemHDR(values[0]);
      const result = await this.backend.call(method, values);
      await this.readNative();
      this.log("本地调用 " + method, result);
      return result;
    });
  }
  async refreshHardwareWhenReady() {
    let last;
    const monitor = this.selected;
    for (const delay of [700, 1200, 2000, 3500]) {
      if (!this.simulated)
        await new Promise((resolve) => setTimeout(resolve, delay));
      try {
        await this.backend.connect();
        await this.backend.refresh();
        if (this.backend.selected !== monitor)
          throw new Error("显示器身份已变化，不能继续恢复");
        await this.readNative();
        return;
      } catch (e) {
        last = e;
      }
    }
    throw last;
  }
  async restoreHDRSnapshot(
    snapshot,
    { file = "hdr-recovery.json", label = "HDR" } = {},
  ) {
    if (snapshot.monitor !== this.selected)
      throw new Error("HDR 恢复记录的显示器身份不匹配，已保留记录");
    await this.backend.display();
    const current = this.backend.data.GetDisPlay.Tag.DisPlay.MonitorHDR.Value;
    if (current.Enabled !== snapshot.windows.Enabled)
      await this.backend.call("SetMonitorHDR", [
        snapshot.windows.Enabled ? "1" : "0",
      ]);
    await this.refreshHardwareWhenReady();
    const order = [
      "OP_DC_DisplayApplication",
      "ECOMode",
      "HDRMode",
      "OP_14_SelectColorPreset",
    ];
    const rank = (key) => (order.includes(key) ? order.indexOf(key) : 100);
    for (const [key, value] of Object.entries(snapshot.hardware).sort(
      (a, b) => rank(a[0]) - rank(b[0]),
    )) {
      const current = this.controls().find((c) => c.key === key);
      if (current?.value !== value) await this.writeOne(key, value);
    }
    await this.refreshHardwareWhenReady();
    const after = this.backend.data.GetDisPlay.Tag.DisPlay.MonitorHDR.Value;
    const differences = Object.entries(snapshot.hardware).filter(
      ([key, value]) =>
        this.controls().find((c) => c.key === key)?.value !== value,
    );
    if (after.Enabled !== snapshot.windows.Enabled || differences.length)
      throw new Error("HDR 恢复仍有参数不一致，已保留恢复记录");
    fs.rmSync(path.join(this.dataPath, file), { force: true });
    this.log(label + " 与硬件参数已按保存的基线恢复", {
      windowsHDR: after.Enabled,
    });
  }
  async setSystemHDR(value) {
    if (!["0", "1"].includes(String(value))) throw new Error("HDR 开关无效");
    if (this.pendingMode) throw new Error("请先确认或回退显示模式");
    // Read the actual HDR API immediately before changing it. Advanced Color can be WCG.
    await this.backend.display();
    const windows = this.backend.data.GetDisPlay.Tag.DisPlay.MonitorHDR.Value;
    if (!windows.Supported) throw new Error("当前显示器不支持系统 HDR");
    const enabled = String(value) === "1";
    if (windows.Enabled === enabled) return { confirmed: true, value: windows };
    await this.refreshHardwareWhenReady();
    const fresh = this.backend.data.GetDisPlay.Tag.DisPlay.MonitorHDR.Value;
    if (fresh.Enabled === enabled) return { confirmed: true, value: fresh };
    const snapshot = {
      date: new Date().toISOString(),
      monitor: this.selected,
      windows: structuredClone(fresh),
      hardware: Object.fromEntries(
        this.controls()
          .filter(
            (c) =>
              c.editable &&
              !/PowerMode|InputSource|PixelRefresh|OSDLanguage|OP_CA_OSD/.test(
                c.key,
              ),
          )
          .map((c) => [c.key, c.value]),
      ),
    };
    fs.writeFileSync(
      path.join(this.dataPath, "hdr-recovery.json"),
      JSON.stringify(snapshot, null, 2),
    );
    try {
      await this.backend.call("SetMonitorHDR", [enabled ? "1" : "0"]);
      await this.refreshHardwareWhenReady();
      const read = this.backend.data.GetDisPlay.Tag.DisPlay.MonitorHDR.Value;
      if (read.Enabled !== enabled) throw new Error("Windows HDR 回读不一致");
      fs.rmSync(path.join(this.dataPath, "hdr-recovery.json"), { force: true });
      this.log("系统 HDR 已更新", {
        previous: snapshot.windows.Enabled,
        current: read.Enabled,
      });
      this.pictures.record(snapshot, this.screenState(), "切换 Windows HDR");
      return { confirmed: true, value: read };
    } catch (error) {
      try {
        await this.restoreHDRSnapshot(snapshot);
      } catch (recoveryError) {
        throw new Error(
          error.message + "；自动恢复未完成：" + recoveryError.message,
        );
      }
      throw new Error(error.message + "；已按保存的基线恢复");
    }
  }
  async serviceSetting(method, args) {
    return this.exclusive(async () => {
      const methods = {
        GameSyncStart: "GetGameSync",
        GameModeStart: "GetGameSync",
        GameModeSet: "GetGameSync",
        SetActivationTimer: "GetECOModeData",
        SetStandbyTimer: "GetECOModeData",
        SetShutdownTimer: "GetECOModeData",
        SetActivationShutdown: "GetECOModeData",
        SetHourMinute: "GetECOModeData",
        SetDayOfWeeks: "GetECOModeData",
        HotKeyEnable: "GetHotKey",
        SetHotKey: "GetHotKey",
      };
      const entry = this.catalog.entries.find((e) => e.name === method);
      if (
        !methods[method] ||
        !entry ||
        args.length !== entry.parameters.length ||
        args.some((a) => typeof a !== "string")
      )
        throw new Error("设置接口或参数无效");
      if (
        [
          "SetActivationTimer",
          "SetActivationShutdown",
          "GameSyncStart",
          "HotKeyEnable",
        ].includes(method) &&
        !["0", "1"].includes(args[0])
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
      if (
        method === "SetHotKey" &&
        ![
          "GameModelUp",
          "GameModelDown",
          "LuminanceUp",
          "LuminanceDown",
          "ShadowUp",
          "ShadowDown",
          "VolumeUp",
          "VolumeDown",
        ].includes(args[0])
      )
        throw new Error("未知快捷键");
      await this.backend.call(method, args, false);
      await this.backend.call(methods[method]);
      this.log("更新服务设置 " + method, {
        args,
        current: this.backend.data[methods[method]],
      });
      return { submitted: true };
    });
  }
  async hotKey(accelerator) {
    const local = this.backend.local;
    if (!local.hotkeys.enabled) throw new Error("自定义快捷键未启用");
    const name = hotkeyNames.find(
      (name) => local.hotkeys[name] === accelerator,
    );
    const key = name?.startsWith("GameModel")
      ? "OP_DC_DisplayApplication"
      : name?.startsWith("Luminance")
        ? "OP_10_Luminance"
        : name?.startsWith("Shadow")
          ? "ShadowControl"
          : name?.startsWith("Volume")
            ? "OP_62_AudioSpeakerVolume"
            : null;
    const c = this.controls().find((c) => c.key === key);
    if (!c?.editable) throw new Error("快捷键对应功能不可用");
    const fresh = await this.native.request(nativeRequest(c, this.nativeIndex));
    if (fresh.code !== 0) throw new Error("快捷键读取失败");
    this.nativeValues[key] = fresh;
    let next;
    if (c.options.length) {
      const index = c.options.findIndex((o) => o.value === fresh.Value);
      if (index < 0) throw new Error("当前枚举值不可识别");
      const delta = name.endsWith("Up") ? -1 : 1;
      next =
        c.options[(index + delta + c.options.length) % c.options.length].value;
    } else
      next = Math.max(
        0,
        Math.min(c.max, fresh.Value + (name.endsWith("Up") ? 1 : -1) * c.step),
      );
    return this.writeTracked({ monitor: this.selected, key, value: next });
  }
  setGameBinding(data) {
    return setGameBinding(this, data);
  }
  finishGameState() {
    return finishGameState(this);
  }
  updateGameAutomation() {
    return updateGameAutomation(this);
  }
  async automationTick(now = new Date()) {
    if (
      this.busy ||
      this.autoRunning ||
      this.pendingMode ||
      !this.backend.connected
    )
      return;
    this.autoRunning = true;
    try {
      const local = this.backend.local,
        eco = local.eco;
      if (
        !local.gameSync &&
        !eco.ActivationTimer &&
        !eco.ActivationShutdown &&
        !this.sleepState &&
        !this.gameState
      )
        return;
      const idle = await this.native.request({ action: "idle" });
      const state = this.sleepState;
      if (
        state &&
        state.monitor === this.selected &&
        state.action === 4 &&
        idle.idleSeconds < 3
      ) {
        await this.exclusive(() =>
          this.writeOne("OP_D6_PowerMode", state.previous),
        );
        this.sleepState = null;
      }
      let power = null;
      if (eco.ActivationTimer) {
        if (eco.ShutdownTimer > 0 && idle.idleSeconds >= eco.ShutdownTimer * 60)
          power = 5;
        else if (
          eco.StandbyTimer > 0 &&
          idle.idleSeconds >= eco.StandbyTimer * 60
        )
          power = 4;
      }
      const stamp = dayKey(now);
      if (
        eco.ActivationShutdown &&
        (eco.DayOfWeeks || []).map(Number).includes(now.getDay()) &&
        eco.HourMinute === now.getHours() * 100 + now.getMinutes() &&
        eco.lastFired !== stamp
      ) {
        power = 5;
        eco.lastFired = stamp;
        this.save();
      }
      if (
        power &&
        (!this.sleepState ||
          this.sleepState.monitor !== this.selected ||
          this.sleepState.action !== power)
      ) {
        const c = this.controls().find((c) => c.key === "OP_D6_PowerMode");
        if (c?.editable && c.options.some((o) => o.value === power)) {
          const previous =
            this.sleepState?.monitor === this.selected
              ? this.sleepState.previous
              : c.value;
          this.sleepState = { monitor: this.selected, action: power, previous };
          try {
            await this.exclusive(() => this.writeOne(c.key, power));
          } catch (e) {
            this.sleepState.error = e.message;
            throw e;
          }
        }
      }
      if (!power && this.sleepState?.action === 5 && idle.idleSeconds < 3)
        this.sleepState = null;
      if (!power && (local.gameSync || this.gameState))
        await this.updateGameAutomation();
    } finally {
      this.autoRunning = false;
    }
  }
  async recordUsage() {
    if (!this.native.process || this.busy || this.autoRunning) return;
    const idle = await this.native.request({ action: "idle" });
    const power = await this.native.request({
      action: "get",
      display: this.nativeIndex,
      code: 214,
    });
    const key = dayKey(new Date());
    const usage = this.config.usage[key] || {
      connectedSeconds: 0,
      activeSeconds: 0,
      litSeconds: 0,
    };
    usage.connectedSeconds += 30;
    if (power.code === 0 && power.Value === 1) {
      usage.litSeconds += 30;
      if (idle.idleSeconds < 120) usage.activeSeconds += 30;
    }
    this.config.usage[key] = usage;
    this.save();
    this.emit("update");
  }
  async close() {
    this.closing = true;
    clearInterval(this.usageTimer);
    clearInterval(this.automationTimer);
    clearTimeout(this.modeTimer);
    if (this.controlQueue.running) await this.controlQueue.running;
    if (this.activeOperation) await this.activeOperation;
    if (this.pendingMode) await this.revertMode();
    if (this.gameState) await this.finishGameState();
    await this.backend.stop();
    this.native.stop();
  }
}
