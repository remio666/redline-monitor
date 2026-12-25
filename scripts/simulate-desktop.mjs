// Starts the built application with simulated monitors and its own data folder.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
const root = path.resolve(import.meta.dirname, ".."),
  { version } = JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8"),
  ),
  exe = path.join(root, "dist", `Redline-Monitor-${version}.exe`);
if (!fs.existsSync(exe)) {
  console.error("还没有构建。请先运行 npm run build");
  process.exit(1);
}
spawn(exe, ["--simulate"], {
  detached: true,
  stdio: "ignore",
  env: {
    ...process.env,
    REDLINE_NO_HARDWARE: "1",
    REDLINE_SIMULATION_DATA:
      process.env.REDLINE_SIMULATION_DATA ||
      path.join(root, "output/desktop-simulation"),
  },
}).unref();
console.log("已启动模拟模式，不会连接真实显示器");
