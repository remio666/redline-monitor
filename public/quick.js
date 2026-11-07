import { ControlEdits } from "./control-edits.js";
import { applyAppearance } from "./workspace.js";
const $ = (selector) => document.querySelector(selector);
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let state,
  token,
  dragging = false,
  theme = "dark",
  lastMarkup = "";
const message = (text) => {
  $("#quick-message").hidden = !text;
  $("#quick-message").textContent = text;
};
async function post(route, payload = {}) {
  const response = await fetch("/api/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Redline-Token": token },
    body: JSON.stringify({ monitor: state.selected, ...payload }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  state = data.state;
  render();
  return data.result;
}
const edits = new ControlEdits({
  post: (p) => post("control", p),
  changed: () => render(),
  failed: async (error) => {
    message(error.message);
    try {
      state = await (await fetch("/api/state")).json();
      render();
    } catch {}
  },
});
function range(key, title, symbol) {
  const c = state.controls.find((c) => c.key === key);
  if (!c) return "";
  const value = edits.value(state, c),
    locked =
      !c.editable ||
      state.pendingMode ||
      (state.busy && state.busyKind !== "controls");
  return `<div class="quick-range"><div class="quick-label"><label for="quick-${key}">${symbol} &nbsp;${title}</label><b data-value="${key}">${c.editable ? value : "—"}</b></div><input id="quick-${key}" type="range" min="0" max="${c.max}" step="${c.step || 1}" value="${value ?? 0}" data-control="${key}" style="--progress:${(value / (c.max || 1)) * 100}%" ${locked ? "disabled" : ""}><small class="quick-feedback" role="status">${escape(edits.status(state, key) || (c.editable ? "显示器硬件调节" : c.reason || "当前不可调"))}</small></div>`;
}
function render() {
  if (!state || dragging) return;
  const focus = document.activeElement?.id;
  const busy = state.busy || edits.pending(state.selected);
  const input = state.controls.find((c) => c.key === "OP_60_InputSource");
  const profiles = state.profiles.filter((p) => p.monitor === state.selected);
  const sync = state.data.GameSync?.Tag?.GameSyncChgMode?.Value;
  const history = state.pictures?.history.find((h) => !h.undoneAt);
  const markup = `${state.simulated ? '<div class="simulation-banner"><span class="simulation-dot"></span>模拟模式 · 仅操作虚拟显示器</div>' : ""}<section class="quick-device"><label for="quick-device">当前显示器</label><select id="quick-device" ${busy ? "disabled" : ""}>${state.devices.map((d) => `<option value="${escape(d.MonitorName)}" ${d.MonitorName === state.selected ? "selected" : ""}>${escape(d.DisplayName || d.MonitorName)}</option>`).join("")}</select><small><i class="status-dot"></i>${state.error ? escape(state.error) : state.driverConnected ? "已连接" : "未连接"} · 游戏联动${sync ? "已开启" : "未开启"}</small></section><section class="quick-card">${range("OP_10_Luminance", "亮度", "☀")}${range("OP_62_AudioSpeakerVolume", "音量", "♫")}</section><section class="quick-card"><div class="quick-select"><label for="quick-input">输入源</label><select id="quick-input" ${busy || !input?.editable ? "disabled" : ""}>${input?.options.map((o) => `<option value="${o.value}" ${o.value === input.value ? "selected" : ""}>${escape(o.label)}</option>`).join("") || "<option>不可用</option>"}</select></div><div class="quick-select"><label for="quick-scene">场景</label><select id="quick-scene" ${busy || !profiles.length ? "disabled" : ""}><option value="">${profiles.length ? "选择场景…" : "在控制中心创建场景"}</option>${profiles.map((p) => `<option value="${p.id}">${escape(p.name)}</option>`).join("")}</select></div></section><button class="quick-history" data-window="history"><span>↺</span><div><b>画面快照与撤销</b><small>${history ? escape(history.label) + " · 查看并撤销" : "保存满意画面，找回熟悉的设置"}</small></div><span>›</span></button>`;
  if (lastMarkup !== markup) {
    $("#quick-content").innerHTML = markup;
    lastMarkup = markup;
    document.getElementById(focus)?.focus();
  }
}
async function confirm(title, description, rows = []) {
  $("#confirm-title").textContent = title;
  $("#confirm-description").textContent = description;
  $("#confirm-changes").innerHTML = rows
    .map(
      (r) =>
        `<div><span>${escape(r.label)}</span><b>${escape(r.previous)} → ${escape(r.next)}</b></div>`,
    )
    .join("");
  const dialog = $("#quick-confirm");
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) =>
    dialog.addEventListener(
      "close",
      () => resolve(dialog.returnValue === "apply"),
      { once: true },
    ),
  );
}
document.addEventListener("click", (event) => {
  const action = event.target.closest("[data-window]")?.dataset.window;
  if (action) window.redlineWindow?.action(action);
});
document.addEventListener("pointerdown", (event) => {
  if (event.target.type === "range") dragging = true;
});
for (const type of ["pointerup", "pointercancel"])
  document.addEventListener(type, () => {
    dragging = false;
    setTimeout(render, 0);
  });
document.addEventListener("input", (event) => {
  const e = event.target;
  if (!e.dataset.control) return;
  e.style.setProperty(
    "--progress",
    (Number(e.value) / Number(e.max)) * 100 + "%",
  );
  document.querySelector(`[data-value="${e.dataset.control}"]`).textContent =
    e.value;
  edits.submit(state.selected, e.dataset.control, e.value, true);
});
document.addEventListener("change", async (event) => {
  const e = event.target;
  message("");
  try {
    if (e.dataset.control)
      await edits.submit(state.selected, e.dataset.control, e.value);
    if (e.id === "quick-device") await post("select", { name: e.value });
    if (e.id === "quick-input") {
      const target = e.value,
        monitor = state.selected,
        label = e.selectedOptions[0].textContent;
      if (
        await confirm(
          "切换到 " + label,
          "切换后画面可能暂时消失，请确认该接口已连接设备。",
        )
      )
        await post("control", {
          key: "OP_60_InputSource",
          value: Number(target),
          monitor,
        });
      lastMarkup = "";
      render();
    }
    if (e.id === "quick-scene" && e.value) {
      const id = e.value,
        monitor = state.selected;
      const rows = await post("profile/preview", { id });
      if (
        await confirm(
          "应用场景",
          "预览变化，应用完成后逐项回读确认。",
          rows.filter((r) => r.changed),
        )
      ) {
        if (state.selected !== monitor)
          throw Error("显示器已切换，请重新选择场景");
        const result = await post("profile/apply", { id });
        message(
          result.confirmed ? "场景已应用并回读确认" : "应用失败，已回退原画面",
        );
      }
      lastMarkup = "";
      render();
    }
  } catch (error) {
    message(error.message);
    lastMarkup = "";
    render();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#quick-confirm").open)
    window.redlineWindow?.action("close");
});
window.redlineWindow?.onAppearance((value) => {
  theme = applyAppearance(value);
});
window.redlineWindow?.onQuickOpen(() => {
  document.body.classList.remove("opening");
  requestAnimationFrame(() => document.body.classList.add("opening"));
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () =>
  applyAppearance(theme),
);
theme = applyAppearance(
  (await window.redlineWindow?.getAppearance()) ||
    localStorage.getItem("redline-appearance") ||
    "dark",
);
try {
  state = await (await fetch("/api/state")).json();
  token = state.token;
  render();
  const events = new EventSource("/api/events");
  events.onmessage = (event) => {
    state = JSON.parse(event.data);
    render();
  };
  events.onerror = () => message("本地服务连接中断，请打开控制中心检查连接");
} catch (error) {
  message(error.message);
}
