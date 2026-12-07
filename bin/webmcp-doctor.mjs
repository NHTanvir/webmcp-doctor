#!/usr/bin/env node
// webmcp-doctor: find WebMCP code that is stale or invalid against the current spec and Chrome.
// Zero dependencies. Every rule cites its source (W3C WebMCP spec commits, Chrome for Developers docs).
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { join, relative, extname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const VERSION = "0.1.0";
const SPEC = "https://github.com/webmachinelearning/webmcp/pull/";
const DOCS = "https://developer.chrome.com/docs/ai/webmcp";
const EXT = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro", ".html", ".htm"]);
const SKIP = new Set(["node_modules", ".git", "dist", "build", "out", ".next", ".nuxt", "coverage", "vendor", ".turbo", ".cache"]);
const ANNOTATIONS = ["readOnlyHint", "untrustedContentHint", "consequentialHint", "debugging"];
const CONSEQUENTIAL = /(^|[_.-])(delete|remove|destroy|pay|purchase|buy|order|checkout|send|transfer|book|cancel|submit|publish|refund|withdraw)/i;
const READONLY = /^(get|list|search|find|read|fetch|show|view|lookup|query)([_.-]|[A-Z]|$)/;

const REGEX_PRE_KEYWORDS = new Set(["return", "throw", "case", "delete", "void", "typeof", "await", "yield", "in", "instanceof", "new", "else", "do", "of"]);

function startsRegex(out, idx) {
  let j = idx - 1;
  while (j >= 0 && /\s/.test(out[j])) j--;
  if (j < 0) return true;
  const prev = out[j];
  if ("([{,;:=!?&|^~+-%<>*/".includes(prev)) return !(prev === "/" && out[j - 1] === "*");
  if (/[A-Za-z0-9_$]/.test(prev)) {
    let k = j;
    while (k >= 0 && /[A-Za-z0-9_$]/.test(out[k])) k--;
    return REGEX_PRE_KEYWORDS.has(out.slice(k + 1, j + 1));
  }
  return false;
}

/** Blank out comments (keeping offsets and newlines) so commented-out code is not reported. */
export function maskComments(src) {
  let out = "", i = 0, q = null;
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (q) {
      out += c;
      if (c === "\\" && q !== "\n") { out += d ?? ""; i += 2; continue; }
      if (c === q || (c === "\n" && q !== "`")) q = null;
      i++; continue;
    }
    if (c === '"' || c === "'" || c === "`") { q = c; out += c; i++; continue; }
    if (c === "/" && d === "/" && src[i - 1] !== ":") { while (i < src.length && src[i] !== "\n") { out += " "; i++; } continue; }
    if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2); const end = e < 0 ? src.length : e + 2; out += src.slice(i, end).replace(/[^\n]/g, " "); i = end; continue; }
    if (c === "/" && startsRegex(out, i)) {
      out += "/"; i++;
      let inClass = false;
      while (i < src.length && src[i] !== "\n" && src[i] !== "\r") {
        if (src[i] === "\\") { out += src[i] + (src[i + 1] ?? ""); i += 2; continue; }
        if (src[i] === "[" && !inClass) inClass = true;
        else if (src[i] === "]" && inClass) inClass = false;
        else if (src[i] === "/" && !inClass) { out += "/"; i++; break; }
        out += src[i]; i++;
      }
      continue;
    }
    if (src.startsWith("<!--", i)) { const e = src.indexOf("-->", i + 4); const end = e < 0 ? src.length : e + 3; out += src.slice(i, end).replace(/[^\n]/g, " "); i = end; continue; }
    out += c; i++;
  }
  return out;
}

/** Index of the bracket that closes the one at `open`, skipping strings. -1 if unbalanced. */
function matchClose(s, open) {
  const pairs = { "{": "}", "[": "]", "(": ")" };
  const stack = []; let q = null;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === "}" || c === "]" || c === ")") { if (stack.pop() !== c) return -1; if (!stack.length) return i; }
  }
  return -1;
}

/** The object text with everything nested deeper than its top level blanked out. */
function topLevel(obj) {
  let out = "", depth = 0, q = null;
  for (let i = 0; i < obj.length; i++) {
    const c = obj[i];
    if (q) { out += depth <= 1 ? c : " "; if (c === "\\") { out += depth <= 1 ? obj[i + 1] ?? "" : " "; i++; } else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; out += depth <= 1 ? c : " "; continue; }
    if ("{[(".includes(c)) { depth++; out += depth <= 1 ? c : " "; continue; }
    if ("}])".includes(c)) { out += depth <= 1 ? c : " "; depth--; continue; }
    out += depth <= 1 ? c : c === "\n" ? "\n" : " ";
  }
  return out;
}

const literal = (flat, key) => {
  const m = new RegExp(`(?:^|[,{\\s])["']?${key}["']?\\s*:\\s*(["'\`])((?:\\\\.|(?!\\1)[\\s\\S])*)\\1\\s*(?:,|}|$)`).exec(flat);
  return m ? m[2] : undefined;
};

export const RULES = {
  "stale-navigator": ["error", "navigator.modelContext is the old location: the spec moved the API to document.modelContext on 2026-05-27 and Chrome's docs only document document.modelContext.", "Use document.modelContext (run `webmcp-doctor fix --write`).", SPEC + "184"],
  "removed-provide-context": ["error", "provideContext() was removed from the spec on 2026-03-05.", "Register each tool with document.modelContext.registerTool(tool).", SPEC + "132"],
  "removed-clear-context": ["error", "clearContext() was removed from the spec on 2026-03-05.", "Unregister tools by aborting the AbortSignal passed to registerTool(tool, { signal }).", SPEC + "132"],
  "removed-unregister-tool": ["error", "unregisterTool() is not in the spec (removed 2026-03-27): tools are unregistered with an AbortSignal.", "const c = new AbortController(); await document.modelContext.registerTool(tool, { signal: c.signal }); c.abort();", SPEC + "156"],
  "removed-window-events": ["error", "window.ontoolactivated / window.ontoolcancel are not supported from Chrome 156.", "Listen on document.modelContext instead: document.modelContext.addEventListener('toolactivated', …).", DOCS + "/declarative-api"],
  "stale-top-level-hint": ["error", "Hints moved into an `annotations` object on 2026-07-21; a top-level hint is ignored.", "Write annotations: { readOnlyHint: true } inside the tool.", SPEC + "225"],
  "unknown-annotation": ["warn", "Not a WebMCP annotation, so it is silently ignored. WebMCP's ToolAnnotations has only readOnlyHint, untrustedContentHint, consequentialHint and debugging (MCP's destructiveHint/idempotentHint/openWorldHint do not exist here).", "Use consequentialHint for significant or non-reversible actions.", "https://webmachinelearning.github.io/webmcp/#model-context-tool"],
  "not-in-spec-client": ["warn", "requestUserInteraction() belonged to ModelContextClient, which was removed from the spec on 2026-06-11.", "Do not rely on a second `client` argument to execute(); it receives (input, { signal }).", SPEC + "205"],
  "stale-registered-tool": ["warn", "getTools() returns `Tool` objects from Chrome 160, not `RegisteredTool` dictionaries, and `window` is renamed `source`. JSON.stringify(tool) now gives {}.", "Read tool.name / tool.source directly; do not spread or stringify the object.", SPEC + "348"],
  "deprecated-stringified-input": ["warn", "Passing JSON-stringified input to executeTool() is deprecated from Chrome 155.", "Pass the object itself: executeTool(tool, { text: 'Buy milk' }).", DOCS + "/imperative-api"],
  "invalid-name": ["error", "registerTool() rejects this name with InvalidStateError: names must be 1-128 characters of A-Z a-z 0-9 _ - .", "Rename the tool, for example create-event or search_products.", "https://webmachinelearning.github.io/webmcp/#dom-modelcontext-registertool"],
  "empty-description": ["error", "registerTool() rejects an empty description with InvalidStateError.", "Describe what the tool does and when to use it.", "https://webmachinelearning.github.io/webmcp/#dom-modelcontext-registertool"],
  "missing-execute": ["error", "`execute` is a required member of ModelContextTool; registerTool() throws a TypeError without it.", "Add execute: async (input, { signal }) => { … }.", "https://webmachinelearning.github.io/webmcp/#model-context-tool"],
  "long-name": ["warn", "Chrome recommends tool names of at most 30 characters.", "Shorten the name; keep a precise verb.", DOCS + "/secure-tools"],
  "long-description": ["warn", "Chrome recommends tool descriptions of at most 500 characters.", "Say what the tool does and when to use it, then stop.", DOCS + "/secure-tools"],
  "negative-description": ["note", "Chrome's guidance: use positive language and avoid \"Don't use this tool for…\" instructions.", "Describe when to use the tool instead.", DOCS + "/best-practices"],
  "missing-consequential-hint": ["warn", "This tool looks consequential (it changes, sends or buys something) but has no consequentialHint, so agents get no signal to ask the user first.", "Add annotations: { consequentialHint: true }.", DOCS + "/secure-tools"],
  "missing-readonly-hint": ["note", "This tool looks read-only but has no readOnlyHint.", "Add annotations: { readOnlyHint: true } if it changes no state.", DOCS + "/secure-tools"],
  "duplicate-name": ["warn", "Two tools share this name; registerTool() rejects a second tool with the same name in one document (InvalidStateError).", "Give each tool a unique name, or make sure they are never registered on the same page.", "https://webmachinelearning.github.io/webmcp/#dom-modelcontext-registertool"],
  "no-feature-detection": ["warn", "registerTool() is called with no feature detection: document.modelContext is undefined outside browsers with WebMCP (Chrome and Edge origin trial).", "Guard it: if ('modelContext' in document) { … } or load @w3c/webmcp-polyfill.", DOCS],
  "declarative-missing-description": ["error", "A declarative tool needs both toolname and tooldescription; removing either unregisters the tool.", "Add tooldescription=\"…\" to the form.", DOCS + "/declarative-api"],
  "declarative-autosubmit-consequential": ["warn", "toolautosubmit lets an agent submit this form without a user click, and the tool looks consequential.", "Drop toolautosubmit so the user confirms the submission.", DOCS + "/declarative-api"],
  "declarative-not-in-spec": ["note", "The declarative API (toolname / tooldescription) was removed from the spec \"for now\" on 2026-10-08; Chrome still documents it. Expect change.", "Prefer document.modelContext.registerTool() for anything you need to keep working.", SPEC + "338"],
  "needs-chrome": ["note", "", "", DOCS + "/imperative-api"],
};

export function scanText(text, file = "input.js") {
  const src = maskComments(text);
  const starts = [0]; for (let i = 0; i < src.length; i++) if (src[i] === "\n") starts.push(i + 1);
  const lineOf = (idx) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= idx) lo = m; else hi = m - 1; } return lo + 1; };
  const findings = [], tools = [];
  const add = (rule, idx, detail) => { const [level, message, fix, source] = RULES[rule]; findings.push({ rule, level, file, line: lineOf(idx), message: detail ? `${detail}${message ? " " + message : ""}` : message, fix, source }); };
  const each = (re, fn) => { for (const m of src.matchAll(re)) fn(m); };
  const webmcp = /modelContext/.test(src);

  each(/\bnavigator\s*\??\.\s*modelContext\b|["']modelContext["']\s+in\s+navigator\b/g, (m) => add("stale-navigator", m.index));
  each(/\bwindow\s*\.\s*ontool(?:activated|cancel)\b|\bwindow\s*\.\s*addEventListener\(\s*["']tool(?:activated|cancel)["']/g, (m) => add("removed-window-events", m.index));
  if (webmcp) {
    each(/\.\s*provideContext\s*\(/g, (m) => add("removed-provide-context", m.index));
    each(/\.\s*clearContext\s*\(/g, (m) => add("removed-clear-context", m.index));
    each(/\.\s*unregisterTool\s*\(/g, (m) => add("removed-unregister-tool", m.index));
    each(/\.\s*requestUserInteraction\s*\(/g, (m) => add("not-in-spec-client", m.index));
    each(/\bRegisteredTool\b/g, (m) => add("stale-registered-tool", m.index));
    each(/\.\s*executeTool\s*\([^()]*JSON\s*\.\s*stringify\s*\(/g, (m) => add("deprecated-stringified-input", m.index));
    each(/\boutputSchema\s*:/g, (m) => add("needs-chrome", m.index, "outputSchema needs Chrome 159 or later (stable 2026-12-08)."));
    each(/\.\s*waitForToolsUntil\s*\(/g, (m) => add("needs-chrome", m.index, "waitForToolsUntil() needs Chrome 160 or later (stable 2027-01-05)."));
  }

  each(/\.\s*registerTool\s*\(\s*\{/g, (m) => {
    const open = m.index + m[0].length - 1, close = matchClose(src, open);
    if (close < 0) return;
    const obj = src.slice(open, close + 1), flat = topLevel(obj);
    const name = literal(flat, "name"), description = literal(flat, "description");
    const ann = /\bannotations\s*:\s*\{([^{}]*)\}/.exec(obj)?.[1] ?? "";
    tools.push({ name: name ?? null, file, line: lineOf(open) });
    if (name !== undefined) {
      if (!/^[A-Za-z0-9_.-]{1,128}$/.test(name)) add("invalid-name", open, `"${name}":`);
      else if (name.length > 30) add("long-name", open, `"${name}" is ${name.length} characters.`);
    }
    if (description !== undefined) {
      if (description.trim() === "") add("empty-description", open, name ? `"${name}":` : "");
      else if (description.length > 500) add("long-description", open, `${name ? `"${name}": ` : ""}${description.length} characters.`);
      if (/\b(?:don'?t|do not|never)\s+use\b/i.test(description)) add("negative-description", open, name ? `"${name}":` : "");
    }
    if (!/(?:^|[,{\s])(?:async\s+)?["']?execute["']?\s*(?::|\(|,|})/.test(flat) && !/\.\.\./.test(flat)) add("missing-execute", open, name ? `"${name}":` : "");
    for (const h of flat.matchAll(/(?:^|[,{\s])["']?(readOnlyHint|destructiveHint|idempotentHint|openWorldHint|consequentialHint|untrustedContentHint)["']?\s*:/g)) add("stale-top-level-hint", open, `${h[1]} on ${name ? `"${name}"` : "this tool"}:`);
    for (const k of ann.matchAll(/(?:^|[,\s])["']?([A-Za-z_$][\w$]*)["']?\s*:/g)) if (!ANNOTATIONS.includes(k[1])) add("unknown-annotation", open, `${k[1]} on ${name ? `"${name}"` : "this tool"}:`);
    if (/\bdebugging\s*:\s*true/.test(ann)) add("needs-chrome", open, "The debugging annotation needs Chrome 156 or later.");
    // A leading read verb wins: search_orders reads, it does not order.
    if (name && READONLY.test(name)) { if (!/\breadOnlyHint\s*:\s*true/.test(ann)) add("missing-readonly-hint", open, `"${name}":`); }
    else if (name && CONSEQUENTIAL.test(name) && !/\bconsequentialHint\s*:\s*true/.test(ann)) add("missing-consequential-hint", open, `"${name}":`);
  });

  const first = /\b(?:document|navigator)\s*\.\s*modelContext\s*\.\s*registerTool\s*\(/.exec(src);
  const aliasGuarded = [...src.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:document|navigator)\s*\.\s*modelContext\b/g)]
    .some((m) => {
      const id = m[1].replace(/\$/g, "\\$");
      return new RegExp(`!\\s*${id}\\b|\\b${id}\\s*(?:\\?\\.|\\?(?!\\.)|\\|\\||&&|\\)|[!=]==?)`).test(src);
    });
  const guarded = /["']modelContext["']\s+in\s+(?:document|navigator)|(?:document|navigator)\s*\.\s*modelContext\s*(?:\?\.|\?(?!\.)|\|\||&&|\)|[!=]==?)|typeof\s+(?:document|navigator)\s*\.\s*modelContext|!\s*(?:document|navigator)\s*\.\s*modelContext\b|webmcp-polyfill|@mcp-b\//.test(src) || aliasGuarded;
  if (first && !guarded) add("no-feature-detection", first.index);

  let declarative = false;
  each(/<form\b[^>]*\btoolname\s*=\s*(?:\{\s*)?["'`]([^"'`]*)["'`][^>]*>/gi, (m) => {
    declarative = true; tools.push({ name: m[1], file, line: lineOf(m.index) });
    if (!/\btooldescription\s*=/i.test(m[0])) add("declarative-missing-description", m.index, `"${m[1]}":`);
    if (/\btoolautosubmit\b/i.test(m[0]) && CONSEQUENTIAL.test(m[1])) add("declarative-autosubmit-consequential", m.index, `"${m[1]}":`);
  });
  if (declarative) add("declarative-not-in-spec", src.search(/\btoolname\s*=/i));
  return { findings, tools };
}

export function fixText(text) {
  let n = 0;
  const out = text
    .replace(/\bnavigator(\s*\??\.\s*)modelContext\b/g, (_, dot) => { n++; return `document${dot}modelContext`; })
    .replace(/(["'])modelContext\1(\s+in\s+)navigator\b/g, (_, q, mid) => { n++; return `${q}modelContext${q}${mid}document`; });
  return { text: out, changes: n };
}

export function listFiles(target) {
  if (statSync(target).isFile()) return [target];
  const out = [];
  const walk = (dir) => { for (const name of readdirSync(dir).sort()) { const p = join(dir, name); let st; try { st = statSync(p); } catch { continue; } if (st.isDirectory()) { if (!SKIP.has(name) && !name.startsWith(".")) walk(p); } else if (EXT.has(extname(name)) && st.size < 2_000_000 && !/\.min\.js$/.test(name)) out.push(p); } };
  walk(target);
  return out;
}

export function scanPath(target) {
  const root = statSync(target).isFile() ? resolve(target, "..") : target;
  const findings = [], tools = []; let files = 0;
  for (const f of listFiles(target)) {
    const text = readFileSync(f, "utf8");
    if (!/modelContext|toolname|ontoolactivated|ontoolcancel/.test(text)) continue;
    files++; const r = scanText(text, relative(root, f) || f);
    findings.push(...r.findings); tools.push(...r.tools);
  }
  const seen = new Map();
  for (const t of tools) { if (!t.name) continue; const prev = seen.get(t.name); if (prev && prev.file === t.file) findings.push({ rule: "duplicate-name", level: "warn", file: t.file, line: t.line, message: `"${t.name}" is also registered at line ${prev.line}. ${RULES["duplicate-name"][1]}`, fix: RULES["duplicate-name"][2], source: RULES["duplicate-name"][3] }); else seen.set(t.name, t); }
  const count = (l) => findings.filter((f) => f.level === l).length;
  const summary = { files, tools: tools.length, errors: count("error"), warnings: count("warn"), notes: count("note") };
  return { tool: "webmcp-doctor", version: VERSION, target, score: Math.max(0, 100 - 15 * summary.errors - 5 * summary.warnings), summary, findings, tools };
}

function render(r, color) {
  const c = (n, s) => (color ? `\u001b[${n}m${s}\u001b[0m` : s);
  const out = [`${c(1, `webmcp-doctor ${VERSION}`)} · WebMCP checked against the spec of 2026-11-24 and Chrome 149-160`, ""];
  if (r.summary.files === 0) { out.push("No WebMCP code found (no modelContext calls or toolname forms)."); return out.join("\n"); }
  const byFile = new Map(); for (const f of r.findings) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);
  for (const [file, list] of byFile) {
    out.push(c(1, file));
    for (const f of list.sort((a, b) => a.line - b.line)) {
      const tag = f.level === "error" ? c(31, "error") : f.level === "warn" ? c(33, "warn ") : c(90, "note ");
      out.push(`  ${String(f.line).padStart(4)}  ${tag}  ${c(36, f.rule)}  ${f.message}`);
      if (f.fix) out.push(`              fix: ${f.fix}`);
      if (f.level !== "note") out.push(c(90, `              ${f.source}`));
    }
    out.push("");
  }
  const s = r.summary, score = r.score >= 90 ? c(32, `${r.score}/100`) : r.score >= 60 ? c(33, `${r.score}/100`) : c(31, `${r.score}/100`);
  out.push(`${c(1, "Score")} ${score}  ${s.errors} errors · ${s.warnings} warnings · ${s.notes} notes · ${s.tools} tools in ${s.files} files`);
  return out.join("\n");
}

const HELP = `webmcp-doctor ${VERSION}: find stale and invalid WebMCP code (document.modelContext)

Usage:
  webmcp-doctor check [path]         Scan JS/TS/JSX/Vue/Svelte/Astro/HTML (default: .)
  webmcp-doctor fix [path] [--write] Rewrite navigator.modelContext to document.modelContext (dry run without --write)
  webmcp-doctor demo                 Scan the bundled stale and current example sites
  webmcp-doctor rules                List every rule with its source

Options: --json   --min-score <n>   --no-color
Exit codes: 0 no errors, 1 errors found (or score below --min-score), 2 usage error.`;

export function main(argv, out = console.log) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  const pos = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--min-score");
  const [cmd, target = "."] = pos;
  const color = !flags.has("--no-color") && process.stdout.isTTY && !process.env.NO_COLOR;
  if (!cmd || flags.has("--help") || cmd === "help") { out(HELP); return 0; }
  if (cmd === "--version" || flags.has("--version")) { out(VERSION); return 0; }
  if (cmd === "rules") { for (const [id, [level, message, , source]] of Object.entries(RULES)) if (message) out(`${id.padEnd(38)} ${level.padEnd(5)} ${message}\n${" ".repeat(45)}${source}`); return 0; }
  if (cmd === "demo") {
    const base = fileURLToPath(new URL("../examples/", import.meta.url));
    for (const name of ["stale-site", "current-site"]) { out(`\n=== examples/${name} ===`); out(render(scanPath(join(base, name)), color)); }
    return 0;
  }
  if (!existsSync(target)) { console.error(`webmcp-doctor: no such path: ${target}`); return 2; }
  if (cmd === "check") {
    const r = scanPath(target);
    out(flags.has("--json") ? JSON.stringify(r, null, 2) : render(r, color));
    const i = argv.indexOf("--min-score"), min = i >= 0 ? Number(argv[i + 1]) : undefined;
    return r.summary.errors > 0 || (min !== undefined && r.score < min) ? 1 : 0;
  }
  if (cmd === "fix") {
    let total = 0;
    for (const f of listFiles(target)) { const text = readFileSync(f, "utf8"); const r = fixText(text); if (r.changes) { total += r.changes; out(`${flags.has("--write") ? "fixed" : "would fix"}  ${f}  (${r.changes} change${r.changes === 1 ? "" : "s"})`); if (flags.has("--write")) writeFileSync(f, r.text); } }
    out(total ? `${total} change(s)${flags.has("--write") ? " written" : ": re-run with --write to apply"}.` : "Nothing to fix.");
    return 0;
  }
  console.error(`webmcp-doctor: unknown command "${cmd}"\n\n${HELP}`); return 2;
}

let direct = false; try { direct = !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch {}
if (direct) process.exitCode = main(process.argv.slice(2));
