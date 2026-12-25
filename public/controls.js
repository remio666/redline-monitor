import { escape } from "./dom.js";
import { notes, optionNames } from "./catalog.js";

export const phases = {
  waiting: "等待应用",
  applying: "正在应用",
  confirmed: "显示器已确认",
  error: "未生效",
};
// Segments share one width, so the longest name decides whether they fit.
const width = (text) =>
  [...text].reduce((n, c) => n + (c < "\u0100" ? 0.55 : 1), 0);
const shortOptions = (options) =>
  options.length <= 6 &&
  options.length * Math.max(...options.map((o) => width(o.label) + 2)) <= 30;

export function optionsOf(c) {
  if (c.options.length)
    return c.options.map((o) => ({
      ...o,
      label: optionNames[o.label] || o.label,
    }));
  if (c.editable && c.max <= 5)
    return Array.from({ length: c.max + 1 }, (_, value) => ({
      value,
      label: c.max === 1 ? (value ? "开启" : "关闭") : String(value),
    }));
  return [];
}
// The option values are the monitor's own (0/1, 1/2, ...), so look at the names.
export const switchOf = (options) => {
  const on = options.find((o) => /^(开启|On)$/i.test(o.label)),
    off = options.find((o) => /^(关闭|Off)$/i.test(o.label));
  return options.length === 2 && on && off ? { on, off } : null;
};

export const segments = (items, selected, attr, disabled = "", label = "") => {
  const index = items.findIndex((o) => String(o.value) === String(selected));
  return `<div class="segments" role="radiogroup" aria-label="${escape(label)}" style="--n:${items.length};--i:${Math.max(0, index)}" ${index < 0 ? "data-none" : ""}>${items.map((o) => `<button type="button" role="radio" aria-checked="${String(o.value) === String(selected)}" ${attr} data-value="${escape(o.value)}" ${disabled}>${escape(o.label)}</button>`).join("")}</div>`;
};
export const select = (items, selected, attrs) =>
  `<select ${attrs}><button><selectedcontent></selectedcontent></button>${items.map((o) => `<option value="${escape(o.value)}" ${String(o.value) === String(selected) ? "selected" : ""} ${o.disabled ? "disabled" : ""}>${escape(o.label)}</option>`).join("")}</select>`;
export const toggle = (on, attrs, label) =>
  `<button type="button" class="switch" role="switch" aria-checked="${!!on}" aria-label="${escape(label)}" ${attrs}><i></i></button>`;

export function ruler(c, value, disabled) {
  const steps = c.max / c.step,
    ticks = steps <= 60 ? steps : 50;
  return `<div class="ruler" style="--p:${c.max ? (value / c.max) * 100 : 0}%;--tick:${100 / ticks}%"><i class="ticks"></i><i class="ticks lit"></i><i class="needle"></i><input type="range" min="0" max="${c.max}" step="${c.step}" value="${value}" data-range="${c.key}" aria-label="${escape(c.label)}" ${disabled}></div>`;
}

// One setting as one line: name, control, value.
export function row(c, state, edits, { name = c.label } = {}) {
  if (!c) return "";
  const value = edits.value(state, c),
    phase = edits.phase(state, c.key),
    options = optionsOf(c),
    risky = c.command || c.confirm || /PowerMode|InputSource|OSD/.test(c.key),
    disabled =
      !c.editable ||
      state.pendingMode ||
      (state.busy && (state.busyKind !== "controls" || risky))
        ? "disabled"
        : "";
  let body,
    kind = "wide",
    end = "";
  if (c.command) {
    kind = "side";
    body = `<button class="button" data-command="${c.key}" ${disabled}>开始像素刷新</button>`;
  } else if (!c.editable) {
    kind = "side";
    body = `<span class="muted">${escape(c.reason || "暂不可调")}</span>`;
  } else if (switchOf(options)) {
    kind = "side";
    body = toggle(
      Number(value) === Number(switchOf(options).on.value),
      `data-switch="${c.key}" ${disabled}`,
      c.label,
    );
  } else if (options.length) {
    kind = "side";
    body = shortOptions(options)
      ? segments(options, value, `data-option="${c.key}"`, disabled, c.label)
      : select(
          options,
          value,
          `data-choice="${c.key}" aria-label="${escape(c.label)}" ${disabled}`,
        );
  } else {
    body = ruler(c, value, disabled);
    end = `<input class="number" data-number="${c.key}" inputmode="numeric" value="${value}" aria-label="${escape(c.label)}数值" ${disabled}>`;
  }
  const note = notes[c.key];
  return `<div class="row ${kind}" data-k="${c.key}" data-setting="${c.key}" data-phase="${phase}"><div class="row-name"><span>${escape(name)}</span>${note ? `<small>${escape(note)}</small>` : ""}</div>${body}${end}<span class="row-state" role="status" title="${phases[phase] || ""}">${phases[phase] || ""}</span></div>`;
}
