# ArgoLume UX Audit

An evidence-backed usability review of ArgoLume conducted by driving the running application, not
by reading its source. Every claim below was observed in a captured terminal frame, in the
application's own state at the moment of a keystroke, or computed from the real colour values the
app ships.

|                           |                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| **Audited commit**        | `50a1f2a` (`v0.1.1-1-g50a1f2a`), since merged to `main` as `86eb171` with an identical tree |
| **Date**                  | 2026-12-02 / 2026-12-03                                                                     |
| **Scenarios**             | 85 registered, 89 recorded sessions, 635 counted keystrokes, 0 failures                     |
| **Screenshots**           | 239 captured; the 62 cited by a finding are committed in [`screenshots/`](screenshots/)     |
| **Findings**              | See [IMPROVEMENTS.md](IMPROVEMENTS.md); scenario costs in [SCENARIOS.md](SCENARIOS.md)      |
| **Nature of this review** | AI heuristic evaluation — **not** human user testing (see [Limits](#limits-of-this-audit))  |

## Executive summary

ArgoLume is a well-built TUI whose core interaction model works. A complete incident investigation
— from a cold start to a named root cause — costs **six keystrokes**, and the keyboard scope system
that makes that possible is genuinely airtight: typing `sqrRaXvbt` into the filter box fires none of
those nine bound actions, and no list shortcut leaks into an open dialog. The operational safety
design is stronger than any comparator examined: every mutation is confirmed in a dialog that names
the context, the application and the consequence, prune and force each need a second explicit
acknowledgement, and rollback requires the application name typed out in every context, not just
production.

The weaknesses are concentrated in two places, and neither is in the interaction model.

The first is **colour contrast, and it is systemic**. All 16 built-in themes fail WCAG AA for
`muted` text sitting on the cursor-row highlight; 14 of 16 also fail the 3:1 floor. Solarized Dark
and Solarized Light define `muted` and `selected` as _the same hex value_, so the revision, age and
`AUTO: off` cells are not merely low-contrast on the cursor row — they are invisible. This lands on
exactly the row the user is looking at, during the app's single most-used interaction.

The second is **information hierarchy at real terminal widths**. The dashboard's sync counts — the
one line that answers "how bad is it?" at the start of an incident — are clipped off the right edge
at the default width, and the quick filter for _Sync Failed_, the status that matters most during an
outage, is the slowest preset to reach: five presses of `f`, when Degraded takes two and OutOfSync
takes one.

Three findings are rated P1. **No P0 was found**: no path was discovered that silently changes a
cluster, exposes a credential, or leaves the application stuck. The token-redaction rule was
verified directly against rendered 401 and 403 frames and holds — no token-shaped string appears in
either.

### The three P1 findings

1. **UX-D1 — `muted` text is unreadable to invisible on the cursor row, in every theme.** Measured
   contrast of `muted` on `selected`: 1.00:1 in both Solarized themes (identical hex), 1.17:1 in
   Nord, 1.62:1 in One Dark, up to 4.61:1 in GitHub Light — the only theme of 16 that passes.
2. **UX-B1 — the dashboard's sync counts are clipped at the default width**, so the first number an
   SRE looks for is the one the layout drops first.
3. **UX-B2 — "follow" mode in the Logs tab never asks Argo CD to follow.** The tab reads `(stopped)`
   immediately on open; `useLogStream` is called with an empty query, so the `follow` flag both the
   mock and the real HTTP client honour is never sent. Verified in source after being observed in a
   frame.

## Evaluation environment

|                          |                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| OS                       | Arch Linux, kernel 7.2.14 (x86_64)                                                                            |
| Runtime                  | Bun 1.4.5 (pinned in `mise.toml`), Node 26.13.0 for the MCP server                                            |
| App dependencies         | `@opentui/core` and `@opentui/react` 0.9.9, React 19.3.1                                                      |
| Toolchain                | TypeScript 7.0.2, Biome 2.6.9                                                                                 |
| Terminal (real-PTY tier) | `xterm-256color`, `COLORTERM=truecolor`, 120x40 unless stated                                                 |
| Data                     | Built-in demo data source only. **No real Argo CD was contacted and no mutation left the process.**           |
| Isolation                | Every real-terminal run used a throwaway `HOME` and `XDG_*` so no personal config or credential could be read |

## Method

### Two drive tiers

**Tier A — the committed harness, [`scripts/ux-audit/`](../../scripts/ux-audit/).** Drives the real
application through the same `testRender` path as the UI test suite, recording after every single
keystroke: the action, the resulting screen and overlay, whether a text input held the keyboard, the
live filter and selection state, and the full terminal frame. Keystroke and screen-change counts in
this audit are therefore _counted_, not estimated. The clock and the demo seed are pinned, so frames
are byte-stable and a transcript diff between commits is a real regression signal.

**Tier B — `tui-mcp` (MIT, pinned `tui-mcp@1.2.3`), a real pseudo-terminal.** Used for what a text
grid cannot show: true colour rendering, PNG capture, and genuine `SIGWINCH` behaviour on the real
binary. Tier B settled two questions Tier A could only raise — see [Claims that did not
hold](#claims-that-did-not-hold).

### Tooling assessed

| Tool                                                                                                                                                  | Verdict                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`nvms/tui-mcp`](https://github.com/nvms/tui-mcp) (MIT, `1.2.3`)                                                                                      | **Used.** Launches the real binary in a managed pty; `send_keys`, `send_text`, `snapshot`, `screenshot`, `resize`, `wait_for_text` all exercised successfully.                                                    |
| [`elsahafy/ux-mcp-server`](https://github.com/elsahafy/ux-mcp-server) (MIT, `5.0.0`)                                                                  | **Not used as a driver.** All 23 of its tools are web-oriented static analysis; it cannot spawn a process, send a keystroke, or capture a terminal. Recorded here so the choice is auditable.                     |
| [`adobe/spectrum-design-data` `.ai/skills/tui-ux`](https://github.com/adobe/spectrum-design-data/tree/main/.ai/skills/tui-ux) (Apache-2.0, `9ca0880`) | **Used as methodology.** Its `qa-playbook.md` and `tui-conventions.md` supplied the heuristic checklists. Its own drive tools (`tuiwright`) do not exist in this environment, so Tier A and Tier B replaced them. |

No project dependency was added or changed: `package.json`, `bun.lock` and `mise.toml` are untouched,
and `tui-mcp` lives entirely outside the repository.

### Audits performed

|     | Audit                    | Scenarios                 | What it measured                                                                                                                                                                 |
| --- | ------------------------ | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | First-time user          | `a1`–`a9`                 | Run **source-blind**: no keybinding documentation or source was read, and every key pressed had to be justifiable from what was on screen or from universal terminal convention. |
| B   | Incident response        | `b1`–`b9`                 | The real cost of an SRE's investigation path, comparing every available route per task and taking the cheapest.                                                                  |
| C   | Navigation & keybindings | `c1`–`c10`                | Scope precedence, context-dependent keys, state preservation across navigation.                                                                                                  |
| D   | Visual design            | `d1`–`d10`, all 16 themes | Including a programmatic WCAG contrast check of every semantic token pair the code actually renders.                                                                             |
| E   | Operational safety       | `e1`–`e12`                | Every destructive path, measured as "can a tired operator at 3am do the wrong thing by accident?"                                                                                |
| F   | Terminal compatibility   | `f1`–`f9`                 | 80x24, 100x30, 120x40, 160x50, 200x60, plus sub-80x24 degradation and CJK/emoji input.                                                                                           |
| G   | Error & recovery         | `g1`–`g10`                | 401, 403, network failure, timeout, loading, empty, failed operation, partial failure, recovery, watch fallback.                                                                 |

A comparative analysis against k9s, lazygit, OpenCode, Atuin, fzf and btop ran alongside. Its most
useful output was negative: of six candidate borrowings, **five were already implemented** in
ArgoLume and the sixth is a deferrable convenience.

## UX scores

Each criterion out of 10, scored by the lane that gathered the evidence for it.

| #   | Criterion             | Score | Basis                                                                                                                                                                                                                                                         |
| --- | --------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Learnability          | **8** | The header identifies the instance and flags demo data on frame one; the footer is an accurate per-screen cheat sheet; the filter placeholder teaches its own `health:`/`sync:` qualifier syntax.                                                             |
| 2   | Discoverability       | **7** | `?` and `Ctrl+K` are both advertised in the footer and both are screen-aware. Deductions: the detail tab numbers are real shortcuts with no cue that they are pressable, and two visible hint rows disagree about what `Enter` does while an overlay is open. |
| 3   | Navigation            | **8** | Cursor, text filter and quick filter all survive a detail round trip and a view switch; `Esc` and `q` both leave all four entity screens. Deductions: UX-C1, UX-C2.                                                                                           |
| 4   | Keyboard Ergonomics   | **8** | Scope precedence verified observably — nine shortcut letters typed into the filter fired zero actions. Deductions: the `q` overload, and silent no-ops for keys bound in a neighbouring scope.                                                                |
| 5   | Information Hierarchy | **6** | Health and sync are visible for every application without opening anything — but the dashboard clips its most important number at the default width, and the most urgent quick filter is the hardest to reach.                                                |
| 6   | Visual Consistency    | **7** | No raw hex anywhere in component code; the icon/text/colour triple is applied identically across table, tree, dashboard and tabs. Deductions: the dashboard breaks its own ellipsis convention, and History and Overview disagree on revision length.         |
| 7   | Accessibility         | **4** | The structural safety net holds — status is _always_ text, never colour or icon alone, in every icon mode tested. The colour system underneath it does not: all 16 themes fail AA for `muted` on the cursor row, two of them at 1.00:1.                       |
| 8   | Error Recovery        | **8** | Every injected failure produced a specific, human-readable message naming the condition; no credential material leaked in any error frame. Deductions: the 401 never names the env var to fix, and the watch→polling fallback is silent.                      |
| 9   | Operational Safety    | **8** | Multi-step confirmation, typed-name requirements, three-layer read-only enforcement, secret masking on by default. Deduction: a reflexive `Enter` straight after `s` commits a real sync.                                                                     |
| 10  | Task Efficiency       | **7** | Six keystrokes for a whole incident investigation. Deductions: `op:failed` costs 11 keystrokes or 5 cycles, and log follow does not work.                                                                                                                     |

**Average: 7.1 / 10** across all ten criteria. No criterion was left N/A.

## What ArgoLume does well

These were verified, not assumed, and several were checked precisely because the audit expected to
find a problem and did not.

- **Keyboard scope isolation is airtight.** Typing `sqrRaXvbt` into the filter — nine letters that
  are all bound actions outside the input — produced exactly that string and fired nothing
  (`c8-filter-typing.svg`). With a
  dialog open, `j`/`k` do not move the list cursor underneath and `s` does not open a sync
  confirmation (`c7-theme-dialog.svg`). This is the single most dangerous class of TUI bug and the
  app is clean.
- **Status never depends on colour.** Health, sync and operation state always render a word
  alongside the icon, in unicode, ASCII and no-icon modes alike (`d2-unicode-not-healthy.svg`,
  `d2-ascii-not-healthy.svg`, `d2-noicon-not-healthy.svg`). Selection is the same: the panel title
  reads `(3 selected)` and each selected row carries a `✓` gutter mark
  (`d6-cursor-vs-selection.svg`).
- **Confirmation dialogs name what they will do.** The sync dialog states operation, context,
  application, project, destination, current sync, current health and the active options, with its
  keys in its own border, e.g. `╰─ Enter:Confirm  Esc:Cancel ─╯` (`e1-confirm.svg`). Secret data in the Diff and Manifest tabs is masked by
  default and labelled as masked, not silently blank (`e11-diff-masked.svg`,
  `e11-manifest-masked.svg`).
- **No credentials leak into errors.** Verified against rendered 401 and 403 frames with an injected
  token: the literal token never appears, only descriptive text (`g1-401.svg`, `g3-list-403.svg`,
  `g3-projects-403.svg`).
- **Navigation state is preserved.** Cursor, text filter, quick filter and multi-selection all
  survive a detail round trip, a view switch, and a terminal resize in both directions
  (`f7-before-shrink.svg`, `f7-after-shrink.svg`, `f7-after-grow.svg`).
- **The filter row is honest.** It shows the typed text, the active quick filter by name, and
  matched/total live — so a narrowed list can never be mistaken for a short one
  (`c10-narrowed.svg`, `a6-filter-committed.svg`).
- **Help is complete and self-describing.** 65 lines grouped by scope, with its own scroll
  affordance in its border: `╰─ j/k:Scroll 1/65  Esc:Close ─╯` (`c9-help-list.svg`). The command palette is screen-aware and names the reason an
  action is unavailable rather than hiding it (`a5-palette.svg`, `c9-palette-detail.svg`).
- **Six keystrokes, cold start to root cause.** `f f ⏎ 2 6 5` (`b9-00-start.svg` through
  `b9-05-logs.svg`); the first frame already names the instance and flags the data as demo
  (`a1-startup.svg`, `a7-context.svg`).

## Findings

Full detail, reproduction steps, screenshots and acceptance criteria are in
[IMPROVEMENTS.md](IMPROVEMENTS.md). Severities follow the plan's definitions: P0 unintended state
change, data exposure or an unrecoverable state; P1 blocks or badly slows a main task; P2 confusing,
wasteful or inconsistent; P3 cosmetic.

| Severity | Count | Headline items                                                                                                                                                                                                                                                                                          |
| -------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0       | **0** | None found.                                                                                                                                                                                                                                                                                             |
| P1       | 3     | UX-D1 cursor-row contrast in all 16 themes; UX-B1 clipped dashboard counts; UX-B2 log follow never engages.                                                                                                                                                                                             |
| P2       | 14    | Tab numbers give no cue they are keys; contradictory hint rows; `q q` exits without confirmation; `op:failed` is the slowest preset; a reflexive `Enter` commits a sync; resource health hidden behind an ellipsis at narrow widths; emoji corrupt text inputs; the 401 never names the env var to fix. |
| P3       | 20    | Wording, truncation, ordering and polish, plus the one surviving comparative proposal (UX-P1).                                                                                                                                                                                                          |

39 entries in total. Two are deliberately not defects and are marked as such: `UX-C4`, a baseline
measurement of tab-navigation cost, and `UX-F4`, a disproof.

### Claims that did not hold

Recorded because a review is only as trustworthy as the things it declines to report.

- **A reported `SIGWINCH` repaint artefact did not reproduce.** Stale panel borders appeared to
  bleed through after a live 120x40 → 80x24 resize. Re-tested on the real binary across several
  transitions in both directions: it does not happen. Disproved, not filed.
- **The help overlay's border is not colliding with the list border.** In a plain-text capture the
  two appear to overlap; in a real terminal the overlay has its own background and reads as a
  cleanly floating panel. An artefact of text-only capture.
- **Five of six comparative borrowings were already implemented**: inline key hints in dialogs, a
  breadcrumb, a selection count, a filter match count, and a read-only reminder (the last being
  unreachable by design, since read-only contexts never open an operation dialog at all).

## Not evaluated

Listed honestly rather than silently omitted.

- **Real Argo CD behaviour.** Everything ran against the in-process demo data source. This audit
  covers confirmation and refusal UX, not whether Argo CD behaves correctly once a request arrives.
- **The production typed-name requirement, interactively.** The only `production: true` demo context
  (`demo-prod`) is also read-only, so the read-only check intercepts `s` before the production check
  is reached. The behaviour is confirmed by source and by the project's own
  `tests/ui/sync.test.tsx`, but was not reproduced through the UI.
- **Custom `keybindings.yaml` overrides** and the documented startup conflict detection; the harness
  builds the default keymap and reads no user config.
- **Custom YAML themes.** Only the 16 built-in themes were contrast-checked.
- **Colour-blindness simulation.** The contrast analysis is luminance-based (WCAG), a reasonable
  proxy but not a deuteranopia/protanopia/tritanopia simulation.
- **Real-terminal colour fidelity beyond the samples taken** — 256-colour downsampling, `NO_COLOR`,
  and individual terminal colour profiles.
- **Mouse input**, and **terminal-level key interception** by a multiplexer or SSH client.
- **Multi-pod log selection.** Every demo application's log stream returns a single pod, so the
  absence of a pod/container selector was established from source, not from a broken case on screen.
- **Entity screens across the size sweep**, and the Manifest/Logs/Events/History tabs across sizes;
  they share the same layout primitives as the screens that were swept, which is an assumption
  rather than evidence.
- **Large-batch bulk sync execution** (`operations.maxConcurrency`, partial-failure summaries at
  scale); the confirmation dialog was verified with 10 applications and then cancelled.

## Overall assessment

**7.1 / 10.** ArgoLume is in good shape. Its interaction model, scope system and safety design are
better than the comparators examined, and the audit's repeated experience was expecting a problem
and finding the app had already handled it — which is why the "already implemented" and "did not
hold" sections above are as long as they are.

The work worth doing is narrow and mostly cheap. One systemic defect — cursor-row contrast across
all 16 themes, with two themes at 1.00:1 — accounts for the lowest score in the table and is largely
a matter of changing a handful of `selected` token values and adding a test that prevents the
regression returning. Two more P1s are small, specific fixes: pass `{ follow: logsFollow }` into the
log stream query, and stop the dashboard clipping the number an SRE looks at first. Everything else
is P2 or P3 polish.

### Limits of this audit

This is a **heuristic evaluation performed by an AI agent driving the application**, and it should
be read as such. It is good at exhaustive, repeatable coverage — 89 sessions, every theme, every
documented terminal size, every injectable failure — and at measuring cost precisely. It cannot tell
you what a real SRE finds confusing at 3am, which of these findings would actually be noticed, or
how the tool feels to use over weeks. Scores are judgements against published heuristics, not
observed task-success rates. Treat the findings as a prioritised, evidence-backed backlog to review,
not as a substitute for watching real users.

Nothing in this audit was implemented. No source file under `src/` or `tests/` was modified; the
only additions to the repository are this directory and the harness that produced it.
