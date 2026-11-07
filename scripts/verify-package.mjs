import fs from "node:fs";
import crypto from "node:crypto";
import asar from "@electron/asar";
const archive = "dist/win-unpacked/resources/app.asar";
const entries = asar.listPackage(archive).map((p) => p.replaceAll("\\", "/"));
const vendor = entries.filter(
  (p) =>
    p.endsWith("/src/gmenu.mjs") ||
    p.endsWith("/src/native/MonitorBridge.exe") ||
    p.endsWith("/src/native/MonitorBridge.cs") ||
    p.includes("DDCHelperLib") ||
    p.includes("Zeasn."),
);
if (vendor.length)
  throw Error("Unexpected vendor content: " + vendor.join(", "));
const pkg = JSON.parse(asar.extractFile(archive, "package.json"));
const source = JSON.parse(fs.readFileSync("package.json"));
if (pkg.version !== source.version || pkg.dependencies?.["@microsoft/signalr"])
  throw Error("Unexpected package version or service dependency");
const required = [
  "src/controller.mjs",
  "src/desktop.cjs",
  "src/server.mjs",
  "src/simulated.mjs",
  "src/profiles.mjs",
  "src/game.mjs",
  "public/panels.js",
  "public/motion.css",
  "public/workspace.js",
  "public/styles.css",
  "public/app.js",
  "public/index.html",
  "src/preload.cjs",
  "src/picture-history.mjs",
  "src/control-queue.mjs",
  "public/picture-history.js",
  "public/control-edits.js",
  "public/quick.html",
  "public/quick.js",
  "public/quick.css",
];
for (const file of required) {
  if (!entries.includes("/" + file))
    throw Error("Missing packaged file: " + file);
  if (!asar.extractFile(archive, file).equals(fs.readFileSync(file)))
    throw Error("Packaged source differs from current source: " + file);
}
const helpers = fs.readdirSync(
  "dist/win-unpacked/resources/app.asar.unpacked/src/native",
);
if (helpers.length !== 1 || helpers[0] !== "DirectMonitorBridge.exe")
  throw Error("Unexpected native helpers");
const filename = `Redline-Monitor-${pkg.version}.exe`;
fs.writeFileSync(
  `dist/Redline-Monitor-${pkg.version}-Simulation.cmd`,
  `@echo off\r\nsetlocal\r\nset "REDLINE_NO_HARDWARE=1"\r\nstart "" "%~dp0${filename}" --simulate\r\nendlocal\r\n`,
);
const hash = crypto
  .createHash("sha256")
  .update(fs.readFileSync("dist/" + filename))
  .digest("hex");
fs.writeFileSync(
  `dist/Redline-Monitor-${pkg.version}.sha256`,
  hash + "  " + filename + "\n",
);
const report = {
  date: new Date().toISOString(),
  version: pkg.version,
  vendorContent: vendor,
  nativeHelpers: helpers,
  requiredFiles: required,
  files: entries.length,
  sha256: hash,
  size: fs.statSync("dist/" + filename).size,
};
if (fs.existsSync("research/package-verification.json")) {
  const previous = JSON.parse(
    fs.readFileSync("research/package-verification.json"),
  );
  const previousFile = `research/package-verification-v${previous.version}.json`;
  if (previous.version !== pkg.version && !fs.existsSync(previousFile))
    fs.copyFileSync("research/package-verification.json", previousFile);
}
fs.writeFileSync(
  "research/package-verification.json",
  JSON.stringify(report, null, 2) + "\n",
);
if (fs.existsSync("research/provenance.json")) {
  const provenance = JSON.parse(fs.readFileSync("research/provenance.json"));
  provenance.independentBackend.helperSha256 = crypto
    .createHash("sha256")
    .update(fs.readFileSync("src/native/DirectMonitorBridge.exe"))
    .digest("hex");
  provenance.independentBackend.portableSha256 = hash;
  fs.writeFileSync(
    "research/provenance.json",
    JSON.stringify(provenance, null, 2) + "\n",
  );
}
console.log(report);
