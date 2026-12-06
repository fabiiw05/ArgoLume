# ArgoLume Implementation Plan

Status: **Phases 0 through 5 implemented** (2026-12). Every planned feature is in and the release
pipeline is built; pushing the first `v*` tag is the remaining step, and the three non-x86-Linux
targets stay unverified until it runs. This document records the research, risks, decisions and
task breakdown.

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

| Item                                                | Result                                                                                                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Bun 1.3.6 + OpenTUI 0.9.9                           | Works; native lib loads (darwin-arm64 verified)                                                                                                |
| `bun build --compile` with OpenTUI                  | Works on macOS arm64 and linux amd64 (binary ~130 MB, runs `--demo` headlessly). Linux arm64 and macOS Intel unverified until a real tag build |
| React 19.3 + `@opentui/react` (peer `react >=19.2`) | OK                                                                                                                                             |
| TanStack Query 5 without DOM                        | OK; `networkMode: "always"`, no focus/online refetch                                                                                           |
| Zustand 5 (vanilla store + `useStore`)              | OK                                                                                                                                             |
| Zod 4 (`looseObject`, `strictObject`, `prefault`)   | OK                                                                                                                                             |
| TypeScript 7.0 (native `tsc`)                       | OK for `--noEmit` type checking                                                                                                                |
| Biome 2.6                                           | OK                                                                                                                                             |

No alternative technology was needed. No extra dependencies beyond the recommended stack.

## 2. Technical risks

| Risk                                           | Mitigation                                                                                                                                                                                                                                                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenTUI is pre-1.0; APIs change                | Thin component layer (`Line`, `Panel`, `Dialog`); APIs verified from installed `.d.ts`; pinned via `bun.lock`                                                                                                                                                                                             |
| Global key handler sees keys typed into inputs | Central dispatcher with scope stack; `input` scope only binds Enter/Esc                                                                                                                                                                                                                                   |
| Thousands of apps → slow rendering             | Windowed table (only visible rows rendered), memoized filter/sort, perf tests at 100/1k/5k                                                                                                                                                                                                                |
| Credential leaks into logs/UI                  | Token only from env vars, `redact()` on every error/log line, registered secrets masked, `--token` rejected                                                                                                                                                                                               |
| Mixing data between Argo CD instances          | One data source per context; query keys prefixed `["ctx", name]`; context view remounts on switch; in-flight requests cancelled                                                                                                                                                                           |
| Accidental production changes                  | Read-only enforced in UI, application guard and HTTP client; production badge                                                                                                                                                                                                                             |
| Polling overload / hard refresh                | Polling never sends `refresh`; min interval 2 s; exponential backoff to 5 min                                                                                                                                                                                                                             |
| Standalone binary + native lib                 | Verified locally on darwin-arm64 and linux-amd64. `--version` alone never calls `createCliRenderer()`, so it cannot catch a broken native lib; the release workflow (Phase 5) builds and smoke-tests each of the 4 targets on a matching-architecture runner by actually starting the renderer (`--demo`) |
| Terminal ESC/Alt ambiguity                     | Documented; Esc is still the universal "back/cancel" key                                                                                                                                                                                                                                                  |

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
| Theme engine, 16 built-ins, custom YAML themes, live switching                    | `src/themes/*`, `src/screens/settings/theme-picker.tsx`               |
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

## 5. Phase 2 — Core operations ✅

| Task                                                                      | Main files                                                                                           |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Sync (`POST …/sync`) and refresh/hard refresh (`GET …?refresh=`)          | `src/api/operations.ts`                                                                              |
| NDJSON streaming in the HTTP client (header-only timeout, in-band errors) | `src/api/client.ts` (`stream()`)                                                                     |
| Confirmation dialogs (prune/force extra step, typed name in production)   | `src/screens/applications/sync-dialog.tsx`                                                           |
| Operation tracking until `operationState.phase` settles, toast + footer   | `src/commands/sync.tsx`, `src/components/layout/footer.tsx`, `src/stores/app-store.ts`               |
| Resource tree (`/resource-tree`) + pure builder from `parentRefs`         | `src/api/resources.ts`, `src/domain/resource-tree.ts`, `src/screens/application-detail/resources.ts` |
| Diff and Manifest (`/managed-resources`), Secret masking on by default    | `src/domain/diff.ts`, `src/domain/secrets.ts`, `…/diff.ts`, `…/manifest.ts`                          |
| Pod logs streaming, bounded buffer, abort on unmount                      | `src/api/logs.ts`, `src/hooks/use-log-stream.ts`, `…/logs.ts`                                        |
| Events (`/events`) and sync history (`status.history`)                    | `src/api/events.ts`, `…/events.ts`, `…/history.ts`                                                   |
| Seven detail tabs with lazy per-tab queries and per-tab view state        | `src/screens/application-detail/{tabs.ts,application-detail-screen.tsx}`                             |
| Demo backend for every new endpoint (deterministic, simulated sync)       | `src/mock/{generator.ts,mock-data-source.ts}`                                                        |

Decisions worth remembering:

- A `GET` carrying `refresh=` reconciles server-side, so the HTTP client and the demo data source treat
  it as a write; read-only contexts block it.
- `createQueryClient()` must call `enableLiveRefetch()`: TanStack Query reads a missing `window` as
  "server" and then never schedules `refetchInterval`, which silently disabled all polling under Bun.
- `useSyncCommands()` is instantiated once in `ContextView` and passed down; a hook owned by a component
  that unmounts on confirm loses its mutation callbacks.
- Diff/manifest rendering goes through `Line` + `Segments` (display-width aware, control chars stripped)
  rather than OpenTUI `<diff>`/`<code>`, which take whole strings and would bypass that.
- **Corrected after release (FAB-49):** `ResourceDiff.diff` was removed from `/managed-resources` in
  Argo CD v1.6, so the first implementation showed "No differences" for every resource on a real
  instance — only the demo data, which filled the field in, looked right. The Diff tab now compares
  `normalizedLiveState` against `predictedLiveState` itself (`src/domain/text-diff.ts`, Myers), the
  same pair the Argo CD Web UI diffs, with `diff` kept only as a fallback for pre-1.6 servers and an
  explicit "Diff unavailable" state when the API returns nothing to compare. Those four state fields
  are **JSON** strings, so both tabs render them as YAML (`src/domain/manifest-text.ts`); the Manifest
  tab had been printing raw JSON. Secrets are masked per line by position
  (`sensitiveManifestLines`) rather than by masking before diffing, so a changed Secret still shows as
  changed without revealing either value. Diffing is memoised per API response: it is per-response
  work, not per-keypress work.

Out of scope for Phase 2 by design: multi-selection and bulk operations, command palette, rollback,
selective sync, auto-sync toggle, watch API.

## 6. Phase 3 — Advanced UX ✅

| Task                                                                         | Main files                                                                                           |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Action registry shared by the key dispatcher and the palette                 | `src/keybindings/{registry.ts,actions.ts}`, `src/hooks/use-keymap.tsx`                               |
| Keybinding conflict detection, custom-binding visibility in help             | `src/keybindings/resolver.ts`, `src/screens/help/help-dialog.tsx`                                    |
| Command palette (fuzzy ranking, grouped, disabled actions shown with reason) | `src/screens/palette/{command-palette.tsx,fuzzy-match.ts}`                                           |
| Multi-selection in the list, bulk sync with a concurrency limit              | `src/stores/app-store.ts`, `src/screens/applications/bulk-dialog.tsx`, `src/commands/concurrency.ts` |
| Watch API behind `refresh.strategy: watch`, with reconnect and fallback      | `src/api/watch.ts`, `src/hooks/use-application-watch.ts`, `src/hooks/queries.ts`                     |
| Per-resource sync status merged from `status.resources[]`                    | `src/api/mappers.ts`, `src/domain/resource-tree.ts`, `…/resources.ts`                                |
| Performance measurement of the whole render path at 5,000 applications       | `tests/ui/perf-5000.test.tsx`                                                                        |

Decisions worth remembering:

- The registry is the **single** lookup for "what would pressing this key do". `AvailableAction.run()`
  re-resolves the handler at call time, so the palette runs the real handler instead of a second table,
  and invoking a stale entry after its component unmounted is a safe no-op.
- The palette has its own `palette` key scope bound only to non-text keys, so letters fall through to a
  real OpenTUI `<input>`. It must not set the shared `inputMode`, which also drives the list's filter input.
- `s`/`S` act on the selection when one exists, otherwise on the row under the cursor. Bulk always
  confirms, with the **context** name typed in production contexts (there is no single application name).
- Watch events are applied with `setQueryData(key, current => …)` and never from a snapshot taken at
  connect time: a list fetch resolving between the snapshot and the first event truncated the list to the
  event's contents (reproduced live as "2 apps" instead of 128).
- Falling back from watch to polling is terminal for that mount by design; a context switch, `Ctrl+R` or
  re-enabling watch starts over.
- Measured at 5,000 applications: initial render ~400 ms, filtering ~70 ms, paging ~190 ms, detail open
  ~20 ms, resize ~21 ms, select-all plus render ~200 ms, sorting ~220–260 ms. Only sorting stands out, and
  it is **not** in ArgoLume's code: filter plus sort is ~5 ms and the React commit ~5 ms, so the rest sits
  in OpenTUI's native paint path when the whole order changes. Left unfixed rather than papered over.

Out of scope for Phase 3 by design: rollback, selective sync, auto-sync toggle, and the other-entity screens.

## 7. Phase 4 — Extended management ✅

| Task                                                                | Main files                                                                                                                      |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| ApplicationSets / Projects / Clusters / Repositories, read-only     | `src/api/{applicationsets,projects,clusters,repositories}.ts`, `src/screens/{application-sets,projects,clusters,repositories}/` |
| View switcher (`v`) and an `entities` key scope with its own `back` | `src/screens/views/`, `src/hooks/use-keymap.tsx`                                                                                |
| Generic windowed table shared by the new screens                    | `src/components/table/generic-table.tsx`                                                                                        |
| Rollback (`POST …/rollback`)                                        | `src/api/operations.ts`, `src/commands/rollback.tsx`, `…/rollback-dialog.tsx`                                                   |
| Selective sync (`SyncRequest.resources`)                            | `src/screens/application-detail/resources.ts`, `…/sync-dialog.tsx`                                                              |
| Auto-sync toggle (`PUT …/spec`)                                     | `src/commands/auto-sync.tsx`, `…/auto-sync-dialog.tsx`                                                                          |
| argocd CLI context import and SSO through it                        | `src/config/argocd-cli.ts`, `src/auth/credentials.ts`                                                                           |
| Username/password session login with an interactive prompt          | `src/auth/session-login.ts`, `src/components/dialog/masked-input.tsx`                                                           |
| External credential command                                         | `src/auth/credential-command.ts`                                                                                                |
| Refresh a rejected credential (401 → `invalidate()` → one retry)    | `src/api/client.ts`                                                                                                             |

Decisions worth remembering:

- Credential sources are a discriminated union (`credentials: { type: cliContext | session | command }`),
  mutually exclusive with `tokenEnv`. A context with two sources is a configuration error, not a silent
  precedence rule. The argocd CLI config is re-read on every `getToken()`, so an `argocd login --sso`
  is picked up with no extra plumbing, and imported contexts are only used when a context opts in.
- The credential command takes an argv array, never a shell string, so there is no injection surface,
  and a failure never echoes the command's output.
- A 401 triggers `credentials.invalidate?.()` and exactly one retry. That cannot double-apply a mutation
  because a 401 is rejected at the authentication layer before the handler runs; a stream only retries
  if nothing has been yielded yet.
- The password prompt cannot reuse the shared `inputMode` flag: the applications screen renders its own
  focused filter `<input>` whenever that flag is set, and the first attempt leaked the typed password
  into the filter box. `activeScopes` returns `["input"]` for the prompt instead.
- The masked field bypasses OpenTUI's `<input>` and keeps the real text in local state only. Colour-based
  masking was rejected because `captureCharFrame` ignores colour, so the plaintext would still sit in the
  character grid — and in a test frame.
- Rollback refuses while auto-sync is enabled, since the controller would immediately sync forward again,
  and never offers the currently deployed revision as a target.
- Selective sync resolves an unmanaged child (Pod, ReplicaSet, …) to its nearest managed ancestor: only
  resources in `status.resources[]` are individually syncable.
- Clusters have no per-cluster path parameter in the swagger, only `server`/`name` query filters, so the
  screen is list-only.

Out of scope for Phase 4 by design: bulk auto-sync, any write operation on the new entity screens.

## 8. Phase 5 — Release

| Task                                                                 | Main files                                                                          |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Screenshots/GIF from `--demo`                                        | `docs/images/*`, `scripts/screenshots*` (separate lane)                             |
| Tag-triggered release workflow, 4 native targets, draft release      | `.github/workflows/release.yml`                                                     |
| Tag/`package.json` version preflight check                           | `scripts/release/check-version.ts`                                                  |
| Per-target smoke test (`--version` + a real `--demo` renderer start) | `scripts/release/smoke-test.ts`, `…/smoke-test-checks.ts`                           |
| Homebrew formula, generated from real release checksums              | `packaging/homebrew/argolume.rb.tmpl`, `scripts/release/render-homebrew-formula.ts` |
| `.tar.gz` artifacts + CI archive-layout check (installable by mise)  | `.github/workflows/release.yml`, `scripts/release/verify-archive.ts`                |
| Release runbook                                                      | `docs/RELEASING.md`                                                                 |

Decisions worth remembering:

- `--version`/`--help` return before `createCliRenderer()` runs, so they never touch the native OpenTUI
  library and cannot catch a broken build for a target. The smoke test instead runs `--demo --debug`
  non-interactively (redirected stdin/stdout, no TTY) and requires the renderer to still be running after
  6s before sending it `SIGTERM`; exiting earlier means the native library failed to load. Verified
  locally end-to-end on linux/amd64, including both failure modes (version mismatch, simulated native-lib
  crash) — linux/arm64 and both darwin targets are unverified until a real tag is pushed and built on
  GitHub's matching-architecture runners.
- Each of the 4 targets builds **and smoke-tests** on a runner of its own architecture
  (`ubuntu-24.04`/`ubuntu-24.04-arm`/`macos-15`/`macos-15-intel`) rather than cross-compiling from one
  host. Confirmed locally that cross-compiling isn't just unverified but broken: `bun install` only
  fetches the `@opentui/core-*` optional dependency matching the current host, so e.g.
  `--target=bun-darwin-arm64` from linux/amd64 fails to even bundle (`Could not resolve:
  "@opentui/core-darwin-arm64"`), before any smoke test could run.
- The Homebrew formula is generated from a release's real `.sha256` files, not hand-maintained, and the
  renderer fails loudly if any of the 4 platforms is missing rather than emitting a half-filled formula.
  The `fabiiw05/homebrew-argolume` tap does not exist yet; nothing in the release workflow depends on it,
  and `docs/RELEASING.md` documents the (currently deferred) manual steps for when it is created.
- The release workflow only ever produces a **draft** GitHub Release; publishing is a manual step. It
  never tags, pushes, or triggers anything — a human pushes the `v*` tag that starts it.
- Releases attach **archives**, not bare binaries: installers derive the command name from the artifact,
  so v0.1.0's `argolume-<version>-<os>-<arch>` files installed as `argolume-0.1.0` (mise `github:`) or
  `ArgoLume` (`ubi:`) and left no working `argolume` command. Each `.tar.gz` now holds exactly one
  executable named `argolume`, which `scripts/release/verify-archive.ts` enforces in CI (name, regular
  file, executable bit, `--version` of the extracted file) because none of that is visible in the release
  UI. The Homebrew formula's `install` is a plain `bin.install "argolume"` as a result. Verified locally
  by serving a real archive over `http://127.0.0.1` and installing it with mise — same extraction and
  `PATH` logic the `github:` backend uses after asset selection; asset selection itself is only
  exercisable against a published release (see `docs/RELEASING.md` §2.2, §3.1).

## 9. Verification policy

At the end of every phase: `bun run typecheck && bun run lint && bun test`, plus a manual `bun run demo`
smoke test. Tests never contact a real Argo CD and never perform mutations against real systems.
