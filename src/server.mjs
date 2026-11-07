import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Controller } from "./controller.mjs";
export async function createApp({
  root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  simulate = false,
  dataPath = path.join(root, simulate ? "output/simulation-data" : "data"),
  port = 17321,
} = {}) {
  const controller = new Controller(root, dataPath, { simulate }),
    clients = new Set(),
    token = crypto.randomBytes(32).toString("hex");
  let base;
  let updateTimer;
  controller.on("update", () => {
    clearTimeout(updateTimer);
    updateTimer = setTimeout(() => {
      const data = "data: " + JSON.stringify(controller.view()) + "\n\n";
      for (const client of clients) client.write(data);
    }, 120);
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
        return json(res, 200, { ...controller.view(), token });
      if (req.method === "GET" && url.pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        res.write("data: " + JSON.stringify(controller.view()) + "\n\n");
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }
      if (req.method === "GET" && url.pathname === "/favicon.ico") {
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/export") {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Content-Disposition":
            'attachment; filename="redline-diagnostics.json"',
        });
        const state = structuredClone(controller.view());
        delete state.monitor.sSerialNumber;
        res.end(JSON.stringify(state, null, 2));
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/profile/export") {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Content-Disposition": 'attachment; filename="redline-profiles.json"',
        });
        res.end(
          JSON.stringify(
            controller.exportProfiles(url.searchParams.get("id")),
            null,
            2,
          ),
        );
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
        const data = JSON.parse(body || "{}");
        let result;
        switch (url.pathname) {
          case "/api/control":
            result = await controller.write(data.key, data.value, data.monitor);
            break;
          case "/api/picture/save":
          case "/api/picture/preview":
          case "/api/picture/restore":
          case "/api/picture/delete":
            if (data.monitor !== controller.selected)
              throw new Error("显示器已切换，请重新操作");
            if (url.pathname.endsWith("/save"))
              result = await controller.savePicture(data.name);
            if (url.pathname.endsWith("/preview"))
              result = controller.picturePreview(data.kind, data.id);
            if (url.pathname.endsWith("/restore"))
              result = await controller.restorePicture(data.kind, data.id);
            if (url.pathname.endsWith("/delete"))
              result = await controller.exclusive(() =>
                controller.pictures.remove(data.id, data.monitor),
              );
            break;
          case "/api/monitor-action":
            result = await controller.monitorAction(data.key, data.confirm);
            break;
          case "/api/factory-reset":
            if (data.confirm !== "RESET") throw new Error("需要输入 RESET");
            result = await controller.factoryReset();
            break;
          case "/api/refresh":
            result = await controller.refresh();
            break;
          case "/api/select":
            result = await controller.select(data.name);
            break;
          case "/api/mode":
            result = await controller.mode(data.value);
            break;
          case "/api/orientation":
            result = await controller.orientation(data.value);
            break;
          case "/api/game-binding":
            result = await controller.setGameBinding(data);
            break;
          case "/api/mode/confirm":
            result = await controller.confirmMode();
            break;
          case "/api/mode/revert":
            result = await controller.revertMode();
            break;
          case "/api/profile/save":
            result = await controller.saveProfile(data.name);
            break;
          case "/api/profile/apply":
            result = await controller.applyProfile(data.id);
            break;
          case "/api/profile/preview":
            result = controller.profilePreview(data.id);
            break;
          case "/api/profile/import":
            result = await controller.importProfiles(data.document);
            break;
          case "/api/profile/rename":
            result = controller.renameProfile(data.id, data.name);
            break;
          case "/api/controls/apply":
            result = await controller.exclusive(() =>
              controller.applyValues(data.values, "灯光配色"),
            );
            break;
          case "/api/profile/delete":
            result = controller.deleteProfile(data.id);
            break;
          case "/api/invoke":
            result = await controller.invoke(data.method, data.args || []);
            break;
          case "/api/service":
            result = await controller.serviceSetting(
              data.method,
              data.args || [],
            );
            break;
          case "/api/app-setting": {
            if (controller.simulated && data.key !== "closeToTray")
              throw new Error("模拟模式不修改系统设置");
            if (!controller.desktop) throw new Error("此设置需要使用桌面版");
            if (
              !["alwaysOnTop", "runAtStartup", "closeToTray"].includes(
                data.key,
              ) ||
              typeof data.value !== "boolean"
            )
              throw new Error("设置无效");
            controller.emit("appSetting", data);
            controller.config.appSettings = {
              ...controller.config.appSettings,
              [data.key]: data.value,
            };
            controller.save();
            controller.emit("update");
            break;
          }
          default:
            return json(res, 404, { error: "Unknown endpoint" });
        }
        return json(res, 200, { ok: true, result, state: controller.view() });
      }
      if (req.method !== "GET")
        return json(res, 405, { error: "Method not allowed" });
      const files = {
        "/": "index.html",
        "/app.js": "app.js",
        "/panels.js": "panels.js",
        "/workspace.js": "workspace.js",
        "/styles.css": "styles.css",
        "/motion.css": "motion.css",
        "/picture-history.js": "picture-history.js",
        "/control-edits.js": "control-edits.js",
        "/quick": "quick.html",
        "/quick.js": "quick.js",
        "/quick.css": "quick.css",
      };
      const file = files[url.pathname];
      if (!file) return json(res, 404, { error: "Not found" });
      const mime = file.endsWith(".css")
        ? "text/css"
        : file.endsWith(".js")
          ? "text/javascript"
          : "text/html";
      res.writeHead(200, {
        "Content-Type": mime + "; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(fs.readFileSync(path.join(root, "public", file)));
    } catch (e) {
      json(res, 400, { error: e.message });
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
  const app = await createApp({
    simulate: process.argv.includes("--simulate"),
    port: process.argv.includes("--simulate") ? 17323 : 17321,
  });
  console.log("Redline Monitor: " + app.url);
  for (const sig of ["SIGINT", "SIGTERM"])
    process.on(sig, async () => {
      await app.close();
      process.exit(0);
    });
}
