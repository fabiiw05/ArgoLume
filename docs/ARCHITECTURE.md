# Architecture

ArgoLume is a single Bun process rendering a React tree through OpenTUI. It talks to one or more
Argo CD API servers over HTTPS (REST/JSON).

```text
 index.tsx ── bootstrap.ts ──► config / themes / keymap / ContextRegistry   (fail fast, plain-text errors)
     │
     └─ createCliRenderer → <App>
          QueryClientProvider ─ ServicesProvider ─ KeymapProvider ─ Root
                                                                   ├─ ContextView (key = context name)
                                                                   │    Header · Dashboard · Screen · Footer
                                                                   └─ Overlays (Help, Contexts, Themes, Sync dialog)
```

## Layers

| Layer          | Directories                                                            | Responsibility                                                                                                                                                     | May import                        |
| -------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| Presentation   | `src/screens`, `src/components`, `src/themes`, `src/keybindings`       | Rendering, layout, key→action mapping                                                                                                                              | application, domain               |
| Application    | `src/hooks`, `src/stores`, `src/commands`, `src/runtime`               | Data fetching (TanStack Query), UI state (Zustand), command guards, context lifecycle                                                                              | domain, infrastructure interfaces |
| Infrastructure | `src/api`, `src/auth`, `src/config`, `src/mock`, `src/utils/logger.ts` | HTTP client, credentials, config files, demo backend, logging                                                                                                      | domain                            |
| Domain         | `src/domain`                                                           | Application and resource models, status enums, filtering, sorting, summaries, resource-tree building, line diffing, JSON→YAML manifests, Secret masking (all pure) | nothing                           |

Rules:

- **UI never performs HTTP.** Screens call hooks in `src/hooks/queries.ts`; hooks call an
  `ArgoDataSource` obtained from `ContextRegistry`.
- **All Argo CD traffic goes through `ArgoHttpClient.request()`**, or `ArgoHttpClient.stream()` for
  line-delimited JSON (`src/api/client.ts`). Endpoint modules (`applications.ts`, `version.ts`,
  `operations.ts`, `resources.ts`, `events.ts`, `logs.ts`) only build paths/queries and map responses.
- API responses are validated with lenient Zod schemas (`src/api/schemas.ts`, `looseObject`) and mapped
  to domain types (`src/api/mappers.ts`). The UI only sees domain types.

## Contexts and isolation

`ContextRegistry` (`src/runtime/contexts.ts`) turns config entries (or demo definitions) into
`ContextInfo` and lazily creates **one data source per context**:

- `HttpArgoDataSource` → `ArgoHttpClient` with its own `CredentialProvider`, TLS settings, timeout and read-only flag.
- `MockArgoDataSource` for `--demo` (in-memory, deterministic generator, no network).

Isolation guarantees:

1. Credentials are per-client; no global token.
2. Query keys are always `["ctx", <context>, …]` (`queryKeys`), so caches never mix.
3. `ContextView` is keyed by context name — switching unmounts every observer of the old context, which stops its polling.
4. The context switcher calls `queryClient.cancelQueries({ queryKey: ["ctx", old] })`; the client wires
   TanStack's `AbortSignal` into `fetch` (combined with a timeout via `AbortSignal.any`).
5. Per-context navigation state (screen, cursor) is reset by `setContext`.

## Data flow and polling

`useApplicationsQuery` / `useApplicationQuery` / `useVersionQuery`:

- `refetchInterval = pollInterval(base, failureCount, error)` — base from `refresh.interval` (≥ 2 s),
  exponential backoff while failing, capped at 5 min; non-retryable errors (auth/permission) wait ≥ 60 s.
- One quick retry for retryable errors only.
- **Polling never sends `refresh=`**, so it never triggers reconciliation or a hard refresh.
- `connectionStatus()` derives `connecting | connected | reconnecting | error` and `stale` for the header.
  When a refresh fails after data was loaded, the last data stays on screen with a banner.
- `Ctrl+R` invalidates the current context's queries (client-side reload only).
- Detail tabs fetch lazily: `useResourceTreeQuery`, `useManagedResourcesQuery` and
  `useApplicationEventsQuery` are `enabled` only while their tab is open.
- `createQueryClient()` calls `enableLiveRefetch()`. TanStack Query decides it runs on a server when
  `window` is missing and a "server" never schedules `refetchInterval`; Bun has no `window`, so without
  this override **no polling would fire at all**.

### Log streaming

`ArgoHttpClient.stream()` reads `response.body` as line-delimited JSON, unwraps grpc-gateway
`{"result":…}` / `{"error":…}` envelopes and validates every item with a Zod schema. `timeoutMs`
bounds only the wait for response headers, so a `follow` stream stays open until the caller's
`AbortSignal` fires. `useLogStream` (`src/hooks/use-log-stream.ts`) keeps a bounded ring buffer and
aborts on unmount or when the Logs tab closes; log data never enters the query cache.

## Operations (sync / refresh)

1. A key in the `list` or `detail` scope calls `useSyncCommands()` (`src/commands/sync.tsx`), which is
   instantiated **once** in `ContextView` and passed down as a prop — a hook owned by a component that
   unmounts on confirm would silently lose its mutation callbacks.
2. `canMutate`/`assertWritable` reject read-only contexts before any dialog opens.
3. `SyncDialog` confirms in steps: options (prune, dry-run, force, strategy) → confirmation showing
   context, application, destination and current state → an extra acknowledgement for prune/force →
   typing the application name in `production` contexts.
4. `useSyncMutation` / `useRefreshMutation` call `assertWritable` again, then go through the data source.
5. The accepted operation is tracked in the store and `OperationTrackers` polls that single application
   with `useOperationQuery` (≥ 2 s) until `operationState.phase` settles, then raises a success or error
   toast and stops. The footer shows an aggregate `⟳ syncing: N` indicator.

Refresh and hard refresh are user actions only; hard refresh is confirmed because Argo CD reconciles for it.

`s`/`S` act on the multi-selection when one exists, otherwise on the row under the cursor. A bulk sync
always confirms (bulk is itself a dangerous operation), lists every affected application, and in a
`production` context requires typing the **context** name, since there is no single application name.
Execution goes through `mapWithConcurrency` (`src/commands/concurrency.ts`) with at most
`operations.maxConcurrency` in flight; one failure never aborts the rest, each application keeps its own
tracked operation, and the result is reported as one aggregate summary rather than a toast per application.

## Live updates (watch)

With `refresh.strategy: watch`, `useApplicationWatch` consumes `GET /api/v1/stream/applications` through
`client.stream()` and applies each event with `setQueryData(key, current => applyApplicationWatchEvent(current ?? [], event))`.
Reading the cache's live value on every event is deliberate: an earlier version kept a snapshot taken at
connect time, and a list fetch resolving between that snapshot and the first event truncated the list to
the event's contents. `resourceVersion` ordering is tracked separately.

While a watch is streaming, the list query's `refetchInterval` stands down; `decideWatchRecovery` reuses
`pollInterval`'s backoff for a bounded number of reconnects, falls back immediately on authentication or
permission errors, and then resumes polling — the header shows `Connected (polling fallback)` so the
indicator never lies, and a streaming watch is never reported as stale. Falling back is terminal for that
mount; a context switch, `Ctrl+R` or re-enabling watch starts over. Operation tracking keeps its own fast
poll in either strategy.

## Error handling

`ArgoApiError` (`src/api/errors.ts`) has a `kind` (`authentication`, `permission`, `not-found`, `network`,
`timeout`, `tls`, `server`, `invalid-response`, `read-only`, `cancelled`), optional HTTP `status` and a
user-facing `hint`. Messages are passed through `redact()` at construction. Screens render errors with
`MessageBlock`/`staleLine`; a `ScreenErrorBoundary` contains render errors; `unhandledRejection` is logged, not fatal.

Startup errors (`ConfigError`, `CliUsageError`) are printed as plain text before the renderer starts.

## Credentials

`CredentialProvider` (`src/auth/`) is the only seam that touches a secret, and a context names exactly one
source — `tokenEnv`, or a `credentials: { type: cliContext | session | command }` block. Two sources on one
context is a configuration error rather than a precedence rule.

- `cliContext` reads `~/.config/argocd/config` on every `getToken()`, so an `argocd login --sso` is picked
  up without extra plumbing. Nothing from that file is ever copied into ArgoLume's config or state.
- `session` logs in with `POST /api/v1/session`, caching the token until shortly before its JWT `exp`. The
  password comes from `passwordEnv` or an interactive masked prompt, never from config or a CLI argument.
  The provider is single-flight, so concurrent queries produce one login and one prompt.
- `command` runs an argv array (never a shell string, so there is no injection surface) with a timeout,
  and reports a failure without echoing the command's output.

`invalidate?()` lets a caching provider drop a rejected token: on a 401 the client calls it and retries
once. That cannot double-apply a mutation, because a 401 is rejected at the authentication layer before
the handler runs; a stream only retries if nothing has been yielded yet.

The masked prompt keeps the typed text in local component state, registers it with `registerSecret()` and
drops it after handing it over. It deliberately does not reuse the shared `inputMode` flag, which also
drives the applications screen's filter input, and it does not rely on colour for masking: `captureCharFrame`
ignores colour, so the plaintext would still be in the character grid.

## Read-only enforcement (defence in depth)

1. **UI** — mutating actions in a read-only context never open a dialog; they explain why instead.
2. **Application layer** — `assertWritable(context, action)` (`src/commands/guard.ts`) must wrap every command.
3. **HTTP client** — `ArgoHttpClient.assertWritable()` rejects any non-GET/HEAD request (except `POST /api/v1/session`)
   _before_ network I/O when the client is read-only. A `GET` carrying `refresh=` is treated as a write too,
   because Argo CD reconciles the application for it; the demo data source mirrors the same rules.

`--readonly` forces read-only for every context. Argo CD RBAC is never bypassed; 403s are surfaced as
"Permission denied".

## Keyboard

OpenTUI delivers every key to the global `useKeyboard` handler, including keys typed into an input. ArgoLume therefore routes keys itself (`src/hooks/use-keymap.tsx`):

1. `normalizeKeyEvent` → canonical key (`G`, `ctrl+p`, `enter`, `shift+tab`).
2. `activeScopes(state)`:
   - input focused → `["input"]` (only Enter/Esc are bound; other keys go to the input)
   - dialog open → `["dialog"]`
   - otherwise → `[screen scope, "global"]`
3. `KeyResolver` matches (supports sequences like `g g` with a 1 s timeout) and returns `{scope, action}`.
4. Components register handlers with `useKeyScope(scope, { action: fn })`; the newest registration wins.
5. `Ctrl+C` always exits.

Default bindings live in `src/keybindings/defaults.ts`; `keybindings.yaml` overrides are validated by `buildKeymap`,
which also rejects conflicts within a scope (the same key on two actions, or a sequence prefix such as `g`
bound alone while `g g` exists). The footer and help overlay are generated from the active keymap, so custom
bindings are reflected automatically and marked as overrides.

`ActionRegistry` (`src/keybindings/registry.ts`) holds the live `useKeyScope` registrations and is the
**single** lookup for "what would pressing this key do". `getAvailableActions(scopes, keymap)` returns the
actions that currently have a handler, with their keys and availability, and each entry's `run()`
re-resolves the handler at call time — so the command palette invokes the real handler rather than a
parallel table, and invoking an entry whose component has unmounted is a safe no-op. A mutating action
registers `{ run, disabledReason }` to stay listed but inert (e.g. in a read-only context); the registry
never inspects context state itself.

The command palette (`Ctrl+K`) runs in its own `palette` scope, bound only to non-text keys so letters
reach a real OpenTUI `<input>`. It deliberately does not set `inputMode`, which also drives the
applications screen's filter input.

## State

`src/stores/app-store.ts` — a vanilla Zustand store created per app instance (tests create their own):
active context, theme (+ live preview), screen, overlay (including the `{kind:"sync"}` dialog
descriptor), input mode, filter draft/query, quick filter, sort, cursor key (stable across polling and
re-sorting), preview toggle, toast, and `trackedOperations` (in-flight syncs keyed by application).

Server data is never copied into Zustand; it lives in the TanStack Query cache. Detail-tab view state
(active tab, per-tab scroll offset, resource expansion and cursor, Secret masking, manifest mode, log
follow) is local to `ApplicationDetailScreen`, so leaving the screen resets it.

## Rendering and performance

- `Line` renders one non-wrapping line of styled segments clipped by **display width**
  (`Bun.stringWidth`, grapheme-aware truncation) and strips control characters from server data.
- `ApplicationTable` renders only the visible window (`scrollWindow`); rows are memoized.
- `resolveColumns` drops columns by priority and distributes extra width to flex columns
  (`src/components/table/columns.ts`); `computeLayout` decides side/bottom/no preview and dashboard
  visibility from terminal size. Resizes re-render via `useTerminalDimensions`.
- Filter input is debounced (120 ms); filter + sort are memoized on `[apps, query, sort]`.
- Perf tests cover 100 / 1,000 / 5,000 applications for filtering (`tests/unit/filter.test.ts`) and the
  whole render path at 5,000 (`tests/ui/perf-5000.test.tsx`). Use `ARGOLUME_DEMO_APPS=5000 bun run demo`
  for a manual check.
- Measured at 5,000 applications: initial render ~400 ms, filtering ~70 ms, paging ~190 ms, opening the
  detail screen ~20 ms, resize ~21 ms, select-all plus render ~200 ms, sorting ~220–260 ms. Sorting is the
  only slow one and it is not in ArgoLume's code: filter plus sort is ~5 ms and the React commit ~5 ms, so
  the remainder is OpenTUI's native paint when the whole row order changes.

## Themes

`Theme.colors` is a record of semantic tokens (`src/themes/types.ts`). Components reference tokens only
(`fg: "healthDegraded"`). Custom YAML themes extend a base theme. The active theme id lives in the store,
so switching is immediate; `index.tsx` also updates the renderer background. Status icons come from
`iconSet()` (Unicode / ASCII / none); status text is always shown next to the icon.

## Configuration

`src/config/schema.ts` (Zod, strict objects so typos are reported), `loader.ts` (YAML parsing with
line/column errors, plaintext-secret detection), `paths.ts` (XDG), `state.ts` (last context, theme — never
credentials, written atomically with mode 0600). See `docs/CONFIGURATION.md`.

## Extension points

| Feature                       | Where it plugs in                                                                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Another write operation       | an endpoint in `src/api/operations.ts`, an `ArgoDataSource` method, a mutation hook, and a command in `src/commands/` calling `assertWritable`; reuse the dialog chain in `sync-dialog.tsx` |
| Another detail tab            | a pure `Segments[]` builder in `src/screens/application-detail/` plus an entry in `tabs.ts`                                                                                                 |
| Another entity screen         | endpoint module + domain type in `entities.ts` + a `GenericTable` screen + a `Screen` variant and an entry in the view switcher                                                             |
| Another action in the palette | nothing: give the binding metadata in `src/keybindings/actions.ts` and the registry lists and runs it                                                                                       |
| Another credential source     | a `CredentialProvider` in `src/auth/` plus a variant of the `credentials` union in `src/config/schema.ts`                                                                                   |
| A new entity's bulk operation | `mapWithConcurrency` (`src/commands/concurrency.ts`) with `operations.maxConcurrency`                                                                                                       |
