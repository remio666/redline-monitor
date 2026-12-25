// The child-process link the hardware bridge uses, against a harmless echo.
import { spawn, createInterface } from "../../src/host/runtime.mjs";
import assert from "node:assert/strict";
async function run() {
  const child = spawn("bridge", []);
  const waiting = [];
  const next = () => new Promise((resolve) => waiting.push(resolve));
  createInterface({ input: child.stdout }).on("line", (line) =>
    waiting.shift()?.(JSON.parse(line)),
  );
  const exited = new Promise((resolve) => child.on("exit", resolve));
  assert.equal((await next()).ready, true);
  const ask = (command) => {
    const reply = next();
    child.stdin.write(JSON.stringify(command) + "\n");
    return reply;
  };
  const text = "显示器 é 😀";
  const echo = await ask({ id: 1, action: "echo", text });
  assert.equal(echo.id, 1);
  assert.equal(echo.result, text);
  assert.equal((await ask({ id: 2, action: "fail" })).error, "模拟失败");
  child.stdin.write(JSON.stringify({ id: 3, action: "exit" }) + "\n");
  await exited;
  console.log("bridge link: ok");
}
run().then(
  () => __host.Emit("exit", "0"),
  (error) => {
    console.log("bridge link failed: " + error.message);
    __host.Emit("exit", "1");
  },
);
