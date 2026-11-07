import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Controller } from "../src/controller.mjs";
import { NativeBridge } from "../src/native.mjs";
async function fixture(t) {
  fs.mkdirSync("output/simulation-tests", { recursive: true });
  const folder = fs.mkdtempSync(path.resolve("output/simulation-tests/case-"));
  const c = new Controller(process.cwd(), folder, { simulate: true });
  t.after(async () => {
    await c.close();
    fs.rmSync(folder, { recursive: true, force: true });
  });
  await c.init();
  assert.equal(c.error, null);
  clearInterval(c.automationTimer);
  clearInterval(c.usageTimer);
  return c;
}
test("test runner prohibits native transport, simulation never starts it", async (t) => {
  assert.equal(process.env.REDLINE_NO_HARDWARE, "1");
  const native = new NativeBridge(process.cwd(), null);
  await assert.rejects(native.start(), /禁止真实硬件/);
  assert.equal(native.process, undefined);
  const c = await fixture(t);
  assert.equal(c.simulated, true);
  assert.equal(c.native.process.simulated, true);
  await c.select("sim:monitor-1");
  assert.equal(c.controls().filter((c) => c.editable).length, 93);
  for (const page of [
    "picture",
    "esports",
    "display",
    "lighting",
    "care",
    "advanced",
  ])
    assert.ok(c.controls().some((c) => c.page === page && c.editable));
});
test("simulated screens isolate brightness, HDR and identity", async (t) => {
  const c = await fixture(t);
  await c.write("OP_10_Luminance", 40);
  await c.select("sim:monitor-1");
  assert.equal(c.controls().find((c) => c.key === "OP_10_Luminance").value, 36);
  await assert.rejects(
    c.native.request({
      action: "set",
      display: 0,
      identity: "sim:monitor-1",
      code: 16,
      value: 50,
    }),
    /身份/,
  );
  await c.invoke("SetMonitorHDR", ["1"]);
  assert.equal(c.native.screens[1].hdr, true);
  assert.equal(c.native.screens[0].hdr, false);
});
test("profile import, preview, rename and export validate against selected capabilities", async (t) => {
  const c = await fixture(t),
    document = {
      format: "redline-profile",
      version: 1,
      profiles: [{ name: "夜间", values: { OP_10_Luminance: 20, Gamma: 1 } }],
    };
  assert.equal((await c.importProfiles(document)).imported, 1);
  const p = c.config.profiles[0];
  assert.equal(c.profilePreview(p.id).filter((d) => d.changed).length, 2);
  assert.equal(c.native.screens[0].values.get("standard:16").Value, 36);
  c.renameProfile(p.id, "夜间排位");
  assert.equal(c.exportProfiles(p.id).profiles[0].name, "夜间排位");
  assert.equal((await c.applyProfile(p.id)).confirmed, true);
  assert.equal(c.controls().find((c) => c.key === "OP_10_Luminance").value, 20);
  await assert.rejects(
    c.importProfiles({
      ...document,
      profiles: [{ name: "bad", values: { OP_D6_PowerMode: 5 } }],
    }),
    /不允许/,
  );
  await assert.rejects(
    c.importProfiles({
      ...document,
      profiles: [{ name: "bad", values: { OP_10_Luminance: 101 } }],
    }),
    /无法导入/,
  );
});
test("profile partial write failure restores all prior settings and clears transaction", async (t) => {
  const c = await fixture(t),
    before = c.hardwareSnapshot();
  c.native.failNext({ action: "set", code: 87 }, "injected write failure");
  const result = await c.exclusive(() =>
    c.applyValues({ OP_10_Luminance: 60, GameColor: 15 }),
  );
  assert.equal(result.rolledBack, true);
  assert.equal(result.confirmed, false);
  assert.deepEqual(c.hardwareSnapshot(), before);
  assert.equal(
    fs.existsSync(path.join(c.dataPath, "profile-recovery.json")),
    false,
  );
});
test("OLED refresh is a command, never a persistent toggle or a profile value", async (t) => {
  const c = await fixture(t);
  await c.select("sim:monitor-1");
  const result = await c.write("EXT_OP_E2A0_36_PixelRefresh", 1);
  assert.equal(result.sent, true);
  assert.equal(result.confirmed, false);
  assert.equal(c.native.screens[1].pixelRefreshes, 1);
  await c.saveProfile("panel");
  assert.equal(
    "EXT_OP_E2A0_36_PixelRefresh" in c.config.profiles[0].values,
    false,
  );
});
test("orientation uses same confirmation and rollback discipline as resolution", async (t) => {
  const c = await fixture(t);
  await c.orientation(90);
  assert.equal(c.native.screens[0].orientation, 90);
  assert.equal(c.view().pendingMode.kind, "orientation");
  await c.revertMode();
  assert.equal(c.native.screens[0].orientation, 0);
  assert.equal(c.pendingMode, null);
});
test("minute precision schedule fires only once in the matching minute", async (t) => {
  const c = await fixture(t);
  await c.serviceSetting("SetHourMinute", ["2359"]);
  await c.serviceSetting("SetDayOfWeeks", ["[0]"]);
  await c.serviceSetting("SetActivationShutdown", ["1"]);
  await c.automationTick(new Date(2026, 9, 18, 23, 58));
  assert.equal(
    c.native.history.filter((r) => r.action === "set" && r.code === 214).length,
    0,
  );
  await c.automationTick(new Date(2026, 9, 18, 23, 59));
  await c.automationTick(new Date(2026, 9, 18, 23, 59, 10));
  assert.equal(
    c.native.history.filter((r) => r.action === "set" && r.code === 214).length,
    1,
  );
});
test("foreground game applies complete lighting/picture profile and exit restores it", async (t) => {
  const c = await fixture(t);
  await c.select("sim:monitor-1");
  const before = c.hardwareSnapshot();
  await c.importProfiles({
    format: "redline-profile",
    version: 1,
    profiles: [
      { name: "电竞灯光", values: { OP_10_Luminance: 45, ForegroundR: 200 } },
    ],
  });
  await c.setGameBinding({
    process: "game-demo.exe",
    profileId: c.config.profiles[0].id,
    enabled: true,
  });
  await c.serviceSetting("GameSyncStart", ["1"]);
  c.native.foreground = "game-demo";
  await c.automationTick();
  assert.equal(c.controls().find((v) => v.key === "ForegroundR").value, 200);
  c.native.foreground = "desktop";
  await c.automationTick();
  assert.deepEqual(c.hardwareSnapshot(), before);
  await c.setGameBinding({ process: "game-demo", remove: true });
  assert.equal(c.backend.local.games.length, 0);
});
test("cached replies are retried until the requested value is visible", async (t) => {
  const c = await fixture(t),
    request = c.native.request.bind(c.native);
  let stale = 2;
  c.native.request = async (command) => {
    const reply = await request(command);
    if (command.action === "get" && command.code === 16 && stale-- > 0)
      return { ...reply, Value: 36 };
    return reply;
  };
  assert.equal((await c.write("OP_10_Luminance", 45)).confirmed, true);
  assert.equal(stale, -1);
});
test("batch validation rejects strings and dangerous controls before any writes", async (t) => {
  const c = await fixture(t);
  const before = c.native.history.filter((r) => r.action === "set").length;
  await assert.rejects(
    c.exclusive(() => c.applyValues({ OP_10_Luminance: "30" })),
    /整数/,
  );
  await assert.rejects(
    c.exclusive(() => c.applyValues({ OP_D6_PowerMode: 5 })),
    /不可用/,
  );
  assert.equal(
    c.native.history.filter((r) => r.action === "set").length,
    before,
  );
});
test("generic orientation interface also requires confirmation and can roll back", async (t) => {
  const c = await fixture(t);
  const result = await c.invoke("SetOrientation", ["180"]);
  assert.equal(result.confirmationRequired, true);
  await c.revertMode();
  assert.equal(c.native.screens[0].orientation, 0);
});
test("closing an active simulated game restores picture and lighting", async (t) => {
  const c = await fixture(t);
  await c.select("sim:monitor-1");
  const before = c.hardwareSnapshot();
  await c.setGameBinding({ process: "game-demo", mode: "11", enabled: true });
  await c.serviceSetting("GameSyncStart", ["1"]);
  c.native.foreground = "game-demo";
  await c.automationTick();
  assert.equal(
    c.controls().find((c) => c.key === "OP_DC_DisplayApplication").value,
    11,
  );
  await c.close();
  assert.deepEqual(c.hardwareSnapshot(), before);
});
