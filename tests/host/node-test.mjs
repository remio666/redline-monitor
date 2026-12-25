// Enough of node:test and node:assert to run the core suite inside the shipping
// script host. Node remains the reference runner; this proves both agree.
const tests = [];
export function test(name, options, fn) {
  if (typeof options === "function") [fn, options] = [options, {}];
  tests.push({ name, options, fn });
}
const same = (a, b) => {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))
  );
};
const fail = (message, a, b) => {
  throw new Error(`${message}: ${JSON.stringify(a)} / ${JSON.stringify(b)}`);
};
const matches = (error, expected) => {
  if (expected instanceof RegExp && !expected.test(String(error)))
    fail("error does not match", String(error), String(expected));
};
export const assert = {
  equal: (a, b, m = "equal") => Object.is(a, b) || fail(m, a, b),
  notEqual: (a, b, m = "notEqual") => !Object.is(a, b) || fail(m, a, b),
  deepEqual: (a, b, m = "deepEqual") => same(a, b) || fail(m, a, b),
  ok: (a, m = "ok") => a || fail(m, a),
  match: (a, r) => r.test(a) || fail("match", a, String(r)),
  doesNotMatch: (a, r) => !r.test(a) || fail("doesNotMatch", a, String(r)),
  throws(fn, expected) {
    let error;
    try {
      fn();
    } catch (e) {
      error = e;
    }
    if (!error) fail("expected to throw");
    matches(error, expected);
  },
  async rejects(value, expected) {
    let error;
    try {
      await (typeof value === "function" ? value() : value);
    } catch (e) {
      error = e;
    }
    if (!error) fail("expected to reject");
    matches(error, expected);
  },
};
export async function run() {
  let passed = 0,
    failed = 0,
    skipped = 0;
  for (const { name, options, fn } of tests) {
    // The HTTP development server exists only in Node.
    if (options.skip || /HTTP/.test(name)) {
      skipped++;
      continue;
    }
    const cleanup = [];
    try {
      await fn({ after: (f) => cleanup.push(f) });
      passed++;
    } catch (error) {
      failed++;
      console.log(`FAIL ${name}\n  ${error?.stack || error}`);
    } finally {
      for (const f of cleanup.reverse()) await f();
    }
  }
  return { passed, failed, skipped };
}
