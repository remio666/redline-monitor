import fs from "node:fs";
import { spawnSync } from "node:child_process";
const files = fs
  .readdirSync("tests")
  .filter((f) => f.endsWith(".test.mjs"))
  .map((f) => "tests/" + f);
const result = spawnSync(process.execPath, ["--test", ...files], {
  stdio: "inherit",
  env: { ...process.env, REDLINE_NO_HARDWARE: "1" },
});
process.exitCode = result.status ?? 1;
