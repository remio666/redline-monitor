export const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const $ = (selector, root = document) => root.querySelector(selector);

// Updates `parent` to match `html` while keeping existing elements, so focus,
// typed text, scroll positions and running transitions survive every update.
const template = document.createElement("template");
let dragging = null;
addEventListener("pointerdown", (e) => {
  if (e.target.type === "range") dragging = e.target;
});
for (const type of ["pointerup", "pointercancel", "blur"])
  addEventListener(type, () => (dragging = null));
export const isDragging = () => !!dragging;

export function morph(parent, html) {
  if (parent.__html === html) return;
  parent.__html = html;
  template.innerHTML = html;
  children(parent, template.content);
}
function children(from, to) {
  const keyed = new Map();
  for (const el of from.children)
    if (el.dataset?.k) keyed.set(el.dataset.k, el);
  let cursor = from.firstChild;
  for (const next of [...to.childNodes]) {
    const key = next.dataset?.k;
    let match = key ? keyed.get(key) : cursor;
    if (!key) while (match && match.dataset?.k) match = match.nextSibling;
    if (match && match.nodeName === next.nodeName) {
      if (match !== cursor) from.insertBefore(match, cursor);
      else cursor = cursor.nextSibling;
      node(match, next);
    } else from.insertBefore(next, cursor);
  }
  while (cursor) {
    const next = cursor.nextSibling;
    cursor.remove();
    cursor = next;
  }
}
function node(from, to) {
  if (from.nodeType !== 1) {
    if (from.data !== to.data) from.data = to.data;
    return;
  }
  for (const { name, value } of [...to.attributes])
    if (from.getAttribute(name) !== value) from.setAttribute(name, value);
  for (const { name } of [...from.attributes])
    if (!to.hasAttribute(name) && name !== "open") from.removeAttribute(name);
  children(from, to);
  const typing =
    from === document.activeElement &&
    !["range", "checkbox"].includes(from.type);
  if (/^(INPUT|SELECT)$/.test(from.nodeName) && from !== dragging && !typing) {
    // Form drafts have no value attribute and stay as the person left them.
    if (from.type === "checkbox") {
      if (!to.dataset.draft) from.checked = to.checked;
    } else if (!to.dataset.draft && from.value !== to.value)
      from.value = to.value;
  }
}
