// Checks the built file without running it: the embedded files must equal the
// current sources, and nothing unexpected may be inside.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { libraries, loader, root } from "./build-lib.mjs";
const { version } = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  ),
  filename = `Redline-Monitor-${version}.exe`,
  file = path.join(root, "dist", filename),
  size = fs.statSync(file).size;
const script = `
$assembly=[Reflection.Assembly]::ReflectionOnlyLoadFrom($env:REDLINE_FILE)
$sha=[Security.Cryptography.SHA256]::Create()
$out=foreach($name in $assembly.GetManifestResourceNames()){
  $s=New-Object IO.Compression.DeflateStream($assembly.GetManifestResourceStream($name),[IO.Compression.CompressionMode]::Decompress)
  [pscustomobject]@{name=$name;hash=[BitConverter]::ToString($sha.ComputeHash($s)).Replace('-','').ToLower()}
}
[pscustomobject]@{version=$assembly.GetName().Version.ToString();files=@($out)}|ConvertTo-Json -Depth 4 -Compress`;
const built = JSON.parse(
  execFileSync("powershell", ["-NoProfile", "-Command", script], {
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, REDLINE_FILE: file },
  }),
);
const hash = (f) =>
  crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const source = (name) =>
  name.startsWith("lib/")
    ? libraries.find((f) => path.basename(f) === name.slice(4))
    : name === "native/WebView2Loader.dll"
      ? loader
      : path.join(root, name);
if (built.version !== `${version}.0`)
  throw Error("Version differs: " + built.version);
for (const { name, hash: actual } of built.files) {
  const from = source(name);
  if (!from || !fs.existsSync(from)) throw Error("Unexpected file: " + name);
  if (/gmenu|DDCHelper|Zeasn|server\.mjs/i.test(name))
    throw Error("Must not be shipped: " + name);
  if (hash(from) !== actual) throw Error("Differs from source: " + name);
}
for (const name of [
  "src/host/main.mjs",
  "src/controller.mjs",
  "src/simulated.mjs",
  "public/index.html",
  "public/quick.html",
  "research/api-catalog.json",
])
  if (!built.files.some((f) => f.name === name))
    throw Error("Missing: " + name);
if (
  !fs
    .readFileSync(path.join(root, "public/pages.js"), "utf8")
    .includes(`>${version}<`)
)
  throw Error("The version shown in settings is out of date");
if (size > 4 * 1048576) throw Error("Larger than 4 MB: " + size);
fs.writeFileSync(
  path.join(root, `dist/Redline-Monitor-${version}-Simulation.cmd`),
  `@echo off\r\nset "REDLINE_NO_HARDWARE=1"\r\nstart "" "%~dp0${filename}" --simulate\r\n`,
);
fs.writeFileSync(
  path.join(root, `dist/Redline-Monitor-${version}.sha256`),
  `${hash(file)}  ${filename}\n`,
);
console.log({ version, files: built.files.length, size, sha256: hash(file) });
