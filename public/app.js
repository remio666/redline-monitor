import {
  navigationGroups,
  pageTabs,
  controlTab,
  controlGroup,
  descriptions,
  animateSelection,
  applyAppearance,
} from "./workspace.js";
import {
  profilesView,
  gameSyncView,
  lightingView,
  careView,
} from "./panels.js";
import { pictureHistoryView } from "./picture-history.js";
import { ControlEdits } from "./control-edits.js";
const $ = (s) => document.querySelector(s);
const icons = {
  overview:
    '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  picture: '<path d="M4 7h16M4 17h16M8 4v6M16 14v6"/>',
  esports:
    '<path d="M7 8h10c3 0 6 10 3 11-2 1-4-3-5-3H9c-1 0-3 4-5 3C1 18 4 8 7 8Z"/><path d="M7 10v5M4.5 12.5h5M16 11h.01M18 14h.01"/>',
  display:
    '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  lighting: '<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>',
  care: '<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4Z"/><path d="m8 12 3 3 5-6"/>',
  profiles:
    '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 4v6h8V4M8 20v-6h8v6"/>',
  stats: '<path d="M4 3v18h18M9 17v-5M14 17V7M19 17v-9"/>',
  advanced:
    '<path d="m12 3 2 3 4-1 1 4 3 3-3 2 1 4-4 1-4 3-2-3-4 1-1-4-3-4 3-2-1-4 4-1 4-3Z"/><circle cx="12" cy="12" r="3"/>',
};
const pages = {
  overview: [
    "概览",
    "显示器概览",
    "YOUR DISPLAY. YOUR RULES.",
    "你的显示器，以及最常用的调节。",
  ],
  picture: [
    "画面与色彩",
    "画面与色彩",
    "FIND YOUR PERFECT PICTURE.",
    "调整明暗、色彩与动态范围。",
  ],
  esports: [
    "电竞中心",
    "电竞中心",
    "BUILT FOR THE NEXT FRAME.",
    "从响应速度到视觉辅助，为每场游戏做好准备。",
  ],
  display: [
    "显示与声音",
    "显示与声音",
    "A SEAMLESS CONNECTION.",
    "显示模式、输入源与声音，一处调整。",
  ],
  lighting: [
    "氛围灯效",
    "氛围灯效",
    "SET THE MOOD.",
    "显示器硬件灯效与前景、背景颜色。",
  ],
  care: [
    "面板护理",
    "面板护理",
    "CARE FOR EVERY PIXEL.",
    "保护面板，让每一颗像素保持状态。",
  ],
  profiles: [
    "场景配置",
    "场景配置",
    "MAKE IT YOURS.",
    "保存当前设置，随时找回熟悉的手感。",
  ],
  stats: [
    "使用统计",
    "使用统计",
    "TIME, WELL SPENT.",
    "查看软件运行期间记录的亮屏与活跃时间。",
  ],
  advanced: [
    "系统设置",
    "系统设置",
    "UNDER THE SURFACE.",
    "自动化、应用外观与设备诊断。",
  ],
};
let state,
  token,
  page = "overview",
  search = "",
  showUnsupported = false,
  toastTimer,
  dialogResolve,
  lastMode,
  draggingSlider = false,
  apiSearch = "";
let subpages = {},
  appearance = "dark",
  navigationSequence = 0,
  pageAnimation;
const currentTab = () => subpages[page] || pageTabs[page]?.[0]?.[0] || "";
const escape = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const button = (label, action, style = "secondary", attrs = "") =>
  `<button class="button ${style}" data-action="${action}" ${attrs}>${label}</button>`;
let lastMarkup = "",
  renderedPage = "",
  navMarkup = "",
  navigationTransition;
const pageDrafts = new Map();
const edits = new ControlEdits({
  post: (payload) => api("control", payload),
  changed: () => {
    if (!draggingSlider) render();
  },
  failed: async (error) => {
    notify(error.message);
    try {
      state = await (await fetch("/api/state")).json();
      render();
    } catch {}
  },
});

async function transitionContent(update) {
  const serial = ++navigationSequence;
  pageAnimation?.cancel();
  const content = $("#page-content");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }
  pageAnimation = content.animate(
    [
      { opacity: 1, transform: "translateY(0)" },
      { opacity: 0, transform: "translateY(-4px)" },
    ],
    { duration: 85, fill: "forwards" },
  );
  await pageAnimation.finished.catch(() => {});
  if (serial !== navigationSequence) return;
  update();
  pageAnimation.cancel();
  pageAnimation = content.animate(
    [
      { opacity: 0, transform: "translateY(7px)" },
      { opacity: 1, transform: "translateY(0)" },
    ],
    { duration: 260, easing: "cubic-bezier(.22,1,.36,1)" },
  );
  await pageAnimation.finished.catch(() => {});
}
async function navigate(next, options = {}) {
  if (!pages[next]) return;
  if (
    next === page &&
    !options.tab &&
    !options.key &&
    pageAnimation?.playState !== "running"
  )
    return;
  const oldPage = page;
  pageDrafts.set(page, { search, showUnsupported, scroll: window.scrollY });
  await transitionContent(() => {
    page = next;
    ({ search, showUnsupported } = pageDrafts.get(page) || {
      search: "",
      showUnsupported: false,
    });
    if (options.tab) {
      subpages[page] = options.tab;
      search = "";
    }
    if (options.key) {
      search = "";
      showUnsupported = !control(options.key)?.supported;
    }
    render();
    document.body.classList.remove("sidebar-open");
    updateSidebar();
    window.scrollTo({
      top: oldPage === next ? 0 : pageDrafts.get(next)?.scroll || 0,
      behavior: "instant",
    });
  });
  if (options.key || options.anchor) {
    const row = options.anchor
      ? document.getElementById(options.anchor)
      : document.querySelector(
          '[data-setting="' + CSS.escape(options.key) + '"]',
        );
    row?.scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
    const field = row?.querySelector("input,select,button");
    field?.focus({ preventScroll: true });
    row?.classList.add("spotlight");
    setTimeout(() => row?.classList.remove("spotlight"), 1800);
  }
}
function setTab(next) {
  if (
    !pageTabs[page]?.some(([id]) => id === next) ||
    (next === currentTab() && pageAnimation?.playState !== "running")
  )
    return;
  return transitionContent(() => {
    subpages[page] = next;
    render();
  });
}
function notify(message) {
  clearTimeout(toastTimer);
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  requestAnimationFrame(() => $("#toast").classList.add("visible"));
  toastTimer = setTimeout(() => {
    $("#toast").classList.remove("visible");
    toastTimer = setTimeout(() => ($("#toast").hidden = true), 200);
  }, 4200);
}
async function api(path, data = {}) {
  const response = await fetch("/api/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Redline-Token": token },
    body: JSON.stringify({ monitor: state?.selected, ...data }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "请求失败");
  if (result.state) {
    state = result.state;
    if (!draggingSlider) render();
  }
  return result.result;
}
function confirm(title, message, fields = "", label = "确认") {
  if ($("#dialog").open) return Promise.resolve(false);
  $("#dialog-content").innerHTML =
    `<h2>${escape(title)}</h2><p>${escape(message)}</p>${fields}`;
  $("#dialog-confirm").textContent = label;
  $("#dialog").returnValue = "";
  $("#dialog").showModal();
  return new Promise((resolve) => (dialogResolve = resolve));
}
$("#dialog").addEventListener("close", () => {
  const result = $("#dialog").returnValue === "confirm";
  dialogResolve?.(result);
  dialogResolve = null;
});
function controlsFor(pageName) {
  return (state?.controls || []).filter(
    (c) =>
      c.page === pageName &&
      (showUnsupported || c.supported) &&
      (!search ||
        `${c.label} ${c.key}`.toLowerCase().includes(search.toLowerCase())),
  );
}
function control(key) {
  return state?.controls.find((c) => c.key === key);
}

function optionGroup(options, c, disabled) {
  const selected = options.findIndex(
    (o) => Number(o.value) === Number(c.value) && c.value !== null,
  );
  return `<div class="option-buttons" data-segment="${c.key}" style="--option-count:${options.length};--selection-index:${Math.max(0, selected)}">${selected >= 0 ? '<i class="selection-indicator" aria-hidden="true"></i>' : ""}${options.map((o) => `<button class="option-button ${Number(o.value) === Number(c.value) && c.value !== null ? "selected" : ""}" aria-pressed="${Number(o.value) === Number(c.value) && c.value !== null}" id="control-${c.key}-${escape(o.value)}" data-control="${c.key}" data-value="${escape(o.value)}" ${disabled}>${escape(o.label)}</button>`).join("")}</div>`;
}
function controlHtml(c) {
  if (!c) return "";
  const original = c;
  c = { ...c, value: edits.value(state, c) };
  const pending = edits.status(state, c.key);
  const unsafe =
    c.command ||
    c.confirm ||
    /PowerMode|InputSource|OSDLanguage|OP_CA_OSD/.test(c.key);
  const disabled =
    !c.editable ||
    (state.busy && (state.busyKind !== "controls" || unsafe)) ||
    state.pendingMode
      ? "disabled"
      : "";
  const options = c.options.length
    ? c.options
    : c.editable && c.max <= 5
      ? Array.from({ length: c.max + 1 }, (_, value) => ({
          value,
          label: c.max === 1 ? (value ? "开启" : "关闭") : String(value),
        }))
      : [];
  const selected = options.find(
    (o) => Number(o.value) === Number(c.value) && c.value !== null,
  );
  const binary =
    options.length === 2 &&
    options.some((o) => Number(o.value) === 0) &&
    options.some((o) => Number(o.value) === 1) &&
    options.every((o) => /^(开启|关闭|开|关|On|Off|ON|OFF)$/.test(o.label));
  let input = "";
  if (c.command)
    input = `<button class="button primary" data-control="${c.key}" data-value="1" ${disabled}>开始像素刷新</button>`;
  else if (binary)
    input = `<button id="control-${c.key}" class="switch" role="switch" aria-label="${escape(c.label)}" aria-checked="${c.value === 1}" data-control="${c.key}" data-value="${c.value === 1 ? 0 : 1}" ${disabled}><i></i></button>`;
  else if (options.length)
    input =
      options.length <= 5
        ? optionGroup(options, c, disabled)
        : `<select id="control-${c.key}" aria-label="${escape(c.label)}" data-control="${c.key}" ${disabled}><option value="" disabled ${c.value === null ? "selected" : ""}>选择…</option>${options.map((o) => `<option value="${escape(o.value)}" ${Number(o.value) === Number(c.value) && c.value !== null ? "selected" : ""}>${escape(o.label)}</option>`).join("")}</select>`;
  else if (c.editable)
    input = `<div class="slider-row"><button class="step-button" aria-label="减少${escape(c.label)}" data-step="${c.key}" data-delta="-${c.step}" ${disabled}>−</button><input id="control-${c.key}" aria-label="${escape(c.label)}" type="range" min="0" max="${c.max}" step="${c.step}" value="${escape(c.value)}" style="--progress:${c.max ? (c.value / c.max) * 100 : 0}%" data-control="${c.key}" ${disabled}><button class="step-button" aria-label="增加${escape(c.label)}" data-step="${c.key}" data-delta="${c.step}" ${disabled}>+</button></div>`;
  const note =
    c.reason ||
    descriptions[c.key] ||
    (c.command
      ? "发送护理请求后，请留意显示器提示。"
      : c.hidden
        ? "显示器扩展功能"
        : "");
  return `<div class="control ${c.editable ? "" : "disabled-control"} ${binary ? "binary-control" : ""}" data-setting="${c.key}"><div class="control-head"><div><div class="control-label">${escape(c.label)}</div>${note ? `<small>${escape(note)}</small>` : ""}${pending ? `<small class="control-feedback" role="status">${escape(pending)}${/等待|正在/.test(pending) ? ` · 当前 ${escape(original.value ?? "—")}` : ""}</small>` : ""}</div><div class="control-value" data-value-for="${c.key}">${escape(c.command ? "" : c.editable ? (selected?.label ?? c.value ?? "—") : c.supported ? "暂不可调" : "不支持")}${c.editable && !selected && !c.command && c.max === 100 ? "<span>%</span>" : ""}</div></div><div class="control-input">${input}</div></div>`;
}
function card(title, controls, subtitle = "") {
  return `<section class="settings-section"><div class="section-header"><h2>${title}</h2>${subtitle ? `<small>${subtitle}</small>` : ""}</div><div class="card settings-list">${controls.filter(Boolean).map(controlHtml).join("")}</div></section>`;
}
function filteredCards(items) {
  if (!items.length)
    return '<div class="empty"><div class="empty-symbol">⌘</div><b>这里暂时没有可调设置</b>试试其他分组，或显示不支持的功能查看详情。</div>';
  const groups = new Map();
  for (const c of items) {
    const group = controlGroup(c);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(c);
  }
  return (
    '<div class="settings-stack">' +
    [...groups].map(([name, items]) => card(escape(name), items)).join("") +
    "</div>"
  );
}
function toolbar() {
  return `<div class="toolbar filter-toolbar"><div class="filter-search"><input type="search" id="control-search" placeholder="筛选本页设置" aria-label="搜索功能" value="${escape(search)}"></div><label><input type="checkbox" id="show-unsupported" ${showUnsupported ? "checked" : ""}>显示不支持的功能</label></div>`;
}
function settingsPage(name) {
  const items = controlsFor(name).filter(
    (c) => search || controlTab(c) === currentTab(),
  );
  return toolbar() + filteredCards(items);
}
function displayMode() {
  return (
    state.data.GetDisPlay?.Tag?.DisPlay?.curResolutionDisplayFrequency?.Value ||
    "—"
  );
}

function hero() {
  const m = state.monitor,
    [resolution, hz] = displayMode().split("-"),
    source = control("OP_60_InputSource");
  const sourceName =
    source?.options.find((o) => o.value === source.value)?.label || "—";
  return `<section class="hero"><div class="monitor-art" aria-hidden="true"><div class="monitor-screen"><i></i></div><div class="monitor-stand"></div><div class="monitor-base"></div></div><div class="hero-info"><div class="hero-kicker"><span></span>${state.simulated ? "虚拟显示器" : "已连接"}</div><h2>${escape(m.sMonitorName || "显示器")}</h2><p>${escape(m.sManufacturer || "")} · ${escape(m.ScreenSize || "外接显示器")}</p><div class="hero-stats"><span>${escape(resolution?.replace("x", " × ") || "—")}</span><span>${escape(hz || "—")}</span><span>${escape(sourceName)}</span></div></div></section>`;
}
function overview() {
  return `${hero()}<div class="overview-grid">${card("明暗", [control("OP_10_Luminance"), control("OP_12_Contrast")])}${card("声音与输入", [control("OP_62_AudioSpeakerVolume"), control("OP_60_InputSource")])}</div><div class="section-header"><h2>按你的习惯调整</h2><small>${state.controls.filter((c) => c.editable).length} 项设置可用</small></div><div class="quick-grid">${[
    ["picture", "画面与色彩", "找到舒服的明暗与色温"],
    ["esports", "电竞中心", "响应速度与游戏辅助"],
    ["profiles", "场景配置", "保存喜欢的画面"],
  ]
    .map(
      ([key, title, note]) =>
        `<button class="quick-link" data-page="${key}"><span class="quick-icon">${icon(key)}</span><div>${title}<small>${note}</small></div><span class="chevron">›</span></button>`,
    )
    .join("")}</div>`;
}
function esports() {
  if (currentTab() === "sync" && !search) return gameSyncPanel();
  return `<div class="context-strip"><span class="context-icon">${icon("esports")}</span><div><b>为下一场对局，准备好画面</b><small>当前刷新率 ${escape(displayMode().split("-")[1] || "—")} · 仅显示设备支持的选项</small></div></div>${settingsPage("esports")}`;
}
function display() {
  const d = state.data.GetDisPlay?.Tag?.DisPlay || {},
    modes = d.curResolutionDisplayList?.Value || [],
    current = displayMode();
  if (currentTab() === "connection")
    return toolbar() + filteredCards(controlsFor("display"));
  const unique = [...new Set(modes.map((m) => m.split("-")[0]))],
    currentRes = current.split("-")[0];
  return `<div class="mode-summary">${icon("display")}<div><b>${escape(currentRes.replace("x", " × "))}</b><span>${escape(current.split("-")[1] || "—")} · ${escape(d.curOrientation?.Value || "0°")}</span></div><span class="pill">当前模式</span></div><div class="section-header"><h2>分辨率与刷新率</h2><small>更改后有 20 秒确认时间</small></div><div class="card"><div class="list-row"><label for="resolution-select">分辨率</label><select id="resolution-select">${unique.map((r) => `<option ${r === currentRes ? "selected" : ""}>${escape(r)}</option>`).join("")}</select></div><div class="subheading">刷新率</div><div class="mode-grid" id="mode-grid">${modeButtons(
    modes.filter((m) => m.startsWith(currentRes + "-")),
    current,
  )}</div><p class="help-text">如果新模式不适合，等待倒计时结束即可自动恢复。</p></div><div class="section-header"><h2>方向与动态范围</h2></div><div class="card"><div class="system-row"><div><b>屏幕旋转</b><p class="help-text">适应横向或竖向的工作方式</p></div><div class="rotation-options">${[0, 90, 180, 270].map((n, i) => `<button class="option-button ${d.curOrientation?.Value === n + "°" ? "selected" : ""}" aria-pressed="${d.curOrientation?.Value === n + "°"}" data-orientation="${i}">${n}°</button>`).join("")}</div></div><div class="system-row"><div><b>Windows HDR</b><p class="help-text">系统 HDR 与显示器 HDR 画面模式分别设置。</p></div>${button(d.MonitorHDR?.Value?.Enabled ? "关闭系统 HDR" : "开启系统 HDR", "system-hdr", "secondary", d.MonitorHDR?.Value?.Supported ? "" : "disabled")}</div></div>`;
}
function modeButtons(modes, current) {
  return modes
    .sort((a, b) => parseInt(b.split("-")[1]) - parseInt(a.split("-")[1]))
    .map(
      (m) =>
        `<button class="option-button ${current === m ? "selected" : ""}" data-mode="${escape(m)}" ${state.busy ? "disabled" : ""}>${escape(m.split("-")[1])}<small>${escape(m.split("-")[0].replace("x", " × "))}</small></button>`,
    )
    .join("");
}
function gameSyncPanel() {
  return gameSyncView(state, { escape, button, control });
}
function servicePanel() {
  const eco = state.data.GetECOModeData?.Tag || {},
    hot = state.data.GetHotKey?.Tag || {};
  return `<div class="section-header"><h2>定时与快捷键</h2><small>Redline 本地设置</small></div><div class="grid"><div class="card"><h2>节能定时</h2><p class="help-text">由 Redline 在运行期间执行。等待 0 分钟表示禁用该动作；休眠后尝试在输入活动时唤醒，关机可能需要实体键。</p><label class="toggle"><input type="checkbox" data-service-switch="SetActivationTimer" ${eco.ActivationTimer?.Value ? "checked" : ""}>启用空闲计时</label><form id="timers-form"><div class="list-row"><label for="standby-minutes">待机等待（分钟）</label><input type="number" id="standby-minutes" min="0" max="100" value="${Number(eco.StandbyTimer?.Value || 0)}" style="width:90px"></div><div class="list-row"><label for="shutdown-minutes">关屏等待（分钟）</label><input type="number" id="shutdown-minutes" min="0" max="100" value="${Number(eco.ShutdownTimer?.Value || 0)}" style="width:90px"></div><button class="button">保存等待时间</button></form><h3 class="subheading">定时关屏</h3><label class="toggle"><input type="checkbox" data-service-switch="SetActivationShutdown" ${eco.ActivationShutdown?.Value ? "checked" : ""}>启用定时关屏</label><form id="schedule-form"><div class="list-row"><label for="shutdown-time">每天关屏时间</label><input type="time" id="shutdown-time" aria-label="定时关屏时间" value="${String(Math.floor(Number(eco.HourMinute?.Value || 0) / 100)).padStart(2, "0")}:${String(Number(eco.HourMinute?.Value || 0) % 100).padStart(2, "0")}" required></div><div class="option-buttons" style="margin-bottom:15px">${["日", "一", "二", "三", "四", "五", "六"].map((name, i) => `<label class="toggle"><input type="checkbox" name="schedule-day" value="${i}" ${(eco.DayOfWeeks?.Value || []).map(String).includes(String(i)) ? "checked" : ""}>周${name}</label>`).join("")}</div><button class="button">保存关屏计划</button></form></div><div class="card"><h2>显示器快捷键</h2><p class="help-text">自定义组合键在桌面版生效。建议使用 Ctrl+Alt+按键；与其他软件冲突时会在诊断记录中报告。</p><label class="toggle"><input type="checkbox" data-service-switch="HotKeyEnable" ${hot.HotKeyOn?.Value ? "checked" : ""}>启用自定义快捷键</label><form id="hotkeys-form">${Object.entries(
    hot,
  )
    .filter(([key, v]) => key !== "HotKeyOn" && v.Value?.HotKeyName)
    .map(
      ([key, v]) =>
        `<div class="list-row"><label for="hotkey-${key}">${escape(v.Value.HotKeyTxt || key)}</label><input type="text" id="hotkey-${key}" data-hotkey-name="${escape(v.Value.HotKeyName)}" value="${escape(v.Value.HotKeyValue)}" placeholder="Ctrl+Alt+Q" style="width:150px"></div>`,
    )
    .join(
      "",
    )}<button class="button">保存快捷键</button></form></div></div><div class="section-header"><h2>桌面分区</h2><small>Windows 原生窗口控制</small></div><div class="card"><p class="help-text">选择需要排列的窗口和布局，将它们放到当前显示器的工作区。</p><form id="layout-form"><div class="list-row"><label for="window-layout">布局</label><select id="window-layout"><option value="halves">左右两列</option><option value="thirds">三列</option><option value="grid">四宫格</option></select></div><div style="max-height:240px;overflow:auto">${(state.data.GetFancyZonesData?.Tag?.windows || []).map((w) => `<label class="list-row toggle"><input type="checkbox" name="layout-window" value="${escape(w.handle)}">${escape(w.title)}</label>`).join("")}</div><div class="inline-actions"><button class="button primary">排列选中窗口</button>${button("刷新窗口列表", "read-windows")}</div></form></div><div class="section-header"><h2>固件支持状态</h2></div><div class="notice">显示器固件升级使用独立的 USB 刷写协议。目前没有完成该协议的独立实现，因此本版本不提供刷写按钮。日常显示控制、电竞设置、灯效、护理参数、定时和快捷键均不需要 G-MENU 服务。</div>`;
}
function profiles() {
  const presentation = {
    ...state,
    busy: state.busy || edits.pending(state.selected),
  };
  if (currentTab() === "history")
    return pictureHistoryView(presentation, { escape, button });
  return profilesView(presentation, { escape, button });
}
function applicationPanel() {
  return `<div class="section-header"><h2>外观</h2><small>只改变 Redline 的界面</small></div><div class="card appearance-panel"><div class="theme-previews">${[
    ["light", "浅色"],
    ["dark", "深色"],
    ["system", "跟随系统"],
  ]
    .map(
      ([mode, label]) =>
        `<button class="theme-preview ${appearance === mode ? "selected" : ""}" data-appearance="${mode}" aria-pressed="${appearance === mode}"><i class="theme-mini theme-${mode}"><i></i><i></i><i></i></i><span>${label}</span></button>`,
    )
    .join(
      "",
    )}</div><p class="help-text">系统开启“减少动态效果”时，页面与选项动画会自动关闭。</p></div><div class="section-header"><h2>启动与窗口</h2></div><div class="card"><div class="list-row"><label for="close-behavior">关闭主窗口时<small class="setting-detail">点击关闭按钮或按 Alt+F4 时生效</small></label><select id="close-behavior" data-app-setting="closeToTray" aria-describedby="close-behavior-help" ${state.desktop ? "" : "disabled"}><option value="tray" ${state.appSettings.closeToTray ? "selected" : ""}>隐藏到托盘</option><option value="exit" ${!state.appSettings.closeToTray ? "selected" : ""}>直接退出</option></select></div><p id="close-behavior-help" class="help-text">${state.appSettings.closeToTray ? "关闭后在后台继续运行，点击托盘图标打开快控，双击返回主窗口。" : "关闭后结束程序，游戏联动与自动化也会停止。"} 托盘菜单与快捷面板中的“完全退出”始终结束程序。</p><label class="list-row toggle"><span>窗口置顶</span><input type="checkbox" data-app-setting="alwaysOnTop" ${state.appSettings.alwaysOnTop ? "checked" : ""} ${state.desktop && !state.simulated ? "" : "disabled"}></label><label class="list-row toggle"><span>登录 Windows 后启动</span><input type="checkbox" data-app-setting="runAtStartup" ${state.appSettings.runAtStartup ? "checked" : ""} ${state.desktop && !state.simulated ? "" : "disabled"}></label><p class="help-text">${state.simulated ? "关闭行为会保存在模拟版中，不修改系统设置。" : state.desktop ? "更改后立即生效，并在下次启动时保留。" : "请使用桌面版设置这些选项。"}</p></div><div class="section-header"><h2>关于 Redline</h2></div><div class="card about-card"><div class="about-mark">R</div><div><h2>Redline Monitor</h2><p class="help-text">版本 0.5.1 · 本地显示器控制<br>无需 G-MENU 服务，配置和使用记录保存在本机。</p></div><a class="button" href="/api/export" download>导出诊断</a></div>`;
}
function stats() {
  const dates = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - 6 + i);
      return d;
    }),
    dateKey = (d) => d.toLocaleDateString("en-CA"),
    today = state.usage[dateKey(new Date())] || {},
    max = Math.max(
      1800,
      ...Object.values(state.usage).map((v) => v.litSeconds || 0),
    ),
    minutes = (n) => Math.floor((n || 0) / 60);
  return `<div class="grid three">${[
    ["今日亮屏", today.litSeconds, "软件运行期间，显示器电源为开启"],
    ["今日活跃", today.activeSeconds, "亮屏且两分钟内有键盘或鼠标活动"],
    ["连接时间", today.connectedSeconds, "软件与显示器保持连接的时间"],
  ]
    .map(
      ([label, value, note]) =>
        `<div class="card"><h2>${label}</h2><div class="metric">${minutes(value)}<small>分钟</small></div><div class="metric-note">${note}</div></div>`,
    )
    .join(
      "",
    )}</div><div class="section-header"><h2>最近 7 天</h2><small>每 30 秒采样一次</small></div><div class="card"><div class="chart">${dates
    .map((d) => {
      const u = state.usage[dateKey(d)] || {};
      return `<div class="chart-column"><div class="bar-bg" title="亮屏 ${minutes(u.litSeconds)} 分钟 / 活跃 ${minutes(u.activeSeconds)} 分钟"><div class="bar-lit" style="height:${((u.litSeconds || 0) / max) * 100}%"></div><div class="bar-active" style="height:${((u.activeSeconds || 0) / max) * 100}%"></div></div><span>${dateKey(d) === dateKey(new Date()) ? "今天" : d.toLocaleDateString("zh-CN", { weekday: "short" })}</span></div>`;
    })
    .join(
      "",
    )}</div><div class="legend"><span><i></i>亮屏</span><span><i class="active"></i>活跃</span></div></div><p class="help-text">仅在 Redline Monitor 运行并连接显示器时记录。亮屏状态读取显示器电源参数；活跃状态由 Windows 最近输入时间判断。首次运行没有历史数据。</p>`;
}
function advanced() {
  const support = JSON.parse(state.data.Support?.Tag || "[]");
  const methods = state.catalog.entries.filter(
    (e) => !apiSearch || e.name.toLowerCase().includes(apiSearch.toLowerCase()),
  );
  return `<div class="notice">${state.simulated ? "模拟后端 · 全部读写仅作用于内存中的模拟屏幕。" : "独立直连后端 ·"} 无需 G-MENU 安装目录、驱动 DLL 或本地服务。当前通道：${escape(state.backend?.transport || "正在检测")}。标准控制使用 Windows DDC/CI；本机的扩展控制使用系统显卡驱动的 I²C 接口。</div><div class="grid">${card("底层与传统控制", controlsFor("advanced"))}<div class="card"><h2>设备信息</h2><table class="info-table">${Object.entries(
    state.monitor,
  )
    .map(
      ([k, v]) =>
        `<tr><td>${escape(k)}</td><td style="word-break:break-all">${escape(v)}</td></tr>`,
    )
    .join(
      "",
    )}</table><div class="inline-actions"><a class="button" href="/api/export" download>导出诊断</a>${button("恢复显示器出厂设置", "factory-reset", "secondary danger")}</div>${(state.monitorActions || []).map((a) => button(escape(a.label), "monitor-action", "secondary", `data-key="${a.key}"`)).join("")}</div></div><div class="section-header"><h2>硬件诊断与能力</h2></div><div class="grid"><div class="card"><h2>底层只读信息</h2><table class="info-table">${(state.diagnostics || []).map((d) => `<tr><td>0x${d.code.toString(16).toUpperCase()} · ${escape(d.label)}</td><td>${d.Value === null || d.Value === undefined ? "无响应" : escape(d.Value)}${d.backend ? " · " + escape(d.backend) : ""}</td></tr>`).join("")}</table><details><summary>查看全部 ${support.length} 项能力</summary><pre class="code">${escape(JSON.stringify(support, null, 2))}</pre></details><details><summary>连接状态与能力字符串</summary><pre class="code">${escape(JSON.stringify(state.backend, null, 2))}
${escape(state.capabilities)}</pre></details></div><div class="card"><h2>最近操作</h2><div style="max-height:420px;overflow:auto">${
    state.logs
      .slice(0, 30)
      .map(
        (l) =>
          `<div class="list-row" style="display:block"><div class="log-time">${escape(new Date(l.time).toLocaleTimeString())}</div><p>${escape(l.message)}</p><pre class="code">${escape(JSON.stringify(l.details ?? "", null, 2))}</pre></div>`,
      )
      .join("") || "尚无操作记录"
  }</div></div></div><div class="section-header"><h2>本地功能接口</h2><small>独立实现</small></div><div class="card"><div class="toolbar"><input type="search" id="api-search" value="${escape(apiSearch)}" aria-label="搜索本地接口" placeholder="搜索本地接口…"><span>${methods.length} 个接口</span></div><div id="catalog-list" style="max-height:300px;overflow:auto">${methods.map((e) => `<div class="catalog-row"><div><b>${escape(e.name)}</b><small>${escape(e.parameters.join(", ") || "无参数")}</small></div>${button(e.kind === "read" ? "读取" : "设置", "invoke", "secondary", `data-method="${e.name}"`)}</div>`).join("")}</div></div>`;
}
function render(force = false) {
  if (!state) return;

  const oldNav = $("#navigation .nav-highlight")?.getBoundingClientRect();
  const navigation = navigationGroups
    .map(
      ([label, keys]) =>
        `<div class="nav-group"><div class="nav-group-title">${label}</div>${keys.map((key) => `<button class="nav-item ${page === key ? "active" : ""}" aria-current="${page === key ? "page" : "false"}" data-page="${key}">${page === key ? '<i class="nav-highlight" aria-hidden="true"></i>' : ""}<span class="nav-icon nav-${key}">${icon(key)}</span><span>${pages[key][0]}</span></button>`).join("")}</div>`,
    )
    .join("");
  if (navigation !== navMarkup) {
    $("#navigation").innerHTML = navigation;
    navMarkup = navigation;
    animateSelection($("#navigation .nav-highlight"), oldNav);
  }
  const tabList = pageTabs[page] || [];
  const tabMarkup = tabList
    .map(
      ([id, label]) =>
        `<button role="tab" aria-selected="${currentTab() === id}" tabindex="${currentTab() === id ? 0 : -1}" class="page-tab ${currentTab() === id ? "active" : ""}" data-tab="${id}">${currentTab() === id ? '<i class="tab-highlight" aria-hidden="true"></i>' : ""}<span>${label}</span></button>`,
    )
    .join("");
  const tabRoot = $("#page-tabs");
  tabRoot.hidden = !tabList.length;
  tabRoot.setAttribute("role", "tablist");
  tabRoot.setAttribute("aria-label", pages[page][0] + "分组");
  if (tabRoot.innerHTML !== tabMarkup) {
    const previous = tabRoot
      .querySelector(".tab-highlight")
      ?.getBoundingClientRect();
    tabRoot.innerHTML = tabMarkup;
    animateSelection(tabRoot.querySelector(".tab-highlight"), previous);
  }
  $("#page-emblem").innerHTML = icon(page);
  document.body.dataset.page = page;
  document.body.dataset.tab = currentTab();
  $("#sidebar-mode").textContent = displayMode()
    .replace("x", " × ")
    .replace("-", " · ");
  $("#simulation-banner").hidden = !state.simulated;
  const p = pages[page];
  $("#breadcrumb").textContent = p[0];
  $("#page-title").textContent = p[1];
  $("#page-eyebrow").textContent = p[2];
  $("#page-description").textContent = p[3];
  $("#driver-dot").classList.toggle("live", state.driverConnected);
  $("#driver-text").textContent = state.driverConnected
    ? state.simulated
      ? "模拟后端已连接"
      : "硬件直连后端已连接"
    : "硬件直连后端未连接";
  $("#connection").textContent = state.busy
    ? "正在通信"
    : state.connected
      ? state.simulated
        ? "模拟模式"
        : "显示器已直连"
      : "显示器未连接";
  $("#connection").classList.toggle("live", state.connected);
  $("#connection").classList.toggle("busy", state.busy);
  $("#error-banner").hidden = !state.error;
  $("#error-banner").textContent = state.error || "";
  $("#device-select").innerHTML = state.devices.length
    ? state.devices
        .map(
          (d) =>
            `<option value="${escape(d.MonitorName)}" ${d.MonitorName === state.selected ? "selected" : ""}>${escape(d.DisplayName || d.MonitorName.replace(/^\d+-/, ""))}</option>`,
        )
        .join("")
    : "<option>等待显示器连接…</option>";
  $("#device-select").disabled = state.busy || edits.pending(state.selected);
  $("#refresh").disabled = state.busy || edits.pending(state.selected);
  $("#footer-device").textContent =
    `${state.monitor.sMonitorName || "REDLINE"} / ${displayMode()}`;
  if (state.busy && !state.selected) {
    $("#page-content").innerHTML =
      '<div class="loading"><div class="spinner"></div>正在读取显示器能力与当前参数…</div>';
    return;
  }
  const focused = document.activeElement?.id,
    caret = document.activeElement?.selectionStart;
  const drafts = [
    ...document.querySelectorAll(
      "#page-content input[type=text],#page-content input[type=number],#page-content input[type=time],#page-content input[type=color]",
    ),
  ]
    .filter((e) => e.id)
    .map((e) => [e.id, e.value]);

  let markup =
    page === "overview"
      ? overview()
      : page === "esports"
        ? esports()
        : page === "display"
          ? display()
          : page === "profiles"
            ? profiles()
            : page === "lighting"
              ? currentTab() === "channels"
                ? toolbar() +
                  filteredCards(
                    controlsFor("lighting").filter(
                      (c) => search || controlTab(c) === "channels",
                    ),
                  )
                : lightingView(state, {
                    escape,
                    toolbar,
                    filteredCards,
                    controlsFor: (name) =>
                      controlsFor(name).filter(
                        (c) => search || controlTab(c) === "effects",
                      ),
                    control,
                  })
              : page === "care"
                ? careView(state, { toolbar, filteredCards, controlsFor })
                : page === "stats"
                  ? stats()
                  : page === "advanced"
                    ? currentTab() === "automation"
                      ? servicePanel()
                      : currentTab() === "diagnostics"
                        ? toolbar() + advanced()
                        : applicationPanel()
                    : settingsPage(page);
  const oldSegments = new Map(
    [...document.querySelectorAll("[data-segment]")].map((el) => [
      el.dataset.segment,
      {
        value: el.style.getPropertyValue("--selection-index"),
        rect: el.querySelector(".selection-indicator")?.getBoundingClientRect(),
      },
    ]),
  );
  const oldSwitches = new Map(
    [...document.querySelectorAll(".switch")].map((el) => [
      el.id,
      {
        value: el.getAttribute("aria-checked"),
        rect: el.querySelector("i")?.getBoundingClientRect(),
      },
    ]),
  );
  if (markup !== lastMarkup || page !== renderedPage || force) {
    const opened =
      renderedPage === page
        ? [...$("#page-content").querySelectorAll("details")].map((el, i) =>
            el.open ? i : -1,
          )
        : [];
    $("#page-content").innerHTML = markup;
    lastMarkup = markup;
    renderedPage = page;
    for (const [i, el] of [
      ...$("#page-content").querySelectorAll("details"),
    ].entries())
      if (opened.includes(i)) el.open = true;
  }

  for (const el of document.querySelectorAll("[data-segment]")) {
    const old = oldSegments.get(el.dataset.segment);
    if (old && old.value !== el.style.getPropertyValue("--selection-index"))
      animateSelection(el.querySelector(".selection-indicator"), old.rect);
  }
  for (const el of document.querySelectorAll(".switch")) {
    const old = oldSwitches.get(el.id);
    if (old && old.value !== el.getAttribute("aria-checked"))
      animateSelection(el.querySelector("i"), old.rect);
  }
  for (const [id, value] of drafts) {
    const element = document.getElementById(id);
    if (element) {
      element.value = value;
      if (element.dataset.palette) {
        const form = element.closest("form");
        form
          .querySelector(".palette-preview")
          .style.setProperty("--swatch", value);
        form.querySelector("[data-color-hex]").textContent =
          value.toUpperCase();
      }
    }
  }
  if (focused) {
    const target = document.getElementById(focused);
    target?.focus();
    if (
      caret !== null &&
      ["text", "search", "url", "tel", "password"].includes(target?.type)
    )
      target?.setSelectionRange?.(caret, caret);
  }
  $("#mode-confirm").hidden = !state.pendingMode;
  if (state.pendingMode) lastMode = state.pendingMode;
  else lastMode = null;
}
function gamePayload(name, target, enabled) {
  return {
    process: name,
    enabled,
    ...(target.startsWith("p:")
      ? { profileId: target.slice(2) }
      : { mode: target.slice(2) }),
  };
}
let searchItems = [],
  searchIndex = 0;
function updateSearch() {
  const query = $("#global-search").value.trim().toLowerCase();
  const base = [
    ...Object.entries(pages).map(([key, p]) => ({
      page: key,
      label: p[0],
      note: p[3],
      supported: true,
    })),
    ...Object.entries(pageTabs).flatMap(([key, tabs]) =>
      tabs.map(([tab, label]) => ({
        page: key,
        tab,
        label,
        note: pages[key][0],
        supported: true,
      })),
    ),
    ...[
      ["display", "mode", "分辨率与刷新率", "resolution-select"],
      ["display", "mode", "屏幕旋转 / Windows HDR", "mode-grid"],
      ["advanced", "automation", "定时关屏", "schedule-form"],
      ["advanced", "automation", "空闲待机计时", "timers-form"],
      ["advanced", "automation", "显示器快捷键", "hotkeys-form"],
      ["advanced", "automation", "桌面窗口排列", "layout-form"],
    ].map(([page, tab, label, anchor]) => ({
      page,
      tab,
      label,
      anchor,
      note: pages[page][0],
      supported: true,
    })),
    ...(state?.controls || []).map((c) => ({
      page: c.page,
      tab: controlTab(c),
      key: c.key,
      label: c.label,
      note: pages[c.page][0] + (c.supported ? "" : " · 当前显示器不支持"),
      supported: c.supported,
    })),
  ];
  searchItems = base
    .filter(
      (item) =>
        !query ||
        `${item.label} ${item.note} ${item.key || ""}`
          .toLowerCase()
          .includes(query),
    )
    .sort((a, b) => Number(b.supported) - Number(a.supported))
    .slice(0, 35);
  searchIndex = 0;
  paintSearch();
}
function paintSearch() {
  $("#search-results").innerHTML =
    searchItems
      .map(
        (item, i) =>
          `<button id="search-result-${i}" class="search-result ${searchIndex === i ? "active" : ""}" role="option" aria-selected="${searchIndex === i}" tabindex="-1" data-search-index="${i}"><span class="search-result-icon">${icon(item.page)}</span><span><b>${escape(item.label)}</b><small>${escape(item.note)}</small></span><span class="search-return">↵</span></button>`,
      )
      .join("") ||
    '<div class="empty"><b>没有找到这项设置</b>换个名称试试，例如“亮度”或“HDR”。</div>';
  if (searchItems.length)
    $("#global-search").setAttribute(
      "aria-activedescendant",
      `search-result-${searchIndex}`,
    );
  else $("#global-search").removeAttribute("aria-activedescendant");
}
function openSearch() {
  if ($("#dialog").open) return;
  $("#global-search").value = "";
  updateSearch();
  $("#search-dialog").showModal();
  $("#global-search").focus();
}
function chooseSearch(index) {
  const item = searchItems[index];
  if (!item) return;
  $("#search-dialog").close();
  navigate(item.page, { tab: item.tab, key: item.key, anchor: item.anchor });
}
$("#search-open").addEventListener("click", openSearch);
$("#search-close").addEventListener("click", () => $("#search-dialog").close());
$("#global-search").addEventListener("input", updateSearch);
$("#search-results").addEventListener("click", (event) => {
  const result = event.target.closest("[data-search-index]");
  if (result) chooseSearch(Number(result.dataset.searchIndex));
});
$("#global-search").addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    $("#search-dialog").close();
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    chooseSearch(searchIndex);
  }
  if (["ArrowDown", "ArrowUp"].includes(event.key) && searchItems.length) {
    event.preventDefault();
    searchIndex =
      (searchIndex +
        (event.key === "ArrowDown" ? 1 : -1) +
        searchItems.length) %
      searchItems.length;
    paintSearch();
    document
      .getElementById(`search-result-${searchIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }
});
document.addEventListener("keydown", async (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openSearch();
  }
  if (
    event.key === "Escape" &&
    document.body.classList.contains("sidebar-open")
  ) {
    document.body.classList.remove("sidebar-open");
    updateSidebar();
    $("#sidebar-toggle").focus();
  }
  if (
    event.target.matches("[role=tab]") &&
    ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
  ) {
    event.preventDefault();
    const tabs = pageTabs[page],
      index = tabs.findIndex(([id]) => id === currentTab());
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
            tabs.length;
    await setTab(tabs[next][0]);
    $("#page-tabs .active")?.focus();
  }
});
const narrowScreen = matchMedia("(max-width: 760px)");
function updateSidebar() {
  const visible = narrowScreen.matches
    ? document.body.classList.contains("sidebar-open")
    : !document.body.classList.contains("sidebar-collapsed");
  $(".sidebar").inert = !visible;
  const windowControls = $("#window-controls");
  const host = visible ? $(".sidebar-titlebar") : $(".toolbar-leading");
  if (windowControls.parentElement !== host) host.prepend(windowControls);
  $("#sidebar-toggle").setAttribute("aria-expanded", String(visible));
  $("#sidebar-scrim").hidden = !(narrowScreen.matches && visible);
}
$("#sidebar-toggle").addEventListener("click", () => {
  document.body.classList.toggle(
    narrowScreen.matches ? "sidebar-open" : "sidebar-collapsed",
  );
  updateSidebar();
});
$("#sidebar-scrim").addEventListener("click", () => {
  document.body.classList.remove("sidebar-open");
  updateSidebar();
});
narrowScreen.addEventListener("change", updateSidebar);
updateSidebar();
try {
  appearance = applyAppearance(
    localStorage.getItem("redline-appearance") || "dark",
  );
} catch {
  appearance = applyAppearance("dark");
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (appearance === "system") applyAppearance(appearance);
});
if (window.redlineWindow) {
  $("#window-controls").hidden = false;
  $("#quick-open").hidden = false;
  window.redlineWindow.onAppearance((value) => {
    appearance = applyAppearance(value);
  });
  window.redlineWindow.onNavigate(() =>
    navigate("profiles", { tab: "history" }),
  );
  document.body.classList.add("desktop-window");
  window.redlineWindow
    .getAppearance()
    .then((value) => {
      appearance = applyAppearance(value || appearance);
    })
    .catch(() => {});
}
async function setControl(key, value) {
  const c = control(key);
  if (
    !c ||
    (state.busy && state.busyKind !== "controls") ||
    (!c.command && Number(value) === c.value && !edits.pending(state.selected))
  )
    return;
  if (
    !c.command &&
    !c.confirm &&
    !/PowerMode|InputSource|OSDLanguage|OP_CA_OSD/.test(key)
  ) {
    return edits.submit(state.selected, key, value);
  }
  if (c.confirm || key === "OP_D6_PowerMode") {
    if (
      !(await confirm(
        c.label,
        key === "OP_D6_PowerMode"
          ? "电源切换可能使画面熄灭，可能需要使用显示器实体键唤醒。"
          : "像素刷新可能暂时关闭画面。请确认显示器护理要求后继续。",
      ))
    )
      return;
  }
  try {
    const result = await api("control", { key, value });
    notify(
      result.confirmed
        ? `${c.label}已更新并回读确认`
        : result.reason || "命令已发送，尚未确认状态",
    );
  } catch (e) {
    notify(e.message);
    render();
  }
}
async function invoke(method) {
  const entry = state.catalog.entries.find((e) => e.name === method);
  if (!entry) return;
  let args = [];
  if (entry.parameters.length || entry.kind === "write") {
    const fields = entry.parameters
      .map(
        (t, i) =>
          `<label class="help-text" for="arg-${i}">参数 ${i + 1} · ${escape(t)}</label><input type="text" id="arg-${i}" class="api-arg" placeholder="字符串参数；结构数据填 JSON" style="margin:7px 0 13px">`,
      )
      .join("");
    if (
      !(await confirm(
        method,
        entry.kind === "write"
          ? "此操作由 Redline 本地执行，请核对参数及当前显示器。"
          : "填写本地接口要求的参数。",
        fields,
        "调用接口",
      ))
    )
      return;
    args = [...document.querySelectorAll(".api-arg")].map((i) => i.value);
  }
  try {
    const result = await api("invoke", { method, args });
    const value = result.value || result;
    await confirm(
      method + " · 返回",
      result.confirmed
        ? "本地操作已完成，结果如下。"
        : "操作已提交，请查看返回状态。",
      `<pre class="code">${escape(JSON.stringify(value, null, 2))}</pre>`,
      "关闭",
    );
  } catch (e) {
    notify(e.message);
  }
}
document.addEventListener("click", async (event) => {
  const target = event.target.closest("button,[data-page]");
  if (!target) return;

  if (target.dataset.appearance) {
    appearance = applyAppearance(target.dataset.appearance);
    window.redlineWindow?.setAppearance(appearance);
    return;
  }
  if (target.dataset.tab) {
    setTab(target.dataset.tab);
    return;
  }
  if (target.dataset.window) {
    window.redlineWindow?.action(target.dataset.window);
    return;
  }
  if (target.dataset.page) {
    navigate(target.dataset.page);
    return;
  }
  if (target.dataset.control && target.dataset.value !== undefined)
    return setControl(target.dataset.control, target.dataset.value);
  if (target.dataset.step) {
    const c = control(target.dataset.step);
    return setControl(
      c.key,
      Math.max(
        0,
        Math.min(c.max, edits.value(state, c) + Number(target.dataset.delta)),
      ),
    );
  }
  try {
    if (target.dataset.mode) {
      if (
        await confirm(
          "切换显示模式",
          `将切换到 ${target.dataset.mode}。20 秒内未确认会恢复当前模式。`,
        )
      )
        await api("mode", { value: target.dataset.mode });
      return;
    }
    if (target.dataset.orientation !== undefined) {
      if (
        await confirm("旋转屏幕", "切换后 20 秒内确认保留，超时会恢复原方向。")
      )
        await api("orientation", {
          value: Number(target.dataset.orientation) * 90,
        });
      return;
    }
    const action = target.dataset.action;
    if (action === "restore-picture") {
      const payload = {
        kind: target.dataset.kind,
        id: target.dataset.id,
        monitor: state.selected,
      };
      const changes = await api("picture/preview", payload);
      const value = (v) =>
        typeof v === "boolean" ? (v ? "开启" : "关闭") : (v ?? "—");
      if (
        !(await confirm(
          payload.kind === "undo" ? "撤销最近调整" : "恢复已保存的画面",
          changes.length
            ? `将调整 ${changes.length} 项设置，完成后逐项回读确认。`
            : "当前画面与目标一致。",
          `<div class="history-changes preview-changes">${changes.map((c) => `<div><span>${escape(c.label)}</span><b>${escape(value(c.previous))} → ${escape(value(c.next))}</b></div>`).join("")}</div>`,
          payload.kind === "undo" ? "确认撤销" : "恢复画面",
        ))
      )
        return;
      await api("picture/restore", payload);
      notify(
        payload.kind === "undo" ? "已撤销并回读确认" : "画面已恢复并回读确认",
      );
    }
    if (
      action === "delete-picture" &&
      (await confirm(
        "删除画面快照",
        "仅删除保存记录，当前画面保持不变。",
        "",
        "删除",
      ))
    ) {
      await api("picture/delete", { id: target.dataset.id });
      notify("快照已删除");
    }
    if (action === "import-profiles") $("#profile-import-file").click();
    if (action === "rename-profile") {
      const p = state.profiles.find((p) => p.id === target.dataset.id);
      if (
        await confirm(
          "重命名场景",
          "给这份配置换个名字。",
          `<input type="text" id="rename-profile-name" value="${escape(p.name)}" maxlength="50" aria-label="新的场景名称">`,
        )
      )
        await api("profile/rename", {
          id: p.id,
          name: $("#rename-profile-name").value,
        });
    }
    if (action === "remove-binding")
      await api("game-binding", {
        process: target.dataset.process,
        remove: true,
      });
    if (action === "apply-profile") {
      const preview = await api("profile/preview", { id: target.dataset.id });
      if (!preview.some((p) => p.changed)) {
        notify("当前参数已与场景一致");
        return;
      }
      const rows = preview.filter((p) => p.changed);
      const fields = `<div class="diff-list"><table class="info-table"><thead><tr><th>参数</th><th>现在</th><th>场景</th></tr></thead><tbody>${rows.map((p) => `<tr><td>${escape(p.label)}</td><td>${escape(p.previous)}</td><td>${escape(p.available ? p.next : p.reason)}</td></tr>`).join("")}</tbody></table></div>`;
      if (rows.some((p) => !p.available)) {
        await confirm(
          "场景暂不可用",
          "部分参数在当前模式下不可用。",
          fields,
          "关闭",
        );
        return;
      }
      if (
        !(await confirm(
          "预览并应用场景",
          `将修改 ${rows.length} 项参数。失败时按保存的基线回退。`,
          fields,
          "应用场景",
        ))
      )
        return;
      const result = await api("profile/apply", { id: target.dataset.id });
      notify(
        result.confirmed
          ? "场景已应用并回读确认"
          : result.rolledBack
            ? "应用失败，已恢复原参数"
            : "场景未完整应用，请查看诊断记录",
      );
    }
    if (
      action === "delete-profile" &&
      (await confirm("删除场景", "将删除此电脑中保存的这份场景配置。"))
    )
      await api("profile/delete", { id: target.dataset.id });
    if (
      action === "monitor-action" &&
      (await confirm(
        "执行显示器命令",
        "将执行 " + target.textContent + "。该操作会改变显示器设置。",
      ))
    )
      await api("monitor-action", {
        key: target.dataset.key,
        confirm: "APPLY",
      });
    if (action === "read-windows") {
      await api("invoke", { method: "GetFancyZonesData", args: [] });
      notify("窗口列表已更新");
    }
    if (action === "invoke") await invoke(target.dataset.method);
    if (action === "read-gamesync") await invoke("GetGameSync");
    if (action === "gamesync-api") {
      page = "advanced";
      apiSearch = "GameMode";
      render();
    }
    if (action === "system-hdr") {
      const enabled =
        state.data.GetDisPlay?.Tag?.DisPlay?.MonitorHDR?.Value?.Enabled;
      if (
        await confirm(
          "Windows HDR",
          `将${enabled ? "关闭" : "开启"}系统 HDR，屏幕可能暂时闪烁。`,
        )
      ) {
        await api("invoke", {
          method: "SetMonitorHDR",
          args: [enabled ? "0" : "1"],
        });
        await api("refresh");
      }
    }
    if (action === "factory-reset") {
      if (
        (await confirm(
          "恢复显示器出厂设置",
          "将重置显示器自身的画面设置。此操作无法自动撤销。请输入 RESET 继续。",
          '<input type="text" id="reset-confirm" aria-label="输入 RESET">',
          "恢复出厂设置",
        )) &&
        $("#reset-confirm").value === "RESET"
      ) {
        await api("factory-reset", { confirm: "RESET" });
        notify("出厂重置命令已发送，当前参数已重新读取");
      }
    }
  } catch (e) {
    notify(e.message);
  }
});
document.addEventListener("change", async (event) => {
  const e = event.target;
  if (e.dataset.control) setControl(e.dataset.control, e.value);
  if (e.id === "show-unsupported") {
    showUnsupported = e.checked;
    render();
  }
  if (e.id === "resolution-select") {
    const modes =
      state.data.GetDisPlay?.Tag?.DisPlay?.curResolutionDisplayList?.Value ||
      [];
    $("#mode-grid").innerHTML = modeButtons(
      modes.filter((m) => m.startsWith(e.value + "-")),
      displayMode(),
    );
  }
  try {
    if (e.dataset.gameTarget) {
      const row = state.data.GameSync.Tag.GameSyncList.Value.find(
        (p) => p.ProccessName === e.dataset.gameTarget,
      );
      await api(
        "game-binding",
        gamePayload(e.dataset.gameTarget, e.value, !!row.bOpen),
      );
      notify("游戏目标已保存");
    }
    if (e.id === "profile-import-file" && e.files.length) {
      const file = e.files[0];
      if (file.size > 262144) throw Error("场景文件不能超过 256 KB");
      const document = JSON.parse(await file.text());
      if (
        await confirm(
          "导入场景",
          `场景将绑定到当前显示器 ${state.monitor.sMonitorName}，导入后不会自动应用。`,
        )
      ) {
        const result = await api("profile/import", { document });
        notify("已导入 " + result.imported + " 个场景");
      }
      e.value = "";
    }
    if (e.dataset.appSetting) {
      await api("app-setting", {
        key: e.dataset.appSetting,
        value: e.type === "checkbox" ? e.checked : e.value === "tray",
      });
      notify(
        e.dataset.appSetting === "closeToTray"
          ? "关闭窗口的行为已保存，下次启动仍会生效"
          : "桌面设置已保存",
      );
    }
    if (e.dataset.serviceSwitch) {
      await api("service", {
        method: e.dataset.serviceSwitch,
        args: [e.checked ? "1" : "0"],
      });
      notify("本地设置已保存");
    }
    if (e.dataset.gameToggle) {
      const row = state.data.GameSync.Tag.GameSyncList.Value.find(
        (p) => p.ProccessName === e.dataset.gameToggle,
      );
      const target = row.profileId
        ? "p:" + row.profileId
        : row.sApplicationUseMode !== ""
          ? "m:" + row.sApplicationUseMode
          : "";
      if (!target) throw Error("请先选择游戏模式或场景");
      await api(
        "game-binding",
        gamePayload(e.dataset.gameToggle, target, e.checked),
      );
      notify("进程联动设置已提交");
    }
    if (e.dataset.gameMode) {
      await api("service", {
        method: "GameModeSet",
        args: [e.dataset.gameMode, e.value],
      });
      notify("进程游戏模式已保存");
    }
  } catch (error) {
    notify(error.message);
    render(true);
  }
});
document.addEventListener("submit", async (event) => {
  if (event.target.id === "snapshot-form") {
    event.preventDefault();
    try {
      await api("picture/save", { name: $("#snapshot-name").value });
      $("#snapshot-name").value = "";
      notify("当前画面已保存");
    } catch (error) {
      notify(error.message);
    }
  }
  if (event.target.dataset.colorForm) {
    event.preventDefault();
    const prefix = event.target.dataset.colorForm,
      hex = event.target.querySelector("input[type=color]").value.slice(1);
    const values = Object.fromEntries(
      ["R", "G", "B"].map((channel, i) => {
        const c = control(prefix + channel);
        return [
          c.key,
          Math.round(
            ((parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255) * c.max) /
              c.step,
          ) * c.step,
        ];
      }),
    );
    try {
      const result = await api("controls/apply", { values });
      notify(
        result.confirmed ? "灯光配色已应用" : "配色应用失败，已恢复原参数",
      );
    } catch (e) {
      notify(e.message);
    }
    return;
  }
  const id = event.target.id;
  if (
    ![
      "timers-form",
      "schedule-form",
      "hotkeys-form",
      "layout-form",
      "game-binding-form",
    ].includes(id)
  )
    return;
  event.preventDefault();
  try {
    if (id === "game-binding-form") {
      await api(
        "game-binding",
        gamePayload(
          $("#game-process").value,
          $("#game-binding-target").value,
          true,
        ),
      );
      notify("游戏绑定已保存；总开关开启时生效");
    }
    if (id === "layout-form") {
      const handles = [
        ...document.querySelectorAll("input[name=layout-window]:checked"),
      ].map((e) => e.value);
      const layout = $("#window-layout").value;
      const capacity = layout === "grid" ? 4 : layout === "thirds" ? 3 : 2;
      if (!handles.length || handles.length > capacity)
        throw Error("请选择 1–" + capacity + " 个窗口");
      await api("invoke", {
        method: "ArrangeWindows",
        args: [layout, handles.join(",")],
      });
    }
    if (id === "timers-form") {
      await api("service", {
        method: "SetStandbyTimer",
        args: [$("#standby-minutes").value],
      });
      await api("service", {
        method: "SetShutdownTimer",
        args: [$("#shutdown-minutes").value],
      });
    }
    if (id === "schedule-form") {
      const [hour, minute] = $("#shutdown-time").value.split(":").map(Number),
        days = [
          ...document.querySelectorAll("input[name=schedule-day]:checked"),
        ].map((e) => e.value);
      await api("service", {
        method: "SetHourMinute",
        args: [String(hour * 100 + minute)],
      });
      await api("service", {
        method: "SetDayOfWeeks",
        args: [JSON.stringify(days)],
      });
    }
    if (id === "hotkeys-form") {
      const keys = [...document.querySelectorAll("[data-hotkey-name]")].map(
        (e) => [e.dataset.hotkeyName, e.value],
      );
      for (const [name, value] of keys)
        await api("service", { method: "SetHotKey", args: [name, value] });
    }
    notify("设置已提交并重新读取，请核对当前状态");
  } catch (error) {
    notify(error.message);
  }
});
document.addEventListener("pointerdown", (event) => {
  if (event.target.matches("input[type=range]")) draggingSlider = true;
});
document.addEventListener("pointerup", () => {
  if (draggingSlider) {
    draggingSlider = false;
    setTimeout(() => render(), 0);
  }
});
document.addEventListener("pointercancel", () => {
  draggingSlider = false;
  render();
});
document.addEventListener("input", (event) => {
  const e = event.target;
  if (e.type === "range" && e.dataset.control) {
    const c = control(e.dataset.control);
    e.style.setProperty(
      "--progress",
      (c.max ? (Number(e.value) / c.max) * 100 : 0) + "%",
    );
    document.querySelector(`[data-value-for="${c.key}"]`).textContent =
      e.value + (c.max === 100 ? "%" : "");
    edits.submit(state.selected, c.key, e.value, true);
  }
  if (e.dataset.palette) {
    const form = e.closest("form");
    form
      .querySelector(".palette-preview")
      .style.setProperty("--swatch", e.value);
    form.querySelector("[data-color-hex]").textContent = e.value.toUpperCase();
  }
  if (e.id === "control-search") {
    search = e.value;
    render();
  }
  if (e.id === "api-search") {
    apiSearch = e.value;
    render();
  }
});
document.addEventListener("submit", async (event) => {
  if (event.target.id === "profile-form") {
    event.preventDefault();
    try {
      const name = $("#profile-name").value;
      await api("profile/save", { name });
      notify("场景已保存");
    } catch (e) {
      notify(e.message);
    }
  }
  if (event.target.id === "config-form") {
    event.preventDefault();
    try {
      await api("config", { bin: $("#gmenu-bin").value });
      notify("路径已保存，重启后生效");
    } catch (e) {
      notify(e.message);
    }
  }
});
$("#device-select").addEventListener("change", async (event) => {
  try {
    await api("select", { name: event.target.value });
  } catch (e) {
    notify(e.message);
  }
});
$("#refresh").addEventListener("click", async () => {
  try {
    await api("refresh");
    notify("已重新读取显示器");
  } catch (e) {
    notify(e.message);
  }
});
$("#keep-mode").addEventListener("click", async () => {
  try {
    await api("mode/confirm");
    notify("已保留显示模式");
  } catch (e) {
    notify(e.message);
  }
});
$("#revert-mode").addEventListener("click", async () => {
  try {
    await api("mode/revert");
    notify("已回退显示模式");
  } catch (e) {
    notify(e.message);
  }
});
setInterval(() => {
  if (lastMode)
    $("#mode-countdown").textContent =
      `${Math.max(0, Math.ceil((lastMode.deadline - Date.now()) / 1000))} 秒后自动回退到 ${lastMode.previous}${lastMode.kind === "orientation" ? "°" : ""}`;
}, 250);
try {
  const res = await fetch("/api/state");
  state = await res.json();
  token = state.token;
  render();
  const events = new EventSource("/api/events");
  events.onmessage = (e) => {
    state = JSON.parse(e.data);
    if (draggingSlider) return;
    render();
  };
  events.onerror = () => {
    if (state) {
      state.error = "本地控制服务连接中断，请检查软件是否仍在运行";
      render();
    }
  };
} catch (e) {
  $("#page-content").innerHTML =
    `<div class="empty"><b>连接失败</b>${escape(e.message)}</div>`;
}
