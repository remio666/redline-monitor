// The small part of the Node API that the control core uses, backed by the
// native host. The core itself is the same source that runs in Node for tests.
const host = globalThis.__host;
const timers = new Map();
let timerId = 0;
const schedule = (fn, ms, repeat, args) => {
  const id = ++timerId;
  timers.set(id, () => {
    if (!repeat) timers.delete(id);
    fn(...args);
  });
  host.SetTimer(id, Math.max(0, Number(ms) || 0), repeat);
  return id;
};
const cancel = (id) => {
  if (timers.delete(id)) host.ClearTimer(id);
};
globalThis.__timer = (id) => timers.get(id)?.();
globalThis.setTimeout = (fn, ms, ...args) => schedule(fn, ms, false, args);
globalThis.setInterval = (fn, ms, ...args) => schedule(fn, ms, true, args);
globalThis.clearTimeout = globalThis.clearInterval = cancel;

const clone = (value) => {
  if (typeof value === "function") throw new Error("DataCloneError");
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map(clone);
  const copy = {};
  for (const key of Object.keys(value)) copy[key] = clone(value[key]);
  return copy;
};
globalThis.structuredClone = clone;

const text = (v) =>
  v instanceof Error
    ? v.stack || v.message
    : typeof v === "string"
      ? v
      : JSON.stringify(v);
globalThis.console = Object.fromEntries(
  ["log", "warn", "error", "info"].map((k) => [
    k,
    (...args) => host.Log(args.map(text).join(" ")),
  ]),
);

globalThis.process = {
  platform: "win32",
  argv: [],
  env: new Proxy(
    {},
    {
      get: (_, key) => host.GetEnv(String(key)) ?? undefined,
      set: (_, key, value) => (host.SetEnv(String(key), String(value)), true),
    },
  ),
  cwd: () => host.Cwd(),
};

export const path = {
  join: (...parts) => {
    const joined = parts.filter(Boolean).join("/").replaceAll("\\", "/");
    const root = joined.match(/^(?:[A-Za-z]:|app:)?\//)?.[0] || "";
    const out = [];
    for (const part of joined.slice(root.length).split("/")) {
      if (!part || part === ".") continue;
      if (part === ".." && out.length && out.at(-1) !== "..") out.pop();
      else out.push(part);
    }
    return root + out.join("/");
  },
  resolve: (...parts) => {
    let full = "";
    for (const part of [host.Cwd(), ...parts])
      full = /^([A-Za-z]:|app:)?[\\/]/.test(part) ? part : full + "/" + part;
    return path.join(full);
  },
  dirname: (p) => p.replaceAll("\\", "/").replace(/\/[^/]*$/, ""),
  basename: (p) => p.replaceAll("\\", "/").split("/").pop(),
};

const located = (file) => (typeof file === "string" ? file : file.href);
export const fs = {
  readFileSync: (file) => host.ReadText(located(file)),
  writeFileSync: (file, value) => host.WriteText(file, String(value)),
  appendFileSync: (file, value) => host.AppendText(file, String(value)),
  existsSync: (file) => host.Exists(file),
  mkdirSync: (file) => host.MakeDirectory(file),
  mkdtempSync: (prefix) => {
    const folder = prefix + host.Uuid().slice(0, 8);
    host.MakeDirectory(folder);
    return folder;
  },
  renameSync: (from, to) => host.Rename(from, to),
  unlinkSync: (file) => host.Remove(file, false, false),
  rmSync: (file, { force = false, recursive = false } = {}) =>
    host.Remove(file, recursive, force),
};
// Only used as `new URL("./file", import.meta.url)`.
globalThis.URL ??= class {
  constructor(relative, base) {
    this.href = path.join(path.dirname(base), relative);
  }
};

export const crypto = { randomUUID: () => host.Uuid() };

export class EventEmitter {
  #listeners = new Map();
  on(name, fn) {
    if (!this.#listeners.has(name)) this.#listeners.set(name, []);
    this.#listeners.get(name).push(fn);
    return this;
  }
  off(name, fn) {
    const list = this.#listeners.get(name) || [];
    this.#listeners.set(
      name,
      list.filter((f) => f !== fn),
    );
    return this;
  }
  emit(name, ...args) {
    const list = this.#listeners.get(name);
    if (!list?.length) return false;
    for (const fn of [...list]) fn.apply(this, args);
    return true;
  }
}

const children = new Map();
globalThis.__child = (id, event, data) => {
  const child = children.get(id);
  if (!child) return;
  if (event === "line") child.stdout.emit("line", data);
  else if (event === "error") child.emit("error", new Error(data));
  else {
    children.delete(id);
    child.emit("exit", Number(data));
  }
};
export function spawn(file, args) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  const id = host.Spawn(file, args.join("\n"));
  children.set(id, child);
  child.stdin = { write: (line) => host.WriteChild(id, line) };
  child.kill = () => host.KillChild(id);
  return child;
}
export const createInterface = ({ input }) => input;
