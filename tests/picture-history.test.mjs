import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Controller } from "../src/controller.mjs";
import { PictureHistory } from "../src/picture-history.mjs";
import { createApp } from "../src/server.mjs";
async function fixture(t) {
  fs.mkdirSync("output/history-tests", { recursive: true });
  const folder = fs.mkdtempSync(path.resolve("output/history-tests/case-"));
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
const brightness = (c) =>
  c.controls().find((v) => v.key === "OP_10_Luminance").value;
test("snapshot preview includes parameters currently unreadable instead of hiding them", async (t) => {
  const c = await fixture(t),
    snapshot = await c.savePicture("baseline");
  c.nativeValues.OP_10_Luminance = { code: -1, Value: null, MaxValue: 0 };
  const change = c
    .picturePreview("snapshot", snapshot.id)
    .find((d) => d.key === "OP_10_Luminance");
  assert.equal(change.previous, null);
  assert.equal(change.next, 36);
});
test("exit waits for an active transaction and rejects additional changes", async (t) => {
  const c = await fixture(t);
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const operation = c.exclusive(async () => {
    await gate;
    await c.writeOne("OP_10_Luminance", 45);
  });
  let closed = false;
  const closing = c.close().then(() => {
    closed = true;
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(closed, false);
  await assert.rejects(c.write("OP_10_Luminance", 50), /退出/);
  release();
  await operation;
  await closing;
  assert.equal(closed, true);
  assert.equal(brightness(c), 45);
});
test("saving a per-monitor snapshot only reads, excludes commands, persists across sessions", async (t) => {
  const c = await fixture(t);
  const before = c.native.history.filter((r) => r.action === "set").length;
  const s = await c.savePicture("满意画面");
  assert.equal(
    c.native.history.filter((r) => r.action === "set").length,
    before,
  );
  assert.equal(s.hardware.OP_10_Luminance, 36);
  assert.equal(s.windows.Enabled, false);
  for (const key of Object.keys(s.hardware))
    assert.doesNotMatch(key, /PowerMode|InputSource|PixelRefresh|OSDLanguage/);
  const persisted = new PictureHistory(c.dataPath);
  assert.equal(persisted.view(c.selected).snapshots[0].id, s.id);
  await c.select("sim:monitor-1");
  assert.equal(c.view().pictures.snapshots.length, 0);
  await assert.rejects(c.restorePicture("snapshot", s.id), /不匹配/);
});
test("snapshot restores Windows HDR and dependent brightness/Gamma, and restoration itself is undoable", async (t) => {
  const c = await fixture(t);
  const original = c.screenState();
  const s = await c.savePicture("SDR");
  await c.invoke("SetMonitorHDR", ["1"]);
  const hdr = c.screenState();
  assert.equal(hdr.windows.Enabled, true);
  assert.ok(
    c.picturePreview("snapshot", s.id).some((d) => d.key === "windowsHDR"),
  );
  await c.restorePicture("snapshot", s.id);
  assert.deepEqual(c.screenState(), original);
  assert.equal(
    fs.existsSync(path.join(c.dataPath, "picture-recovery.json")),
    false,
  );
  const entry = c.pictures.latest(c.selected);
  await c.restorePicture("undo", entry.id);
  assert.deepEqual(c.screenState(), hdr);
  assert.ok(c.view().pictures.history.find((h) => h.id === entry.id).undoneAt);
});
test("rapid slider requests coalesce and report only the last value as confirmed for its caller", async (t) => {
  const c = await fixture(t);
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, i) => c.write("OP_10_Luminance", 40 + i)),
  );
  assert.equal(brightness(c), 69);
  const writes = c.native.history.filter(
    (r) => r.action === "set" && r.code === 16,
  );
  assert.equal(writes.length, 1);
  assert.ok(results.slice(0, -1).every((r) => r.superseded && !r.confirmed));
  assert.equal(results.at(-1).superseded, false);
  assert.equal(c.view().busy, false);
  assert.equal(c.pictures.latest(c.selected).changes[0].previous, 36);
  await c.restorePicture("undo", c.pictures.latest(c.selected).id);
  assert.equal(brightness(c), 36);
});
test("in-flight writes retain the final queued value, other controls enqueue, and selection is isolated", async (t) => {
  const c = await fixture(t),
    request = c.native.request.bind(c.native);
  let release, entered;
  const started = new Promise((r) => (entered = r));
  const gate = new Promise((r) => (release = r));
  let first = true;
  c.native.request = async (command) => {
    if (first && command.action === "set" && command.code === 16) {
      first = false;
      entered();
      await gate;
    }
    return request(command);
  };
  const firstWrite = c.write("OP_10_Luminance", 50);
  await started;
  const a = c.write("OP_10_Luminance", 60),
    b = c.write("OP_10_Luminance", 70),
    other = c.write("OP_12_Contrast", 65);
  assert.equal(c.view().busyKind, "controls");
  await assert.rejects(c.select("sim:monitor-1"), /正在/);
  await assert.rejects(
    c.write("OP_10_Luminance", 80, "sim:monitor-1"),
    /已切换/,
  );
  release();
  await Promise.all([firstWrite, a, b, other]);
  assert.equal(brightness(c), 70);
  assert.equal(c.controls().find((v) => v.key === "OP_12_Contrast").value, 65);
  const writes = c.native.history.filter(
    (r) => r.action === "set" && r.code === 16,
  );
  assert.deepEqual(
    writes.map((w) => w.value),
    [50, 70],
  );
});
test("consecutive gestures merge, undo order is enforced and older adjustments remain undoable", async (t) => {
  const c = await fixture(t);
  await c.write("OP_10_Luminance", 40);
  await c.write("OP_10_Luminance", 50);
  assert.equal(c.view().pictures.history.length, 1);
  const first = c.pictures.latest(c.selected);
  await c.write("OP_12_Contrast", 65);
  await assert.rejects(c.restorePicture("undo", first.id), /最近/);
  await c.restorePicture("undo", c.pictures.latest(c.selected).id);
  assert.equal(brightness(c), 50);
  await c.restorePicture("undo", c.pictures.latest(c.selected).id);
  assert.equal(brightness(c), 36);
});
test("failed queued writes cancel pending work without claiming success or creating history", async (t) => {
  const c = await fixture(t);
  c.native.failNext({ action: "set", code: 16 }, "queue failure");
  const results = await Promise.allSettled([
    c.write("OP_10_Luminance", 50),
    c.write("OP_12_Contrast", 60),
  ]);
  assert.ok(results.every((r) => r.status === "rejected"));
  assert.equal(brightness(c), 36);
  assert.equal(c.view().busy, false);
  assert.equal(c.view().pictures.history.length, 0);
  assert.equal(
    c.native.history.filter((r) => r.action === "set" && r.code === 18).length,
    0,
  );
});
test("partial snapshot restoration failure rolls back to the exact pre-operation picture", async (t) => {
  const c = await fixture(t),
    s = await c.savePicture("original");
  await c.write("OP_10_Luminance", 60);
  await c.write("Gamma", 1);
  const before = c.screenState();
  c.native.failNext(
    { action: "set", extended: true, code: 18 },
    "restore failure",
  );
  await assert.rejects(c.restorePicture("snapshot", s.id), /已恢复操作前/);
  assert.deepEqual(c.screenState(), before);
  assert.equal(
    fs.existsSync(path.join(c.dataPath, "picture-recovery.json")),
    false,
  );
});
test("failed rollback keeps a recovery journal, and simulated restart restores it", async (t) => {
  const c = await fixture(t),
    s = await c.savePicture("original");
  await c.write("OP_10_Luminance", 65);
  await c.write("Gamma", 1);
  const before = c.screenState(),
    original = c.restoreHDRSnapshot.bind(c);
  c.restoreHDRSnapshot = async () => {
    throw Error("offline");
  };
  await assert.rejects(c.restorePicture("snapshot", s.id), /恢复未完成/);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(c.dataPath, "picture-recovery.json"))),
    before,
  );
  c.restoreHDRSnapshot = original;
  const recovered = new Controller(process.cwd(), c.dataPath, {
    simulate: true,
  });
  try {
    await recovered.init();
    assert.equal(recovered.error, null);
    assert.deepEqual(recovered.screenState(), before);
  } finally {
    await recovered.close();
  }
  assert.equal(
    fs.existsSync(path.join(c.dataPath, "picture-recovery.json")),
    false,
  );
});
test("invalid snapshot names and stale device HTTP requests cannot mutate a picture", async (t) => {
  const c = await fixture(t);
  await assert.rejects(c.savePicture(" "), /名称/);
  await assert.rejects(c.savePicture("x".repeat(51)), /名称/);
  const runtime = await createApp({
    port: 0,
    simulate: true,
    dataPath: path.join(c.dataPath, "server"),
  });
  try {
    await runtime.ready;
    const state = await (await fetch(runtime.url + "/api/state")).json();
    const send = (route, data) =>
      fetch(runtime.url + "/api/" + route, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Redline-Token": state.token,
        },
        body: JSON.stringify(data),
      });
    assert.equal(
      (await send("picture/save", { name: "bad", monitor: "sim:monitor-1" }))
        .status,
      400,
    );
    assert.equal(
      (
        await send("control", {
          key: "OP_10_Luminance",
          value: 90,
          monitor: "sim:monitor-1",
        })
      ).status,
      400,
    );
    runtime.controller.desktop = true;
    assert.equal(
      (await send("app-setting", { key: "closeToTray", value: true })).status,
      200,
    );
    assert.equal(
      (await send("app-setting", { key: "runAtStartup", value: true })).status,
      400,
    );
    assert.equal(brightness(runtime.controller), 36);
  } finally {
    await runtime.close();
  }
});
