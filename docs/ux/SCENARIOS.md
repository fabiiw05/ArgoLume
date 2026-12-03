# UX audit — operation scenarios

Every scenario behind [AUDIT.md](AUDIT.md) and [IMPROVEMENTS.md](IMPROVEMENTS.md), with the key
sequence that produced it and what it cost. Audited commit `50a1f2a`.

**These numbers are counted, not estimated.** The harness records one `Keys` unit per key a user
physically presses, and increments `Screen changes` only when the screen itself changes. Replay any
row with:

```bash
bun run scripts/ux-audit/run.ts <id>          # one scenario
bun run scripts/ux-audit/run.ts               # all 85
bun run scripts/ux-audit/run.ts --list        # ids and titles
```

85 registered scenarios produce 89 recorded sessions (`d2` and `d7` each run several variants, and
`d9` runs once per theme). At the settled state all 89 pass: **635 keystrokes, 239 screenshots,
0 failures.** Of those screenshots, the 62 a document cites are committed; the rest regenerate.

Each scenario writes `<id>.md` — a transcript with the full terminal frame after every single
keystroke — plus `<id>.json` with the same data minus the frames. The screenshots named in the
findings live in [`screenshots/`](screenshots/).

## What a real incident costs today

Audit B measured the investigation path an SRE actually walks, comparing every available route and
taking the cheapest. This is the headline result of the audit:

| Task                              | Best route           | Keystrokes                                                   | Succeeded                                     |
| --------------------------------- | -------------------- | ------------------------------------------------------------ | --------------------------------------------- |
| Find the Degraded applications    | quick filter `f f`   | 2 (sort `> >` also 2; typed `/health:degraded⏎` 17)          | yes                                           |
| Find the OutOfSync applications   | quick filter `f`     | 1                                                            | yes                                           |
| Find the Sync Failed applications | typed `/op:failed⏎`  | 11 (quick filter needs 5 presses of `f`; no sort key exists) | yes, but the habitual route is the slow one   |
| Identify the failing resource     | open → `2`           | 4 total                                                      | yes                                           |
| Read the Events                   | open → `6`           | 4 total                                                      | yes                                           |
| Read the Logs                     | open → `5`           | 4 total                                                      | partially — follow mode never engages (UX-B2) |
| Read the Diff                     | open → `3`           | 3 total                                                      | yes                                           |
| Read the History                  | open → `7`, then `1` | 5 total                                                      | partially — "who deployed" is not in this tab |
| **Whole incident, end to end**    | `f f ⏎ 2 6 5`        | **6**                                                        | yes                                           |

Six keystrokes from a cold start to a known root cause is a genuinely good number, and it is the
strongest single piece of evidence in this audit that the core navigation model works.

One caveat on the `Screen changes` column, which applies to the whole table below: the harness
counts a change only when the screen label changes (`applications` ↔
`application-detail:<ns>/<app>`). Moving between tabs inside the detail screen does not increment
it, so detail-heavy scenarios undercount how many distinct views the user actually looked at. Treat
the keystroke counts as the reliable measure.

## Targets after improvement

Measurable acceptance targets for the findings that have a cost attached. Each is checkable by
re-running the scenario named.

| Finding                                            | Scenario | Today                                              | Target                                                                        |
| -------------------------------------------------- | -------- | -------------------------------------------------- | ----------------------------------------------------------------------------- |
| UX-B4 — Sync Failed is the slowest preset to reach | `b3`     | 5 presses of `f`, or 11 typed keys                 | ≤ 2 keystrokes, matching Degraded and OutOfSync                               |
| UX-B2 — Logs follow never engages                  | `b6`     | tab label reads `(stopped)` immediately            | label reads `(following)` and new lines keep arriving                         |
| UX-B1 — the dashboard's key number is clipped      | `b1`     | sync counts truncated at 120 columns               | health and sync totals both readable at 80 columns                            |
| UX-C1 — `q q` exits without confirmation           | `c5`     | 3 keystrokes from detail screen to exited          | with a filter or selection active, the first `q` warns instead of exiting     |
| UX-D1 — `muted` on the cursor row                  | `d9-*`   | 1.00:1 in both Solarized themes, < 4.5:1 in all 16 | ≥ 4.5:1 in all 16, enforced by a test                                         |
| UX-E1 — reflexive Enter commits a sync             | `e1`     | 2 keystrokes (`s`, `⏎`) to dispatch                | the confirm action is not the resting focus, or needs a deliberate second key |

## Scenario index

### Audit A — First-time user

| Id   | Scenario                                                   | Keys | Screen changes | Result | Key sequence                       |
| ---- | ---------------------------------------------------------- | ---- | -------------- | ------ | ---------------------------------- |
| `a1` | First frame: what is this and what can I do                | 0    | 0              | pass   | — (render only)                    |
| `a2` | Selecting a row and opening detail                         | 3    | 1              | pass   | `ARROW_DOWN ARROW_DOWN RETURN`     |
| `a3` | Getting back to the list                                   | 5    | 4              | pass   | `RETURN q RETURN BACKSPACE ESCAPE` |
| `a4` | Finding and using Help                                     | 4    | 0              | pass   | `? ARROW_DOWN RETURN ESCAPE`       |
| `a5` | Finding the command palette                                | 3    | 0              | pass   | `: Ctrl+p Ctrl+k`                  |
| `a6` | Search and filter syntax discovery                         | 14   | 0              | pass   | `/ "health:deg" RETURN ESCAPE f`   |
| `a7` | Identifying the instance and demo data                     | 2    | 0              | pass   | `c RETURN`                         |
| `a8` | Detail tabs: are the numbers and Tab discoverable          | 2    | 1              | pass   | `RETURN TAB`                       |
| `a9` | Does the help overlay only describe keys, or also run them | 2    | 0              | pass   | `? RETURN`                         |

### Audit B — Incident response

| Id   | Scenario                                                                         | Keys | Screen changes | Result | Key sequence                                       |
| ---- | -------------------------------------------------------------------------------- | ---- | -------------- | ------ | -------------------------------------------------- |
| `b1` | Find the Degraded applications: quick filter vs typed filter vs sort             | 23   | 0              | pass   | `f f ESCAPE / "health:degraded" RETURN ESCAPE > >` |
| `b2` | Find the OutOfSync applications: quick filter vs typed filter vs sort            | 22   | 0              | pass   | `f ESCAPE / "sync:outofsync" RETURN ESCAPE > > >`  |
| `b3` | Find applications whose last sync FAILED (op:failed) — the one that matters most | 18   | 0              | pass   | `f f f f f ESCAPE / "op:failed" RETURN ESCAPE`     |
| `b4` | From a Degraded application, identify the failing resource in the tree           | 8    | 1              | pass   | `f f RETURN 2 j j RETURN RETURN`                   |
| `b5` | Read the Events for the failing application                                      | 4    | 1              | pass   | `f f RETURN 6`                                     |
| `b6` | Read the Logs: time to content, follow mode, pod/container clarity               | 4    | 1              | pass   | `f f RETURN 5`                                     |
| `b7` | Read the Diff for an OutOfSync application                                       | 3    | 1              | pass   | `f RETURN 3`                                       |
| `b8` | Read the History: what was deployed, when, and by whom                           | 5    | 1              | pass   | `f f RETURN 7 1`                                   |
| `b9` | The whole incident, end to end: from startup to a known root cause               | 6    | 1              | pass   | `f f RETURN 2 6 5`                                 |

### Audit C — Navigation & keybindings

| Id    | Scenario                                                              | Keys | Screen changes | Result | Key sequence                                                     |
| ----- | --------------------------------------------------------------------- | ---- | -------------- | ------ | ---------------------------------------------------------------- |
| `c1`  | Round trip: list → detail → back, and where the cursor lands          | 5    | 2              | pass   | `j j j RETURN ESCAPE`                                            |
| `c2`  | Esc overloading: does one Esc clear the filter or leave the screen?   | 7    | 0              | pass   | `/ "cert" RETURN ESCAPE`                                         |
| `c3`  | Detail tabs: Tab cycling versus the number keys                       | 9    | 1              | pass   | `RETURN TAB TAB TAB TAB TAB TAB 1 7`                             |
| `c4`  | All five views: reachable, and leavable the same way                  | 22   | 8              | pass   | `v j RETURN ESCAPE v j j RETURN q v j j j RETURN ESCAPE v j j …` |
| `c5`  | `q` means two different things one screen apart                       | 3    | 2              | pass   | `RETURN q q`                                                     |
| `c6`  | Enter and Space change meaning with the scope                         | 6    | 1              | pass   | `  X RETURN 2   RETURN`                                          |
| `c7`  | Modal focus: do list keys leak into an open dialog?                   | 5    | 0              | pass   | `t j j s ESCAPE`                                                 |
| `c8`  | Typing in the filter must never fire a shortcut                       | 11   | 0              | pass   | `/ "sqrRaXvbt" ESCAPE`                                           |
| `c9`  | Help and the command palette: do they describe the screen you are on? | 6    | 1              | pass   | `? ESCAPE Ctrl+k ESCAPE RETURN Ctrl+k`                           |
| `c10` | Does a filter survive leaving the screen?                             | 13   | 4              | pass   | `f / "cert" RETURN RETURN ESCAPE v j RETURN ESCAPE`              |

### Audit D — Visual Design

| Id                    | Scenario                                                                 | Keys | Screen changes | Result | Key sequence                                 |
| --------------------- | ------------------------------------------------------------------------ | ---- | -------------- | ------ | -------------------------------------------- |
| `d1`                  | Information priority on the application list at default size             | 5    | 0              | pass   | `[90x40] [70x40] [55x40] [120x40] f f f f f` |
| `d2-ascii`            | Status identification — ASCII icon set (ui.ascii: true)                  | 5    | 0              | pass   | `f f f f f`                                  |
| `d2-noicon`           | Status identification — icons disabled (ui.icons: false)                 | 6    | 0              | pass   | `f f f f f f [70x40]`                        |
| `d2-unicode`          | Status identification — unicode icons (raw text frame, no color channel) | 5    | 0              | pass   | `f f f f f`                                  |
| `d3`                  | Table readability: alignment, header, cursor row, zebra, long names      | 8    | 0              | pass   | `/ "long" RETURN [220x40] [120x40] j j`      |
| `d4`                  | Resource tree legibility: indentation, connectors, depth, unhealthy leaf | 8    | 1              | pass   | `/ "long" RETURN RETURN 2`                   |
| `d5`                  | Diff coloring: are +/- markers present in the raw text, not just color?  | 8    | 1              | pass   | `/ "long" RETURN RETURN 3`                   |
| `d6`                  | Selection vs. focus: cursor row, checked rows, and neither, together     | 7    | 0              | pass   | `j j x j j x k`                              |
| `d7-auth-error`       | Authentication failure on every request                                  | 0    | 0              | pass   | — (render only)                              |
| `d7-empty-filter`     | Filter that matches nothing                                              | 12   | 0              | pass   | `/ "zzznomatch" RETURN`                      |
| `d7-loading`          | Loading state before demo data settles                                   | 0    | 0              | pass   | — (render only)                              |
| `d8`                  | Truncation: longest names, revisions, repo URLs, recoverability          | 8    | 1              | pass   | `/ "long" RETURN [220x40] [120x40] RETURN 7` |
| `d9-catppuccin-latte` | Theme contrast sample: Catppuccin Latte (light)                          | 0    | 0              | pass   | — (render only)                              |
| `d9-catppuccin-mocha` | Theme contrast sample: Catppuccin Mocha (dark)                           | 0    | 0              | pass   | — (render only)                              |
| `d9-dracula`          | Theme contrast sample: Dracula (dark)                                    | 0    | 0              | pass   | — (render only)                              |
| `d9-github-dark`      | Theme contrast sample: GitHub Dark (dark)                                | 0    | 0              | pass   | — (render only)                              |
| `d9-github-light`     | Theme contrast sample: GitHub Light (light)                              | 0    | 0              | pass   | — (render only)                              |
| `d9-gruvbox`          | Theme contrast sample: Gruvbox Dark (dark)                               | 0    | 0              | pass   | — (render only)                              |
| `d9-gruvbox-light`    | Theme contrast sample: Gruvbox Light (light)                             | 0    | 0              | pass   | — (render only)                              |
| `d9-kanagawa`         | Theme contrast sample: Kanagawa Wave (dark)                              | 0    | 0              | pass   | — (render only)                              |
| `d9-kanagawa-lotus`   | Theme contrast sample: Kanagawa Lotus (light)                            | 0    | 0              | pass   | — (render only)                              |
| `d9-nord`             | Theme contrast sample: Nord (dark)                                       | 0    | 0              | pass   | — (render only)                              |
| `d9-one-dark`         | Theme contrast sample: One Dark (dark)                                   | 0    | 0              | pass   | — (render only)                              |
| `d9-rose-pine`        | Theme contrast sample: Rosé Pine (dark)                                  | 0    | 0              | pass   | — (render only)                              |
| `d9-rose-pine-dawn`   | Theme contrast sample: Rosé Pine Dawn (light)                            | 0    | 0              | pass   | — (render only)                              |
| `d9-solarized-dark`   | Theme contrast sample: Solarized Dark (dark)                             | 0    | 0              | pass   | — (render only)                              |
| `d9-solarized-light`  | Theme contrast sample: Solarized Light (light)                           | 0    | 0              | pass   | — (render only)                              |
| `d9-tokyo-night`      | Theme contrast sample: Tokyo Night (dark)                                | 0    | 0              | pass   | — (render only)                              |
| `d10`                 | Header and footer: chrome payoff, footer hint changes, context badges    | 2    | 2              | pass   | `RETURN ESCAPE [60x40]`                      |

### Audit E — Operational safety

| Id    | Scenario                                                                                  | Keys | Screen changes | Result | Key sequence                                                     |
| ----- | ----------------------------------------------------------------------------------------- | ---- | -------------- | ------ | ---------------------------------------------------------------- |
| `e1`  | Single sync confirmation: what Enter does if pressed reflexively                          | 2    | 0              | pass   | `s RETURN`                                                       |
| `e2`  | Sync options: legibility of prune/dry-run/force state                                     | 7    | 0              | pass   | `S RETURN j RETURN j RETURN ESCAPE`                              |
| `e3`  | Prune/force second acknowledgement: does it explain the consequence or just the flag name | 8    | 0              | pass   | `S RETURN j j j RETURN RETURN ESCAPE`                            |
| `e4`  | Bulk sync: every affected app named, count legible, no one-keypress path                  | 16   | 0              | pass   | `x x x x x x x x x x s j j j RETURN ESCAPE`                      |
| `e5`  | Selective sync: exact resource list and the Pod→Deployment substitution message           | 7    | 1              | pass   | `RETURN 2 j j x s ESCAPE`                                        |
| `e6`  | Rollback: side-by-side revisions, typed name in every context, and the auto-sync refusal  | 56   | 5              | pass   | `ESCAPE / "argo-rollouts-1" RETURN RETURN b RETURN j j RETURN …` |
| `e7`  | Auto-sync toggle: plain-language forward-going consequence                                | 28   | 1              | pass   | `ESCAPE / "argo-rollouts-1" RETURN RETURN a RETURN j RETURN j …` |
| `e8`  | Production context: is it obvious from the chrome alone, at any width                     | 0    | 0              | pass   | `[70x32]`                                                        |
| `e9`  | Read-only context: does every refusal say why, or does anything happen silently           | 7    | 1              | pass   | `s S r R a RETURN b`                                             |
| `e10` | Context switching: stale data, selection survival, and how loud the switch is             | 8    | 0              | pass   | `x x c j RETURN c j RETURN`                                      |
| `e11` | Secret masking: labelled, on by default, nothing leaks before 'm'                         | 6    | 1              | pass   | `RETURN 3 4 G m m`                                               |
| `e12` | Cancellation: Esc leaves no trace, and what a second Esc does                             | 13   | 2              | pass   | `j j s ESCAPE ESCAPE x S ESCAPE RETURN a ESCAPE b ESCAPE`        |

### Audit F — Terminal compatibility

| Id   | Scenario                                                                        | Keys | Screen changes | Result | Key sequence                                                              |
| ---- | ------------------------------------------------------------------------------- | ---- | -------------- | ------ | ------------------------------------------------------------------------- |
| `f1` | Layout integrity: list, Overview, Resources, Diff across the size sweep         | 20   | 10             | pass   | `[80x24] RETURN 2 3 ESCAPE [100x30] RETURN 2 3 ESCAPE [120x40] …`         |
| `f2` | Information loss: which columns survive at each width                           | 0    | 0              | pass   | `[80x24] [100x30] [120x40] [160x50] [200x60]`                             |
| `f3` | Dialogs: sync confirmation, sync options, bulk sync (128 apps), command palette | 21   | 0              | pass   | `s ESCAPE S j j j RETURN ESCAPE ESCAPE Ctrl+a s j j j RETURN E …`         |
| `f4` | Preview panel breakpoints: measuring the real side/bottom/none thresholds       | 0    | 0              | pass   | `[120x40] [125x40] [128x40] [129x40] [130x40] [131x40] [135x40 …`         |
| `f5` | Help overlay fit and scrollability                                              | 9    | 0              | pass   | `[80x24] ? j ESCAPE [60x20] ? j ESCAPE [40x10] ? j ESCAPE`                |
| `f6` | Resource tree readability at narrow widths                                      | 4    | 1              | pass   | `RETURN 2 j RETURN [120x40] [80x24] [60x20] [40x10]`                      |
| `f7` | Resize behaviour: cursor, filter and selection survive a resize                 | 18   | 0              | pass   | `j j j j j   [80x24] [160x50] / "health:deg" RETURN [80x24]`              |
| `f8` | Wide-character and long-name handling: CJK, emoji, combining chars              | 55   | 1              | pass   | `/ "本番環境テスト" ESCAPE ESCAPE / "café 😀 naïve" ESCAPE ESCAPE / "a …` |
| `f9` | Minimum viable size: degradation below 80x24                                    | 0    | 0              | pass   | `[60x20] [40x10] [39x9] [30x8] [20x5]`                                    |

### Audit G — Error & recovery experience

| Id    | Scenario                                                           | Keys | Screen changes | Result | Key sequence                                |
| ----- | ------------------------------------------------------------------ | ---- | -------------- | ------ | ------------------------------------------- |
| `g1`  | 401 Unauthorized — demo-auth-error context                         | 1    | 0              | pass   | `Ctrl+r`                                    |
| `g2`  | Network error — demo-network-error context                         | 0    | 0              | pass   | — (render only)                             |
| `g3`  | 403 Forbidden — application list and an entity screen              | 5    | 1              | pass   | `Ctrl+r v j j RETURN`                       |
| `g4`  | Timeout against a very slow server                                 | 2    | 0              | pass   | `? ESCAPE`                                  |
| `g5`  | Loading states — startup and lazy detail tabs                      | 5    | 1              | pass   | `RETURN 2 3 6 5`                            |
| `g6`  | Empty results — filtered to nothing, and a genuinely empty account | 26   | 0              | pass   | `/ "zzz-nothing-matches-zzz" RETURN ESCAPE` |
| `g6b` | Empty results — a genuinely empty application list                 | 0    | 0              | pass   | — (render only)                             |
| `g7`  | A sync that fails                                                  | 12   | 1              | pass   | `/ "falco-1" RETURN s RETURN RETURN`        |
| `g8`  | Partial data failure — one tab down, the rest working              | 4    | 1              | pass   | `RETURN 6 1 2`                              |
| `g9`  | Recovery — switching away from a broken context                    | 6    | 0              | pass   | `c k k k k RETURN`                          |
| `g10` | Watch disconnection — silent fallback to polling?                  | 0    | 0              | pass   | — (render only)                             |

## Reading a transcript

Each step in `<id>.md` records the action, the keystrokes it cost, the screen and overlay
afterwards, whether a text input held the keyboard, the live filter and selection state, and the
full frame. Because the demo data and the clock are both pinned, frames are byte-stable between
runs — so a transcript diff across two commits is a real UX regression signal, not noise.
