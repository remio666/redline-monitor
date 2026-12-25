import { $, escape, morph, isDragging } from "./dom.js";
import { icon, needsConfirm } from "./catalog.js";
import { ControlEdits } from "./edits.js";
import { row } from "./controls.js";
import { picture, sceneArt, sceneStyle } from "./scene-art.js";
import { connect, request, shell, windowAction } from "./transport.js";

const panel = $("#panel");
let state,
  message = "",
  question = null,
  timer;
document.body.insertAdjacentHTML("afterbegin", sceneArt);
const post = (route, data) =>
  request(route, { monitor: state?.selected, ...data });
const say = (text) => {
  message = text;
  clearTimeout(timer);
  timer = setTimeout(() => ((message = ""), draw()), 4000);
  draw();
};
const edits = new ControlEdits({
  post: (payload) => post("control", payload),
  changed: () => draw(),
  failed: (error) => say(error.message),
});
const find = (key) => state.controls.find((c) => c.key === key);
let frame;
function draw() {
  frame ??= requestAnimationFrame(() => {
    frame = null;
    paint();
  });
}
function paint() {
  if (!state) return;
  const latest = state.pictures.history?.find((h) => !h.undoneAt),
    disabled = state.busy ? "disabled" : "";
  const scene = (p) => {
    const read = (key) =>
      key in p.values ? { value: p.values[key], max: find(key)?.max } : null;
    return `<button class="scene-tile" data-k="${p.id}" data-scene="${p.id}" ${disabled}>${picture(sceneStyle(read))}<b>${escape(p.name)}</b></button>`;
  };
  morph(
    panel,
    question
      ? `<section class="question" data-k="question"><b>${escape(question.title)}</b><p>${escape(question.text)}</p><footer><button class="button" data-answer="">取消</button><button class="button primary" data-answer="yes">切换</button></footer></section>`
      : `<header data-k="header">${state.devices.length > 1 ? `<select id="device" aria-label="当前显示器" ${disabled}><button><selectedcontent></selectedcontent></button>${state.devices.map((d) => `<option value="${escape(d.id)}" ${d.id === state.selected ? "selected" : ""}>${escape(d.name)}</option>`).join("")}</select>` : `<b>${escape(state.devices[0]?.name || "未连接显示器")}</b>`}<button class="tool" data-do="undo" aria-label="撤销" title="${latest ? "撤销：" + escape(latest.label) : "没有可撤销的调整"}" ${latest && !state.busy ? "" : "disabled"}>${icon("undo")}</button></header>
${state.error ? `<p class="problem" data-k="problem">${escape(state.error)}<button class="link" data-do="refresh">重新连接</button></p>` : ""}
<section data-k="rows">${row(find("OP_10_Luminance"), state, edits)}${row(find("OP_62_AudioSpeakerVolume"), state, edits, { name: "音量" })}${row(find("OP_60_InputSource"), state, edits)}</section>
${state.profiles.length ? `<section class="scene-strip" data-k="scenes">${state.profiles.map(scene).join("")}</section>` : ""}
<footer data-k="footer"><span role="status">${escape(message || (state.simulated ? "模拟模式" : ""))}</span><button class="link" data-window="main">控制中心</button><button class="link" data-window="quit">退出</button></footer>`,
  );
}
const run = async (work) => {
  try {
    await work();
  } catch (error) {
    say(error.message);
    panel.__html = null;
  }
};
const ask = (title, text) =>
  new Promise((resolve) => {
    question = { title, text, resolve };
    draw();
  });
function answer(value) {
  const { resolve } = question;
  question = null;
  draw();
  resolve(value);
}
async function setControl(key, value, delayed) {
  if (!needsConfirm[key])
    return edits.submit(state.selected, key, value, delayed);
  const label = find(key).options.find(
    (o) => String(o.value) === String(value),
  )?.label;
  if (await ask(`切换到“${label}”？`, needsConfirm[key]))
    await post("control", { key, value: Number(value) });
}
const undo = async () => {
  const latest = state.pictures.history?.find((h) => !h.undoneAt);
  if (!latest || edits.pending(state.selected)) return;
  await post("picture/restore", { kind: "undo", id: latest.id });
  say(`已撤销：${latest.label}`);
};
document.addEventListener("click", (event) => {
  const el = event.target.closest("button");
  if (!el || el.disabled) return;
  const d = el.dataset;
  if (d.window) windowAction(d.window);
  else if (d.answer !== undefined) answer(d.answer === "yes");
  else if (d.do === "undo") run(undo);
  else if (d.do === "refresh") run(() => post("refresh"));
  else if (d.option && el.getAttribute("aria-checked") !== "true")
    run(() => setControl(d.option, d.value));
  else if (d.scene)
    run(async () => {
      const { name } = state.profiles.find((p) => p.id === d.scene),
        result = await post("profile/apply", { id: d.scene });
      say(result.confirmed ? `已切换到“${name}”` : "没有应用成功，画面已恢复");
    });
});
document.addEventListener("input", ({ target: el }) => {
  if (!el.dataset.range) return;
  const c = find(el.dataset.range);
  el.parentElement.style.setProperty("--p", (el.value / c.max) * 100 + "%");
  el.closest(".row").querySelector(".number").value = el.value;
  run(() => setControl(c.key, el.value, true));
});
document.addEventListener("change", ({ target: el }) => {
  if (el.id === "device") run(() => post("select", { name: el.value }));
  else if (el.dataset.range) run(() => setControl(el.dataset.range, el.value));
  else if (el.dataset.choice)
    run(() => setControl(el.dataset.choice, el.value));
  else if (el.dataset.number) {
    const c = find(el.dataset.number),
      n = Math.round(Number(el.value) / c.step) * c.step;
    if (Number.isFinite(n) && el.value.trim() !== "")
      run(() => setControl(c.key, Math.max(0, Math.min(c.max, n))));
    panel.__html = null;
    draw();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (question) answer(false);
  else windowAction("close");
});
new ResizeObserver(() =>
  shell({
    kind: "height",
    value: Math.ceil(panel.getBoundingClientRect().height),
  }),
).observe(panel);
connect({
  state(next) {
    state = next;
    if (!isDragging()) draw();
  },
  appearance() {},
  shown() {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      panel.animate(
        [
          { opacity: 0, transform: "translateY(18px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
  },
}).catch((error) => (panel.textContent = error.message));
