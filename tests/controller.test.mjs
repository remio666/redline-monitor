import test from "node:test";
import assert from "node:assert/strict";
import { Controller } from "../src/controller.mjs";
test("reverting resolution targets the previous mode, then clears pending recovery", async () => {
  const calls = [];
  const fake = {
    pendingMode: { previous: "2560x1440-240Hz", next: "2560x1440-144Hz" },
    dataPath: process.cwd() + "/output/test-recovery",
    backend: { call: async (...a) => calls.push(a) },
    log: () => {},
  };
  await Controller.prototype.revertMode.call(fake);
  assert.deepEqual(calls[0], [
    "SetScreenDisplaySetting",
    ["2560x1440-240Hz"],
    false,
  ]);
  assert.equal(fake.pendingMode, null);
});
test("DCB is read as per-effect booleans rather than opcode 08", async () => {
  const commands = [];
  const fake = {
    nativeIndex: 1,
    native: {
      request: async (c) => {
        commands.push(c);
        return { code: 0, Value: c.code === 35 ? 1 : 0 };
      },
    },
  };
  const v = await Controller.prototype.readDCB.call(fake);
  assert.equal(v.Value, 35);
  assert.deepEqual(
    commands.map((c) => c.code),
    [33, 34, 35, 36, 37, 38],
  );
});
