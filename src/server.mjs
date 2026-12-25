// Development preview of the interface in a browser. The desktop application
// does not open a port; it calls api.mjs directly.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Controller } from "./controller.mjs";
import { handle, uiState } from "./api.mjs";
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
};
export async function createApp({
  root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  simulate = false,
  dataPath = path.join(root, simulate ? "output/simulation-data" : "data"),
  port = 17321,
} = {}) {
  const controller = new Controller(root, dataPath, { simulate }),
    clients = new Set(),
    token = crypto.randomBytes(32).toString("hex"),
    assets = new Set(fs.readdirSync(path.join(root, "public")));
  let base, updateTimer;
  controller.on("update", () => {
    updateTimer ??= setTimeout(() => {
      updateTimer = null;
      const data = "data: " + JSON.stringify(uiState(controller)) + "\n\n";
      for (const client of clients) client.write(data);
    }, 60);
  });
  const json = (res, status, value) => {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(JSON.stringify(value));
  };
  const server = http.createServer(async (req, res) => {
    try {
      if (
        !["127.0.0.1", "localhost"].includes(
          (req.headers.host || "").split(":")[0],
        )
      )
        return json(res, 403, { error: "Invalid host" });
      if (req.headers.origin && req.headers.origin !== base)
        return json(res, 403, { error: "Invalid origin" });
      const url = new URL(req.url, base);
      if (req.method === "GET" && url.pathname === "/api/state")
        return json(res, 200, { ...uiState(controller), token });
      if (req.method === "GET" && url.pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        res.write("data: " + JSON.stringify(uiState(controller)) + "\n\n");
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }
      if (req.method === "POST" && url.pathname.startsWith("/api/")) {
        if (
          req.headers["x-redline-token"] !== token ||
          !req.headers["content-type"]?.startsWith("application/json")
        )
          return json(res, 403, { error: "Invalid request token" });
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 262144)
            return json(res, 413, { error: "Request too large" });
        }
        const result = await handle(
          controller,
          url.pathname.slice(5),
          JSON.parse(body || "{}"),
        );
        return json(res, 200, { ok: true, result, state: uiState(controller) });
      }
      if (req.method !== "GET")
        return json(res, 405, { error: "Method not allowed" });
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (!assets.has(file)) return json(res, 404, { error: "Not found" });
      res.writeHead(200, {
        "Content-Type":
          (types[path.extname(file)] || "application/octet-stream") +
          "; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(fs.readFileSync(path.join(root, "public", file)));
    } catch (e) {
      json(res, e.status || 400, { error: e.message });
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
  const ready = controller.init();
  return {
    url: base,
    controller,
    ready,
    close: async () => {
      clearTimeout(updateTimer);
      for (const c of clients) c.end();
      await controller.close();
      await new Promise((r) => server.close(r));
    },
  };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (!process.argv.includes("--simulate"))
    throw new Error("网页预览只支持 --simulate；真实控制请使用桌面版");
  const app = await createApp({ simulate: true, port: 17323 });
  console.log("Redline Monitor: " + app.url);
  for (const sig of ["SIGINT", "SIGTERM"])
    process.on(sig, async () => {
      await app.close();
      process.exit(0);
    });
}
