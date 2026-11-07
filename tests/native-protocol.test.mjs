import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
test(
  "production native packet decoder rejects corruption and mismatched replies",
  { skip: process.platform !== "win32" },
  () => {
    fs.mkdirSync("output/native-tests", { recursive: true });
    const output = path.resolve("output/native-tests/ProtocolTests.exe");
    const compiler = path.join(
      process.env.WINDIR,
      "Microsoft.NET/Framework64/v4.0.30319/csc.exe",
    );
    execFileSync(
      compiler,
      [
        "/nologo",
        "/platform:x64",
        "/target:exe",
        "/main:NativeProtocolTests",
        "/r:System.Web.Extensions.dll",
        "/out:" + output,
        ...[
          "src/native/DirectMonitorBridge.cs",
          "src/native/WindowsHdr.cs",
          "tests/NativeProtocolTests.cs",
        ].map((p) => path.resolve(p)),
      ],
      { windowsHide: true },
    );
    const result = JSON.parse(
      execFileSync(output, { encoding: "utf8", windowsHide: true }),
    );
    assert.equal(result.support.Value, 0xdd3f);
    assert.equal(result.low.Value, 1);
    assert.equal(result.low.MaxValue, 1);
    for (const key of [
      "wrongOpcode",
      "wrongSupport",
      "damaged",
      "shortReply",
      "truncated",
    ])
      assert.notEqual(result[key].code, 0, key);
    assert.equal(result.damaged.code, -10002);
    assert.deepEqual(
      result.packet.slice(0, 8),
      [0x51, 0x86, 3, 248, 225, 85, 0, 0],
    );
    assert.equal(
      result.packet.reduce((crc, b) => crc ^ b, 0x6e),
      0,
    );
  },
);
