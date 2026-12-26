import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const built = await build({
  entryPoints: [fileURLToPath(new URL("../src/app/services/notifications.ts", import.meta.url))],
  bundle: true, write: false, format: "cjs", platform: "node", external: ["react-toastify"],
});
const calls = [];
const module = { exports: {} };
new Function("require", "module", "exports", built.outputFiles[0].text)(
  () => ({ toast: (message, options) => calls.push({ message, ...options }) }), module, module.exports,
);
const { notify } = module.exports;

test("errors are announced assertively with more reading time than success", () => {
  calls.length = 0;
  notify.error("Không thể lưu kết quả.");
  notify.success("Đã lưu kết quả.");
  assert.equal(calls[0].role, "alert");
  assert.equal(calls[1].role, "status");
  assert.ok(calls[0].autoClose > calls[1].autoClose);
});

test("identical errors share a deduplication ID; different errors remain distinct", () => {
  calls.length = 0;
  notify.error("Mất kết nối");
  notify.error("Mất kết nối");
  notify.error("Không có quyền");
  assert.equal(calls[0].toastId, calls[1].toastId);
  assert.notEqual(calls[0].toastId, calls[2].toastId);
});

test("blank feedback is ignored and untrusted content stays plain text", () => {
  calls.length = 0;
  notify.info("  ");
  assert.equal(calls.length, 0);
  const content = '<img src=x onerror="alert(1)">';
  notify.warning(content);
  assert.equal(calls[0].message, content);
  assert.equal(calls[0].type, "warning");
  assert.equal(calls[0].role, "status");
});
