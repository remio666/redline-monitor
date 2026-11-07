import test from "node:test";
import assert from "node:assert/strict";
import {
  buildControls,
  nativeRequest,
  validateValue,
  definitions,
} from "../src/controls.mjs";
test("unsupported and unreadable hardware cannot be written", () => {
  const cs = buildControls(
    [{ Name: "OP_10_Luminance", IsSupport: true }],
    {},
    {},
  );
  assert.equal(cs.find((c) => c.key === "OP_10_Luminance").editable, false);
  assert.throws(() =>
    validateValue(
      cs.find((c) => c.key === "LowInputLag"),
      1,
    ),
  );
});
test("ranges, enum holes, and steps are enforced", () => {
  const cs = buildControls(
    [
      { Name: "OP_10_Luminance", IsSupport: true },
      {
        Name: "OP_DC_DisplayApplication",
        IsSupport: true,
        SupportChild: [
          { Name: "Off", value: 0, IsSupport: true },
          { Name: "FPS", value: 11, IsSupport: true },
          { Name: "RTS", value: 12, IsSupport: false },
        ],
      },
    ],
    {
      OP_10_Luminance: { Value: 50, MaxValue: 100, StepValue: 5 },
      OP_DC_DisplayApplication: { Value: 0, MaxValue: 16 },
    },
  );
  const b = cs.find((c) => c.key === "OP_10_Luminance");
  assert.equal(validateValue(b, 55), 55);
  for (const v of [-1, 101, 53, "NaN", Infinity])
    assert.throws(() => validateValue(b, v));
  const g = cs.find((c) => c.key === "OP_DC_DisplayApplication");
  assert.equal(validateValue(g, 11), 11);
  assert.throws(() => validateValue(g, 12));
  assert.throws(() => validateValue(g, 1));
});
test("native errors do not become successful current values", () => {
  const cs = buildControls(
    [{ Name: "LowInputLag", IsSupport: true }],
    { LowInputLag: { Value: 1, MaxValue: 1 } },
    { LowInputLag: { code: -1, Value: 0, MaxValue: 1 } },
  );
  assert.equal(cs.find((c) => c.key === "LowInputLag").editable, false);
});
test("vendor commands preserve the confirmed prefixes and selected monitor", () => {
  const low = definitions.find((c) => c.key === "LowInputLag");
  assert.deepEqual(nativeRequest(low, 1, "set", 0), {
    action: "set",
    display: 1,
    code: 85,
    extended: true,
    pre: 248,
    command: 225,
    value: 0,
  });
  const oled = definitions.find((c) => c.key === "EXT_OP_E2A0_40_AdaptiveSync");
  assert.equal(nativeRequest(oled, 2).pre, 226);
  assert.equal(nativeRequest(oled, 2).command, 160);
});
