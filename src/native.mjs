import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import path from "node:path";
export class NativeBridge {
  constructor(root, bin) {
    this.root = root;
    this.bin = bin;
    this.counter = 0;
    this.pending = new Map();
    this.chain = Promise.resolve();
  }
  async start() {
    if (process.env.REDLINE_NO_HARDWARE === "1")
      throw new Error("当前测试环境禁止真实硬件通信");
    if (this.process) return;
    await new Promise((resolve, reject) => {
      this.process = spawn(
        path.join(
          this.root.replace(/app\.asar$/, "app.asar.unpacked"),
          "src/native/" + (this.filename || "DirectMonitorBridge.exe"),
        ),
        this.bin ? [this.bin] : [],
        { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
      );
      let ready = false;
      const timer = setTimeout(() => {
        this.process?.kill();
        reject(new Error("硬件通信程序启动超时"));
      }, 15000);
      this.process.on("error", reject);
      this.process.stderr.on("data", () => {});
      this.process.on("exit", () => {
        clearTimeout(timer);
        this.process = null;
        this.onExit?.();
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new Error("硬件通信程序退出"));
        }
        this.pending.clear();
        if (!ready) reject(new Error("硬件通信程序启动失败"));
      });
      createInterface({ input: this.process.stdout }).on("line", (line) => {
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          return;
        }
        if (msg.ready) {
          ready = true;
          clearTimeout(timer);
          resolve();
          return;
        }
        if (msg.fatal) {
          clearTimeout(timer);
          reject(new Error(msg.fatal));
          return;
        }
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          clearTimeout(p.timer);
          msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.result);
        }
      });
    });
  }
  request(command) {
    const run = () =>
      new Promise((resolve, reject) => {
        if (!this.process) return reject(new Error("硬件直连后端未连接"));
        const id = ++this.counter;
        const timer = setTimeout(() => {
          this.pending.delete(id);
          this.process?.kill();
          reject(new Error("显示器通信超时，请刷新重新连接"));
        }, 8000);
        this.pending.set(id, {
          resolve: (result) => {
            if (command.action === "list" && result.devices)
              this.targets = result.devices;
            resolve(result);
          },
          reject,
          timer,
        });
        const identity =
          command.display !== undefined
            ? this.boundIdentity ||
              this.targets?.find((t) => t.index === command.display)?.id
            : undefined;
        this.process.stdin.write(
          JSON.stringify({
            id,
            ...(identity ? { identity } : {}),
            ...command,
          }) + "\n",
        );
      });
    const result = this.chain.then(run);
    this.chain = result.catch(() => {});
    return result;
  }
  stop() {
    this.process?.kill();
  }
}
