import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Controller } from "../src/controller.mjs";
function fixture(t) {
  fs.mkdirSync("output/hdr-unit-tests", { recursive: true });
  const folder = fs.mkdtempSync(path.resolve("output/hdr-unit-tests/case-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const windows = {
    Supported: true,
    Enabled: false,
    WideColorEnabled: true,
    api: "HDR state (15/16)",
  };
  const hardware = { HDRMode: 0, Gamma: 2, OP_10_Luminance: 36 };
  const calls = [];
  const c = {
    selected: "monitor",
    dataPath: folder,
    controls: () =>
      Object.entries(hardware).map(([key, value]) => ({
        key,
        value,
        editable: true,
      })),
    refreshHardwareWhenReady: async () => {},
    writeOne: async (key, value) => {
      hardware[key] = value;
    },
    log: () => {},
  };
  c.backend = {
    data: {
      GetDisPlay: { Tag: { DisPlay: { MonitorHDR: { Value: windows } } } },
    },
    display: async () => {},
    call: async (method, args) => {
      calls.push(args[0]);
      windows.Enabled = args[0] === "1";
      hardware.HDRMode = 1;
      hardware.Gamma = 0;
      hardware.OP_10_Luminance = 100;
    },
  };
  c.restoreHDRSnapshot = (s) =>
    Controller.prototype.restoreHDRSnapshot.call(c, s);
  return { c, windows, hardware, calls, folder };
}
test("HDR transition failure restores the actual HDR flag and dependent hardware, not WCG", async (t) => {
  const f = fixture(t),
    call = f.c.backend.call;
  let fail = true;
  f.c.backend.call = async (...args) => {
    await call(...args);
    if (fail) {
      fail = false;
      throw Error("display transition failed");
    }
  };
  await assert.rejects(
    Controller.prototype.setSystemHDR.call(f.c, "1"),
    /已按保存的基线恢复/,
  );
  assert.deepEqual(f.calls, ["1", "0"]);
  assert.equal(f.windows.Enabled, false);
  assert.equal(f.windows.WideColorEnabled, true);
  assert.deepEqual(f.hardware, { HDRMode: 0, Gamma: 2, OP_10_Luminance: 36 });
  assert.equal(fs.existsSync(path.join(f.folder, "hdr-recovery.json")), false);
});
test("requesting the current HDR state does not send a display mutation", async (t) => {
  const f = fixture(t);
  const result = await Controller.prototype.setSystemHDR.call(f.c, "0");
  assert.equal(result.confirmed, true);
  assert.deepEqual(f.calls, []);
  assert.equal(f.hardware.OP_10_Luminance, 36);
});
test("HDR recovery never writes a different monitor identity", async (t) => {
  const f = fixture(t);
  await assert.rejects(
    f.c.restoreHDRSnapshot({
      monitor: "other",
      windows: { Enabled: true },
      hardware: {},
    }),
    /身份不匹配/,
  );
  assert.deepEqual(f.calls, []);
});
