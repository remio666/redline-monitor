import test from "node:test";
import assert from "node:assert/strict";
import { parseCapabilities, supportFor } from "../src/protocol.mjs";
import { buildControls } from "../src/controls.mjs";
test("nested capability namespaces do not collide with standard opcodes", () => {
  const caps = parseCapabilities(
    "(model(Test) vcp(10 14(01 05 0B) E2(A0(18(00 01 02) 40(00 01))) F8(E1(12(00 02 05) 71))))",
  );
  assert.equal(caps.model, "Test");
  assert.ok(caps.standard.has(16));
  assert.equal(caps.standard.has(24), false);
  const values = {
    EXT_OP_E2A0_18_LocalDimming: { code: 0, Value: 1, MaxValue: 2 },
    Gamma: { code: 0, Value: 2, MaxValue: 5 },
  };
  const s = supportFor(caps, 0, values),
    cs = buildControls(s, {}, values);
  assert.equal(
    cs.find((c) => c.key === "OP_18_VideoGainDriveGreen").supported,
    false,
  );
  assert.deepEqual(
    cs
      .find((c) => c.key === "EXT_OP_E2A0_18_LocalDimming")
      .options.map((o) => o.value),
    [0, 1, 2],
  );
  assert.deepEqual(
    cs.find((c) => c.key === "Gamma").options.map((o) => o.value),
    [0, 2, 5],
  );
});
test("legacy support bits and known hidden read do not expose unsupported controls", () => {
  const caps = parseCapabilities("(vcp(10 60(0F 11) CA))");
  const values = {
    CleanVision: { code: 0, Value: 3, MaxValue: 3 },
    LowInputLag: { code: 0, Value: 1, MaxValue: 1 },
    OP_CA_OSD: { code: 0, Value: 255, MaxValue: 255 },
  };
  const cs = buildControls(supportFor(caps, 0x100, values), {}, values);
  assert.equal(cs.find((c) => c.key === "LowInputLag").editable, true);
  assert.equal(cs.find((c) => c.key === "CleanVision").editable, true);
  assert.equal(cs.find((c) => c.key === "LightFX").supported, false);
  assert.equal(cs.find((c) => c.key === "OP_CA_OSD").editable, false);
  values.CleanVision = { code: -1, Value: null, MaxValue: 3 };
  assert.equal(
    supportFor(caps, 0, values).find((s) => s.Name === "CleanVision").IsSupport,
    false,
  );
});
