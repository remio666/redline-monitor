// Downloads the pinned build dependencies from nuget.org into the git-ignored
// tools/nuget folder. Every package is checked against its SHA-512 before use.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "tools/nuget");
const packages = JSON.parse(
  fs.readFileSync(path.join(root, "src/host/packages.json"), "utf8"),
);
fs.mkdirSync(target, { recursive: true });
await Promise.all(
  packages.map(async ({ id, version, sha512 }) => {
    const file = path.join(target, `${id}.${version}.nupkg`),
      folder = path.join(target, id),
      stamp = path.join(folder, ".verified");
    if (fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === sha512)
      return;
    const response = await fetch(
      `https://api.nuget.org/v3-flatcontainer/${id}/${version}/${id}.${version}.nupkg`,
    );
    if (!response.ok) throw Error(`${id}: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const actual = crypto.createHash("sha512").update(bytes).digest("base64");
    if (actual !== sha512) throw Error(`${id}: SHA-512 mismatch ${actual}`);
    fs.writeFileSync(file, bytes);
    fs.mkdirSync(folder, { recursive: true });
    // bsdtar ships with Windows 10 and later and reads zip archives.
    execFileSync(path.join(process.env.SystemRoot, "System32/tar.exe"), [
      "-xf",
      file,
      "-C",
      folder,
    ]);
    fs.rmSync(file);
    fs.writeFileSync(stamp, sha512);
    console.log("verified", id, version);
  }),
);
