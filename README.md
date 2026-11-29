# webmcp-doctor: find stale and invalid WebMCP code

**webmcp-doctor scans your site's WebMCP code (`document.modelContext`) and reports every call that the current spec or Chrome no longer supports, every tool definition `registerTool()` would reject, and every missing safety hint, each with a fix and a link to its source.**

```bash
npx github:NHTanvir/webmcp-doctor demo        # see it on a stale and a current example
npx github:NHTanvir/webmcp-doctor check .     # scan your project (JS, TS, JSX, Vue, Svelte, Astro, HTML)
npx github:NHTanvir/webmcp-doctor fix . --write   # rewrite navigator.modelContext to document.modelContext
```

Zero dependencies, no browser, no API key, Node.js 18 or later. Early release (0.1.0): static checks only.

## What is WebMCP, and why does WebMCP code go stale?

WebMCP is a proposed web standard that lets a page register tools for AI agents with `document.modelContext.registerTool()`. It is in origin trial in Chrome (from 149) and Edge (from 150), and the API has changed repeatedly in 2026: `provideContext()` and `clearContext()` were removed in March, `unregisterTool()` was replaced by an `AbortSignal`, the API moved from `navigator.modelContext` to `document.modelContext` in May, hints moved into `annotations` in July, and from Chrome 160 `getTools()` returns `Tool` objects. Guides and AI-written code still use the old shapes.

On 2026-11-29, GitHub code search counted about 13,800 public files that reference `navigator.modelContext`, against about 32,400 for `document.modelContext`, and about 1,000 that still call `provideContext()`.

## What does webmcp-doctor check?

| Rule | Level | What it catches | Source |
| --- | --- | --- | --- |
| `stale-navigator` | error | `navigator.modelContext` (moved to `document.modelContext`, 2026-05-27) | [spec #184](https://github.com/webmachinelearning/webmcp/pull/184) |
| `removed-provide-context`, `removed-clear-context` | error | `provideContext()` / `clearContext()` (removed 2026-03-05) | [spec #132](https://github.com/webmachinelearning/webmcp/pull/132) |
| `removed-unregister-tool` | error | `unregisterTool()`: unregister by aborting the `signal` passed to `registerTool()` | [spec #156](https://github.com/webmachinelearning/webmcp/pull/156) |
| `removed-window-events` | error | `window.ontoolactivated` / `ontoolcancel` (not supported from Chrome 156) | [Chrome docs](https://developer.chrome.com/docs/ai/webmcp/declarative-api) |
| `stale-top-level-hint` | error | `readOnlyHint` and friends outside `annotations` (moved 2026-07-21) | [spec #225](https://github.com/webmachinelearning/webmcp/pull/225) |
| `invalid-name`, `empty-description`, `missing-execute` | error | Tools `registerTool()` rejects: names must be 1-128 characters of `A-Z a-z 0-9 _ - .`; description and `execute` are required | [spec](https://webmachinelearning.github.io/webmcp/#dom-modelcontext-registertool) |
| `unknown-annotation` | warn | MCP hints such as `destructiveHint` that WebMCP silently ignores (it has only `readOnlyHint`, `untrustedContentHint`, `consequentialHint`, `debugging`) | [spec](https://webmachinelearning.github.io/webmcp/#model-context-tool) |
| `missing-consequential-hint` | warn | A tool that deletes, pays, sends or books without `consequentialHint: true` | [Chrome: secure tools](https://developer.chrome.com/docs/ai/webmcp/secure-tools) |
| `stale-registered-tool`, `deprecated-stringified-input`, `not-in-spec-client` | warn | `RegisteredTool` (Chrome 160 returns `Tool`), JSON-stringified `executeTool()` input (deprecated in Chrome 155), `requestUserInteraction()` | [spec #348](https://github.com/webmachinelearning/webmcp/pull/348), [Chrome docs](https://developer.chrome.com/docs/ai/webmcp/imperative-api) |
| `no-feature-detection`, `duplicate-name`, `long-name`, `long-description` | warn | Unguarded `registerTool()`, repeated names, names over 30 or descriptions over 500 characters (Chrome's recommended budgets) | [Chrome docs](https://developer.chrome.com/docs/ai/webmcp/secure-tools) |
| `declarative-missing-description`, `declarative-autosubmit-consequential` | error / warn | `<form toolname>` without `tooldescription`; `toolautosubmit` on a consequential form | [Chrome docs](https://developer.chrome.com/docs/ai/webmcp/declarative-api) |
| `needs-chrome`, `declarative-not-in-spec`, `missing-readonly-hint`, `negative-description` | note | `outputSchema` (Chrome 159+), `waitForToolsUntil()` (160+), the declarative API's removal from the spec, guidance on wording | [spec #338](https://github.com/webmachinelearning/webmcp/pull/338) |

`webmcp-doctor rules` prints every rule with its source. The score starts at 100 and loses 15 per error and 5 per warning; `check` exits 1 when there is an error, or when the score is below `--min-score`. `--json` gives a machine-readable report.

## FAQ

### Is `navigator.modelContext` deprecated?

Yes. The WebMCP spec moved the API to `document.modelContext` on 2026-05-27, and Chrome's documentation only describes `document.modelContext`. `webmcp-doctor fix . --write` rewrites the calls and the `'modelContext' in navigator` checks.

### How do I unregister a WebMCP tool now that `unregisterTool()` is gone?

Pass an `AbortSignal` when you register and abort it: `registerTool(tool, { signal: controller.signal })`, then `controller.abort()`.

### Does webmcp-doctor replace Chrome's WebMCP tools?

No. Chrome's DevTools WebMCP pane and the Model Context Tool Inspector show the tools a running page exposes, and WebMCP Evals tests them against an agent. webmcp-doctor reads source code, so it runs in CI and finds calls that fail before a tool is ever registered.

## Sources

[WebMCP spec](https://webmachinelearning.github.io/webmcp/) and its [commit history](https://github.com/webmachinelearning/webmcp/commits/main) (read at `47e2b99`, 2026-11-24) · Chrome for Developers: [WebMCP](https://developer.chrome.com/docs/ai/webmcp), [imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api), [best practices](https://developer.chrome.com/docs/ai/webmcp/best-practices), [secure tools](https://developer.chrome.com/docs/ai/webmcp/secure-tools) · research notes in [docs/NOTES-raw.md](docs/NOTES-raw.md).

MIT licensed. A false positive is a bug: open an issue with the rule and the line.
