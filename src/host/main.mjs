// Core entry inside the desktop shell.
import { Controller } from "../controller.mjs";
import { handle, uiState } from "../api.mjs";
const host = globalThis.__host;
const emit = (kind, value) => host.Emit(kind, JSON.stringify(value ?? null));
let controller,
  viewers = 0,
  updateTimer = null,
  hotkeys = "";

globalThis.__start = (dataPath, simulate) => {
  controller = new Controller("app:/", dataPath, { simulate });
  controller.desktop = true;
  controller.on("update", changed);
  controller.on("appSetting", (setting) => emit("setting", setting));
  emit("settings", controller.config.appSettings);
  controller.init().then(changed);
};
function changed() {
  const hot = controller.backend.data.GetHotKey?.Tag;
  if (hot) {
    const keys = hot.HotKeyOn?.Value
      ? Object.values(hot)
          .map((v) => v.Value?.HotKeyValue)
          .filter(Boolean)
      : [];
    if (JSON.stringify(keys) !== hotkeys) {
      hotkeys = JSON.stringify(keys);
      emit("hotkeys", keys);
    }
  }
  // With every window closed nothing is serialised at all.
  if (viewers && updateTimer === null)
    updateTimer = setTimeout(() => {
      updateTimer = null;
      if (viewers) emit("state", uiState(controller));
    }, 60);
}
globalThis.__viewers = (count) => {
  viewers = count;
};
globalThis.__request = (client, id, route, body) => {
  const reply = (value) =>
    emit("reply", { client, id, ...value, state: uiState(controller) });
  Promise.resolve()
    .then(() =>
      route === "state" ? null : handle(controller, route, JSON.parse(body)),
    )
    .then(
      (result) => reply({ ok: true, result }),
      (error) => reply({ ok: false, error: error.message }),
    );
};
globalThis.__hotkey = (keys) => {
  const failed = (error) => controller.log("快捷键未执行", error.message);
  const delta = { "Ctrl+Alt+Up": 5, "Ctrl+Alt+Down": -5 }[keys];
  if (controller.backend.local.hotkeys.enabled && hotkeys.includes(`"${keys}"`))
    controller
      .exclusive(async () => {
        await controller.hotKey(keys);
        await controller.backend.refresh();
        await controller.readNative();
      })
      .catch(failed);
  else if (delta) {
    const c = controller.controls().find((c) => c.key === "OP_10_Luminance");
    if (c?.editable)
      controller
        .write(c.key, Math.max(0, Math.min(c.max, c.value + delta)))
        .catch(failed);
  }
};
globalThis.__hotkeyFailed = (keys) => controller.log("快捷键注册失败", keys);
globalThis.__close = () =>
  (controller ? controller.close() : Promise.resolve()).then(
    () => emit("closed", null),
    (error) => emit("closed", error.message),
  );
