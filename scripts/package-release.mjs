import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

if (process.platform !== "win32")
  throw new Error("Windows packaging requires Windows");
const { version } = JSON.parse(fs.readFileSync("package.json", "utf8"));
const executable = `Redline-Monitor-${version}.exe`;
const directory = path.resolve(`dist/release-v${version}`);
fs.mkdirSync(directory, { recursive: true });
const executablePath = path.join(directory, executable);
fs.copyFileSync(path.join("dist", executable), executablePath);
fs.writeFileSync(
  path.join(directory, "Start-Simulation.cmd"),
  `@echo off\r\nsetlocal\r\nset "REDLINE_NO_HARDWARE=1"\r\nstart "" "%~dp0${executable}" --simulate\r\nendlocal\r\n`,
);
for (const file of [
  "README.md",
  "LICENSE",
  "THIRD-PARTY-NOTICES.txt",
  "CHANGELOG.md",
])
  fs.copyFileSync(file, path.join(directory, file));
const checksum = (file) =>
  crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
fs.writeFileSync(
  path.join(directory, "SHA256SUMS.txt"),
  `${checksum(executablePath)}  ${executable}\n`,
);
const zip = path.resolve(`dist/Redline-Monitor-${version}-Windows-x64.zip`);
execFileSync(
  "powershell",
  [
    "-NoProfile",
    "-Command",
    "Compress-Archive -Path (Join-Path $env:REDLINE_RELEASE_DIR '*') -DestinationPath $env:REDLINE_RELEASE_ZIP -Force",
  ],
  {
    windowsHide: true,
    env: {
      ...process.env,
      REDLINE_RELEASE_DIR: directory,
      REDLINE_RELEASE_ZIP: zip,
    },
  },
);
fs.writeFileSync(`${zip}.sha256`, `${checksum(zip)}  ${path.basename(zip)}\n`);
console.log(
  JSON.stringify({ zip, sha256: checksum(zip), bytes: fs.statSync(zip).size }),
);
