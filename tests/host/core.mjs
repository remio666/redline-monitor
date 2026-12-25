import { run } from "./node-test.mjs";
import "../automation.test.mjs";
import "../controller.test.mjs";
import "../controls.test.mjs";
import "../direct.test.mjs";
import "../hdr-recovery.test.mjs";
import "../hotplug.test.mjs";
import "../picture-history.test.mjs";
import "../protocol.test.mjs";
import "../simulation.test.mjs";
run().then(({ passed, failed, skipped }) => {
  console.log(
    `script host: ${passed} passed, ${failed} failed, ${skipped} Node-only skipped`,
  );
  __host.Emit("exit", failed || !passed ? "1" : "0");
});
