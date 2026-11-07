import { _electron as electron } from "playwright";
import fs from "node:fs";
import path from "node:path";
const root = process.cwd(),
  checks = [],
  errors = [];
fs.mkdirSync(path.join(root, "output/playwright"), { recursive: true });
const data = fs.mkdtempSync(path.join(root, "output/desktop-ui-v05-"));
const launch = () =>
  electron.launch({
    executablePath:
      process.env.REDLINE_TEST_EXECUTABLE ||
      path.join(root, "node_modules/electron/dist/electron.exe"),
    args: process.env.REDLINE_TEST_EXECUTABLE
      ? ["--simulate"]
      : [root, "--simulate"],
    env: {
      ...process.env,
      REDLINE_NO_HARDWARE: "1",
      REDLINE_SIMULATION_DATA: data,
    },
  });
let app = await launch();
let closed = false;
const until = async (check) => {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 60));
  }
  throw Error("Desktop did not settle");
};
try {
  const main = await app.firstWindow();
  await main.locator(".hero").waitFor();
  await until(() => app.windows().some((p) => p.url().endsWith("/quick")));
  const quick = app.windows().find((p) => p.url().endsWith("/quick"));
  for (const page of [main, quick]) {
    page.on("pageerror", (error) => errors.push(error.message));
    if ((await page.evaluate(() => typeof window.require)) !== "undefined")
      throw Error("Node exposed");
    const state = await page.evaluate(async () =>
      (await fetch("/api/state")).json(),
    );
    if (!state.simulated || state.backend.transport !== "simulated")
      throw Error("Simulation only");
  }
  checks.push({
    test: "both desktop windows use sandboxed preload and simulated transport",
    passed: true,
  });
  await main.getByRole("button", { name: "快捷面板", exact: true }).click();
  await until(() =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().endsWith("/quick"))
        .isVisible(),
    ),
  );
  await quick.getByRole("slider", { name: /亮度/ }).focus();
  const value = Number(
    await quick.getByRole("slider", { name: /亮度/ }).inputValue(),
  );
  await quick.getByRole("slider", { name: /亮度/ }).press("ArrowLeft");
  await until(() =>
    main.evaluate(async (value) => {
      const s = await (await fetch("/api/state")).json();
      return (
        !s.busy &&
        s.controls.find((c) => c.key === "OP_10_Luminance").value === value - 1
      );
    }, value),
  );
  checks.push({
    test: "quick panel opens and its confirmed brightness is shared with main window",
    passed: true,
  });
  await quick.screenshot({ path: "output/playwright/quick-desktop-v05.png" });
  await quick.keyboard.press("Escape");
  await until(() =>
    app.evaluate(
      ({ BrowserWindow }) =>
        !BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().endsWith("/quick"))
          .isVisible(),
    ),
  );
  await main.bringToFront();
  await main.getByRole("button", { name: "浅色外观", exact: true }).click();
  await until(() =>
    quick.evaluate(() => document.documentElement.dataset.theme === "light"),
  );
  await main.getByRole("button", { name: "快捷面板", exact: true }).click();
  await quick.screenshot({
    path: "output/playwright/quick-desktop-v05-light.png",
  });
  await quick.locator('[data-window="history"]').click();
  await main.locator("#snapshot-form").waitFor();
  checks.push({
    test: "Escape hides panel; appearance sync and history deep link work across windows",
    passed: true,
  });
  await main
    .getByRole("textbox", { name: "快照名称", exact: true })
    .fill("日常 · 舒适画面");
  await main.getByRole("button", { name: "保存画面快照", exact: true }).click();
  await main
    .getByRole("heading", { name: "日常 · 舒适画面", exact: true })
    .first()
    .waitFor();
  await main.getByRole("button", { name: "深色外观", exact: true }).click();
  await main.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    );
  });
  await main.screenshot({ path: "output/playwright/desktop-history-v05.png" });
  await main.locator('#navigation [data-page="advanced"]').click();
  await main.getByRole("tab", { name: "应用设置", exact: true }).click();
  if (
    (await main.locator('[data-app-setting="closeToTray"]').inputValue()) !==
    "tray"
  )
    throw Error("Fresh configuration must hide to tray by default");
  await until(() =>
    main.evaluate(
      async () =>
        (await (await fetch("/api/state")).json()).appSettings.closeToTray,
    ),
  );
  await main.getByRole("button", { name: "关闭窗口", exact: true }).click();
  await until(() =>
    app.evaluate(
      ({ BrowserWindow }) =>
        !BrowserWindow.getAllWindows()
          .find((w) => !w.webContents.getURL().endsWith("/quick"))
          .isVisible(),
    ),
  );
  const hidden = await main.evaluate(async () =>
    (await fetch("/api/state")).json(),
  );
  if (!hidden.driverConnected || !hidden.simulated)
    throw Error("Runtime stopped on hide");
  checks.push({
    test: "close-to-tray keeps the simulated runtime alive without closing either window",
    passed: true,
  });
  // The same constrained IPC action is used by the visible quick-panel button and tray menu.
  await main.evaluate(() => window.redlineWindow.action("quick"));
  await quick.getByRole("button", { name: /打开完整控制中心/ }).click();
  await until(() =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((w) => !w.webContents.getURL().endsWith("/quick"))
        .isVisible(),
    ),
  );
  checks.push({
    test: "hidden main window can be reopened from quick panel",
    passed: true,
  });
  await main.getByRole("button", { name: "快捷面板", exact: true }).click();
  const exit = app.waitForEvent("close");
  await quick.getByRole("button", { name: "完全退出", exact: true }).click();
  await exit;
  closed = true;
  checks.push({
    test: "explicit exit cleans up both windows and background runtime",
    passed: true,
  });
  app = await launch();
  closed = false;
  const settings = await app.firstWindow();
  await settings.locator(".hero").waitFor();
  await settings.locator('#navigation [data-page="advanced"]').click();
  await settings.getByRole("tab", { name: "应用设置", exact: true }).click();
  await settings
    .locator('[data-app-setting="closeToTray"]')
    .selectOption("exit");
  await until(() =>
    settings.evaluate(
      async () =>
        (await (await fetch("/api/state")).json()).appSettings.closeToTray ===
        false,
    ),
  );
  const exitOnClose = app.waitForEvent("close");
  await settings.getByRole("button", { name: "关闭窗口", exact: true }).click();
  await exitOnClose;
  closed = true;
  checks.push({
    test: "selecting direct exit makes the main close button end the application",
    passed: true,
  });
  app = await launch();
  closed = false;
  const restarted = await app.firstWindow();
  await restarted.locator(".hero").waitFor();
  await restarted.locator('#navigation [data-page="advanced"]').click();
  await restarted.getByRole("tab", { name: "应用设置", exact: true }).click();
  if (
    (await restarted
      .locator('[data-app-setting="closeToTray"]')
      .inputValue()) !== "exit"
  )
    throw Error("Explicit direct-exit setting was lost after restart");
  await restarted
    .locator('[data-app-setting="closeToTray"]')
    .selectOption("tray");
  await until(() =>
    restarted.evaluate(
      async () =>
        (await (await fetch("/api/state")).json()).appSettings.closeToTray ===
        true,
    ),
  );
  await restarted
    .getByRole("button", { name: "关闭窗口", exact: true })
    .click();
  await until(() =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().every((w) => !w.isVisible()),
    ),
  );
  checks.push({
    test: "direct-exit choice persists across restart and can switch back to tray immediately",
    passed: true,
  });
  await app.close();
  closed = true;
  app = await launch();
  closed = false;
  const final = await app.firstWindow();
  await final.locator(".hero").waitFor();
  await final.locator('#navigation [data-page="advanced"]').click();
  await final.getByRole("tab", { name: "应用设置", exact: true }).click();
  if (
    (await final.locator('[data-app-setting="closeToTray"]').inputValue()) !==
    "tray"
  )
    throw Error("Explicit tray setting was lost after restart");
  await final.screenshot({ path: "output/playwright/close-behavior-v051.png" });
  checks.push({ test: "tray choice persists across restart", passed: true });
  if (errors.length) throw Error(errors.join("\n"));
  fs.writeFileSync(
    "research/ui-v051-desktop.json",
    JSON.stringify(
      {
        date: new Date().toISOString(),
        simulated: true,
        hardwareProhibited: true,
        checks,
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify(checks));
} finally {
  if (!closed) await app.close();
}
