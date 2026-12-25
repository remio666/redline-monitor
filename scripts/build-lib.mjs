import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const nuget = path.join(root, "tools/nuget");
export const libraries = [
  "jint/lib/net462/Jint.dll",
  "acornima/lib/net462/Acornima.dll",
  "system.memory/lib/net461/System.Memory.dll",
  "system.buffers/lib/net461/System.Buffers.dll",
  "system.numerics.vectors/lib/net46/System.Numerics.Vectors.dll",
  "system.runtime.compilerservices.unsafe/lib/net461/System.Runtime.CompilerServices.Unsafe.dll",
  "microsoft.web.webview2/lib/net462/Microsoft.Web.WebView2.Core.dll",
  "microsoft.web.webview2/lib/net462/Microsoft.Web.WebView2.WinForms.dll",
].map((p) => path.join(nuget, p));
export const loader = path.join(
  nuget,
  "microsoft.web.webview2/runtimes/win-x64/native/WebView2Loader.dll",
);
export function compile(args, sources) {
  const framework = path.join(
    process.env.WINDIR,
    "Microsoft.NET/Framework64/v4.0.30319",
  );
  execFileSync(
    path.join(framework, "csc.exe"),
    [
      "/nologo",
      "/platform:x64",
      "/optimize+",
      "/codepage:65001",
      "/nowarn:1701,1702",
      "/r:" + path.join(framework, "netstandard.dll"),
      "/r:System.Web.Extensions.dll",
      "/r:System.Numerics.dll",
      ...libraries.map((p) => "/r:" + p),
      ...args,
      ...sources.map((p) => path.join(root, p)),
    ],
    { stdio: "inherit", windowsHide: true },
  );
}
// Binding redirects for the exact assembly versions that are referenced.
export const config = `<?xml version="1.0"?><configuration><startup><supportedRuntime version="v4.0" sku=".NETFramework,Version=v4.8"/></startup></configuration>`;
export const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
