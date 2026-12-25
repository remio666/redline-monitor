// One interface to the core: in-process messages inside the desktop shell,
// HTTP and server-sent events in the browser preview.
const native = window.chrome?.webview;
export const desktop = !!native;
const waiting = new Map();
let sequence = 0,
  token,
  onState = () => {};

export async function request(route, data = {}) {
  if (native) {
    const id = ++sequence;
    const reply = await new Promise((resolve) => {
      waiting.set(id, resolve);
      native.postMessage(JSON.stringify({ kind: "request", id, route, data }));
    });
    onState(reply.state);
    if (!reply.ok) throw new Error(reply.error);
    return reply.result;
  }
  const response = await fetch("/api/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Redline-Token": token },
    body: JSON.stringify(data),
  });
  const reply = await response.json();
  if (reply.state) onState(reply.state);
  if (!response.ok) throw new Error(reply.error || "请求失败");
  return reply.result;
}

export const shell = (message) => native?.postMessage(JSON.stringify(message));
export const windowAction = (action) => shell({ kind: "window", action });

export function saveFile(name, value) {
  const text = JSON.stringify(value, null, 2);
  if (native) return shell({ kind: "save", name, text });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function applyAppearance(choice) {
  const dark =
    choice === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
      : choice !== "light";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export async function connect({ state, appearance, shown = () => {} }) {
  onState = state;
  let choice = "dark";
  const setAppearance = (value) => {
    choice = value;
    applyAppearance(value);
    appearance(value);
  };
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () =>
    applyAppearance(choice),
  );
  if (native) {
    native.addEventListener("message", ({ data }) => {
      if (data.kind === "reply") {
        waiting.get(data.id)?.(data);
        waiting.delete(data.id);
      } else if (data.kind === "state") state(data.state);
      else if (data.kind === "appearance") setAppearance(data.value);
      else if (data.kind === "shown") {
        shown(data.page);
        request("state").catch(() => {});
      }
    });
    shell({ kind: "ready" });
    await request("state");
    return;
  }
  setAppearance(localStorage.getItem("redline-appearance") || "dark");
  const first = await (await fetch("/api/state")).json();
  token = first.token;
  state(first);
  const events = new EventSource("/api/events");
  events.onmessage = (e) => state(JSON.parse(e.data));
  events.onerror = () =>
    state({ ...first, error: "预览服务已停止，请重新运行 npm run simulate" });
}
