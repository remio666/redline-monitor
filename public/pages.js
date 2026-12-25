import { escape } from "./dom.js";
import { groupOf, tabOf } from "./catalog.js";
import { row, ruler, segments, select, toggle, optionsOf } from "./controls.js";
import { picture, sceneStyle } from "./scene-art.js";

const day = (d) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
const when = (date) =>
  new Date(date).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const section = (title, body, extra = "") =>
  body
    ? `<section class="group" data-k="g-${title}">${title ? `<header><h2>${title}</h2>${extra}</header>` : ""}${body}</section>`
    : "";
export const empty = (title, text, action = "") =>
  `<div class="empty"><b>${title}</b><p>${text}</p>${action}</div>`;
const inputName = (state, value) =>
  state.controls
    .find((c) => c.key === "OP_60_InputSource")
    ?.options.find((o) => o.value === value)?.label;
export const modeText = (mode) => mode?.replace("x", " × ").replace("-", "，");

// ---- Preview ---------------------------------------------------------------
export function stage(ctx, { overlay = "", hint = "" } = {}) {
  return `<figure class="stage" data-k="stage" ${hint ? 'data-drag="OP_10_Luminance"' : ""}>${picture(sceneStyle(ctx.read))}${overlay}${hint ? `<figcaption>${hint}</figcaption>` : ""}</figure>`;
}
function assistOverlay({ read }) {
  const corner = { 1: "rt", 2: "rb", 3: "lb", 4: "lt" }[
    read("FrameCounter")?.value
  ];
  return `${read("DialPoint")?.value ? '<svg class="crosshair" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4v11M20 25v11M4 20h11M25 20h11"/></svg>' : ""}${corner ? `<b class="counter ${corner}">${escape(parseInt(ctxHz(read)) || 240)}</b>` : ""}`;
}
const ctxHz = (read) => read("mode")?.value?.split("-")[1];

// ---- Setting lists ---------------------------------------------------------
function settingGroups(ctx, controls) {
  const groups = new Map();
  for (const c of controls) {
    const name = groupOf(c);
    groups.set(name, (groups.get(name) || "") + row(c, ctx.state, ctx.edits));
  }
  return [...groups].map(([name, rows]) => section(name, rows)).join("");
}
const on = (ctx, page, tab) =>
  ctx.state.controls.filter(
    (c) => c.page === page && (!tab || tabOf(c.key, page) === tab),
  );

function home(ctx) {
  const { state, edits, find } = ctx;
  const input = find("OP_60_InputSource");
  return `${stage(ctx, { hint: "上下拖动画面调节亮度" })}
<section class="group essentials">${["OP_10_Luminance", "OP_12_Contrast", "OP_62_AudioSpeakerVolume"].map((k) => row(find(k), state, edits, k === "OP_62_AudioSpeakerVolume" ? { name: "音量" } : {})).join("")}${input ? row(input, state, edits) : ""}</section>
${section("场景", `<div class="scene-strip">${state.profiles.map((p) => sceneTile(ctx, p)).join("")}<button class="scene-tile add" data-action="save-scene"><span>＋</span><b>保存当前画面</b></button></div>`)}`;
}

function esports(ctx, tab) {
  if (tab === "sync") return gameSync(ctx);
  return (
    stage(ctx, { overlay: assistOverlay(ctx) }) +
    (settingGroups(ctx, on(ctx, "esports", tab)) || nothing())
  );
}
const nothing = () =>
  empty("这台显示器没有这类设置", "换一台显示器，或查看其他分组。");

function display(ctx) {
  const { state } = ctx,
    { mode } = state,
    [resolution, rate] = (mode.current || "-").split("-"),
    chosen = ctx.view.resolution || resolution,
    disabled = state.busy || state.pendingMode ? "disabled" : "",
    resolutions = [...new Set(mode.list.map((m) => m.split("-")[0]))],
    rates = mode.list
      .filter((m) => m.startsWith(chosen + "-"))
      .sort((a, b) => parseInt(b.split("-")[1]) - parseInt(a.split("-")[1]))
      .map((m) => ({ value: m, label: m.split("-")[1].replace("Hz", " Hz") }));
  const line = (name, body, note = "") =>
    `<div class="row side"><div class="row-name"><span>${name}</span>${note ? `<small>${note}</small>` : ""}</div>${body}</div>`;
  return (
    section(
      "显示模式",
      line(
        "分辨率",
        select(
          resolutions.map((r) => ({ value: r, label: r.replace("x", " × ") })),
          chosen,
          `data-resolution aria-label="分辨率" ${disabled}`,
        ),
      ) +
        line(
          "刷新率",
          rates.length <= 5
            ? segments(rates, mode.current, "data-mode", disabled, "刷新率")
            : select(
                rates.some((r) => r.value === mode.current)
                  ? rates
                  : [
                      { value: "", label: "选择刷新率", disabled: true },
                      ...rates,
                    ],
                rates.some((r) => r.value === mode.current) ? mode.current : "",
                `data-mode-select aria-label="刷新率" ${disabled}`,
              ),
          chosen !== resolution
            ? "选择刷新率后切换"
            : "切换后 20 秒内未确认会自动恢复",
        ) +
        line(
          "方向",
          segments(
            [
              [0, "横向"],
              [90, "90°"],
              [180, "180°"],
              [270, "270°"],
            ].map(([value, label]) => ({ value, label })),
            mode.orientation,
            "data-orientation",
            disabled,
            "方向",
          ),
        ) +
        line(
          "Windows HDR",
          mode.hdr.supported
            ? toggle(mode.hdr.enabled, `data-hdr ${disabled}`, "Windows HDR")
            : '<span class="muted">当前显示器不支持</span>',
          "切换时屏幕可能短暂闪烁",
        ),
    ) + settingGroups(ctx, on(ctx, "display"))
  );
}

function lighting(ctx) {
  const hex = (prefix) => {
    const parts = ["R", "G", "B"].map((n) => ctx.read(prefix + n));
    if (parts.some((c) => !c?.max)) return null;
    return (
      "#" +
      parts
        .map((c) =>
          Math.round((c.value * 255) / c.max)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  };
  const front = hex("Foreground"),
    back = hex("Background"),
    disabled = ctx.state.busy ? "disabled" : "";
  const swatch = (prefix, label, value) =>
    value
      ? `<label class="swatch" style="--color:${value}"><input type="color" value="${value}" data-color="${prefix}" ${disabled}><i></i><span>${label}<small>${value.toUpperCase()}</small></span></label>`
      : "";
  const channels = on(ctx, "lighting").filter((c) =>
    /^(Fore|Back)ground/.test(c.key),
  );
  return `<figure class="stage glow" data-k="glow" style="--front:${front || "#f0383f"};--back:${back || "#334"}">${picture(sceneStyle(ctx.read))}</figure>
${front || back ? section("配色", `<div class="swatches">${swatch("Foreground", "前景色", front)}${swatch("Background", "背景色", back)}</div>`) : ""}
${section(
  "效果",
  on(ctx, "lighting")
    .filter((c) => !channels.includes(c))
    .map((c) => row(c, ctx.state, ctx.edits))
    .join(""),
)}
${channels.length ? `<details class="fold" data-k="channels"><summary>逐通道微调</summary>${settingGroups(ctx, channels)}</details>` : ""}`;
}

// ---- Scenes ----------------------------------------------------------------
const sceneRead = (values, controls) => (key) => {
  if (key === "windowsHDR" || !(key in values)) return null;
  return { value: values[key], max: controls.find((c) => c.key === key)?.max };
};
const summary = (values) =>
  [
    ["OP_10_Luminance", "亮度"],
    ["OP_12_Contrast", "对比度"],
  ]
    .filter(([k]) => k in values)
    .map(([k, n]) => `${n} ${values[k]}`)
    .join("，");
const isCurrent = ({ state }, values) =>
  Object.entries(values).every(([key, value]) => {
    const c = state.controls.find((c) => c.key === key);
    return c && c.value === value;
  });
function sceneTile(ctx, p) {
  const current = isCurrent(ctx, p.values);
  return `<button class="scene-tile" data-k="tile-${p.id}" data-action="apply-scene" data-id="${p.id}" ${current ? 'aria-current="true"' : ""} ${ctx.state.busy ? "disabled" : ""}>${picture(sceneStyle(sceneRead(p.values, ctx.state.controls)))}<b>${escape(p.name)}</b></button>`;
}
function scenes(ctx, tab) {
  const { state } = ctx,
    disabled = state.busy ? "disabled" : "";
  if (tab === "history") return history(ctx, disabled);
  return `<form class="inline-form" data-form="scene"><input type="text" data-draft name="name" maxlength="50" required placeholder="给当前画面起个名字，如“夜间排位”" aria-label="场景名称"><button class="button primary" ${disabled}>保存为场景</button></form>
<div class="cards">${state.profiles
    .map(
      (p) =>
        `<article class="card" data-k="scene-${p.id}">${sceneTile(ctx, p)}<p>${escape(summary(p.values))}</p><footer><button class="link" data-action="rename-scene" data-id="${p.id}">重命名</button><button class="link" data-action="export-scene" data-id="${p.id}">导出</button><button class="link" data-action="delete-scene" data-id="${p.id}">删除</button></footer></article>`,
    )
    .join(
      "",
    )}</div>${state.profiles.length ? "" : empty("还没有场景", "先把画面调到满意，再在上面起个名字保存。之后点一下就能切换，也可以绑定到游戏。")}
<div class="foot-actions"><button class="button" data-action="import-scenes">导入场景</button>${state.profiles.length ? '<button class="button" data-action="export-scenes">导出全部</button>' : ""}${state.otherProfiles ? `<span class="muted">另有 ${state.otherProfiles} 个场景属于其他显示器</span>` : ""}</div>`;
}
const change = (state, c) => {
  const text = (v) =>
    typeof v === "boolean" ? (v ? "开" : "关") : (v ?? "无");
  const control = state.controls.find((v) => v.key === c.key);
  const label = (v) =>
    control
      ? (optionsOf(control).find((o) => o.value === v)?.label ?? v)
      : text(v);
  return `<li><span>${escape(c.key === "windowsHDR" ? "Windows HDR" : control?.label || c.key)}</span><span>${escape(label(c.previous))}<i></i>${escape(label(c.next))}</span></li>`;
};
function history(ctx, disabled) {
  const { state } = ctx,
    { snapshots = [], history: entries = [] } = state.pictures,
    latest = entries.find((h) => !h.undoneAt);
  return `<form class="inline-form" data-form="snapshot"><input type="text" data-draft name="name" maxlength="50" required placeholder="快照名称，如“调色前”" aria-label="快照名称"><button class="button primary" ${disabled}>保存快照</button></form>
<p class="muted">快照比场景多记录 Windows HDR 状态，适合在大改之前留一份底。每台显示器最多 20 份。</p>
${snapshots.length ? `<div class="cards">${snapshots.map((s) => `<article class="card" data-k="snap-${s.id}"><button class="scene-tile" data-action="restore-snapshot" data-id="${s.id}" ${disabled}>${picture(sceneStyle(sceneRead(s.hardware, state.controls)))}<b>${escape(s.name)}</b></button><p>${when(s.createdAt)}，HDR ${s.windows.Enabled ? "开" : "关"}</p><footer><button class="link" data-action="delete-snapshot" data-id="${s.id}" ${disabled}>删除</button></footer></article>`).join("")}</div>` : ""}
${section(
  "最近的调整",
  entries.length
    ? `<ol class="timeline">${entries.map((h) => `<li data-k="h-${h.id}" ${h.undoneAt ? 'class="undone"' : ""}><details><summary><b>${escape(h.label)}</b><time>${when(h.updatedAt)}${h.undoneAt ? "，已撤销" : ""}</time></summary><ul>${h.changes.map((c) => change(state, c)).join("")}</ul></details>${h === latest ? `<button class="button" data-action="undo" ${disabled}>撤销</button>` : ""}</li>`).join("")}</ol>`
    : empty("还没有调整记录", "之后的每次调节都会记在这里，可以逐步撤销。"),
)}`;
}

// ---- Games and automation --------------------------------------------------
function gameSync({ state, find }) {
  const modes = find("OP_DC_DisplayApplication")?.options || [],
    disabled = state.busy ? "disabled" : "";
  const targets = [
    ...state.profiles.map((p) => ({ value: "p:" + p.id, label: p.name })),
    ...modes.map((m) => ({ value: "m:" + m.value, label: m.label })),
  ];
  const pick = { value: "", label: "选择场景或模式", disabled: true };
  const bound = state.sync.games.filter((g) => g.bound),
    running = state.sync.games.filter((g) => !g.bound);
  const line = (g) =>
    `<div class="row side" data-k="game-${escape(g.process)}"><div class="row-name"><span>${escape(g.process)}</span></div><div class="cluster">${select(g.target ? targets : [pick, ...targets], g.target, `data-game="${escape(g.process)}" aria-label="${escape(g.process)}使用的画面" ${disabled}`)}${g.bound ? toggle(g.enabled, `data-game-switch="${escape(g.process)}" ${disabled}`, g.process) + `<button class="link" data-action="unbind" data-id="${escape(g.process)}" ${disabled}>移除</button>` : ""}</div></div>`;
  return `<section class="group"><div class="row side"><div class="row-name"><span>跟随游戏切换画面</span><small>游戏在前台时应用绑定的画面，离开后恢复原样</small></div>${toggle(state.sync.enabled, `data-service="GameSyncStart" ${disabled}`, "跟随游戏切换画面")}</div></section>
${section("已绑定", bound.map(line).join("") || empty("还没有绑定游戏", "先打开游戏，它会出现在下面；也可以直接填写进程名。"))}
${section("正在运行", running.map(line).join(""), '<button class="link" data-action="refresh-windows">刷新</button>')}
<form class="inline-form" data-form="game"><input type="text" data-draft name="process" maxlength="120" required placeholder="进程名，如 game.exe" aria-label="游戏进程名">${select([pick, ...targets], "", 'name="target" data-draft required aria-label="使用的画面"')}<button class="button" ${disabled}>绑定</button></form>`;
}
function automation(ctx) {
  const { state, view } = ctx,
    { eco, hotkeys } = state,
    disabled = state.busy ? "disabled" : "",
    time = `${String(Math.floor(eco.time / 100)).padStart(2, "0")}:${String(eco.time % 100).padStart(2, "0")}`;
  const minutes = (key, value, label) =>
    `<label class="phrase">${label}<input class="number" inputmode="numeric" value="${value}" data-minutes="${key}" aria-label="${label}（分钟）" ${disabled}>分钟</label>`;
  return `${section("离开时", `<div class="row side"><div class="row-name"><span>空闲后让显示器休息</span><small>0 表示不执行</small></div>${toggle(eco.idle, `data-service="SetActivationTimer" ${disabled}`, "空闲后让显示器休息")}</div><div class="phrases" ${eco.idle ? "" : "data-off"}>${minutes("SetStandbyTimer", eco.standby, "待机")}${minutes("SetShutdownTimer", eco.shutdown, "关屏")}</div>`)}
${section("每周关屏", `<div class="row side"><div class="row-name"><span>到点关闭屏幕</span></div>${toggle(eco.schedule, `data-service="SetActivationShutdown" ${disabled}`, "到点关闭屏幕")}</div><div class="phrases" ${eco.schedule ? "" : "data-off"}><input type="time" value="${time}" data-time aria-label="关屏时间" ${disabled}><div class="days" role="group" aria-label="星期">${["日", "一", "二", "三", "四", "五", "六"].map((n, i) => `<button type="button" aria-pressed="${eco.days.includes(i)}" data-day="${i}" aria-label="周${n}" ${disabled}>${n}</button>`).join("")}</div></div>`)}
${section("快捷键", `<div class="row side"><div class="row-name"><span>自定义快捷键</span><small>点一下，再按下想用的组合键。Ctrl+Alt+↑/↓ 始终可以调亮度</small></div>${toggle(hotkeys.enabled, `data-service="HotKeyEnable" ${disabled}`, "自定义快捷键")}</div><div class="keys" ${hotkeys.enabled ? "" : "data-off"}>${hotkeys.items.map((h) => `<div><span>${escape(h.label)}</span><button type="button" class="keycap" data-hotkey="${h.name}" ${disabled}>${view.recording === h.name ? "按下组合键…" : escape(h.keys || "未设置")}</button></div>`).join("")}</div>`)}
${section(
  "排列窗口",
  `<div class="row side"><div class="row-name"><span>布局</span></div>${segments(
    [
      ["halves", "左右"],
      ["thirds", "三列"],
      ["grid", "四宫格"],
    ].map(([value, label]) => ({ value, label })),
    view.layout,
    "data-layout",
    "",
    "布局",
  )}</div>${view.windows ? view.windows.map((w) => `<label class="check" data-k="w-${w.handle}"><input type="checkbox" data-window="${escape(w.handle)}" ${view.picked.includes(w.handle) ? "checked" : ""}><span>${escape(w.title)}</span></label>`).join("") : ""}<div class="foot-actions"><button class="button" data-action="load-windows">${view.windows ? "刷新窗口列表" : "选择窗口"}</button>${view.windows ? `<button class="button primary" data-action="arrange" ${view.picked.length ? disabled : "disabled"}>排列 ${view.picked.length} 个窗口</button>` : ""}</div>`,
)}`;
}

// ---- Settings --------------------------------------------------------------
function settings(ctx, tab) {
  return tab === "usage"
    ? usage(ctx)
    : tab === "device"
      ? device(ctx)
      : app(ctx);
}
function app({ state, view }) {
  const s = state.appSettings,
    system = state.desktop && !state.simulated ? "" : "disabled";
  const line = (name, body, note = "") =>
    `<div class="row side"><div class="row-name"><span>${name}</span>${note ? `<small>${note}</small>` : ""}</div>${body}</div>`;
  return `${section(
    "外观",
    line(
      "主题",
      segments(
        [
          ["light", "浅色"],
          ["dark", "深色"],
          ["system", "跟随系统"],
        ].map(([value, label]) => ({ value, label })),
        view.appearance,
        "data-appearance",
        "",
        "主题",
      ),
    ),
  )}
${section(
  "启动与窗口",
  line(
    "关闭窗口时",
    segments(
      [
        { value: "tray", label: "收到托盘" },
        { value: "exit", label: "退出程序" },
      ],
      s.closeToTray ? "tray" : "exit",
      "data-close",
      state.desktop ? "" : "disabled",
      "关闭窗口时",
    ),
    s.closeToTray
      ? "游戏联动和定时继续工作，界面占用的内存会释放"
      : "游戏联动和定时也会停止",
  ) +
    line(
      "窗口置顶",
      toggle(
        s.alwaysOnTop,
        `data-setting-switch="alwaysOnTop" ${system}`,
        "窗口置顶",
      ),
    ) +
    line(
      "登录 Windows 后启动",
      toggle(
        s.runAtStartup,
        `data-setting-switch="runAtStartup" ${system}`,
        "登录 Windows 后启动",
      ),
      "在托盘中安静启动",
    ),
)}
${state.simulated ? '<p class="muted">模拟模式不会修改系统设置，所以置顶和开机启动不可用。</p>' : ""}
${section("关于", line("Redline Monitor", '<span class="muted">0.6.0</span>', "设置和记录只保存在这台电脑上"))}`;
}
function usage({ state }) {
  const minutes = (s) => Math.floor((s || 0) / 60),
    text = (s) => {
      const m = minutes(s);
      return m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m} 分钟`;
    };
  const dates = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - 6 + i);
      return d;
    }),
    today = state.usage[day(new Date())] || {},
    top = Math.max(
      3600,
      ...dates.map((d) => state.usage[day(d)]?.litSeconds || 0),
    );
  return `<p class="lead">今天亮屏 <b>${text(today.litSeconds)}</b>，其中 <b>${text(today.activeSeconds)}</b> 在使用。</p>
<div class="chart" role="img" aria-label="最近七天亮屏时间：${dates.map((d) => `${d.getMonth() + 1}月${d.getDate()}日 ${text(state.usage[day(d)]?.litSeconds)}`).join("，")}">${dates
    .map((d) => {
      const u = state.usage[day(d)] || {};
      return `<div title="亮屏 ${text(u.litSeconds)}，使用 ${text(u.activeSeconds)}"><span class="bar" style="--lit:${((u.litSeconds || 0) / top) * 100}%;--active:${((u.activeSeconds || 0) / top) * 100}%"></span><small>${day(d) === day(new Date()) ? "今天" : "周" + "日一二三四五六"[d.getDay()]}</small></div>`;
    })
    .join("")}</div>
<p class="legend"><span>亮屏</span><span class="active">使用中</span></p>
<p class="muted">只在 Redline 运行时记录。两分钟内有键盘或鼠标操作算作使用中。</p>`;
}
function device(ctx) {
  const { state, view } = ctx,
    d = view.diagnostics;
  return `${settingGroups(ctx, on(ctx, "advanced"))}
${section("维护", `<div class="foot-actions">${state.actions.map((a) => `<button class="button" data-action="monitor-action" data-id="${a.key}">${escape(a.label)}</button>`).join("")}${state.factoryReset ? '<button class="button danger" data-action="factory-reset">恢复出厂设置</button>' : ""}</div>`)}
${section(
  "诊断",
  `<div class="foot-actions"><button class="button" data-action="diagnostics">${d ? "重新读取" : "查看诊断信息"}</button><button class="button" data-action="export-diagnostics">导出</button></div>${
    d
      ? `<dl class="facts"><div><dt>通道</dt><dd>${escape(d.backend.transport)}</dd></div>${d.diagnostics.map((x) => `<div><dt>${escape(x.label)}</dt><dd>${escape(x.Value ?? "无响应")}</dd></div>`).join("")}<div><dt>不支持的设置</dt><dd>${escape(
          d.controls
            .filter((c) => !c.supported)
            .map((c) => c.label)
            .join("、") || "无",
        )}</dd></div></dl><details class="fold"><summary>操作日志</summary><ul class="log">${d.logs
          .slice(0, 40)
          .map(
            (l) => `<li><time>${when(l.time)}</time>${escape(l.message)}</li>`,
          )
          .join("")}</ul></details>`
      : ""
  }`,
)}`;
}

export const render = {
  home,
  picture: (ctx, tab) =>
    stage(ctx) + (settingGroups(ctx, on(ctx, "picture", tab)) || nothing()),
  esports,
  display,
  lighting,
  care: (ctx) =>
    `<p class="lead">OLED 像素会随使用老化。下面的保护在后台工作，几乎不影响日常观感。</p>${settingGroups(ctx, on(ctx, "care"))}`,
  scenes,
  automation,
  settings,
};
export { inputName, ruler };
