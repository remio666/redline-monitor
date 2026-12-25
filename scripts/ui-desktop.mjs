// Drives the built application through its real windows. Simulation only: two
// independent instances run at the same time, each with its own data folder.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const root = path.resolve(import.meta.dirname, ".."),
  { chromium } = createRequire(import.meta.url)("playwright"),
  { version } = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  ),
  exe = path.join(root, `dist/Redline-Monitor-${version}.exe`),
  out = path.join(root, "output/desktop-ui");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (work, what, ms = 12000) => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      last = await Promise.race([work(), sleep(5000)]);
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await sleep(80);
  }
  throw new Error(`${what} 超时（${last}）`);
};
const processes = () =>
  JSON.parse(
    execFileSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        "ConvertTo-Json -Compress @(Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine)",
      ],
      { encoding: "utf8", maxBuffer: 1 << 26, windowsHide: true },
    ),
  );
function tree(pid) {
  const all = processes(),
    found = all.filter((p) => p.ProcessId === pid);
  for (const parent of found)
    found.push(
      ...all.filter(
        (p) => p.ParentProcessId === parent.ProcessId && !found.includes(p),
      ),
    );
  return found;
}

class App {
  constructor(name, port) {
    this.name = name;
    this.port = port;
    this.data = path.join(out, name);
    this.errors = [];
    fs.mkdirSync(path.join(this.data, "data"), { recursive: true });
  }
  launch(...extra) {
    return spawn(exe, ["--simulate", ...extra], {
      env: {
        ...process.env,
        REDLINE_NO_HARDWARE: "1",
        REDLINE_SIMULATION_DATA: this.data,
        REDLINE_TEST_PORT: String(this.port),
      },
    });
  }
  async page(file) {
    const page = await until(async () => {
      if (!this.browser?.isConnected())
        this.browser = await chromium.connectOverCDP(
          `http://127.0.0.1:${this.port}`,
        );
      return this.browser
        .contexts()[0]
        .pages()
        .find((p) => p.url().endsWith(file));
    }, file);
    if (!page.watched) {
      page.watched = true;
      page.on("pageerror", (e) => this.errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error")
          this.errors.push(`${m.text()} ${m.location().url}`);
      });
    }
    page.setDefaultTimeout(8000);
    await page.waitForSelector(".row");
    return page;
  }
  shot(page, name) {
    return page.screenshot({ path: path.join(out, name + ".png") });
  }
  log() {
    const file = path.join(this.data, "shell-errors.log");
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  }
}
const state = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const id = 1e6 + Math.floor(Math.random() * 1e9);
        const listen = ({ data }) => {
          if (data.kind !== "reply" || data.id !== id) return;
          chrome.webview.removeEventListener("message", listen);
          resolve(data.state);
        };
        chrome.webview.addEventListener("message", listen);
        chrome.webview.postMessage(
          JSON.stringify({ kind: "request", id, route: "state", data: {} }),
        );
      }),
  );
const value = async (page, key) =>
  (await state(page)).controls.find((c) => c.key === key)?.value;
const isIdle = (page) =>
  until(async () => {
    const s = await state(page);
    return s.connected && !s.busy && !s.pendingControls.length;
  }, "空闲");
const slide = (page, key, n) =>
  page.locator(`[data-range="${key}"]`).evaluate((el, n) => {
    for (const v of [n - 3, n - 1, n]) {
      el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, n);
const go = async (page, name, tab) => {
  await page.click(`[data-page="${name}"]`);
  if (tab) await page.click(`[data-tab="${tab}"]`);
};
let passed = 0;
const check = async (name, work) => {
  const start = Date.now();
  await work();
  passed++;
  console.log(`✔ ${name} (${Date.now() - start} ms)`);
};

async function interfaceSuite() {
  const app = new App("interface", 9341),
    child = app.launch();
  try {
    const page = await app.page("index.html");
    await check("应用处于模拟模式，没有启动硬件桥", async () => {
      const s = await state(page);
      assert.equal(s.simulated, true);
      assert.equal(s.backend.transport, "simulated");
      assert(!tree(child.pid).some((p) => /--bridge/.test(p.CommandLine)));
      await isIdle(page);
    });
    await check("拖动、键盘和输入数值都会写入并确认", async () => {
      await slide(page, "OP_10_Luminance", 72);
      await until(
        async () => (await value(page, "OP_10_Luminance")) === 72,
        "亮度",
      );
      await page.fill('[data-number="OP_12_Contrast"]', "64");
      await page.keyboard.press("Enter");
      await until(
        async () => (await value(page, "OP_12_Contrast")) === 64,
        "对比度",
      );
      await page.focus('[data-range="OP_12_Contrast"]');
      await page.keyboard.press("ArrowRight");
      await until(
        async () => (await value(page, "OP_12_Contrast")) === 65,
        "键盘",
      );
      const focused = await page.evaluate(
        () => document.activeElement.dataset.range,
      );
      assert.equal(focused, "OP_12_Contrast", "更新后焦点应保留");
    });
    await check("在预览上拖动可以调亮度", async () => {
      await isIdle(page);
      const box = await page.locator(".stage").boundingBox();
      await page.mouse.move(box.x + 200, box.y + 60);
      await page.mouse.down();
      await page.mouse.move(box.x + 200, box.y + 96, { steps: 6 });
      await page.mouse.up();
      await until(
        async () => (await value(page, "OP_10_Luminance")) === 52,
        "预览拖动",
      );
    });
    await check("场景可以保存、切换和撤销", async () => {
      await isIdle(page);
      await page.click('[data-action="save-scene"]');
      await page.fill("#ask input", "夜间");
      await page.keyboard.press("Enter");
      await page.waitForSelector(".scene-tile[aria-current]");
      await slide(page, "OP_10_Luminance", 90);
      await until(
        async () => (await value(page, "OP_10_Luminance")) === 90,
        "亮度",
      );
      await isIdle(page);
      await page.click('[data-action="apply-scene"]');
      await until(
        async () => (await value(page, "OP_10_Luminance")) === 52,
        "应用场景",
      );
      await sleep(700); // Let the needle settle.
      await app.shot(page, "home-dark");
      await page.click("#toast button");
      await until(
        async () => (await value(page, "OP_10_Luminance")) === 90,
        "撤销",
      );
      await isIdle(page);
    });
    await check("换输入源要确认，取消后不改动", async () => {
      await page.click('[data-option="OP_60_InputSource"][data-value="17"]');
      await page.waitForSelector("#ask[open]");
      const before = await value(page, "OP_60_InputSource");
      await page.click("#ask [data-cancel]");
      assert.equal(await value(page, "OP_60_InputSource"), before);
    });
    await check("刷新率切换后可以恢复", async () => {
      await go(page, "display");
      const before = (await state(page)).mode.current;
      await page.locator("[data-mode][aria-checked=false]").first().click();
      await page.waitForSelector("#mode-bar[data-open]");
      await sleep(450);
      await app.shot(page, "mode-bar");
      await page.click('[data-action="revert-mode"]');
      await until(
        async () => (await state(page)).mode.current === before,
        "恢复刷新率",
      );
      await isIdle(page);
      await page.waitForSelector("#mode-bar:not([data-open])");
    });
    await check("搜索能直达设置项", async () => {
      await page.keyboard.press("Control+k");
      await page.fill("#query", "暗部");
      await page.keyboard.press("Enter");
      await page.waitForSelector('[data-page="esports"][aria-current]');
      await page.waitForSelector(".row.found");
    });
    await check("自动化设置立即保存，快捷键按键录制", async () => {
      await go(page, "automation");
      await page.click('[data-service="SetActivationShutdown"]');
      await until(async () => (await state(page)).eco.schedule, "定时开关");
      await page.click('[data-day="3"]');
      await until(async () => (await state(page)).eco.days.includes(3), "星期");
      const name = await page
        .locator("[data-hotkey]")
        .first()
        .getAttribute("data-hotkey");
      await page.click('[data-service="HotKeyEnable"]');
      await until(async () => (await state(page)).hotkeys.enabled, "快捷键");
      await page.click(`[data-hotkey="${name}"]`);
      await page.keyboard.press("Control+Alt+j");
      await until(
        async () =>
          (await state(page)).hotkeys.items.find((h) => h.name === name)
            .keys === "Ctrl+Alt+J",
        "录制",
      );
      await app.shot(page, "automation");
    });
    await check("可以给游戏绑定画面", async () => {
      await go(page, "esports", "sync");
      await page.fill('[data-form="game"] input', "race.exe");
      await page.selectOption('[data-form="game"] select', { label: "夜间" });
      await page.click('[data-form="game"] .button');
      await until(
        async () =>
          (await state(page)).sync.games.some(
            (g) => g.process === "race" && g.bound,
          ),
        "绑定",
      );
      await app.shot(page, "games");
    });
    await check("换到另一台显示器，页面随能力变化", async () => {
      await isIdle(page);
      const s = await state(page),
        other = s.devices.find((d) => d.id !== s.selected);
      await page.selectOption("#device-select", other.id);
      await until(
        async () => (await state(page)).selected === other.id,
        "切换显示器",
      );
      await page.waitForSelector('[data-page="care"]');
      await go(page, "care");
      await app.shot(page, "care");
      await go(page, "lighting");
      await app.shot(page, "lighting");
    });
    await check("浅色主题会保存，所有页面在最小窗口内不溢出", async () => {
      await go(page, "settings", "app");
      await page.click('[data-appearance][data-value="light"]');
      await page.waitForSelector('[data-theme="light"]');
      assert.equal(
        JSON.parse(fs.readFileSync(path.join(app.data, "appearance.json")))
          .appearance,
        "light",
      );
      const cdp = await page.context().newCDPSession(page);
      for (const [width, height] of [
        [924, 652],
        [704, 512],
      ]) {
        await cdp.send("Emulation.setDeviceMetricsOverride", {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        for (const [name, tab] of [
          ["home"],
          ["picture", "basic"],
          ["picture", "color"],
          ["picture", "enhance"],
          ["esports", "performance"],
          ["esports", "assist"],
          ["esports", "sync"],
          ["display"],
          ["lighting"],
          ["care"],
          ["scenes", "saved"],
          ["scenes", "history"],
          ["automation"],
          ["settings", "app"],
          ["settings", "usage"],
          ["settings", "device"],
        ]) {
          await go(page, name, tab);
          await sleep(300);
          const wide = await page.evaluate(() => {
            const scroll = document.querySelector("#scroll"),
              bar = document.querySelector(".bar");
            return [
              scroll.scrollWidth - scroll.clientWidth,
              bar.scrollWidth - bar.clientWidth,
            ];
          });
          assert.deepEqual(wide, [0, 0], `${name} ${tab || ""} ${width}`);
          await app.shot(page, `light-${width}-${name}${tab ? "-" + tab : ""}`);
        }
      }
      await cdp.send("Emulation.clearDeviceMetricsOverride");
    });
    await check("所有按钮和输入框都有名称", async () => {
      const missing = await page.evaluate(() =>
        [...document.querySelectorAll("button,input:not([hidden]),select")]
          .filter(
            (el) =>
              !el.closest("dialog,select > button") &&
              !el.ariaLabel &&
              !el.textContent.trim() &&
              !el.closest("label")?.innerText.trim(),
          )
          .map((el) => el.outerHTML.slice(0, 120)),
      );
      assert.deepEqual(missing, []);
    });
    await check("没有脚本错误，退出干净", async () => {
      const done = new Promise((resolve) => child.on("exit", resolve));
      await page.evaluate(() =>
        chrome.webview.postMessage('{"kind":"window","action":"quit"}'),
      );
      assert.equal(await Promise.race([done, sleep(10000)]), 0);
      assert.deepEqual(app.errors, []);
      assert.equal(app.log(), "");
      const saved = fs.readdirSync(path.join(app.data, "data"));
      assert(saved.includes("settings.json"), saved.join());
    });
  } catch (error) {
    const page = await app.page("index.html").catch(() => null);
    if (page) await app.shot(page, "failure").catch(() => {});
    throw error;
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

async function lifecycleSuite() {
  const app = new App("lifecycle", 9342),
    child = app.launch("--background");
  try {
    await check("后台启动不打开界面，也不加载网页引擎", async () => {
      await sleep(2500);
      const all = tree(child.pid);
      assert.equal(all.length, 1, all.map((p) => p.CommandLine).join("\n"));
    });
    let page;
    await check("再次打开时唤出已在运行的实例", async () => {
      const second = app.launch();
      const code = await new Promise((resolve) => second.on("exit", resolve));
      assert.equal(code, 0);
      page = await app.page("index.html");
    });
    await check("快捷面板能调节，并与主界面同步", async () => {
      await page.click('[data-window="quick"]');
      const quick = await app.page("quick.html");
      await sleep(500);
      await app.shot(quick, "quick-dark");
      const [inner, panel] = await quick.evaluate(() => [
        innerHeight,
        document.querySelector("#panel").offsetHeight,
      ]);
      assert(Math.abs(inner - panel) <= 2, `面板高度 ${panel}，窗口 ${inner}`);
      await slide(quick, "OP_10_Luminance", 44);
      await until(
        async () => (await value(quick, "OP_10_Luminance")) === 44,
        "亮度",
      );
      await until(
        async () =>
          (await page.inputValue('[data-number="OP_10_Luminance"]')) === "44",
        "同步",
      );
      await quick.evaluate(() =>
        chrome.webview.postMessage('{"kind":"window","action":"close"}'),
      );
      app.quick = quick;
    });
    await check("关闭窗口后收到托盘，30 秒后释放网页引擎", async () => {
      await page
        .evaluate(() =>
          chrome.webview.postMessage('{"kind":"window","action":"close"}'),
        )
        .catch(() => {});
      await sleep(29000);
      await until(() => tree(child.pid).length === 1, "释放", 12000);
      assert.equal(child.exitCode, null);
    });
    await check("释放后可以重新打开，设置仍在", async () => {
      app.browser = null;
      app.launch();
      page = await app.page("index.html");
      await isIdle(page);
      assert.equal(await value(page, "OP_10_Luminance"), 44);
    });
    await check("改为关闭即退出后，关窗会结束程序", async () => {
      await go(page, "settings", "app");
      await page.click('[data-close][data-value="exit"]');
      await until(
        async () => !(await state(page)).appSettings.closeToTray,
        "设置",
      );
      const done = new Promise((resolve) => child.on("exit", resolve));
      await page.evaluate(() =>
        chrome.webview.postMessage('{"kind":"window","action":"close"}'),
      );
      assert.equal(await Promise.race([done, sleep(10000)]), 0);
      assert.deepEqual(app.errors, []);
      assert.equal(app.log(), "");
    });
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

setTimeout(() => {
  console.error("✖ 总时间超限");
  process.exit(1);
}, 85000).unref();
const results = await Promise.allSettled([interfaceSuite(), lifecycleSuite()]);
for (const r of results) if (r.reason) console.error("✖", r.reason);
console.log(`${passed} 项通过，截图在 output/desktop-ui`);
process.exit(results.some((r) => r.status === "rejected") ? 1 : 0);
