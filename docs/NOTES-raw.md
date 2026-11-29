# Raw research notes (working file, to be turned into docs/RESEARCH.md) — started 2026-11-29

## Idea selection (why WebMCP)
- All six earlier repos: 0-3 stars -> distribution + idea selection matter more than build quality.
- Rejected: site agent-readiness (Cloudflare isitagentready; clones 0-15★), SEO regression gates (crawlgate, seo-gate, sitemend, seo-ci ... all <10★; squirrelscan 339★),
  stale AGENTS.md/CLAUDE.md linter (driftlint 62★ v0.20 already has dead-path/dead-command/dead-glob/--diff/--fix; agnix 501★).
- WebMCP: spec repo webmachinelearning/webmcp 5,071★; GoogleChromeLabs/webmcp-tools 809★ (inspector ext, LLM evals, skills, demos — NO deterministic linter/compat/codemod);
  Doriandarko/webmcp-starter 215★; webfuse-com/awesome-webmcp 149★; MiguelsPizza/WebMCP 1,106★.
  Existing linters: pravoobi/webmcp-lint 0★ (npm webmcp-lint 0.2.1, last publish 2026-09-22, ts-morph + Playwright, 16 rules) -> predates Oct/Nov spec changes;
  onegate-bot/webmcpgate 1★; ibsoftssocial/webmcp-validator-sdk 0★; OtienoKeith/webmcp-doctor 0★ (single push 2026-08-27).
  Marketplace search "webmcp": 2 actions (webmcp-gauge, effectprint-behavioral-contract-audit).
- npm name webmcp-doctor: free (2026-11-29). Marketplace slug webmcp-doctor: 404 (free).

## Adoption / news
- ppc.land 2026-11-24 (Luis Rijo), "Google's change to Chrome's AI agent feature breaks early testers' code":
  WebMCP ~0.51% of Chrome page loads (origin-trial usage threshold 0.5%); exception requested up to 2.0% on 2026-10-28 (API owner approvals Oct 28, Nov 2, Nov 4).
  André Cipriani Bandarra (Chrome DevRel, AI) LinkedIn post 2026-11-23: expect "significant changes" in "the next few weeks"; "they will allow us to ship a stabilized subset of the API in early 2027".
  Chrome 160: getTools() returns `Tool` interface instead of `RegisteredTool` dictionary; `window` renamed `source`; tools keyed by hidden UUID; inputSchema/annotations null not undefined;
  JSON.stringify(tool) -> {} ; {...tool} copies nothing; structuredClone(tool) throws. Spec PR #348 (opened Oct 15, merged ~Nov 19, commit 14b6d53).
  Origin trial: Chrome 149-156 originally; extended to Chrome 162 (blink-dev Intent to Extend Experiment 2026-09-28). Chrome 153 (2026-09-08) = first two-week release.
  Farolino blink-dev 2026-09-29: imperative API far more popular than declarative; investing more in imperative.
- Implementation status (spec repo implementation-status.md @47e2b99): Chrome OT live in 149; Edge OT live in 150; ChatGPT Desktop supports; Brave Leo AI chat default in Brave 1.102.2 (expected 2027-01-05);
  Meta Ray-Ban Display coming soon; Firefox/Safari: standards-position issues only. `@w3c/webmcp-polyfill` npm provides document.modelContext.

## Spec (webmachinelearning/webmcp @ 47e2b993ea9fd0599ffca3f58588eb3fd5f474f2, 2026-11-24) — index.bs
- partial interface Document { [SecureContext, SameObject] readonly attribute ModelContext modelContext; }
- interface ModelContext : EventTarget { Promise<undefined> registerTool(ModelContextTool tool, optional ModelContextRegisterToolOptions options = {});
  undefined waitForToolsUntil(Promise<any> promise); Promise<sequence<Tool>> getTools(optional ModelContextGetToolOptions options = {});
  Promise<DOMString> executeTool(Tool tool, optional object inputObject, optional ModelContextExecuteToolOptions options = {});
  attribute EventHandler ontoolchange; ontoolactivated; ontoolcancel; }
- dictionary ModelContextTool { required DOMString name; USVString title; required DOMString description; object inputSchema; object outputSchema; required ToolExecuteCallback execute; ToolAnnotations annotations; }
- dictionary ToolAnnotations { boolean readOnlyHint=false; untrustedContentHint=false; consequentialHint=false; debugging=false; }
- callback ToolExecuteCallback = Promise<any> (object inputObject, ToolExecuteCallbackOptions options); ToolExecuteCallbackOptions { required AbortSignal signal; }
- ModelContextRegisterToolOptions { sequence<USVString> exposedTo; AbortSignal signal; }  (unregister = abort the signal; NO unregisterTool)
- ModelContextGetToolOptions { sequence<USVString> fromOrigins; }   ModelContextExecuteToolOptions { AbortSignal signal; }
- interface Tool { name; title; description; object? inputSchema; object? outputSchema; WindowProxy? source; USVString origin; object? annotations; }
- ToolActivatedEvent / ToolCancelEvent { toolName }
- registerTool rejects: InvalidStateError if doc not fully active; NotAllowedError if "tools" permissions policy disallows; InvalidStateError on duplicate name;
  InvalidStateError if name empty, >128 chars, or has chars outside ASCII alphanumeric, _ - . ; InvalidStateError if description empty;
  schema serialization exceptions (TypeError when JSON.stringify yields undefined); aborted signal -> abort reason; exposedTo origin not parseable/potentially trustworthy -> SecurityError.
- inputSchema: "" (non-object) -> TypeError during dictionary conversion.
- Permissions policy feature "tools", default allowlist 'self'. Disable: `Permissions-Policy: tools=()`. Cross-origin iframes need allow="tools".
- tool execution errors: tool not found NotFoundError; invalid input DataError; tool rejected OperationError; unserializable result OperationError; target document unloaded AbortError.
- Spec history (commit dates): 2026-03-02 basic registerTool/unregisterTool; 2026-03-05 remove provideContext()/clearContext() (#132); 2026-03-09 declarative explainer (#76);
  2026-03-27 remove unregisterTool() from explainer (#156); 2026-05-27 move modelContext getter to Document (#184); 2026-06-11 remove ModelContextClient (#205);
  2026-07-21 annotations into separate object (#225); 2026-09-30 remove origin-keyed agent cluster requirement (#330); 2026-10-08 remove declarative API from the spec for now (#338);
  2026-10-08 specific DOMException types instead of UnknownError (#339); 2026-11-02 outputSchema (#254); 2026-11-09 toolactivated event after execute (#371);
  2026-11-19 Tool interface (#348); 2026-11-24 waitForToolsUntil (#373); 2026-11-23 link @w3c/webmcp-polyfill (#387).

## Chrome docs (developer.chrome.com/docs/ai/webmcp/*; imperative-api updated 2026-11-26, best-practices 2026-10-30, secure-tools 2026-09-01, declarative-api 2026-09-25, overview 2026-10-07)
- Unregister: AbortSignal; from Chrome 153 unregistering does not cancel in-flight executions.
- JSON-stringified input arguments to executeTool deprecated from Chrome 155.
- `debugging` annotation from Chrome 156; window.ontoolactivated / window.ontoolcancel not supported from Chrome 156 (use document.modelContext).
- outputSchema from Chrome 159. waitForToolsUntil(promise) from Chrome 160 (ready when promises settle or after 10 s).
- getTools(): alphabetical, same-origin by default; cross-origin needs getTools({fromOrigins}) + exposedTo.
- Declarative (still documented in Chrome): form toolname + tooldescription (required), toolparamdescription on fields, toolautosubmit; SubmitEvent.agentInvoked, respondWith(Promise);
  :tool-form-active, :tool-submit-active.
- Flags: chrome://flags/#enable-webmcp-testing. DevTools Application > WebMCP pane. Model Context Tool Inspector extension. Frameworks: use-webmcp-tool (React), Angular, Vue useWebMCP; npm webmcp-types.
- Best practices (numbered in subagent report): single-purpose tools, precise verb names (create-event vs start-event-creation-process), positive descriptions (avoid "Don't use this tool for..."),
  accept raw user input, specific param types, natural-language enums, descriptive errors, validate strictly in code / loosely in schema, register when useful + unregister when not, static registration default.
- Secure tools: untrustedContentHint for UGC/external data; consequentialHint for high-stakes/non-reversible; readOnlyHint for no state change; exposedTo only trusted origins;
  CHARACTER BUDGETS (recommended, subject to change): 500 chars per tool description; 150 per parameter description; 30 per tool name and per parameter name; 1.5K per tool output.

## Public-code counts (GitHub code search API total_count, 2026-11-29; approximate)
document.modelContext 32,384 · navigator.modelContext 13,824 · modelContext.registerTool 14,560 · document.modelContext.registerTool 8,672 · navigator.modelContext.registerTool 2,640 ·
modelContext.provideContext 1,004 (navigator.modelContext.provideContext 748) · modelContext.clearContext 96 · modelContext.unregisterTool 433 · requestUserInteraction 1,538 (not WebMCP-only) ·
toolautosubmit 3,408 · "toolname tooldescription language:HTML" 2,080 · window.ontoolactivated 23 · modelContext.getTools 3,192 · modelContext.executeTool 2,648 · modelContextTesting 848

## Search demand (Google autocomplete 2026-11-29)
webmcp: github, chrome, google, challenge, openai, example, vs mcp, hackathon, extension, demo · webmcp chrome: extension, flag, example, 146, canary, version, enable, support, devtools ·
webmcp vs mcp (server/apps/ui), vs playwright mcp, vs chrome devtools mcp · webmcp test: testing, tester, test site, "enable webmcp testing", "webmcp for testing flag" ·
navigator.modelcontext: registertool, mdn, testing, api · document.modelcontext(.registertool) · webmcp declarative api / vs imperative · webmcp security · webmcp tools (chrome/github/extension) ·
webmcp polyfill · webmcp react · webmcp nextjs · webmcp origin trial · webmcp lint: none (open)

## Chrome release schedule (chromiumdash fetch_milestone_schedule, 2026-11-29) — stable dates
149 2026-06-02 · 150 06-30 · 151 07-28 · 152 08-25 · 153 09-08 (first 2-week release) · 154 09-22 · 155 10-06 · 156 10-20 · 157 11-03 · 158 11-17 (current stable) ·
159 2026-12-08 · 160 2027-01-05 (branch point 2026-11-30) · 161 01-19 · 162 02-02 (origin trial extended through 162) · 163 02-16

## DECISION (2026-11-29): build `webmcp-doctor`
Version-aware WebMCP linter + migration codemods + URL check, driven by a sourced compatibility dataset (feature x Chrome version: added/deprecated/removed, each with a primary source).
Unique vs webmcp-lint (0★, Sept, heavy deps): current spec (Tool interface, outputSchema, waitForToolsUntil, declarative removed from spec), per-Chrome-version breakage, codemods
(navigator.modelContext -> document.modelContext, unregisterTool -> AbortSignal, provideContext/clearContext, top-level hints -> annotations, window -> source), zero deps, no browser needed.
Rules from: spec registerTool algorithm (name 1-128 [A-Za-z0-9_.-], non-empty description, object schemas, duplicate names), Chrome best-practices + secure-tools (30/500/150 char budgets,
readOnlyHint/consequentialHint/untrustedContentHint, positive descriptions), declarative form attrs.
Launch assets planned: data study from GitHub code-search counts + scan of top WebMCP demo repos; fix PRs to those repos (needs user approval); blog on naymul.com; Marketplace Action (slug free).

## TODO next session
1. Find Chromium IDL dir (not under modules/model*; try `gh api repos/chromium/chromium/contents/third_party/blink/renderer/modules/ai` or core/; search "model_context.idl") and diff IDL per release tag -> compat table.
2. Verify navigator->document rename Chrome version (blogs say Chrome 150 deprecates navigator.modelContext) from Chromium source / chromestatus 5117755740913664.
3. Read @w3c/webmcp-polyfill, use-webmcp-tool, webmcp-types; pravoobi/webmcp-lint rule list (for honest comparison).
4. Build (reuse statelint's lexer/source/diff/args/color), tests, demo, docs, repo (public from the start: private repos cannot run Actions on this account), Action, blog.
