import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { scanPath, scanText, fixText, maskComments } from "../bin/webmcp-doctor.mjs";

const ex = (n) => fileURLToPath(new URL(`../examples/${n}`, import.meta.url));
const rules = (r) => new Set(r.findings.map((f) => f.rule));

test("the stale example trips the removed-API and invalid-tool rules", () => {
  const r = scanPath(ex("stale-site"));
  for (const id of ["stale-navigator", "removed-provide-context", "removed-unregister-tool", "removed-window-events", "invalid-name", "empty-description", "stale-top-level-hint", "unknown-annotation", "not-in-spec-client", "missing-execute", "missing-consequential-hint", "negative-description", "declarative-missing-description", "declarative-autosubmit-consequential"]) assert.ok(rules(r).has(id), id);
  assert.ok(r.score < 50);
});
test("the current example has no errors or warnings", () => {
  const r = scanPath(ex("current-site"));
  assert.equal(r.summary.errors, 0, JSON.stringify(r.findings));
  assert.equal(r.summary.warnings, 0, JSON.stringify(r.findings));
  assert.equal(r.score, 100);
  assert.equal(r.summary.tools, 2);
});
test("commented-out code is ignored, strings with // are kept", () => {
  assert.equal(scanText("// navigator.modelContext.registerTool({})\nconst u = 'https://x.dev';").findings.length, 0);
  assert.equal(maskComments("a /* b */ c").length, 11);
});
test("fix rewrites navigator.modelContext and the in-check", () => {
  const r = fixText("if ('modelContext' in navigator) navigator.modelContext.registerTool(t);");
  assert.equal(r.changes, 2);
  assert.equal(r.text, "if ('modelContext' in document) document.modelContext.registerTool(t);");
});
test("version-gated features are reported as notes", () => {
  const r = scanText("if ('modelContext' in document) { document.modelContext.waitForToolsUntil(p); document.modelContext.registerTool({ name: 'get_x', description: 'Gets x.', outputSchema: {}, annotations: { readOnlyHint: true }, execute() {} }); }");
  assert.equal(r.findings.filter((f) => f.rule === "needs-chrome").length, 2);
  assert.equal(r.findings.filter((f) => f.level !== "note").length, 0, JSON.stringify(r.findings));
});
test("regex literals containing /* or [/*] do not mask subsequent WebMCP code", () => {
  const src = "const re = /foo/*bar/i;\nconst cc = /[/*]/;\nnavigator.modelContext.registerTool({ name: 'BAD NAME', description: '' });";
  const r = scanText(src);
  assert.ok(rules(r).has("stale-navigator"));
  assert.ok(rules(r).has("invalid-name"));
  assert.ok(rules(r).has("empty-description"));
});
test("ternary and aliased modelContext checks count as feature detection", () => {
  const ternary = "document.modelContext ? document.modelContext.registerTool({ name: 'get_x', description: 'Gets x.', inputSchema: {}, annotations: { readOnlyHint: true }, execute() {} }) : null;";
  assert.ok(!rules(scanText(ternary)).has("no-feature-detection"));
  const aliased = "const mc = document.modelContext;\nif (!mc) throw new Error('missing');\ndocument.modelContext.registerTool({ name: 'get_x', description: 'Gets x.', inputSchema: {}, annotations: { readOnlyHint: true }, execute() {} });";
  assert.ok(!rules(scanText(aliased)).has("no-feature-detection"));
});
