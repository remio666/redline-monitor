import { $, escape, morph, isDragging } from "./dom.js";
import { icon, needsConfirm, pages, tabOf } from "./catalog.js";
import { optionsOf, switchOf } from "./controls.js";
import { ControlEdits } from "./edits.js";
import { modeText, render as renderPage } from "./pages.js";
import { sceneArt } from "./scene-art.js";
import {
  connect,
  desktop,
  request,
  saveFile,
  shell,
  windowAction,
} from "./transport.js";

const view = {
  page: "home",
  tabs: {},
  appearance: "dark",
  layout: "halves",
  picked: [],
  windows: null,
  diagnostics: null,
  recording: null,
  resolution: null,
};
let state, expectedMonitor;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
document.body.insertAdjacentHTML("afterbegin", sceneArt);
document.body.classList.toggle("desktop", desktop);

const post = (route, data) =>
  request(route, { monitor: state?.selected, ...data });
const edits = new ControlEdits({
  post: (payload) => post("control", payload),
  changed: () => draw(),
  failed: (error) => toast(error.message, { tone: "bad" }),
});
const find = (key) => state.controls.find((c) => c.key === key);
const read = (key) => {
  if (key === "windowsHDR") return { value: state.mode.hdr.enabled };
  if (key === "mode") return { value: state.mode.current };
  const c = find(key);
  return c?.editable ? { value: edits.value(state, c), max: c.max } : null;
};
const context = () => ({ state, edits, view, find, read });

// ---- Drawing ---------------------------------------------------------------
const visiblePages = () =>
  Object.entries(pages).filter(
    ([, p]) => !p.needs || state.controls.some((c) => c.page === p.needs),
  );
const tab = () =>
  view.tabs[view.page] || Object.keys(pages[view.page].tabs || {})[0] || "";
let frame;
function draw() {
  frame ??= requestAnimationFrame(() => {
    frame = null;
    paint();
  });
}
function paint() {
  if (!state) return;
  const list = visiblePages();
  if (!list.some(([key]) => key === view.page)) view.page = "home";
  const page = pages[view.page];
  morph(
    $("#nav"),
    `<i class="nav-mark" style="--i:${list.findIndex(([k]) => k === view.page)}"></i>` +
      list
        .map(
          ([key, p]) =>
            `<button data-k="${key}" data-page="${key}" ${key === view.page ? 'aria-current="page"' : ""}>${icon(key)}<span>${p.name}</span></button>`,
        )
        .join(""),
  );
  morph(
    $("#device"),
    `<select id="device-select" aria-label="当前显示器" ${state.busy || !state.devices.length ? "disabled" : ""}><button><selectedcontent></selectedcontent></button>${state.devices.map((d) => `<option value="${escape(d.id)}" ${d.id === state.selected ? "selected" : ""}>${escape(d.name)}</option>`).join("") || "<option>未连接</option>"}</select><small>${escape(modeText(state.mode.current) || "正在识别显示器")}</small>`,
  );
  $("#title").textContent = page.name;
  const tabs = Object.entries(page.tabs || {});
  $("#tabs").hidden = !tabs.length;
  morph(
    $("#tabs"),
    tabs.length
      ? `<div class="segments" data-k="${view.page}" role="tablist" style="--n:${tabs.length};--i:${tabs.findIndex(([k]) => k === tab())}">${tabs.map(([key, name]) => `<button role="tab" aria-selected="${key === tab()}" aria-checked="${key === tab()}" data-tab="${key}">${name}</button>`).join("")}</div>`
      : "",
  );
  const latest = state.pictures.history?.find((h) => !h.undoneAt);
  const undo = $("#undo");
  undo.disabled = !latest || state.busy || !!state.pendingMode;
  undo.title = latest ? `撤销：${latest.label}（Ctrl+Z）` : "没有可撤销的调整";
  $("#simulated").hidden = !state.simulated;
  document.body.classList.toggle("busy", state.busy);
  morph(
    $("#notice"),
    state.error
      ? `<div class="notice" role="alert"><div><b>显示器没有响应</b><p>${escape(state.error)}</p></div><button class="button" data-action="refresh" ${state.busy ? "disabled" : ""}>重新连接</button></div>`
      : "",
  );
  if (state.selected || !state.busy)
    morph(
      $("#page"),
      state.selected
        ? renderPage[view.page](context(), tab())
        : `<div class="empty"><b>没有找到可以控制的显示器</b><p>请检查连接线，并在显示器菜单里打开 DDC/CI，然后重新连接。</p><button class="button primary" data-action="refresh">重新连接</button></div>`,
    );
  paintMode();
}
function paintMode() {
  const p = state.pendingMode,
    bar = $("#mode-bar");
  bar.toggleAttribute("data-open", !!p);
  bar.inert = !p;
  if (p) {
    const left = Math.max(0, p.deadline - Date.now());
    $("#mode-left").textContent =
      `${Math.ceil(left / 1000)} 秒后恢复原来的显示模式`;
    bar.style.setProperty("--left", left / 20000);
    setTimeout(() => state.pendingMode && paintMode(), 250);
  }
}

let entering;
function enter(direction) {
  if (reduced.matches) return;
  entering?.cancel();
  entering = $("#page").animate(
    [
      { opacity: 0, transform: `translate${direction}` },
      { opacity: 1, transform: "none" },
    ],
    { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" },
  );
}
export function go(page, { tab: nextTab, key } = {}) {
  const order = Object.keys(pages),
    down = order.indexOf(page) > order.indexOf(view.page),
    moved = page !== view.page || (nextTab && nextTab !== tab());
  view.page = page;
  view.resolution = null;
  if (nextTab) view.tabs[page] = nextTab;
  paint();
  if (moved) {
    $("#scroll").scrollTop = 0;
    enter(`Y(${down ? 10 : -10}px)`);
  }
  if (key) {
    const row = $(`[data-setting="${CSS.escape(key)}"]`);
    row?.closest("details")?.setAttribute("open", "");
    row?.scrollIntoView({ block: "center" });
    row?.classList.add("found");
    setTimeout(() => row?.classList.remove("found"), 1600);
    row?.querySelector("input,button,select")?.focus({ preventScroll: true });
  }
}

// ---- Feedback --------------------------------------------------------------
let toastTimer;
function toast(message, { undo = false, tone = "" } = {}) {
  const el = $("#toast");
  el.className = tone;
  el.innerHTML = `<span>${escape(message)}</span>${undo ? '<button data-action="undo">撤销</button>' : ""}`;
  el.dataset.open = "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => delete el.dataset.open, undo ? 6000 : 3600);
}
function ask({ title, text = "", field = "", confirm, danger = false }) {
  const dialog = $("#ask");
  dialog.innerHTML = `<form method="dialog"><h2>${escape(title)}</h2><p>${escape(text)}</p>${field}<footer><button type="button" data-cancel class="button">取消</button><button value="yes" class="button ${danger ? "danger" : "primary"}">${escape(confirm)}</button></footer></form>`;
  dialog.returnValue = "";
  dialog.showModal();
  dialog.querySelector("input,[value=yes]").focus();
  dialog.querySelector("input")?.select();
  return new Promise((resolve) =>
    dialog.addEventListener(
      "close",
      () =>
        resolve(
          dialog.returnValue === "yes"
            ? (dialog.querySelector("input")?.value ?? true)
            : null,
        ),
      { once: true },
    ),
  );
}
const textField = (label, value = "") =>
  `<input type="text" maxlength="50" required aria-label="${label}" value="${escape(value)}">`;

// ---- Commands --------------------------------------------------------------
async function setControl(key, value, delayed = false) {
  const c = find(key);
  if (!c?.editable) return;
  if (needsConfirm[key] || c.command) {
    const label =
      c.options.find((o) => String(o.value) === String(value))?.label || "";
    const go = await ask(
      c.command
        ? {
            title: "开始像素刷新？",
            text: "屏幕可能会黑屏几分钟。期间请不要断电，完成情况以显示器提示为准。",
            confirm: "开始刷新",
          }
        : {
            title: `${c.label}切换到“${label}”？`,
            text: needsConfirm[key],
            confirm: "切换",
          },
    );
    if (!go) return redraw();
    const result = await post("control", { key, value: Number(value) });
    if (!result.confirmed) toast(result.reason || "命令已发送");
    return;
  }
  return edits.submit(state.selected, key, value, delayed);
}
// Puts a control back to the real value after a cancelled choice.
function redraw() {
  $("#page").__html = null;
  document.activeElement?.blur();
  paint();
}
const service = (method, ...args) => post("service", { method, args });
const bind = (process, target, enabled = true) =>
  post("game-binding", {
    process,
    enabled,
    ...(target.startsWith("p:")
      ? { profileId: target.slice(2) }
      : { mode: target.slice(2) }),
  });
const profile = (id) => state.profiles.find((p) => p.id === id);

const actions = {
  async undo() {
    const latest = state.pictures.history?.find((h) => !h.undoneAt);
    if (!latest || edits.pending(state.selected)) return;
    await post("picture/restore", { kind: "undo", id: latest.id });
    toast(`已撤销：${latest.label}`);
  },
  refresh: async () => {
    await post("refresh");
    toast("已重新读取显示器");
  },
  async "save-scene"() {
    const name = await ask({
      title: "保存当前画面",
      text: "画面、电竞和灯光设置会一起保存。",
      field: textField("场景名称"),
      confirm: "保存",
    });
    if (!name) return;
    await post("profile/save", { name });
    toast(`已保存“${name}”`);
  },
  async "apply-scene"(id) {
    const { name } = profile(id),
      result = await post("profile/apply", { id });
    if (!result.confirmed)
      toast(
        `“${name}”没有应用成功，画面已恢复：${result.failures[0]?.error || ""}`,
        { tone: "bad" },
      );
    else if (!result.changed) toast(`画面已经是“${name}”`);
    else toast(`已切换到“${name}”`, { undo: true });
  },
  async "rename-scene"(id) {
    const name = await ask({
      title: "重命名场景",
      field: textField("场景名称", profile(id).name),
      confirm: "重命名",
    });
    if (name) await post("profile/rename", { id, name });
  },
  async "delete-scene"(id) {
    const { name } = profile(id);
    if (
      await ask({
        title: `删除“${name}”？`,
        text: "当前画面不变。绑定了它的游戏会停止联动，删除后不能恢复。",
        confirm: "删除",
        danger: true,
      })
    )
      await post("profile/delete", { id });
  },
  "export-scene": async (id) =>
    saveFile(`${profile(id).name}.json`, await post("profile/export", { id })),
  "export-scenes": async () =>
    saveFile("redline-scenes.json", await post("profile/export")),
  "import-scenes": () => $("#import").click(),
  async "restore-snapshot"(id) {
    const { name } = state.pictures.snapshots.find((s) => s.id === id);
    await post("picture/restore", { kind: "snapshot", id });
    toast(`已恢复“${name}”`, { undo: true });
  },
  async "delete-snapshot"(id) {
    if (
      await ask({
        title: "删除这份快照？",
        text: "当前画面不变，删除后不能恢复。",
        confirm: "删除",
        danger: true,
      })
    )
      await post("picture/delete", { id });
  },
  unbind: (process) => post("game-binding", { process, remove: true }),
  "refresh-windows": () => post("windows"),
  async "load-windows"() {
    view.windows = await post("windows");
    view.picked = view.picked.filter((h) =>
      view.windows.some((w) => w.handle === h),
    );
    draw();
  },
  async arrange() {
    await post("invoke", {
      method: "ArrangeWindows",
      args: [view.layout, view.picked.join(",")],
    });
    toast("窗口已排列");
  },
  async diagnostics() {
    view.diagnostics = await post("diagnostics");
    draw();
  },
  "export-diagnostics": async () =>
    saveFile("redline-diagnostics.json", await post("diagnostics")),
  async "monitor-action"(key) {
    const { label } = state.actions.find((a) => a.key === key);
    if (
      await ask({
        title: `${label}？`,
        text: "由显示器自己执行，不能在这里撤销。",
        confirm: label,
      })
    )
      await post("monitor-action", { key, confirm: "APPLY" });
  },
  async "factory-reset"() {
    const typed = await ask({
      title: "恢复显示器出厂设置？",
      text: "显示器自身的全部画面设置都会清空，不能撤销。请输入 RESET 继续。",
      field: textField("输入 RESET"),
      confirm: "恢复出厂设置",
      danger: true,
    });
    if (typed === null) return;
    if (typed !== "RESET") return toast("没有输入 RESET，未做任何更改");
    await post("factory-reset", { confirm: "RESET" });
    toast("出厂设置命令已发送，并重新读取了参数");
  },
  "keep-mode": () => post("mode/confirm"),
  "revert-mode": () => post("mode/revert"),
  search: () => openSearch(),
};
const run = async (work) => {
  try {
    await work();
  } catch (error) {
    toast(error.message, { tone: "bad" });
    redraw();
  }
};
const capacity = { halves: 2, thirds: 3, grid: 4 };

document.addEventListener("click", (event) => {
  const el = event.target.closest("button");
  if (!el || el.disabled) return;
  const d = el.dataset;
  if (d.cancel !== undefined) return el.closest("dialog").close();
  if (d.window) return windowAction(d.window);
  if (d.page) return go(d.page);
  if (d.tab && d.tab !== tab()) return go(view.page, { tab: d.tab });
  if (d.action) return run(() => actions[d.action](d.id));
  if (d.option) {
    if (el.getAttribute("aria-checked") !== "true")
      run(() => setControl(d.option, d.value));
  } else if (d.switch) {
    const { on, off } = switchOf(optionsOf(find(d.switch))),
      next = el.getAttribute("aria-checked") === "true" ? off : on;
    run(() => setControl(d.switch, next.value));
  } else if (d.command) run(() => setControl(d.command, 1));
  else if (d.mode !== undefined) {
    if (d.value !== state.mode.current)
      run(() => post("mode", { value: d.value }));
  } else if (d.orientation !== undefined)
    run(() => post("orientation", { value: Number(d.value) }));
  else if (d.hdr !== undefined)
    run(() =>
      post("invoke", {
        method: "SetMonitorHDR",
        args: [state.mode.hdr.enabled ? "0" : "1"],
      }),
    );
  else if (d.service)
    run(() =>
      service(
        d.service,
        el.getAttribute("aria-checked") === "true" ? "0" : "1",
      ),
    );
  else if (d.gameSwitch) {
    const g = state.sync.games.find((g) => g.process === d.gameSwitch);
    run(() => bind(g.process, g.target, !g.enabled));
  } else if (d.day) {
    const n = Number(d.day),
      days = state.eco.days.includes(n)
        ? state.eco.days.filter((v) => v !== n)
        : [...state.eco.days, n].sort();
    run(() => service("SetDayOfWeeks", JSON.stringify(days)));
  } else if (d.hotkey) {
    view.recording = view.recording === d.hotkey ? null : d.hotkey;
    draw();
  } else if (d.layout !== undefined) {
    view.layout = d.value;
    view.picked = view.picked.slice(0, capacity[view.layout]);
    draw();
  } else if (d.appearance !== undefined) {
    shell({ kind: "appearance", value: d.value });
    if (!desktop) {
      localStorage.setItem("redline-appearance", d.value);
      location.reload();
    }
  } else if (d.close !== undefined)
    run(() =>
      post("app-setting", { key: "closeToTray", value: d.value === "tray" }),
    );
  else if (d.settingSwitch)
    run(() =>
      post("app-setting", {
        key: d.settingSwitch,
        value: el.getAttribute("aria-checked") !== "true",
      }),
    );
});

document.addEventListener("input", ({ target: el }) => {
  if (el.dataset.range) {
    const c = find(el.dataset.range),
      row = el.closest(".row");
    el.parentElement.style.setProperty("--p", (el.value / c.max) * 100 + "%");
    const number = row?.querySelector(".number");
    if (number) number.value = el.value;
    run(() => setControl(c.key, el.value, true));
  }
  if (el.id === "query") searchFor(el.value);
});
document.addEventListener("change", ({ target: el }) => {
  const d = el.dataset;
  if (el.id === "device-select") {
    expectedMonitor = el.value;
    run(() => post("select", { name: el.value }));
  } else if (el.id === "import") importScenes(el);
  else if (d.range) run(() => setControl(d.range, el.value));
  else if (d.choice) run(() => setControl(d.choice, el.value));
  else if (d.number) {
    const c = find(d.number),
      n = Math.round(Number(el.value) / c.step) * c.step;
    if (el.value.trim() === "" || !Number.isFinite(n)) return redraw();
    el.value = Math.max(0, Math.min(c.max, n));
    run(() => setControl(c.key, el.value));
  } else if (d.resolution !== undefined) {
    view.resolution = el.value;
    draw();
  } else if (d.modeSelect !== undefined)
    run(() => post("mode", { value: el.value }));
  else if (d.minutes) run(() => service(d.minutes, el.value.trim()));
  else if (d.time !== undefined && el.value)
    run(() =>
      service("SetHourMinute", String(Number(el.value.replace(":", "")))),
    );
  else if (d.game) {
    const g = state.sync.games.find((g) => g.process === d.game);
    run(() => bind(g.process, el.value, g.bound ? g.enabled : true));
  } else if (d.window) {
    view.picked = view.picked.filter((h) => h !== d.window);
    if (el.checked) view.picked.push(d.window);
    if (view.picked.length > capacity[view.layout]) view.picked.shift();
    draw();
  } else if (d.color) {
    const values = Object.fromEntries(
      ["R", "G", "B"].map((channel, i) => {
        const c = find(d.color + channel);
        return [
          c.key,
          Math.round(
            (parseInt(el.value.slice(1 + i * 2, 3 + i * 2), 16) * c.max) /
              255 /
              c.step,
          ) * c.step,
        ];
      }),
    );
    run(async () => {
      const result = await post("controls/apply", { values });
      if (result.confirmed) toast("灯光配色已更新", { undo: !!result.changed });
      else toast("配色没有应用成功，已恢复原来的颜色", { tone: "bad" });
    });
  }
});
document.addEventListener("submit", (event) => {
  const kind = event.target.dataset.form;
  if (!kind) return;
  event.preventDefault();
  const form = event.target,
    data = Object.fromEntries(new FormData(form));
  run(async () => {
    if (kind === "scene") await post("profile/save", { name: data.name });
    if (kind === "snapshot") await post("picture/save", { name: data.name });
    if (kind === "game") await bind(data.process, data.target);
    form.reset();
    toast(kind === "game" ? `已绑定 ${data.process}` : `已保存“${data.name}”`);
  });
});
async function importScenes(input) {
  const [file] = input.files;
  input.value = "";
  if (!file) return;
  run(async () => {
    if (file.size > 262144) throw new Error("场景文件不能超过 256 KB");
    let document;
    try {
      document = JSON.parse(await file.text());
    } catch {
      throw new Error("这不是有效的场景文件，请选择从 Redline 导出的 JSON");
    }
    const { imported } = await post("profile/import", { document });
    toast(`已导入 ${imported} 个场景，可以在这里应用`);
    go("scenes", { tab: "saved" });
  });
}

// Drag anywhere on the preview: up is brighter.
document.addEventListener("pointerdown", (event) => {
  const el = event.target.closest?.("[data-drag]"),
    c = el && find(el.dataset.drag);
  if (!c?.editable || event.button) return;
  const from = edits.value(state, c),
    y = event.clientY;
  let last = from;
  el.setPointerCapture(event.pointerId);
  const move = (e) => {
    const next = Math.max(
      0,
      Math.min(c.max, from + Math.round(((y - e.clientY) / 180) * c.max)),
    );
    if (next === last) return;
    last = next;
    run(() => setControl(c.key, next, true));
  };
  el.addEventListener("pointermove", move);
  el.addEventListener(
    "lostpointercapture",
    () => el.removeEventListener("pointermove", move),
    { once: true },
  );
});

// ---- Keyboard --------------------------------------------------------------
const keyNames = {
  " ": "Space",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
};
document.addEventListener("keydown", (event) => {
  if (view.recording) {
    event.preventDefault();
    if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) return;
    const name = view.recording;
    view.recording = null;
    if (event.key === "Escape") return draw();
    if (["Backspace", "Delete"].includes(event.key))
      return run(() => service("SetHotKey", name, ""));
    const key = /^(Key|Digit)/.test(event.code)
      ? event.code.replace(/^(Key|Digit)/, "")
      : keyNames[event.key] || event.key;
    const parts = [
      event.ctrlKey && "Ctrl",
      event.altKey && "Alt",
      event.shiftKey && "Shift",
      event.metaKey && "Win",
    ].filter(Boolean);
    if (!parts.length && !/^F\d+$/.test(key)) {
      toast("请加上 Ctrl、Alt 或 Shift，避免影响正常打字");
      return draw();
    }
    return run(() => service("SetHotKey", name, [...parts, key].join("+")));
  }
  const typing = /^(text|search)$/.test(event.target.type);
  if (event.ctrlKey && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openSearch();
  } else if (event.ctrlKey && event.key.toLowerCase() === "z" && !typing) {
    event.preventDefault();
    if (!state.busy) run(actions.undo);
  }
  const group = event.target.closest?.(".segments");
  if (group && /^Arrow(Left|Right)$/.test(event.key)) {
    const all = [...group.querySelectorAll("button")];
    all
      .at(
        (all.indexOf(event.target) + (event.key === "ArrowRight" ? 1 : -1)) %
          all.length,
      )
      ?.focus();
  }
});

// ---- Search ----------------------------------------------------------------
let results = [],
  active = 0;
const places = [
  ["display", "", "分辨率、刷新率与旋转"],
  ["display", "", "Windows HDR"],
  ["automation", "", "定时关屏与空闲待机"],
  ["automation", "", "快捷键"],
  ["automation", "", "排列窗口"],
  ["settings", "app", "主题与深浅色"],
  ["settings", "app", "开机启动与托盘"],
  ["settings", "device", "恢复出厂设置"],
];
function openSearch() {
  if (document.querySelector("dialog[open]")) return;
  $("#search").showModal();
  $("#query").value = "";
  searchFor("");
}
function searchFor(query) {
  const q = query.trim().toLowerCase();
  const all = [
    ...visiblePages().flatMap(([page, p]) => [
      { page, label: p.name },
      ...Object.entries(p.tabs || {}).map(([t, label]) => ({
        page,
        tab: t,
        label,
        note: p.name,
      })),
    ]),
    ...places.map(([page, t, label]) => ({
      page,
      tab: t,
      label,
      note: pages[page].name,
    })),
    ...state.controls.map((c) => {
      const page = c.page === "advanced" ? "settings" : c.page;
      return {
        page,
        tab: tabOf(c.key, c.page),
        key: c.key,
        label: c.label,
        note: pages[page].name,
      };
    }),
  ];
  results = all
    .filter((r) => !q || `${r.label} ${r.note || ""}`.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        Number(b.label.toLowerCase().startsWith(q)) -
        Number(a.label.toLowerCase().startsWith(q)),
    )
    .slice(0, 30);
  active = 0;
  paintResults();
}
function paintResults() {
  morph(
    $("#results"),
    results
      .map(
        (r, i) =>
          `<button type="button" id="result-${i}" role="option" tabindex="-1" aria-selected="${i === active}" data-result="${i}">${icon(r.page)}<span>${escape(r.label)}</span><small>${escape(r.note || "")}</small></button>`,
      )
      .join("") || `<p class="muted">没有找到。试试“亮度”或“HDR”。</p>`,
  );
  $("#query").setAttribute("aria-activedescendant", `result-${active}`);
  $(`#result-${active}`)?.scrollIntoView({ block: "nearest" });
}
const choose = (i) => {
  const r = results[i];
  if (!r) return;
  $("#search").close();
  go(r.page, { tab: r.tab, key: r.key });
};
$("#results").addEventListener("click", (e) => {
  const el = e.target.closest("[data-result]");
  if (el) choose(Number(el.dataset.result));
});
$("#query").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    choose(active);
  } else if (/^Arrow(Up|Down)$/.test(e.key) && results.length) {
    e.preventDefault();
    active =
      (active + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
      results.length;
    paintResults();
  }
});
for (const dialog of document.querySelectorAll("dialog"))
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });

connect({
  state(next) {
    const lost =
      state?.selected &&
      next.selected &&
      next.selected !== state.selected &&
      next.selected !== expectedMonitor;
    if (lost)
      toast(
        `原来的显示器已断开，现在控制的是 ${next.monitor.name || "另一台显示器"}`,
      );
    if (state?.selected !== next.selected) view.diagnostics = null;
    state = next;
    if (!isDragging()) draw();
  },
  appearance(value) {
    view.appearance = value;
    draw();
  },
  shown(page) {
    if (page) go(page, { tab: page === "scenes" ? "history" : undefined });
  },
}).catch((error) => {
  $("#page").innerHTML =
    `<div class="empty"><b>界面没有连上后台</b><p>${escape(error.message)}</p></div>`;
});
