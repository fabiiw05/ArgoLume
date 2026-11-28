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

| Layer          | Directories                                                            | Responsibility                                                                                                                                        | May import                        |
| -------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Presentation   | `src/screens`, `src/components`, `src/themes`, `src/keybindings`       | Rendering, layout, key→action mapping                                                                                                                 | application, domain               |
| Application    | `src/hooks`, `src/stores`, `src/commands`, `src/runtime`               | Data fetching (TanStack Query), UI state (Zustand), command guards, context lifecycle                                                                 | domain, infrastructure interfaces |
| Infrastructure | `src/api`, `src/auth`, `src/config`, `src/mock`, `src/utils/logger.ts` | HTTP client, credentials, config files, demo backend, logging                                                                                         | domain                            |
| Domain         | `src/domain`                                                           | Application and resource models, status enums, filtering, sorting, summaries, resource-tree building, unified-diff parsing, Secret masking (all pure) | nothing                           |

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

## Error handling

`ArgoApiError` (`src/api/errors.ts`) has a `kind` (`authentication`, `permission`, `not-found`, `network`,
`timeout`, `tls`, `server`, `invalid-response`, `read-only`, `cancelled`), optional HTTP `status` and a
user-facing `hint`. Messages are passed through `redact()` at construction. Screens render errors with
`MessageBlock`/`staleLine`; a `ScreenErrorBoundary` contains render errors; `unhandledRejection` is logged, not fatal.

Startup errors (`ConfigError`, `CliUsageError`) are printed as plain text before the renderer starts.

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

Default bindings live in `src/keybindings/defaults.ts`; `keybindings.yaml` overrides are validated by `buildKeymap`.
The footer and help overlay are generated from the active keymap, so custom bindings are reflected automatically.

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
- Perf tests cover 100 / 1,000 / 5,000 applications (`tests/unit/filter.test.ts`). Use
  `ARGOLUME_DEMO_APPS=5000 bun run demo` for a manual check.

## Themes

`Theme.colors` is a record of semantic tokens (`src/themes/types.ts`). Components reference tokens only
(`fg: "healthDegraded"`). Custom YAML themes extend a base theme. The active theme id lives in the store,
so switching is immediate; `index.tsx` also updates the renderer background. Status icons come from
`iconSet()` (Unicode / ASCII / none); status text is always shown next to the icon.

## Configuration

`src/config/schema.ts` (Zod, strict objects so typos are reported), `loader.ts` (YAML parsing with
line/column errors, plaintext-secret detection), `paths.ts` (XDG), `state.ts` (last context, theme — never
credentials, written atomically with mode 0600). See `docs/CONFIGURATION.md`.

## Extension points for later phases

| Feature                                 | Where it plugs in                                                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Rollback / selective sync               | `src/api/operations.ts` (`SyncRequest.resources` is already carried through) + a command in `src/commands/` calling `assertWritable` |
| More detail tabs                        | a pure `Segments[]` builder in `src/screens/application-detail/` plus an entry in `tabs.ts`                                          |
| Other resources (Projects, Clusters, …) | new endpoint module + domain type + screen; `Screen` union in the store                                                              |
| Command palette                         | an action registry shared with `useKeyScope` handlers                                                                                |
| SSO / CLI import / credential command   | new `CredentialProvider` implementations in `src/auth/`                                                                              |
| Watch API                               | alternative to `refetchInterval` in `src/hooks/queries.ts` behind `refresh.strategy`                                                 |
