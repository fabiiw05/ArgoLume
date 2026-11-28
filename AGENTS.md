# AGENTS.md

Guidance for humans and AI agents working on ArgoLume.

## Commands

```bash
mise install           # install the pinned toolchain (Bun) from mise.toml
bun install            # install (bun.lock is committed)
bun run demo           # run the TUI against mock data (no network)
bun run dev -- --help  # run from source with arguments
bun test               # all tests (unit, integration, ui)
bun run typecheck      # tsc --noEmit
bun run lint           # biome check .
bun run format         # biome format --write .
bun run build          # standalone binary → dist/argolume
```

Run `bun run typecheck && bun run lint && bun test` before finishing any change
(or `mise run check`, which is the same thing through the pinned toolchain).

## Project map

- `src/index.tsx` CLI entry, `src/bootstrap.ts` startup (config, themes, keymap, contexts)
- `src/api/` Argo CD HTTP client, endpoint modules, Zod schemas, mappers, errors
- `src/domain/` pure model + filter/sort — no React, no I/O
- `src/runtime/contexts.ts` per-context data sources (HTTP or mock)
- `src/hooks/` TanStack Query hooks, services context, keyboard dispatcher
- `src/stores/app-store.ts` Zustand UI state
- `src/screens/`, `src/components/` presentation
- `src/themes/`, `src/keybindings/`, `src/config/`
- `tests/unit`, `tests/integration` (Bun.serve mock Argo CD), `tests/ui` (OpenTUI `testRender`)
- Docs: `docs/PLAN.md` (roadmap/backlog), `docs/ARCHITECTURE.md`, `docs/CONFIGURATION.md`, `docs/KEYBINDINGS.md`

## Rules

1. **No HTTP from UI code.** Add endpoint functions in `src/api/`, expose them on `ArgoDataSource`,
   consume them via hooks in `src/hooks/queries.ts`.
2. **Query keys start with `queryKeys.context(name)`.** Never cache Argo CD data outside TanStack Query.
3. **Every mutation** must call `assertWritable()` (`src/commands/guard.ts`) and go through
   `ArgoHttpClient.request()` (which blocks it again in read-only mode). Add a read-only test for it.
   Mutations need a confirmation dialog; prune/force/bulk/production need extra confirmation.
4. **Never send `refresh=` from polling.** Refresh/hard refresh are explicit user actions only.
5. **Secrets:** never log, display or put tokens in errors; pass text through `redact()`. Tokens come from
   env vars (or future credential providers), never from config files or CLI arguments.
6. **Colors:** only semantic tokens from `src/themes/types.ts`. Add a token there and to every built-in
   theme in `src/themes/builtin.ts` if needed. Status must always include text, not only color/icon.
7. **Keys:** add default bindings to `src/keybindings/defaults.ts` and handle them with `useKeyScope`.
   Text inputs set `inputMode` so shortcuts do not fire while typing.
8. **Layout:** render lines through `Line` (display-width aware, sanitizes control chars). Fixed-height
   chrome is computed in `computeLayout`; update it when adding rows.
9. **Verify APIs** against the installed `node_modules/@opentui/*/**/*.d.ts` and the Argo CD swagger;
   do not use removed APIs (e.g. `@opentui/react` `render()`).
10. Keep Phase scope: do not implement features from later phases in passing (see `docs/PLAN.md`).
11. Tests must never contact a real Argo CD instance or perform real mutations.

## Testing tips

- UI tests: `tests/helpers/render-app.tsx` renders the full app in demo mode with zero latency.
  Use key codes (`app.press("RETURN")`, `"ESCAPE"`), not words — `pressKey("return")` types letters.
  ESC needs ~60 ms to be emitted (handled by the helper).
- Integration tests: `tests/integration/mock-argocd-server.ts` (`failNext`, `failStatus`, `delayMs`).
- Mock data: `generateApplications({ count, seed })` is deterministic.

## Style

TypeScript strict (`noUncheckedIndexedAccess`), ES modules with explicit `.ts`/`.tsx` import extensions,
2-space indent, double quotes, no semicolons (Biome enforces). Prefer small pure functions in `domain/`
and `components/*/*.ts` with unit tests over logic inside components.
