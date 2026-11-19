import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Controller } from "../src/controller.mjs";

// Hot-plug and re-enumeration: a write must never land on a different monitor
// because a display index was reused after the device list changed.
async function fixture(t) {
  fs.mkdirSync("output/simulation-tests", { recursive: true });
  const folder = fs.mkdtempSync(path.resolve("output/simulation-tests/plug-"));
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
const screen = (c, id) =>
  [...c.native.screens, ...(c.native.detached || [])].find((s) => s.id === id);
const brightness = (c, id) => screen(c, id).values.get("standard:16").Value;
const sets = (c) => c.native.history.filter((r) => r.action === "set").length;

test("re-enumerated index is rejected until refresh rebinds the identity", async (t) => {
  const c = await fixture(t);
  assert.equal(c.selected, "sim:monitor-0");
  c.native.reorder(["sim:monitor-1", "sim:monitor-0"]);
  const before = sets(c);
  await assert.rejects(c.write("OP_10_Luminance", 50), /身份/);
  assert.equal(sets(c), before);
  assert.equal(brightness(c, "sim:monitor-1"), 36);
  assert.equal(brightness(c, "sim:monitor-0"), 36);
  await c.refresh();
  assert.equal(c.selected, "sim:monitor-0");
  assert.equal(c.nativeIndex, 1);
  assert.equal((await c.write("OP_10_Luminance", 50)).confirmed, true);
  assert.equal(brightness(c, "sim:monitor-0"), 50);
  assert.equal(brightness(c, "sim:monitor-1"), 36);
});

test("unplugging the selected monitor never redirects its writes to another screen", async (t) => {
  const c = await fixture(t);
  c.native.unplug("sim:monitor-0");
  const before = sets(c);
  await assert.rejects(c.write("OP_10_Luminance", 60), /身份/);
  await c.refresh();
  assert.equal(c.selected, "sim:monitor-1");
  assert.equal(c.nativeIndex, 0);
  await assert.rejects(
    c.write("OP_10_Luminance", 60, "sim:monitor-0"),
    /显示器已切换/,
  );
  await assert.rejects(c.select("sim:monitor-0"), /不存在/);
  assert.equal(sets(c), before);
  assert.equal(brightness(c, "sim:monitor-1"), 36);
});

test("a queued adjustment is cancelled when its monitor disappears before it runs", async (t) => {
  const c = await fixture(t);
  const pending = c.write("OP_10_Luminance", 70);
  c.native.unplug("sim:monitor-0");
  await assert.rejects(pending, /身份/);
  await c.refresh();
  assert.equal(c.selected, "sim:monitor-1");
  assert.equal(brightness(c, "sim:monitor-1"), 36);
  assert.equal(brightness(c, "sim:monitor-0"), 36);
  assert.equal(c.view().pictures.history.length, 0);
});

test("replugging keeps the current selection and the returned monitor's state", async (t) => {
  const c = await fixture(t);
  await c.write("OP_10_Luminance", 42);
  const snapshot = await c.savePicture("拔出前");
  c.native.unplug("sim:monitor-0");
  await c.refresh();
  await assert.rejects(c.restorePicture("snapshot", snapshot.id), /不匹配/);
  c.native.plug("sim:monitor-0");
  await c.refresh();
  assert.equal(c.selected, "sim:monitor-1");
  assert.equal(c.nativeIndex, 0);
  await c.select("sim:monitor-0");
  assert.equal(c.nativeIndex, 1);
  assert.equal(c.controls().find((v) => v.key === "OP_10_Luminance").value, 42);
  assert.equal(c.view().pictures.snapshots[0].id, snapshot.id);
  assert.equal(brightness(c, "sim:monitor-1"), 36);
});
