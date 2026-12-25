// Builds the single-file desktop application. Nothing is executed here.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { root, compile, libraries, loader } from "./build-lib.mjs";
const { version } = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8"),
);
const work = path.join(root, "output/build"),
  dist = path.join(root, "dist");
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });
fs.mkdirSync(dist, { recursive: true });
const list = (folder, test) =>
  fs
    .readdirSync(path.join(root, folder))
    .filter((f) => test.test(f))
    .map((f) => folder + "/" + f);
const files = [
  ...list("src", /\.(mjs|json)$/).filter((f) => f !== "src/server.mjs"),
  ...list("src/host", /\.mjs$/),
  ...list("public", /\.(html|css|js)$/),
  "research/api-catalog.json",
].map((name) => [name, path.join(root, name)]);
files.push(...libraries.map((file) => ["lib/" + path.basename(file), file]), [
  "native/WebView2Loader.dll",
  loader,
]);
const resources = files.map(([name, file], i) => {
  const packed = path.join(work, i + ".bin");
  fs.writeFileSync(
    packed,
    zlib.deflateRawSync(fs.readFileSync(file), { level: 9 }),
  );
  return `/resource:${packed},${name}`;
});
const info = path.join(work, "Version.cs");
fs.writeFileSync(
  info,
  `[assembly: System.Reflection.AssemblyVersion("${version}.0")]\n[assembly: System.Reflection.AssemblyFileVersion("${version}.0")]\n`,
);
const output = path.join(dist, `Redline-Monitor-${version}.exe`);
compile(
  [
    "/target:winexe",
    "/main:Program",
    "/win32manifest:" + path.join(root, "src/host/app.manifest"),
    "/win32icon:" + path.join(root, "public/icon.ico"),
    "/r:System.Windows.Forms.dll",
    "/r:System.Drawing.dll",
    "/out:" + output,
    ...resources,
    info,
  ],
  [
    "src/host/Program.cs",
    "src/host/Win32.cs",
    "src/host/ScriptHost.cs",
    "src/host/WebWindow.cs",
    "src/host/Shell.cs",
    "src/native/DirectMonitorBridge.cs",
    "src/native/WindowsHdr.cs",
  ],
);
console.log(
  `${path.relative(root, output)}  ${(fs.statSync(output).size / 1048576).toFixed(2)} MB`,
);
