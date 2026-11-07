import test from "node:test";
import assert from "node:assert/strict";
import { DirectBackend } from "../src/direct.mjs";
test("local settings survive backend recreation without any service connection", async () => {
  const config = {},
    native = {
      request: async (c) => (c.action === "windows" ? { windows: [] } : {}),
    },
    save = () => {};
  const a = new DirectBackend(native, config, save);
  a.selected = "screen";
  await a.call("SetStandbyTimer", ["15"]);
  await a.call("HotKeyEnable", ["1"]);
  await a.call("SetHotKey", ["LuminanceUp", "Ctrl+Alt+Q"]);
  await a.call("SetDayOfWeeks", ["[1,3,5]"]);
  const b = new DirectBackend(native, config, save);
  b.selected = "screen";
  await b.call("GetHotKey");
  await b.call("GetECOModeData");
  assert.equal(
    b.data.GetHotKey.Tag.LuminanceUp.Value.HotKeyValue,
    "Ctrl+Alt+Q",
  );
  assert.equal(b.data.GetECOModeData.Tag.StandbyTimer.Value, 15);
  assert.deepEqual(b.data.GetECOModeData.Tag.DayOfWeeks.Value, [1, 3, 5]);
  for (const [method, args] of [
    ["SetStandbyTimer", ["-1"]],
    ["SetActivationTimer", ["yes"]],
    ["SetDayOfWeeks", ["[9]"]],
    ["SetHourMinute", ["2360"]],
    ["ArrangeWindows", ["unknown", "123"]],
  ])
    await assert.rejects(b.call(method, args));
});
test("unavailable vendor I2C does not prevent standard DDC controls from being read", async () => {
  const b = new DirectBackend(
    {
      request: async (c) => {
        if (c.extended) throw Error("No NVAPI route");
        return { code: 0, Value: 40, MaxValue: 100 };
      },
    },
    {},
    () => {},
  );
  b.target = { index: 0 };
  b.selected = "screen";
  const unavailable = await b.request({
    action: "get",
    extended: true,
    code: 85,
  });
  assert.equal(unavailable.Value, null);
  assert.notEqual(unavailable.code, 0);
  assert.equal((await b.request({ action: "get", code: 16 })).Value, 40);
  await assert.rejects(
    b.request({ action: "set", extended: true, code: 85, value: 1 }),
  );
});
