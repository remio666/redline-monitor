// Compiles the script host and runs the simulated core suite inside it.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { root, compile, libraries } from "./build-lib.mjs";
const out = path.join(root, "output/host-tests");
fs.mkdirSync(out, { recursive: true });
for (const file of libraries)
  fs.copyFileSync(file, path.join(out, path.basename(file)));
const exe = path.join(out, "HostTests.exe");
compile(
  ["/target:winexe", "/main:HostTests", "/out:" + exe],
  [
    "src/host/ScriptHost.cs",
    "src/native/DirectMonitorBridge.cs",
    "src/native/WindowsHdr.cs",
    "tests/host/HostTests.cs",
  ],
);
for (const entry of ["bridge.mjs", "core.mjs"])
  spawn(exe, [entry], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, REDLINE_NO_HARDWARE: "1" },
  }).on("exit", (code) => {
    if (code) process.exitCode = 1;
  });
