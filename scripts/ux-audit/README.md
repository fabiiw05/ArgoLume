# UX audit harness

Replays the scenarios behind [`docs/ux/`](../../docs/ux/) and writes the evidence those
documents cite: a transcript of every keystroke with the resulting application state and the full
text frame, plus the SVG screenshots.

Nothing here talks to a real Argo CD. Every scenario runs against the built-in demo data source
through the same `testRender` harness as the UI test suite (`tests/helpers/render-app.tsx`), with
the clock pinned, so two runs produce identical output.

```bash
bun run scripts/ux-audit/run.ts            # every scenario
bun run scripts/ux-audit/run.ts c1 c5      # only these
bun run scripts/ux-audit/run.ts --list     # ids, audit sections and titles
bun run scripts/ux-audit/run.ts --out DIR  # where transcripts go
bun run scripts/ux-audit/run.ts --no-svg   # skip screenshots (much faster)
```

Transcripts (`<id>.md` with every frame, `<id>.json` with step metadata, `SUMMARY.md` with the
cost table) default to a temp directory: they are large and regenerable.

A full run writes 239 screenshots into `docs/ux/screenshots/`, but only the 62 that a document
actually cites are committed. Re-running the suite recreates all of them; delete the uncited ones
again before committing, or run with `--no-svg` when you only want transcripts.

## Layout

| File                           | Purpose                                                          |
| ------------------------------ | ---------------------------------------------------------------- |
| `run.ts`                       | CLI; pins the clock, then dynamically imports everything else    |
| `clock.ts`                     | Fixes `Date.now()` so relative ages never drift between runs     |
| `driver.ts`                    | `startSession()` — the instrumented session wrapper              |
| `summary.ts`                   | Aggregates results into the scenario cost table                  |
| `scenarios/<letter>-<name>.ts` | One file per audit section, each exporting an array of scenarios |

## Writing a scenario

```ts
const s = await startSession({ id: "c1", audit: AUDIT, title, goal, ...env })
await s.begin("1/128")                    // wait for first paint, record frame 0
await s.pressSeq(["j", "j", "j"])         // counted as three keystrokes
await s.press("RETURN")
await s.waitFor("Destination")            // does not count as a step
await s.shot("c1-detail", "caption")      // SVG into docs/ux/screenshots/
s.note("what you observed here")          // ends up quoted in the report
return s.finish()
```

`startSession` also takes `width`, `height`, `theme`, `context` (`demo-dev`, `demo-stg`,
`demo-prod`, `demo-auth-error`, `demo-network-error`), `config` and `registry` — the last two are
passed straight to `renderApp`, so `registry: { mockLatencyMs: 300 }` gives you loading states.

Prefix every `shot()` name with the scenario id so files stay attributable.

## Key names — read this before debugging a stuck scenario

Keys go through OpenTUI's mock input, which takes **key codes, not key words**.

| Key          | Write                        | Not                           |
| ------------ | ---------------------------- | ----------------------------- |
| Space        | `" "`                        | `"SPACE"`                     |
| Enter        | `"RETURN"`                   | `"enter"`                     |
| Escape       | `"ESCAPE"`                   | `"esc"`                       |
| Shift+letter | `"X"`                        | `press("x", { shift: true })` |
| Ctrl+letter  | `press("k", { ctrl: true })` | `"ctrl+k"`                    |

An unrecognised name such as `"SPACE"` is not an error: it is swallowed, and it also eats the
_next_ key press, so the symptom is a later `waitFor` timing out on a step that looks correct.

`ESCAPE` needs ~60 ms before it is emitted (the parser must first rule out an escape sequence);
the session wrapper already waits, so no scenario needs to handle it.

## Determinism

`generateApplications` derives every timestamp from a fixed reference instant, and `clock.ts`
pins `Date.now()` and bare `new Date()` to the same one. Mock latency is 0 unless a scenario asks
for it, which also disables the demo data source's "make it feel alive" drift. The result is that
frames are byte-stable, so a transcript diff between two commits is a real UX regression signal.
