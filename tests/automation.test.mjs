import test from "node:test";
import assert from "node:assert/strict";
import { Controller } from "../src/controller.mjs";
function fixture() {
  const writes = [],
    requests = [],
    local = { eco: {}, gameSync: false, games: [] };
  let idle = 0,
    foreground = "desktop";
  const c = {
    selected: "monitor-a",
    backend: { connected: true, local },
    controls: () => [
      {
        key: "OP_D6_PowerMode",
        editable: true,
        value: 1,
        options: [{ value: 1 }, { value: 4 }, { value: 5 }],
      },
      { key: "OP_DC_DisplayApplication", editable: true, value: 0 },
    ],
    native: {
      request: async (command) => {
        requests.push(command);
        return command.action === "idle"
          ? { idleSeconds: idle }
          : { name: foreground };
      },
    },
    exclusive: async (f) => f(),
    writeOne: async (key, value) => {
      writes.push([key, value]);
      return { confirmed: true };
    },
    save: () => {},
  };
  return {
    c,
    local,
    writes,
    requests,
    setIdle: (n) => (idle = n),
    setForeground: (s) => (foreground = s),
    tick: () =>
      Controller.prototype.automationTick.call(c, new Date(2026, 9, 17, 12, 5)),
  };
}
test("automation is inert by default and zero wait does not power off immediately", async () => {
  const f = fixture();
  await f.tick();
  assert.equal(f.requests.length, 0);
  f.local.eco.ActivationTimer = true;
  f.setIdle(99999);
  await f.tick();
  assert.deepEqual(f.writes, []);
});
test("idle standby is issued once and input restores prior power on the same monitor", async () => {
  const f = fixture();
  f.local.eco = { ActivationTimer: true, StandbyTimer: 1 };
  f.setIdle(61);
  await f.tick();
  await f.tick();
  assert.deepEqual(f.writes, [["OP_D6_PowerMode", 4]]);
  f.setIdle(0);
  await f.tick();
  assert.deepEqual(f.writes.at(-1), ["OP_D6_PowerMode", 1]);
  assert.equal(f.c.sleepState, null);
});
test("busy and pending mode block automation", async () => {
  const f = fixture();
  f.local.gameSync = true;
  f.c.busy = true;
  await f.tick();
  assert.equal(f.requests.length, 0);
  f.c.busy = false;
  f.c.pendingMode = {};
  await f.tick();
  assert.equal(f.requests.length, 0);
});
