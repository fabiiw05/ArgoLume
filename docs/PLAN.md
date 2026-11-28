# ArgoLume Implementation Plan

Status: **Phase 0 and Phase 1 implemented** (2026-11). This document records the research,
risks, decisions and task breakdown, and is the backlog for later phases.

## 1. Research summary

### Repository

The repository started empty (one `README.md`, one commit). No existing code needed to be preserved.

### OpenTUI (`@opentui/core` / `@opentui/react` 0.9.x)

Verified against the installed package type definitions and README (not just the web docs):

- Entry: `createCliRenderer(config)` + `createRoot(renderer).render(<App/>)`. `render()` was removed.
- `tsconfig`: `jsx: "react-jsx"`, `jsxImportSource: "@opentui/react"`.
- Intrinsic elements: `box`, `text` (+ `span`/`strong`/…), `input`, `select`, `scrollbox`, `tab-select`,
  `code`, `diff`, `line-number`, `markdown`. Box supports `border`, `borderStyle`
  (`single|double|rounded|heavy`), `customBorderChars`, `title`, `bottomTitle`, `position: "absolute"`, `zIndex`.
- Hooks: `useKeyboard(handler)`, `useTerminalDimensions()`, `useOnResize`, `useRenderer`.
  `KeyEvent` has `name`, `ctrl`, `meta`, `shift`, `option`, `preventDefault()`. Shifted letters arrive as
  `name: "g", shift: true`.
- A global `useKeyboard` handler receives **every** key, even while an `<input focused>` consumes it.
  → ArgoLume must implement its own scope routing (see ARCHITECTURE.md §Keyboard).
- Testing: `@opentui/react/test-utils` → `testRender(node, { width, height })` returns
  `mockInput` (`pressKey`, `typeText`, key codes such as `"RETURN"`/`"ESCAPE"`), `captureCharFrame()`,
  `resize()`, `renderOnce()`. A lone ESC is emitted after a short disambiguation delay.
- `createCliRenderer({ exitOnCtrlC: false })` lets the app own Ctrl+C. `renderer.closed` resolves after `destroy()`.
- `renderer.setBackgroundColor()` exists for live theme switching.

### Argo CD REST API (swagger `master`, latest release v3.6.3)

- Auth: `Authorization: Bearer <token>` (preferred) or `argocd.token` cookie. `POST /api/v1/session`
  `{username,password}` → `{token}` (local accounts only).
- `GET /api/version` → `{ Version, BuildDate, GitCommit, Platform, … }`.
- `GET /api/v1/applications` query: `name, refresh, projects[], resourceVersion, selector, repo, appNamespace, project[]`.
  No `fields` filter in the spec. Watch endpoint: `GET /api/v1/stream/applications`.
- `GET /api/v1/applications/{name}?appNamespace=…`. `refresh=hard` triggers reconciliation, so polling never sends `refresh`.
- Health: `Unknown, Progressing, Healthy, Suspended, Degraded, Missing`. Sync: `Unknown, Synced, OutOfSync`.
  Operation phase: `Running, Terminating, Failed, Error, Succeeded`.
- `spec.sources[]` = multi-source; `spec.syncPolicy.automated.enabled` (newer) may be absent → enabled when block exists.
- Errors: `{ error, code, message, details }` (grpc-gateway); 401 unauthenticated, 403 RBAC, 404 not found.
- argocd CLI config (`~/.config/argocd/config`): `contexts[{name,server,user}]`, `servers[{server,insecure,grpc-web,plain-text,…}]`,
  `users[{name,auth-token,refresh-token}]` — relevant for the Phase 4 import.

### Stack compatibility

| Item                                                | Result                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------------------------- |
| Bun 1.3.6 + OpenTUI 0.9.9                           | Works; native lib loads (darwin-arm64 verified)                                  |
| `bun build --compile` with OpenTUI                  | Works on macOS arm64 (binary ~72 MB, runs `--demo`). Linux/amd64 to verify in CI |
| React 19.3 + `@opentui/react` (peer `react >=19.2`) | OK                                                                               |
| TanStack Query 5 without DOM                        | OK; `networkMode: "always"`, no focus/online refetch                             |
| Zustand 5 (vanilla store + `useStore`)              | OK                                                                               |
| Zod 4 (`looseObject`, `strictObject`, `prefault`)   | OK                                                                               |
| TypeScript 7.0 (native `tsc`)                       | OK for `--noEmit` type checking                                                  |
| Biome 2.6                                           | OK                                                                               |

No alternative technology was needed. No extra dependencies beyond the recommended stack.

## 2. Technical risks

| Risk                                           | Mitigation                                                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| OpenTUI is pre-1.0; APIs change                | Thin component layer (`Line`, `Panel`, `Dialog`); APIs verified from installed `.d.ts`; pinned via `bun.lock`                   |
| Global key handler sees keys typed into inputs | Central dispatcher with scope stack; `input` scope only binds Enter/Esc                                                         |
| Thousands of apps → slow rendering             | Windowed table (only visible rows rendered), memoized filter/sort, perf tests at 100/1k/5k                                      |
| Credential leaks into logs/UI                  | Token only from env vars, `redact()` on every error/log line, registered secrets masked, `--token` rejected                     |
| Mixing data between Argo CD instances          | One data source per context; query keys prefixed `["ctx", name]`; context view remounts on switch; in-flight requests cancelled |
| Accidental production changes                  | Read-only enforced in UI, application guard and HTTP client; production badge                                                   |
| Polling overload / hard refresh                | Polling never sends `refresh`; min interval 2 s; exponential backoff to 5 min                                                   |
| Standalone binary + native lib                 | Verified locally on darwin-arm64; CI builds and runs `--version` on Linux/macOS                                                 |
| Terminal ESC/Alt ambiguity                     | Documented; Esc is still the universal "back/cancel" key                                                                        |

## 3. Phase 0 — Foundation ✅

- [x] OpenTUI and Argo CD API research (above)
- [x] Bun project, `package.json` scripts, `tsconfig.json` (strict, `noUncheckedIndexedAccess`)
- [x] Biome (format + lint), Bun test
- [x] `AGENTS.md`, `docs/ARCHITECTURE.md`, this plan
- [x] GitHub Actions CI (typecheck, lint, test, build on ubuntu + macos)

## 4. Phase 1 — MVP ✅

| Task                                                                              | Main files                                                            |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Main layout (header, dashboard strip, panels, footer)                             | `src/app.tsx`, `src/components/layout/*`                              |
| Theme engine, 13 built-ins, custom YAML themes, live switching                    | `src/themes/*`, `src/screens/settings/theme-picker.tsx`               |
| Configuration loader (XDG, Zod validation, friendly errors, no plaintext secrets) | `src/config/*`                                                        |
| Argo CD API client (timeouts, cancellation, TLS, error mapping, read-only)        | `src/api/*`                                                           |
| Token authentication (env var per context)                                        | `src/auth/credentials.ts`                                             |
| Mock mode (`--demo`, 5 contexts incl. auth/network failures)                      | `src/mock/*`                                                          |
| Application list (windowed table, responsive columns)                             | `src/screens/applications/*`, `src/components/table/*`                |
| Health / sync status (icon + text + color)                                        | `src/components/status/*`, `src/themes/icons.ts`                      |
| Search / filter (qualifiers, negation, quick filters) / sort                      | `src/domain/filter.ts`                                                |
| Application detail (Overview)                                                     | `src/screens/application-detail/*`                                    |
| Context switcher (isolated clients, cancellation, persisted last context)         | `src/runtime/contexts.ts`, `src/screens/contexts/*`                   |
| Error handling (API errors, stale data, retry/backoff, error boundary)            | `src/api/errors.ts`, `src/hooks/queries.ts`                           |
| Read-only mode (3 layers)                                                         | `src/api/client.ts`, `src/commands/guard.ts`                          |
| Keybindings (scopes, sequences, user overrides), help overlay                     | `src/keybindings/*`, `src/hooks/use-keymap.tsx`, `src/screens/help/*` |

Out of scope for Phase 1 by design: any mutating operation (sync/refresh/rollback…), resource tree,
diff, logs, events, history tab, multi-selection, command palette.

## 5. Next phases (backlog)

### Phase 2 — Core operations

1. `src/api/operations.ts`: `POST /applications/{name}/sync` (body: `revision, prune, dryRun, strategy.apply.force, resources, syncOptions.items, appNamespace`),
   refresh/hard refresh via `GET …?refresh=normal|hard` (explicit user action only). Every call through `assertWritable` + client guard.
2. Confirmation dialog component (extra confirmation for prune/force; production context requires typing the app name).
3. Operation status tracking (poll the single app until `operationState.phase` settles; toast + footer status).
4. Resource tree: `GET /resource-tree`, tree builder from `parentRefs` (pure, unit-tested), lazy per app.
5. Manifest viewer and Diff viewer from `GET /managed-resources` (`normalizedLiveState`/`predictedLiveState`, `diff`),
   using OpenTUI `<diff>`/`<code>`; Secret data masked by default.
6. Pod logs: `GET /applications/{name}/logs` streaming (NDJSON), bounded buffer, abort on unmount.
7. Events (`GET /events`), Sync history tab (`status.history`).
8. Detail tabs: add to `application-detail-screen.tsx` (tab bar already in place).

### Phase 3 — Advanced UX

Multi-selection + bulk operations with a concurrency limiter (`operations.maxConcurrency`), command palette
(fuzzy, contextual, uses the same action registry as keybindings), custom keybinding polish, watch API
(`/api/v1/stream/applications`) behind `refresh.strategy: watch`, performance work (row virtualization is already in place).

### Phase 4 — Extended management

ApplicationSets / Projects / Clusters / Repositories (read-only screens), selective sync, rollback,
auto-sync toggle, argocd CLI context import (`~/.config/argocd/config`), username/password session,
external credential command (`credentialCommand: ["op", "read", "…"]`) via the `CredentialProvider` interface, SSO via the argocd CLI.

### Phase 5 — Release

Screenshots/GIF from `--demo`, GitHub Releases with standalone binaries for darwin/linux × arm64/amd64
(`bun build --compile --target=bun-<os>-<arch>`; verify OpenTUI native lib per target), Homebrew formula.

## 6. Verification policy

At the end of every phase: `bun run typecheck && bun run lint && bun test`, plus a manual `bun run demo`
smoke test. Tests never contact a real Argo CD and never perform mutations against real systems.
