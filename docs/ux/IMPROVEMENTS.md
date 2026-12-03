# ArgoLume UX Audit — Improvements Backlog

Audited commit: `50a1f2a`.

This document merges seven parallel heuristic-evaluation audit lanes (first-time user,
incident response, navigation/keybindings, visual design, operational safety, terminal
compatibility, error/recovery) plus one surviving proposal from a comparative analysis
against peer TUIs (k9s, lazygit, fzf, btop, Atuin). This was an **AI-conducted heuristic
evaluation, not human user testing**. Every entry below was **observed in a captured
frame** (a rendered screenshot, transcript, or recorded application state at the moment
of a keystroke) rather than inferred from source code alone — source files are cited for
context and reproducibility, not as the sole evidence. **Nothing in this document has
been implemented.** It is a backlog, not a changelog.

Findings are renumbered from each lane's internal order into a stable `UX-<lane><n>` id.
Two entries are not defects: `UX-F4` records a disproof (a previously reported repaint
artifact did not reproduce) and `UX-C4` records a baseline measurement (its author
explicitly says so). Both are kept, with Severity `None`, so they are not mistaken for
outstanding work.

---

## Summary table

| Id                | Severity         | Title                                                                                                                               | Affected screen                                                                 | Effort                                      |
| ----------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------- |
| [UX-B1](#ux-b1)   | P1               | The dashboard's one most useful incident number is routinely clipped off-screen                                                     | Applications list, dashboard header (row 2)                                     | S                                           |
| [UX-B2](#ux-b2)   | P1               | "Follow" mode in the Logs tab never actually asks Argo CD to follow                                                                 | Application detail, Logs tab                                                    | S                                           |
| [UX-D1](#ux-d1)   | P1               | `muted` text is unreadable to invisible on the cursor row, in every theme                                                           | Applications list (cursor row), entity lists, Resources tab                     | S (Solarized tokens) to M (regression test) |
| [UX-A1](#ux-a1)   | P2               | Numbered detail tabs give no visual cue that the numbers are keys                                                                   | Application detail                                                              | S                                           |
| [UX-A2](#ux-a2)   | P2               | Two visible hint rows disagree about what Enter does on the help overlay                                                            | Help overlay                                                                    | S                                           |
| [UX-B3](#ux-b3)   | P2               | Collapsing a resource-tree node hides unhealthy descendants with no warning                                                         | Application detail, Resources tab                                               | S                                           |
| [UX-B4](#ux-b4)   | P2               | The single most urgent quick filter is the slowest one to reach                                                                     | Applications list, quick filter (`f`)                                           | S                                           |
| [UX-C1](#ux-c1)   | P2               | `q` is "back" on the detail screen and "quit" one screen later, with nothing in between                                             | Application detail → Applications list                                          | S                                           |
| [UX-D2](#ux-d2)   | P2               | Several status colors drop below 3:1 on the cursor row in most themes                                                               | Applications list, cursor row on a non-Healthy/non-Synced app                   | M                                           |
| [UX-E1](#ux-e1)   | P2               | A single reflexive Enter, right after `s`, sends a real sync with no item to land on                                                | Sync confirmation dialog, "confirm" step                                        | S                                           |
| [UX-E2](#ux-e2)   | P2               | The prune/force danger step restates the flag name, not the consequence already explained a step earlier                            | Sync danger acknowledgement (also bulk sync and rollback)                       | S                                           |
| [UX-E3](#ux-e3)   | P2               | A bulk sync's confirmation lists apps in a different order than their checkmarks appear in the table                                | Bulk sync confirm step                                                          | S                                           |
| [UX-F2](#ux-f2)   | P2               | Resources tree has no column-priority system, so narrow widths can hide a resource's health/sync status entirely behind an ellipsis | Application Detail → Resources tab                                              | S to M                                      |
| [UX-F3](#ux-f3)   | P2               | Emoji in text inputs render corrupted, independent of the rendering path                                                            | Any free-text `<input>`                                                         | M–L                                         |
| [UX-G1](#ux-g1)   | P2               | 401 error never names which env var or config field to fix                                                                          | Applications list, `demo-auth-error` context                                    | S                                           |
| [UX-G2](#ux-g2)   | P2               | Footer sync-progress indicator is stale and contradicts the row's status after a sync fails                                         | Applications list footer, after a sync fails and its toast auto-dismisses       | S                                           |
| [UX-G3](#ux-g3)   | P2               | Watch→polling fallback has no explicit notification, only a small header badge                                                      | Header status badge, any context whose watch stream breaks                      | M                                           |
| [UX-A3](#ux-a3)   | P3               | `q` silently doubles as "Back" on nested screens, but no footer ever says so                                                        | Application detail (and likely other nested overlays/screens)                   | S                                           |
| [UX-A4](#ux-a4)   | P3               | Status bar truncates sync-state counts with no way to see the rest                                                                  | Application list (summary bar, all states)                                      | S                                           |
| [UX-A5](#ux-a5)   | P3               | Two dead-end keys tried on pure convention, confirmed to do nothing                                                                 | Application list                                                                | —                                           |
| [UX-B5](#ux-b5)   | P3               | The History tab never shows who triggered a past deployment                                                                         | Application detail, History tab (and, by contrast, Overview tab)                | S                                           |
| [UX-B6](#ux-b6)   | P3               | The Logs tab has no pod/container identity or selector                                                                              | Application detail, Logs tab                                                    | M (selector) / S (always show resolved pod) |
| [UX-C2](#ux-c2)   | P3               | `Enter` does nothing "open"-like on the resource tree, where it means expand                                                        | Application detail → Resources tab                                              | M (resource view) / S (toast or hint)       |
| [UX-C3](#ux-c3)   | P3               | Unbound keys are silent on the applications list                                                                                    | Applications list                                                               | S                                           |
| [UX-D3](#ux-d3)   | P3               | Header connection status truncates to an ambiguous fragment at narrow widths                                                        | Header, any screen, width ≲ 65                                                  | S                                           |
| [UX-D4](#ux-d4)   | P3               | Dashboard summary line silently drops entire sections at medium widths                                                              | Dashboard (applications list), width 80–100                                     | S                                           |
| [UX-D5](#ux-d5)   | P3               | Default sort doesn't surface unhealthy apps; nothing groups or highlights them                                                      | Applications list, default state                                                | S (banner) to M (default-sort change)       |
| [UX-D6](#ux-d6)   | P3               | No zebra striping; dense tables rely entirely on column alignment to track rows                                                     | Applications list, entity lists                                                 | S                                           |
| [UX-D7](#ux-d7)   | P3               | NAME column truncates at a fixed 48-column cap even with abundant unused width                                                      | Applications list, wide terminals                                               | S                                           |
| [UX-D8](#ux-d8)   | P3               | History tab never shows the full revision hash                                                                                      | Application detail → History tab                                                | S (if addressed at all)                     |
| [UX-D9](#ux-d9)   | P3               | Loading state is static text with no progress indication                                                                            | Applications list, first load / slow connection                                 | S                                           |
| [UX-D10](#ux-d10) | P3               | Dashboard and body disagree during a persistent context-wide failure                                                                | Applications list, `demo-auth-error` (or any context where every request fails) | S                                           |
| [UX-E4](#ux-e4)   | P3               | Read-only refusals name the reason but never the remedy, even though the remedy text already exists in code                         | Every mutating action in a read-only context (list and detail screens)          | S                                           |
| [UX-E5](#ux-e5)   | P3               | `S` (sync with options) is refused with the message "Sync" is blocked, not "Sync Options"                                           | Read-only refusal for `syncOptions`                                             | S                                           |
| [UX-F1](#ux-f1)   | P3               | Dialogs float with no dimmed backdrop; unrelated table text abuts the dialog border with zero separation                            | Any dialog over the Applications list                                           | S (backdrop) to M (gutter)                  |
| [UX-F5](#ux-f5)   | P3               | The "too small" warning becomes unreadable exactly at the sizes where it's most needed                                              | The `tooSmall` fallback in `src/app.tsx:125-132`                                | S                                           |
| [UX-P1](#ux-p1)   | P3               | Keyboard Shortcut Customization UI (borrowed from k9s/lazygit)                                                                      | Global — keybindings                                                            | Moderate                                    |
| [UX-C4](#ux-c4)   | None — baseline  | Reaching the last detail tab costs six presses via `Tab` alone (baseline, not a defect)                                             | Application detail                                                              | S                                           |
| [UX-F4](#ux-f4)   | None — disproved | Reported SIGWINCH repaint artifact: not reproduced on the real binary; disproven                                                    | N/A                                                                             | n/a                                         |

---

## P1

<a id="ux-b1"></a>

### UX-B1 — The dashboard's one most useful incident number is routinely clipped off-screen

- **Severity:** P1 (badly slows the main task — situational awareness at the start of an incident)
- **Category:** Information hierarchy / layout overflow
- **Affected screen:** Applications list, dashboard header (row 2)
- **Current behaviour:** At the default 120×40 size (and any width where the segment list simply doesn't
  fit), the one-line dashboard is truncated with an ellipsis before it reaches the "Sync failed" count,
  even though `Dashboard` (`src/components/layout/dashboard.tsx:39`) unconditionally pushes that segment
  whenever `!compact` (compact only triggers below 80 columns, so this is _not_ the narrow-terminal
  behaviour):

  ```
   128 apps  │ ✔ Healthy 104  ◐ Progressing 7  ✖ Degraded 5  ‖ Suspended 6  ◌ Missing 5  ? Unknown 1  │ ● Synced 110  ▲ O…
  ```

  (`b3-start.svg`; the line is exactly 120 characters and cuts off mid-"OutOfSync", never reaching the
  `Sync failed N` segment at all.)
- **Expected behaviour:** The highest-signal numbers for an incident (Degraded, Sync Failed, OutOfSync)
  should never be the ones silently dropped; lower-signal counts (Suspended, Missing, Unknown) should be
  the first to go when space runs out.
- **Reproduction:** Launch the app (or any `demo-*` context) at 120×40 or narrower-but-not-compact widths
  and read the second header row.
- **Screenshot:** `b3-start.svg`
- **User impact:** An SRE's very first glance at the tool — before any filtering — cannot tell whether
  there are sync failures at all, even though the app already computed that number; they only discover it
  by deliberately filtering (Finding 4 / `UX-B4` shows that route is also not the fastest).
- **Suggested improvement:** Reorder the segments pushed in `Dashboard` (`src/components/layout/
  dashboard.tsx:20-46`) so `Sync failed`, `Degraded` and `OutOfSync` are emitted before `Suspended`,
  `Missing` and `Unknown`, and/or hide zero-count low-signal segments more aggressively before truncating
  non-zero high-signal ones. This is a pure reordering/priority change, no new config or binding.
- **Alternative approach:** Wrap the dashboard onto two lines when it doesn't fit one (health counts on
  row 1, sync/op counts on row 2) instead of truncating with `…`.
- **Estimated effort:** S
- **Related source files:** `src/components/layout/dashboard.tsx:16-47`
- **Acceptance criteria:** At 120×40 with `syncFailed > 0`, the rendered header line contains the literal
  text `Sync failed` followed by its count, not an ellipsis.
- **See also:** UX-A4, UX-D4 — three lanes independently found the same dashboard-line truncation and
  rated it at different severities; this entry is the most severe reading of it.

<a id="ux-b2"></a>

### UX-B2 — "Follow" mode in the Logs tab never actually asks Argo CD to follow

- **Severity:** P1 (blocks a main incident task — live-tailing logs while triaging)
- **Category:** Functional bug
- **Affected screen:** Application detail, Logs tab
- **Current behaviour:** The tab label does show a stream-state suffix, which is good, but it reads
  `(stopped)` immediately after opening the tab, even though `logsFollow` defaults to `true`
  (`src/screens/application-detail/application-detail-screen.tsx:100`):

  ```
  │ 1 Overview  2 Resources  3 Diff  4 Manifest  5 Logs (stopped)  6 Events  7 History                                   │
  ```

  (`b6-logs.svg`). The root cause: `useLogStream(contextName, ref, {}, { enabled: activeTab === "logs" &&
  logsFollow })` (`application-detail-screen.tsx:107`) always passes an **empty** `LogQuery` — `logsFollow`
  gates only whether the hook is mounted, it is never put into the query as `{ follow: logsFollow }`.
  Both the mock (`src/mock/mock-data-source.ts:355`, `const follow = query.follow ?? false`) and the real
  HTTP client (`src/api/logs.ts:23`, `follow: query.follow === undefined ? undefined : String(query.follow)`)
  faithfully honour a `follow` flag — it is simply never sent. So the request is always a bounded,
  one-shot tail fetch; the moment it finishes, `streaming` flips to `false` and the label becomes
  "(stopped)" (this is **not** specific to the mock: the real backend would receive the same
  `follow`-less request).
- **Expected behaviour:** With `logsFollow` on, the Logs tab should request an open-ended stream from
  Argo CD and show `(following)` while connected, matching what `F` (`toggleFollow`,
  `docs/KEYBINDINGS.md:81`) advertises.
- **Reproduction:** Open any application → press `5` (Logs tab). Observe the tab label immediately.
- **Screenshot:** `b6-logs.svg`
- **User impact:** During an active incident, an SRE pressing `F` or simply opening Logs gets no live
  tail at all — new log lines never arrive without manually leaving and re-entering the tab — and the only
  clue is a small, easy-to-miss word in the tab bar.
- **Suggested improvement:** Pass `{ follow: logsFollow }` into `useLogStream`'s query argument at
  `application-detail-screen.tsx:107`, re-starting the stream (`start()`) whenever `logsFollow` changes
  (the hook already supports an `enabled` re-mount; the fix is wiring the query, not the hook).
- **Alternative approach:** If true server-side follow is out of scope for now, poll-and-append on a
  short interval while `logsFollow` is on, so the visible behaviour matches the label.
- **Estimated effort:** S
- **Related source files:** `src/screens/application-detail/application-detail-screen.tsx:100-124`,
  `src/hooks/use-log-stream.ts`, `src/api/logs.ts:23`, `src/mock/mock-data-source.ts:350-368`
- **Acceptance criteria:** With `logsFollow` true and a backend/mock that supports open-ended follow,
  the Logs tab label shows `(following)` and keeps receiving new lines without the user re-opening the tab.

<a id="ux-d1"></a>

### UX-D1 — `muted` text is unreadable to invisible on the cursor row, in every theme

- **Severity:** P1 (blocks a main task: reading the table while navigating it)
- **Category:** Color contrast / theme tokens
- **Affected screen:** Applications list (cursor row), entity lists (same `GenericTable` pattern), Resources tab
- **Current behaviour:** The REVISION, SYNCED, AGE and `AUTO: off` cells all render with `fg: "muted"`
  (`src/screens/applications/columns.ts:84,94,103,112`). Any row's `HEALTH`/`SYNC` cell showing
  `Unknown` uses `healthUnknown`/`syncUnknown`, which are set to the same hex as `muted` in every
  theme (`theme-tokens.json`). When that row is also the cursor row, its background becomes
  `selected` (`src/screens/applications/application-table.tsx:74`, same pattern in
  `src/components/table/generic-table.tsx:74`). Computed contrast of `muted` on `selected` for every
  theme:

  ```
  tokyo-night        muted=#565f89 selected=#283457  1.97:1
  catppuccin-mocha   muted=#6c7086 selected=#45475a  1.87:1
  catppuccin-latte   muted=#8c8fa1 selected=#bcc0cc  1.76:1
  dracula            muted=#6272a4 selected=#44475a  1.94:1
  nord               muted=#4c566a selected=#434c5e  1.17:1
  gruvbox            muted=#928374 selected=#504945  2.40:1
  gruvbox-light      muted=#7c6f64 selected=#d5c4a1  2.84:1
  one-dark           muted=#5c6370 selected=#3e4451  1.62:1
  github-dark        muted=#7d8590 selected=#264f78  2.28:1
  github-light       muted=#656d76 selected=#ddf4ff  4.61:1  (passes)
  kanagawa           muted=#727169 selected=#2d4f67  1.76:1
  kanagawa-lotus     muted=#716e61 selected=#c7d7e0  3.47:1
  rose-pine          muted=#6e6a86 selected=#403d52  2.03:1
  rose-pine-dawn     muted=#797593 selected=#dfdad9  3.17:1
  solarized-dark     muted=#586e75 selected=#586e75  1.00:1  <<< identical hex
  solarized-light    muted=#93a1a1 selected=#93a1a1  1.00:1  <<< identical hex
  ```

  Real frame, Solarized Dark, cursor on row 1 (`d9-solarized-dark`): `▌ alloy ... 950e01d  off` — the
  revision `950e01d` and the word `off` are painted in the exact color of the row's own background.
  Only GitHub Light (4.61:1) actually passes WCAG AA for this pair.

  Supporting evidence — the full worst-pair table across all 16 themes (from the audit's Part 2):

  | Theme            | Appearance | Worst text pair                         | Ratio                      | Verdict               |
  | ---------------- | ---------- | --------------------------------------- | -------------------------- | --------------------- |
  | Tokyo Night      | dark       | `muted` on `selected`                   | 1.97:1                     | Fail (both)           |
  | Catppuccin Mocha | dark       | `muted` on `selected`                   | 1.87:1                     | Fail (both)           |
  | Catppuccin Latte | light      | `warning`/`syncOutOfSync` on `selected` | 1.44:1                     | Fail (both)           |
  | Dracula          | dark       | `muted` on `selected`                   | 1.94:1                     | Fail (both)           |
  | Nord             | dark       | `muted` on `selected`                   | 1.17:1                     | Fail (both)           |
  | Gruvbox Dark     | dark       | `muted` on `selected`                   | 2.40:1                     | Fail (both)           |
  | Gruvbox Light    | light      | `primary` on `selected`                 | 2.20:1                     | Fail (both)           |
  | One Dark         | dark       | `muted` on `selected`                   | 1.62:1                     | Fail (both)           |
  | GitHub Dark      | dark       | `primary` on `selected`                 | 2.27:1                     | Fail (both)           |
  | GitHub Light     | light      | `warning`/`syncOutOfSync` on `selected` | 4.28:1                     | Fail text, pass large |
  | Kanagawa Wave    | dark       | `muted` on `selected`                   | 1.76:1                     | Fail (both)           |
  | Kanagawa Lotus   | light      | `healthMissing` on `selected`           | 2.47:1                     | Fail (both)           |
  | Rosé Pine        | dark       | `muted` on `selected`                   | 2.03:1                     | Fail (both)           |
  | Rosé Pine Dawn   | light      | `warning`/`syncOutOfSync` on `selected` | 1.62:1                     | Fail (both)           |
  | Solarized Dark   | dark       | `muted` on `selected`                   | **1.00:1 — identical hex** | Fail (both)           |
  | Solarized Light  | light      | `muted` on `selected`                   | **1.00:1 — identical hex** | Fail (both)           |

  Every one of the 16 themes fails 4.5:1 on its worst text pair, and 14 of 16 also fail the 3:1
  large-text/graphical floor. The failure is structural, not isolated to one theme's palette: it is
  always (or almost always) the same pair — `muted` (and the functionally-identical `healthUnknown` /
  `syncUnknown` tokens) against `selected`, the cursor-row highlight. The two light themes added in this
  commit (Kanagawa Lotus, Rosé Pine Dawn) are not worse than the existing dark themes on this metric —
  both sit mid-pack (2.47:1, 1.62:1) — but neither reaches 3:1, let alone 4.5:1, so the new light themes
  do not fix the pre-existing problem either.
- **Expected behaviour:** Any text token actually used inside the app should stay legible against
  every background token it can land on, including the cursor-row highlight. 4.5:1 for normal text.
- **Reproduction:** `d9-solarized-dark` / `d9-solarized-light` (default list, row 1, REVISION/AUTO
  columns), or any `d9-*` scenario, row 1 — every theme has a cursor row with muted-colored cells.
- **Screenshot:** `d9-solarized-dark-list.svg`, `d9-solarized-light-list.svg`, `d9-nord-list.svg`
- **User impact:** The REVISION, SYNCED/AGE and `AUTO: off` columns — and the word "Unknown" for any
  app with Unknown health/sync — become hard or impossible to read on exactly the row the user is
  currently looking at (the cursor row is, by construction, where the user's attention is).
- **Suggested improvement:** Give `selected` enough luminance distance from `muted` in every theme.
  Concretely, in `src/themes/builtin.ts`, Solarized Dark's `selected` (currently `#586e75`, identical
  to `muted`) could move to something close to `base02` (`#073642`, already used as `surface`) or a
  distinctly lighter tint; Solarized Light's `selected` (`#93a1a1`, identical to `muted`) could move
  toward `base2`/`base3` (`#eee8d5`/`#fdf6e3`, already `surface`/`background`). More generally: pick
  `selected` from the opposite end of the lightness scale from `muted`/`border`, not adjacent to it,
  and add a contrast check for every `(fg token, bg token)` pair actually used in code to
  `bun test` so a future theme can't regress this silently.
- **Alternative approach:** Keep the row-highlight color as-is but stop letting cell-level `fg`
  override the row's `fg` for muted/unknown-severity text specifically — i.e. force those two tokens
  to render in `selectedForeground` (which is tuned for the `selected` background in every theme)
  when the row is the cursor row.
- **Estimated effort:** S (tokens.json-only for the two Solarized themes) to M (adding a contrast regression test for all 16).
- **Related source files:** `src/themes/builtin.ts`, `src/screens/applications/columns.ts:84-112`,
  `src/screens/applications/application-table.tsx:37-48,74`, `src/components/table/generic-table.tsx:30,74`
- **Acceptance criteria:** `muted` (and `healthUnknown`/`syncUnknown`) on `selected` is ≥ 4.5:1 in
  all 16 built-in themes; a test enumerating every `(token, token)` pair the codebase actually passes
  to a `Line`/`span` fails the build below 3:1.

---

## P2

<a id="ux-a1"></a>

### UX-A1 — Numbered detail tabs give no visual cue that the numbers are keys

- **Severity:** P2
- **Category:** Discoverability
- **Affected screen:** Application detail
- **Current behaviour:** The tab row reads
  `1 Overview  2 Resources  3 Diff  4 Manifest  5 Logs (stopped)  6 Events  7 History`.
  Inspecting the rendered SVG, every inactive tab's digit and label share one single
  text run and one single color (`fill="rgb(86,95,137)"` for `2Resources3Diff4Manifest…`
  with no distinct styling on the digits) — the number is not set apart from the
  label by color, brackets, or any other visual device. The footer on this screen
  (`j:Scroll  Tab:Tabs  s:Sync  Ctrl+K:Actions  ?:Help  c:Context  Esc:Back`) hints
  that `Tab` cycles tabs, but never mentions that the digits themselves jump directly
  to a tab (confirmed working in a separate check: pressing `7` from Overview jumps
  straight to History).
- **Expected behaviour:** A newcomer scanning the tab row should be able to tell, from
  the row itself, that the leading digit is a keyboard shortcut and not just an
  ordinal label.
- **Reproduction:** `bun run scripts/ux-audit/run.ts a8` → step 2 (open detail with
  `Enter`) → inspect `a8-detail-tabs.svg` / the SVG source for the tab row.
- **Screenshot:** `a8-detail-tabs.svg`
- **User impact:** Direct-jump tab navigation (1 press vs. up to 6 presses of Tab to
  reach History) stays effectively hidden; users default to the slower `Tab`-cycling
  path advertised in the footer.
- **Suggested improvement:** Give the leading digit a distinct accent color (the same
  one used for other key hints in the footer) or wrap it in brackets, e.g. `[1] Overview`.
  Purely cosmetic, no keybinding changes.
- **Alternative approach:** Add the number-jump to the footer hint itself, e.g.
  `Tab:Tabs  1-7:Jump`, so it's advertised the same way other shortcuts are.
- **Estimated effort:** S
- **Related source files:** `src/components/layout/*` (tab row rendering), footer hint
  component (not opened — filename only, per audit constraints).
- **Acceptance criteria:** A user who has never read the docs can tell, by looking at
  the tab row or footer alone, that pressing a digit jumps directly to that tab.

<a id="ux-a2"></a>

### UX-A2 — Two visible hint rows disagree about what Enter does on the help overlay

- **Severity:** P2
- **Category:** Consistency / wording
- **Affected screen:** Help overlay
- **Current behaviour:** While the help overlay is open, **two separate hint rows are
  on screen at the same time** and they describe Enter differently. The overlay's own
  bottom border reads:
  `╰───────────────────────────────────────────────────── j/k:Scroll 1/65  Esc:Close ─╯`
  — no mention of Enter at all. Directly beneath it, the app's main footer
  (still visible under the overlay) reads:
  `j:Down  k:Up  Enter:Select  Esc:Close`
  — which does mention Enter, labeling it `Select`. Tested directly: with the cursor
  on the very first entry (`Ctrl+C  Exit ArgoLume`), pressing Enter does **not** run
  that keybinding — it simply closes the overlay, identical to pressing Esc. The same
  `Enter:Select` label in the Switch Context overlay has real effect there (it applies
  the highlighted context), so the label isn't even consistently wrong across
  overlays — it's accurate in one place and inaccurate in the other, with no way for
  a user to know which.
- **Expected behaviour:** The two hint rows visible at once for the same overlay
  should agree, and whichever one is authoritative should describe Enter's actual
  effect. Since help is read-only, `Enter:Close` (matching the overlay's own border,
  which correctly omits any Enter-does-something claim) would be accurate.
- **Reproduction:** `bun run scripts/ux-audit/run.ts a9` → `?` → inspect both hint
  rows in the same frame → `RETURN` on the first entry → compare resulting
  screen/overlay state (back to the list, app not exited).
- **Screenshot:** `a9-help-first-entry.svg`, `a9-after-enter.svg`
- **User impact:** Low in terms of safety (the actual behavior is safe — nothing is
  executed) but real in terms of trust: a cautious new user scrolling through
  destructive-looking entries like `R  Hard refresh` or `s  Sync application` sees
  the main footer claim Enter will "Select" the highlighted row, with no way to tell
  from the screen alone that this specific overlay's Enter is actually a no-op/close.
  Two simultaneous, disagreeing hint rows is also a general information-architecture
  smell: it's unclear which footer a user should trust when they conflict.
- **Suggested improvement:** Change the main footer's label to `Enter:Close` (matching
  Esc and matching the overlay's own border hint) while the help overlay is open.
  Pure copy change, no behavior change.
- **Alternative approach:** Keep the label but make the behavior match it — select
  (highlight only, no close) on Enter, something else to close. Larger behavior
  change, not recommended given the current behavior is already safe.
- **Estimated effort:** S
- **Related source files:** help overlay component and main footer/keybinding-hint
  component under `src/components/*` (not opened — filename only).
- **Acceptance criteria:** Every hint row visible at the same time for a given overlay
  agrees on what each key does, and the label matches the actual effect.
- **See also:** this same Enter/Select contradiction is independently noted in
  `comparative.md` §4 ("In-Component Key Hints") with respect to the sync dialog
  (footer says `Enter:Select` while the dialog border says `Enter:Confirm`) — the
  underlying footer-label bug is the same one described here.

<a id="ux-b3"></a>

### UX-B3 — Collapsing a resource-tree node hides unhealthy descendants with no warning

- **Severity:** P2 (confusing/wasteful — doesn't block b4 in this app's shape, but is a real risk on
  deeper or manually-collapsed trees)
- **Category:** Information hierarchy
- **Affected screen:** Application detail, Resources tab
- **Current behaviour:** Collapsing the ReplicaSet (which contains the one Degraded Pod) replaces the
  three child rows with a bare hidden-count hint and no health signal at all:

  ```
  │▌ ·   └─ [+] ReplicaSet/cert-manager-7d8f9c  (+3)  ✔ Healthy                                                          │
  ```

  (`b4-collapsed.svg` — this is the same node that, expanded, visibly contains the Degraded Pod shown in
  the "what worked well" section of the source audit). `resourceRowSegments` (`src/screens/application-detail/
  resources.ts:166-205`) only reads `row.node.health?.status` for the collapsed row itself and renders the
  hidden count from a plain `Map<string, number>` (`descendantCountMap`, same file, lines 29-39) — never a
  health status. Meanwhile `src/domain/resource-tree.ts:138` already defines `worstHealth(tree)`, a pure
  function that walks a subtree and returns the worst health status among the node and all its
  descendants — and it is never imported or called anywhere outside its own file (confirmed: no other
  match for `worstHealth` in `src/`).
- **Expected behaviour:** A collapsed node that hides an unhealthy descendant should say so — e.g. append
  the worst hidden health status next to the `(+N)` count, or color/flag the collapsed marker itself.
- **Reproduction:** Open a Degraded application → `2` (Resources) → move the cursor onto the
  `ReplicaSet` row (`j`, `j` from the default ConfigMap cursor position) → `Enter` to collapse it.
- **Screenshot:** `b4-collapsed.svg`
- **User impact:** On any tree the user collapses to scan faster (or any app whose problem resource sits
  deeper than the 2-level default auto-expand), the one broken resource becomes invisible with zero
  on-screen indication that anything is wrong under that node.
- **Suggested improvement:** In `resourceRowSegments`/`descendantCountMap`, compute `worstHealth(tree)`
  for each collapsed node alongside the existing descendant count, and render it next to `(+N)` (e.g.
  `(+3, ✖ Degraded)`) using the existing `HEALTH_COLOR`/`labelWithIcon` helpers already imported in that
  file.
- **Alternative approach:** Auto-expand every ancestor path that leads to a non-Healthy descendant,
  regardless of the fixed 2-level default, and only rely on manual collapse for genuinely healthy subtrees.
- **Estimated effort:** S (the domain function already exists; this is wiring + one more segment)
- **Related source files:** `src/domain/resource-tree.ts:122-145` (`countDescendants`, `worstHealth`),
  `src/screens/application-detail/resources.ts:29-39,166-205`
- **Acceptance criteria:** Collapsing a node whose subtree contains a non-Healthy resource renders that
  worst status next to the hidden-count marker; collapsing an all-Healthy subtree renders no such marker.

<a id="ux-b4"></a>

### UX-B4 — The single most urgent quick filter is the slowest one to reach

- **Severity:** P2 (confusing/wasteful — a working alternative exists, but it's not the one habit points to)
- **Category:** Workflow / discoverability
- **Affected screen:** Applications list, quick filter (`f`)
- **Current behaviour:** `QUICK_FILTERS` (`src/domain/filter.ts:13-20`) orders the six presets as `All →
  OutOfSync → Degraded → Progressing → Not Healthy → Sync Failed`. Reaching "Sync Failed" — arguably the
  single most actionable incident signal, since it means an operation already failed outright — costs
  **5** presses of `f`, confirmed in `b3.json`/`b3.md`:

  ```
  ╭─ Applications 8/128 ─────────────────────────────────────────────────────────────────────────────────────────────────╮
  │/ Filter applications…                                                                             [Sync Failed] 8/128│
  ```

  (`b3-quickfilter-syncfailed.svg`, reached only after 5 presses). The typed filter `/op:failed⏎` reaches
  the same 8 applications in 11 keystrokes — fewer total keystrokes than cycling `f` five times, which is
  the opposite of what an SRE would expect from the "quick" filter for the most urgent status.
- **Expected behaviour:** The quick-filter cycle should put the most actionable statuses earliest, or the
  "Sync Failed" status should have a comparably cheap route.
- **Reproduction:** From the default list, press `f` five times.
- **Screenshot:** `b3-quickfilter-syncfailed.svg`
- **User impact:** During the exact scenario this feature exists for, the fastest _discoverable_ route
  (muscle-memory `f`) is the slowest _actual_ route; a user who doesn't know the typed-filter syntax pays
  5 keystrokes and 5 intermediate screens for something a well-ordered cycle could give in 1-2.
- **Suggested improvement:** Reorder `QUICK_FILTERS` to put `sync-failed` earlier (e.g. right after
  `out-of-sync`). This changes no key binding, only which preset `f` lands on at each step — backwards
  compatible with `docs/KEYBINDINGS.md`'s statement that `f` "cycles" (the specific order isn't
  documented as fixed).
- **Alternative approach:** Bind a dedicated one-key jump straight to the Sync Failed preset. `F`
  (uppercase) is unbound in the `list` scope today (`src/keybindings/defaults.ts:22-46` — compare to the
  `detail` scope, where `F` is already `toggleFollow`), so `list.F → sync-failed` would not collide with
  any existing list-scope binding.
- **Estimated effort:** S
- **Related source files:** `src/domain/filter.ts:13-20`, `src/keybindings/defaults.ts:22-46`
- **Acceptance criteria:** Reaching the Sync Failed quick filter from "All" costs no more keystrokes than
  reaching Degraded or OutOfSync today.

<a id="ux-c1"></a>

### UX-C1 — `q` is "back" on the detail screen and "quit" one screen later, with nothing in between

- **Severity:** P2
- **Category:** Keyboard ergonomics / recoverability
- **Affected screen:** Application detail → Applications list
- **Current behaviour:** c5, 3 keystrokes total. `Enter` opens the detail screen; `q` returns to the
  list (`screen=applications, exited=false`); a second `q` — the same key, pressed once more out of
  the habit the app just taught — exits ArgoLume immediately (`exited=true`), with no confirmation
  and no "press q again" guard. The detail footer offers `Esc:Back` and the list footer offers
  `q:Quit`, so both meanings are documented; what is not signalled is that they are the same key
  two screens apart.
- **Expected behaviour:** backing out of a screen and exiting the program should not be reachable by
  repeating one key. Either the list confirms the exit, or `q` does not quit while the user has
  state worth losing.
- **Reproduction:** `bun run demo` → `Enter` → `q` → `q`
- **Screenshot:** none; transcript `c5.md` carries the state at each step.
- **User impact:** mid-incident the cost is not data loss but context loss — the filter, cursor
  position, quick filter and any tracked operation all go, and the user has to rebuild the view they
  were reasoning with, in the situation where attention is scarcest.
- **Suggested improvement:** keep `q` as quit, but make it conditional on there being something to
  lose. With an active filter, multi-selection or tracked operation, the first `q` shows the existing
  toast — `Press q again to quit (filter active)` — and a second `q` within ~2 s exits. With a clean
  list, `q` exits immediately as today. No binding changes, fully backwards compatible, and `Ctrl+C`
  still exits unconditionally.
- **Alternative approach:** remove `q` from the _detail_ scope's `back` action so `q` only ever means
  quit. More consistent, strictly less convenient, and it breaks existing muscle memory.
- **Estimated effort:** S (either option)
- **Related source files:** `src/keybindings/defaults.ts`, the keyboard dispatcher in `src/hooks/`,
  `src/stores/app-store.ts` (toast), `docs/KEYBINDINGS.md`
- **Acceptance criteria:** with an active filter, the first `q` on the applications list does not
  exit and names what would be lost; a second `q` within the timeout exits; with nothing active, `q`
  exits on the first press. A UI test covers both paths.
- **See also:** UX-A3 — findings-a's observation that `q` undocumentedly works as "Back" on the
  detail screen and this entry's observation that the same `q` then quits the app one screen later
  are two views of the same underlying behaviour. UX-A3 treats the undocumented-but-safe "Back"
  meaning as the gap (P3, documentation fix); this entry treats the two-screens-apart double meaning
  as the hazard (P2, behavioural guard). Neither should be read as contradicting the other — one is
  about discoverability of the safe path, the other about the unsafe path right after it.

<a id="ux-d2"></a>

### UX-D2 — Several status colors drop below 3:1 on the cursor row in most themes

- **Severity:** P2 (confusing, not blocking — the word is still there)
- **Category:** Color contrast / theme tokens
- **Affected screen:** Applications list, cursor row on a non-Healthy/non-Synced app
- **Current behaviour:** Besides `muted` (UX-D1), individual health/sync/diff colors also fall under
  3:1 against `selected` in most themes, e.g. Catppuccin Latte: `warning`/`syncOutOfSync` 1.44:1,
  `healthMissing` 1.64:1, `info`/`healthProgressing` 1.73:1, `success`/`healthHealthy` 1.84:1 — i.e.
  nearly every status color, not just one. Nord: `error`/`healthDegraded` 2.11:1. Solarized Dark:
  every single status color is below 1.7:1 on `selected` (full table in the contrast script output).
- **Expected behaviour:** A status color should stay distinguishable (≥3:1, it's short bold text
  acting like a label/icon) on the one background it's guaranteed to sit on when the user's cursor
  reaches that row.
- **Reproduction:** Any `d9-*` theme, move the cursor (`j`) onto a Degraded/Suspended/OutOfSync row.
- **Screenshot:** `d9-catppuccin-latte-list.svg`, `d9-nord-list.svg`, `d9-solarized-dark-list.svg`
- **User impact:** Precisely the moment a user's cursor lands on an unhealthy app — the most
  important time to read its status clearly — is when several themes make that status hardest to
  read, because the word is still legible (foreground token wins) but the color cue weakens or
  disappears.
- **Suggested improvement:** Same remedy as UX-D1 — choose `selected` so it sits far in lightness from
  the health/sync token cluster, not just from `muted`. For Catppuccin Latte specifically, move
  `selected` from `#bcc0cc` (close to `warning` `#df8e1d` and `info` `#209fb5` in luminance) toward
  a lighter/darker tint, e.g. closer to `surface` `#e6e9ef` blended with a visible tint.
- **Alternative approach:** Add a thin left-edge marker (already free: the cursor glyph column) plus
  a bold/underline attribute on the cursor row instead of relying on a flat background recolor to
  carry all of the emphasis.
- **Estimated effort:** M (palette tuning across up to 16 themes, needs visual re-review per theme)
- **Related source files:** `src/themes/builtin.ts`, `src/components/status/status.ts`
- **Acceptance criteria:** No health/sync/diff token drops below 3:1 against `selected` in any
  built-in theme.

<a id="ux-e1"></a>

### UX-E1 — A single reflexive Enter, right after `s`, sends a real sync with no item to land on

- **Severity:** P2
- **Category:** Confirmation design
- **Affected screen:** Sync confirmation dialog (`src/screens/applications/sync-dialog.tsx`), "confirm" step
- **Current behaviour:** From an idle list, `s` then `Enter` is the entire path to a dispatched sync
  (confirmed: e1, 2 keystrokes, `outcome: success`, footer shows `syncing: 1` immediately after the second
  key). The confirm screen (`Confirm Sync`) is a plain `Dialog` with text lines only — no `DialogList`, no
  selectable "Yes, sync" row. `useKeyScope("dialog", { confirm: () => { if (step === "confirm")
  advanceFromConfirm() ... } })` binds Enter directly to execution once `options.prune`/`force` are both
  false and the context isn't production.
- **Expected behaviour:** This is a deliberate, documented trade-off (`docs/KEYBINDINGS.md`: "`s` syncs
  with safe defaults… confirmed in a dialog") — a single Enter is _supposed_ to be enough for the
  lowest-risk action. The finding is specifically that the dialog gives the user nothing to interact with
  besides Enter, so a reflexive double-tap (common after dismissing a different dialog, or after the
  muscle memory from repeatedly syncing) always lands on "yes."
- **Reproduction:** `s`, `RETURN` (from the applications list, cursor on any app, non-production,
  non-read-only context)
- **Screenshot:** `e1-confirm.svg`, `e1-sent.svg`
- **User impact:** At 3am, half-asleep, two keystrokes with zero room to recover between them is enough to
  sync a real application. There is no "are you sure" gap — the first Enter opened the dialog, the second
  already executed.
- **Suggested improvement:** Keep the single-confirmation design (do not add a second dialog), but render
  the confirm step as a `DialogList` with the cursor defaulting to a "Confirm sync" item, so Enter always
  requires the dialog to have rendered a selectable target rather than acting on a dialog that has none —
  this costs nothing in keystrokes for an intentional confirm, but means a reflexive Enter on an
  _unexpectedly different_ dialog (e.g., if focus changed) is less likely to match by coincidence. Alternatively,
  require a brief (e.g., 300–500ms) debounce after the dialog opens before Enter is accepted, which is a
  common guard against exactly this failure mode in CLI tools.
- **Alternative approach:** Leave as-is and document it explicitly in `docs/KEYBINDINGS.md` as "one Enter
  after `s` confirms" so operators know not to double-tap — cheaper than a code change, though it doesn't
  fix the underlying risk.
- **Estimated effort:** S
- **Related source files:** `src/screens/applications/sync-dialog.tsx:120-147`, `src/components/dialog/dialog.tsx`
- **Acceptance criteria:** The confirm step for sync/hard-refresh/auto-sync still requires only Enter to
  confirm (no new confirmation step), but a UX reviewer confirms there's a visible selectable item the
  cursor rests on before Enter is accepted, OR the docs explicitly warn about the two-keystroke commit.

<a id="ux-e2"></a>

### UX-E2 — The prune/force danger step restates the flag name, not the consequence already explained a step earlier

- **Severity:** P2
- **Category:** Wording
- **Affected screen:** Sync danger acknowledgement (`src/screens/applications/sync-dialog.tsx`, "danger" step), identically on bulk sync and rollback
- **Current behaviour:** Confirmed via e3: the danger step's text is exactly `This sync will prune
  resources on "alloy". This cannot be undone.` One step earlier, the Options screen's Prune row carries
  the explanation `delete resources no longer defined in Git` right under the checkbox — but that text is
  not repeated at the point of final commitment. A user who reaches the danger step without re-reading the
  options screen (e.g., navigating via the command palette, or simply because they already know they want
  prune) sees only the word "prune" and "cannot be undone," not what prune actually deletes.
- **Expected behaviour:** The task brief for this audit specifically asks whether the danger step "explains
  the consequence in plain language ('resources removed from Git will be deleted') rather than just
  repeating the flag name" — by that bar, this step repeats the flag name. It does correctly say "cannot
  be undone," which is a real plain-language addition the options screen doesn't have.
- **Reproduction:** `S`, `RETURN` (toggle Prune on), `j j j`, `RETURN` (continue to confirm),
  `RETURN` (confirm, diverts to danger step)
- **Screenshot:** `e3-danger.svg`
- **User impact:** Low-to-moderate — the explanation did appear once, one screen earlier, so this is not a
  case of the consequence never being stated. But the step that actually commits the action is the one
  furthest from that explanation, which is the opposite of where "best effort" wording usually matters
  most.
- **Suggested improvement:** Append the plain-language consequence to the existing danger-step sentence,
  e.g. `This sync will prune resources on "alloy" — any resource removed from Git since the last sync will
  be deleted. This cannot be undone.` Keep the existing second-acknowledgement step and its default
  cursor on "Cancel" exactly as-is; this is a wording-only change.
- **Alternative approach:** Leave the danger-step text alone, but increase the options-step Prune/Force
  explanatory text to be impossible to miss (e.g., bold/warning-colored, not dim muted text) so the "last
  look" before the danger step is more memorable.
- **Estimated effort:** S
- **Related source files:** `src/screens/applications/sync-dialog.tsx:208-236`,
  `src/screens/applications/bulk-dialog.tsx:209-242`, `src/screens/application-detail/rollback-dialog.tsx:217-244`
- **Acceptance criteria:** The danger-step sentence for sync, bulk sync, and rollback-with-prune each state
  what gets deleted/changed, not only that the flag is on and the action is irreversible; existing tests
  (`tests/ui/sync.test.tsx`, `bulk-sync.test.tsx`, `rollback.test.tsx`) that assert on substrings of this
  text are updated to match.

<a id="ux-e3"></a>

### UX-E3 — A bulk sync's confirmation lists apps in a different order than their checkmarks appear in the table

- **Severity:** P2
- **Category:** Confirmation design
- **Affected screen:** Bulk sync confirm step (`src/screens/applications/bulk-dialog.tsx`)
- **Current behaviour:** In e4, 10 apps were selected in table order: `alloy, alloy-1, alloy-2, alloy-3,
  alloy-4, alloy-5, alloy-6, argo-rollouts, argo-rollouts-1, argo-rollouts-2` (confirmed by the recorded
  `cursor` value advancing through exactly that sequence as `x` was pressed). The confirm dialog's name
  list (e4-confirm.svg) instead reads, in order: `argocd/alloy, argocd/argo-rollouts, argocd/alloy-1,
  argocd/argo-rollouts-1, argocd/alloy-2, argocd/argo-rollouts-2, argocd/alloy-3, argocd/alloy-4` (then
  "…1-8 of 10, scroll"). `selectedApps` is derived as `(apps ?? []).filter(a => selection.has(a.key))`
  (`bulk-dialog.tsx:45`) from the context's raw app list, which is not necessarily sorted the same way the
  table currently displays it.
- **Expected behaviour:** The spec for this audit asks whether the count is "impossible to misread" — the
  count itself (`Applications: 10`) is unambiguous, but a user trying to visually cross-check "are these
  the 10 rows I just checkmarked" against the table they were just looking at cannot do so by matching
  order; they have to read every name individually.
- **Reproduction:** On the applications list (unfiltered, default name-ascending sort), press `x` ten
  times, then `s`, then move to Continue and confirm.
- **Screenshot:** `e4-confirm.svg`
- **User impact:** Low — the names are still all individually correct and the count is correct, so no
  wrong application can be synced as a result. The risk is purely in verification speed: a careful user
  scanning top-to-bottom to sanity-check the selection against what they intended to pick has to do it
  name-by-name rather than by matching row position.
- **Suggested improvement:** Sort `selectedApps` by the same key/direction as the current table sort (or,
  simplest, just by name) before rendering the confirm list, so the order a user remembers checkmarking
  rows in matches the order they're asked to confirm.
- **Alternative approach:** Leave ordering as-is, but add each app's health/sync status next to its name in
  the confirm list (already shown per-row in the table) so a user can cross-check by content instead of
  position.
- **Estimated effort:** S
- **Related source files:** `src/screens/applications/bulk-dialog.tsx:45,336-368`
- **Acceptance criteria:** A multi-selection made in table order produces a confirm-dialog list in the same
  order, verified by a unit test that selects several apps out of table order and asserts the confirm
  list matches.

<a id="ux-f2"></a>

### UX-F2 — Resources tree has no column-priority system, so narrow widths can hide a resource's health/sync status entirely behind an ellipsis

- **Severity:** P2
- **Category:** Information loss
- **Affected screen:** Application Detail → Resources tab (`src/screens/application-detail/resources.ts`)
- **Current behaviour:** the main Applications table guarantees Name/Health/Sync are never dropped
  (column-priority system in `components/table/columns.ts`), but the Resources tree is a single
  `Line`/`clipSegments` row with health and sync appended **after** kind/name/namespace
  (`resourceRowSegments` in `resources.ts:194-203`); `clipSegments` truncates left-to-right with an
  ellipsis, so a long kind/name pushes health/sync off the end instead of a column being dropped first.
  At 40x10 (`f6-40x10-resources.svg` frame, `f6.md` step 9):

  ```
  │▌ [ ] [+] Deployment/alloy  (+4)  ✔ H…│
  ```

  the health status is cut to "✔ H…" — readable here only because "Healthy" starts distinctively, but a
  longer resource name would cut before the icon/color appears at all, leaving no status information.
- **Expected behaviour:** per the brief's own bar ("name + health + sync at minimum" to do the SRE's
  job), the Resources tree should keep health/sync visible even under narrow widths, e.g. by truncating
  the kind/name instead of the trailing status, or by reserving a fixed-width suffix for status the way
  the main table reserves fixed-width columns.
- **Reproduction:** `bun run demo` at 40x10 (or any width narrow enough that `kind/name` plus guides
  exceeds available width), open any app, press `2` for Resources, expand a node with a long name.
- **Screenshot:** none saved; reproduced in `phase3/f6.md` steps 7–9 (80x24/60x20/40x10 frames).
- **User impact:** in a real incident, the SRE skimming Resources at a narrow pane (e.g. the bottom
  preview width, or an SSH window shared with another pane) can lose exactly the information — is this
  resource healthy? — that they opened the tab to check.
- **Suggested improvement:** move health/sync segments before kind/name in `resourceRowSegments`, or clip
  the kind/name text specifically (leaving a reserved suffix width for health+sync) instead of relying on
  left-to-right `clipSegments` across the whole row.
- **Alternative approach:** horizontal scroll for the tree at narrow widths, keeping the full row intact.
- **Estimated effort:** S (reordering segments) to M (reserved-suffix clipping).
- **Related source files:** `src/screens/application-detail/resources.ts:166-205`,
  `src/components/text/line.tsx:17-33` (`clipSegments`).
- **Acceptance criteria:** at any width ≥ `MIN_WIDTH` (40), every visible resource row shows its health
  and sync status, truncating the kind/name instead when space is short.

<a id="ux-f3"></a>

### UX-F3 — Emoji in text inputs render corrupted, independent of the rendering path (reproduced on the real binary, not just the test harness)

- **Severity:** P2
- **Category:** Wide-character / input handling
- **Affected screen:** Any free-text `<input>` (filter box confirmed directly; same OpenTUI `<input>`
  component is also used by the production/rollback typed-confirmation fields)
- **Current behaviour:** typing `café 😀 naïve` into the filter:
  - **Tier A** (OpenTUI `testRender` mock input, `f8.md` step 7): the emoji is replaced by two
    replacement glyphs: `│ café ​🄫🄫​ naïve                                                                            128/128│` (rendered here as shown in the transcript: `café ​` followed by two broken glyphs, then ` naïve`).
  - **Tier B** (real binary, real pty, via `tui-mcp`, confirmed with both a plain-text buffer read and a
    PNG screenshot — not just one capture method): the emoji renders, but is immediately followed by a
    stray extra character that was never typed, colliding with the next word:

    ```
    │/ café 😀h naïve
    ```

    (`read_region` on the live session; the literal typed string was `"café 😀 naïve"` with a space after
    the emoji, not `"😀h"`). Confirmed via `read_region` row dump matching the PNG screenshot.
  - Plain CJK (`本番環境テスト`) and precomposed/accented Latin (the `é`, `ï` in `café`/`naïve`) were
    **not** affected on either tier — only the emoji (an astral-plane / surrogate-pair codepoint)
    triggers the corruption.
- **Expected behaviour:** typed emoji should render as a single correctly-width glyph with no injected
  characters and no replacement glyphs, matching the handling already working for CJK.
- **Reproduction:** `bun run demo` at any size, press `/`, type (or paste) text containing an emoji, e.g.
  `café 😀 naïve`.
- **Screenshot:** none saved; Tier A reproduced in `phase3/f8.md` step 7; Tier B reproduced
  live via `tui-mcp` (PNG screenshot shown inline during this session, not persisted to the repo).
- **User impact:** low in practice (application/project/cluster names in Argo CD are unlikely to contain
  emoji), but it is a real, reproducible correctness bug in a user-facing input, and the same `<input>`
  component is reused for the production and rollback typed-confirmation fields — a field whose exact
  contents matter for a safety check.
- **Suggested improvement:** confirm whether the OpenTUI `<input>` component (not ArgoLume's own code —
  grep found no custom input/width logic beyond `Line`) accounts for Unicode "Extended Pictographic"
  width; file/patch upstream if not, since this is outside `src/`.
- **Alternative approach:** if upstream can't be fixed quickly, sanitize/strip emoji from values passed
  into safety-critical typed-confirmation fields specifically (filter text doesn't need this, since it's
  not a safety check).
- **Estimated effort:** M–L (likely requires an OpenTUI upstream fix; ArgoLume's own code has no width logic for
  `<input>` to patch).
- **Related source files:** none in `src/` directly (the raw `<input>` element is OpenTUI's, used in
  `src/components/filter/*`, `src/screens/applications/sync-dialog.tsx:257`,
  `src/screens/application-detail/rollback-dialog.tsx:265`).
- **Acceptance criteria:** typing or pasting an emoji into any text input shows exactly one correctly
  rendered glyph, with no replacement characters and no shifted/injected neighboring characters.

<a id="ux-g1"></a>

### UX-G1 — 401 error never names which env var or config field to fix

- **Severity:** P2 (unclear/unhelpful message — the user knows _that_ the token is bad but not precisely _where_ to act)
- **Category:** Error copy / recoverability
- **Affected screen:** Applications list, `demo-auth-error` context
- **Current behaviour (quoted):**

  ```
  ✖ Authentication error
    invalid session: token signature is invalid
    The token for context "demo-auth-error" is missing, invalid or expired. (demo)
    Retrying in 1m (Ctrl+R to retry now)
  ```
- **Expected behaviour:** The message should point at the specific remediation — the `tokenEnv` variable name configured for that context (e.g. `ARGOLUME_DEMO_AUTH_ERROR_TOKEN`), or at minimum direct the user to `config.yaml`'s context entry. Context g3's config uses `tokenEnv: "ARGOLUME_G3_TOKEN"` — that identifier is known to ArgoLume at error time and could be surfaced.
- **Reproduction:** `bun run demo -- --context demo-auth-error` (or scenario `g1` via the audit harness); no keys needed beyond initial load, optionally `Ctrl+R` to retry. Injection: the demo registry's `demo-auth-error` context is wired to always return a 401 with `invalid session: token signature is invalid`.
- **Screenshot:** `g1-401.svg`, `g1-401-retry.svg`
- **User impact:** A real user hitting this for a non-demo context would know _that_ their token is wrong but would have to go spelunking in `config.yaml` to find which environment variable to actually fix, especially with multiple contexts configured.
- **Suggested improvement:** Change the hint line to read exactly:
  `The token for context "demo-auth-error" (env var ARGOLUME_DEMO_AUTH_ERROR_TOKEN) is missing, invalid or expired.`
  (Substitute the real `tokenEnv` value for the active context; omit the env var clause only if the context has no `tokenEnv` configured.)
- **Alternative approach:** Keep the message generic but add a fourth line: `Edit config.yaml to update this context's token source.`
- **Estimated effort:** S — the `tokenEnv` string is already resolved per-context in `src/api/`/`src/config/`; it's a matter of threading it into the error-taxonomy formatter.
- **Related source files:** `src/api/errors.ts` (or wherever the auth-error taxonomy message is built), `src/config/` (context/tokenEnv resolution)
- **Acceptance criteria:** The 401 error hint line includes the literal env var name associated with the active context's `tokenEnv`, verified by a unit test asserting the formatted string for a context with a known `tokenEnv`.

<a id="ux-g2"></a>

### UX-G2 — Footer sync-progress indicator is stale and contradicts the row's status after a sync fails

- **Severity:** P2 (the user cannot tell, from the footer alone, that the operation already finished and failed)
- **Category:** State consistency / recovery signal
- **Affected screen:** Applications list footer, after a sync operation fails and its toast auto-dismisses
- **Current behaviour (quoted):** Toast at failure time: `Sync failed: falco-1 — one or more objects failed to apply, reason: admission webhook denied the request`. ~3.6 seconds later, after the toast is gone, the footer reads:

  ```
  ↻ syncing: 1    ?:Help  /:Filter  f:Quick  Enter:Details  Space:Select  s:Sync  v:Views  Ctrl+K:Actions  c:Context  q:…
  ```

  while the same frame's application row already shows `✖ SyncFailed` in the SYNC column — i.e. the footer and the row disagree about whether a sync is still running.
- **Expected behaviour:** Once an operation resolves (success or failure), the footer's in-flight counter (`↻ syncing: N`) should decrement/clear for that application in the same frame the row's status updates, so the two never show conflicting states.
- **Reproduction:** Scenario `g7` — filter to `falco-1`, press `s`, confirm with `Enter`, wait for the failure toast (`~900ms`), then wait ~3.6s more for the toast's own dismiss timer. Injection: `falco-1` is seeded with a pre-existing `ComparisonError`/webhook rejection in the mock registry so its sync fails deterministically.
- **Screenshot:** `g7-after-dismiss.svg`
- **User impact:** A user glancing only at the footer after the toast has disappeared would believe a sync is still in progress on some application, when in fact it already failed; they might wait indefinitely for a spinner that will never stop, instead of checking the row/Overview for the real (failed) outcome.
- **Suggested improvement:** Exact string change — once decremented correctly, the footer in this exact frame should simply omit the counter and read:
  `?:Help  /:Filter  f:Quick  Enter:Details  Space:Select  s:Sync  v:Views  Ctrl+K:Actions  c:Context  q:Quit`
  (i.e., no `↻ syncing: N` segment once zero operations remain in flight).
- **Alternative approach:** If the counter is deliberately decoupled from per-row completion (e.g., tracks the request lifecycle, not the sync result), rename it to something that can't be read as "still running," e.g. `1 sync completed (1 failed)` shown briefly instead of reusing the `↻ syncing:` spinner glyph.
- **Estimated effort:** S — likely a single stale-selector or missed state transition in the footer's active-operations tracker.
- **Related source files:** `src/stores/app-store.ts` (sync/operation tracking state), footer component in `src/components/`
- **Acceptance criteria:** After a sync fails and its toast dismisses, the footer never shows `↻ syncing: N` for an application whose row already shows a terminal status (`SyncFailed`/`Succeeded`); covered by a UI test that waits past the toast's dismiss timer and asserts the footer text.

<a id="ux-g3"></a>

### UX-G3 — Watch→polling fallback has no explicit notification, only a small header badge

- **Severity:** P2 (the user cannot easily tell live updates stopped unless they notice a header suffix)
- **Category:** Error/degradation visibility
- **Affected screen:** Header status badge, any context using `refresh: { strategy: "watch" }` whose watch stream is denied/breaks
- **Current behaviour (quoted):**

  ```
  ArgoLume  g10-ctx  http://localhost:33105  ● Connected (polling fallback)  Argo CD v3.6.3+abcdef  updated 18:00:00
  ```

  No toast, dialog, or footer message ever announces the fallback — the entire signal is the parenthetical `(polling fallback)` appended to the connection badge. (Note: the scenario's own automated check for this — a regex over `/notif|toast|fell back|live updates/i` — reported a false positive, because the application list happens to contain an app named `notification-worker`, whose name matches `/notif/i`. The correct reading of the frame is that there is no explicit notification.)
- **Expected behaviour:** When the live-update mechanism degrades to polling, a one-time toast (similar in style to the sync-failure toast) should tell the user explicitly, e.g. on first detection of the fallback.
- **Reproduction:** Scenario `g10` — configure a context with `refresh: { strategy: "watch" }` and deny `/api/v1/stream/applications` on the mock server; the app list still loads fine over plain GET, only the watch stream is broken. No keys needed; the fallback is visible on first frame.
- **Screenshot:** `g10-fallback.svg`
- **User impact:** A user relying on "live" updates (e.g., watching a sync progress) may not notice they're now on a slower polling cadence until they experience a delay, with no explanation of why updates feel laggy.
- **Suggested improvement:** Add a one-time toast with the exact text:
  `Live updates unavailable — falling back to polling every 30s.`
  (substitute the real polling interval), shown once when the fallback first occurs, in addition to the existing header badge (which should stay, since it's useful as a persistent reminder).
- **Alternative approach:** If a toast is considered too noisy for a degraded-but-functional state, at minimum make the header badge visually distinct (not just parenthetical text in the same color as "Connected") so it reads as a warning, not a normal connected state.
- **Estimated effort:** M — requires wiring a one-time notification into whatever layer detects the watch-to-poll transition, plus avoiding re-firing it on every reconnect attempt.
- **Related source files:** `src/runtime/contexts.ts` (watch/poll strategy switch), `src/hooks/` (refresh hook), toast/notification component
- **Acceptance criteria:** On first watch→polling fallback, a toast or equivalent explicit notification appears exactly once; reconnecting to watch and losing it again re-fires the notification at most once per transition (no toast spam on repeated failed watch attempts).

---

## P3

<a id="ux-a3"></a>

### UX-A3 — `q` silently doubles as "Back" on nested screens, but no footer ever says so

- **Severity:** P3
- **Category:** Consistency
- **Affected screen:** Application detail (and likely other nested overlays/screens)
- **Current behaviour:** The list screen's footer advertises `q:Quit`. On the detail
  screen, the footer instead shows `Esc:Back` (no `q` at all):
  `j:Scroll  Tab:Tabs  s:Sync  Ctrl+K:Actions  ?:Help  c:Context  Esc:Back`. Pressing
  `q` here was tested purely as a hunch (carried over from the list's hint) and it
  returned to the list rather than quitting the app.
- **Expected behaviour:** Either the detail footer should mention `q` as an additional
  way back, or the behavior should be intentionally undocumented but at least
  consistent across all nested screens (not verified beyond the detail screen in this
  audit).
- **Reproduction:** `bun run scripts/ux-audit/run.ts a3` → step 2 (`Enter` into detail)
  → step 3 (`q`) → screen is back to `applications`, not exited.
- **Screenshot:** `a3-after-q.svg`
- **User impact:** Very low — the surprise is pleasant (it does the safer thing, not
  the destructive one), but a user who deliberately avoided `q` on the detail screen
  because the footer didn't mention it has no way to know it was available and safe.
- **Suggested improvement:** Document it: add `q` next to `Esc:Back` in the detail
  footer, e.g. `Esc/q:Back`.
- **Alternative approach:** Leave as-is; this is a minor, low-cost documentation gap,
  not a behavioral bug.
- **Estimated effort:** S
- **Related source files:** footer/keybinding-hint components (not opened — filename
  only).
- **Acceptance criteria:** Every key that performs "go back" on a given screen is
  listed in that screen's footer.
- **See also:** UX-C1 — this is the "safe path" half of the same `q` behaviour that
  UX-C1 flags as hazardous one screen later.

<a id="ux-a4"></a>

### UX-A4 — Status bar truncates sync-state counts with no way to see the rest

- **Severity:** P3
- **Category:** Cosmetic
- **Affected screen:** Application list (summary bar, all states)
- **Current behaviour:** At the default 120×40 size, the second header row is cut off
  mid-word on every single frame captured in this audit:
  `128 apps  │ ✔ Healthy 104  ◐ Progressing 7  ✖ Degraded 5  ‖ Suspended 6  ◌ Missing 5  ? Unknown 1  │ ● Synced 110  ▲ O…`.
  The sync-state breakdown (`OutOfSync`, and whatever follows it, presumably
  `Unknown`) never fits and is always truncated behind an ellipsis.
- **Expected behaviour:** Either the summary should fit the common default size, wrap
  to a second line, or there should be some way (resize, scroll, or a dedicated view)
  to see the truncated sync counts without guessing.
- **Reproduction:** `bun run scripts/ux-audit/run.ts a1` → step 1 (first frame, no
  input needed) → read the second header row.
- **Screenshot:** `a1-startup.svg`
- **User impact:** Low — the ellipsis does signal "there's more" rather than silently
  dropping data, and the same information (`▲ OutOfSync` count, etc.) is recoverable
  via quick-filter (`f`) or the qualifier filter (`sync:outofsync`). Still, a user
  scanning only the header never learns the full sync breakdown exists.
- **Suggested improvement:** Drop lower-priority counts first (e.g. `Unknown`) or
  abbreviate labels before truncating entirely, so the truncation point moves later
  and more of the breakdown survives at common terminal widths.
- **Alternative approach:** Make the summary bar two lines tall at narrow widths
  instead of one truncated line.
- **Estimated effort:** S
- **Related source files:** `src/components/layout/*` (summary/header bar), not
  opened — filename only.
- **Acceptance criteria:** At the project's default terminal size, the sync-state
  breakdown in the header is either fully visible or has an explicit, discoverable
  way to see the rest.
- **See also:** UX-B1, UX-D4 — three lanes independently hit the same dashboard-line
  truncation and rated its severity differently (P3 here, P1 in UX-B1, P3 in UX-D4
  with a wider reproduction at 80–100 columns); treat them as one underlying bug
  with three severity readings, not three separate bugs.

<a id="ux-a5"></a>

### UX-A5 — Two dead-end keys tried on pure convention, confirmed to do nothing

- **Severity:** P3
- **Category:** Discoverability (negative result, recorded per audit instructions)
- **Affected screen:** Application list
- **Current behaviour:** `:` (vim-style command line convention) and `Ctrl+P` (common
  "quick open"/palette convention in many editors) were each tried with no on-screen
  hint suggesting them. Both left the frame byte-for-byte identical to before the
  key press — confirmed dead ends, not just "nothing visible happened in this
  instance."
- **Expected behaviour:** N/A — this is not a defect; the real command palette
  (`Ctrl+K`) is already clearly hinted in the footer on the very first frame, so a
  user never needs to guess. Recorded only because the audit's rules require logging
  tried-and-failed hunches.
- **Reproduction:** `bun run scripts/ux-audit/run.ts a5` → step 2 (`:`) and step 3
  (`Ctrl+P`) → compare frames to step 1.
- **Screenshot:** `a5-colon.svg`, `a5-ctrlp.svg`
- **User impact:** None observed; `Ctrl+K` is sufficiently discoverable that these
  dead ends are unlikely to matter in practice.
- **Suggested improvement:** None needed.
- **Alternative approach:** N/A
- **Estimated effort:** —
- **Related source files:** —
- **Acceptance criteria:** —
- **Note:** This mirrors `comparative.md`'s explicit "Do-Not-Borrow" recommendation
  against adding `:` command entry (k9s pattern) — both independently conclude the
  current single palette entry point (`Ctrl+K`) is correct for ArgoLume's 5 fixed
  views.

<a id="ux-b5"></a>

### UX-B5 — The History tab never shows who triggered a past deployment

- **Severity:** P3 (cosmetic/informational gap — the current operation's initiator is available elsewhere)
- **Category:** Information architecture
- **Affected screen:** Application detail, History tab (and, by contrast, Overview tab)
- **Current behaviour:** Each History entry shows the revision, "Current"/"Deployed `<timestamp>` (`<age>`
  ago)" and its source, but never an initiator:

  ```
  │• 60b0bcc  Current                                                                                                    │
  │  Deployed  2026-11-25 08:46:00Z (2d ago)  took 53s                                                                   │
  │  https://charts.example.com/cert-manager  chart cert-manager  @5.9.9                                                 │
  ```

  (`b8-history.svg`) confirmed against `historyLines()` (`src/screens/application-detail/history.ts:50-99`),
  which never reads `app.operation.initiatedBy`. Switching to Overview (`1`) shows it, but only for the
  current/last operation, under "Last Operation":

  ```
  │  Initiated by   admin                                                                                                │
  ```

  (step 6 frame in `b8.md`). Note this is partly an upstream data limitation, not purely an ArgoLume
  choice: Argo CD's `history[]` entries (`revisionHistorySchema`, `src/api/schemas.ts:87-95`) carry no
  initiator field at all — only the live `operationState.operation.initiatedBy` does, and that only
  describes the most recent operation, not each historical one.
- **Expected behaviour:** For the "Current" history entry specifically (which does correspond to the data
  already available in `app.operation`), the initiator should be visible without switching tabs. Past
  entries genuinely cannot show it, since Argo CD doesn't record it.
- **Reproduction:** Open a Degraded application → `7` (History) → observe no initiator → `1` (Overview) →
  observe "Initiated by" under "Last Operation".
- **Screenshot:** `b8-history.svg`
- **User impact:** An SRE asking "who deployed this, and was it automated" has to leave the History tab
  and remember to check Overview; for anything but the very latest deploy, the answer is unavailable from
  ArgoLume at all (matching Argo CD's own data model).
- **Suggested improvement:** In `historyLines()`, when rendering the "Current" entry, accept `app.operation`
  as an optional parameter and append its `initiatedBy`/`automated` next to "Current" (data already
  fetched for the same screen, no new query).
- **Alternative approach:** None for past entries — the data does not exist upstream.
- **Estimated effort:** S
- **Related source files:** `src/screens/application-detail/history.ts:50-99`, `src/domain/application.ts:45`
  (`initiatedBy?: string` already on `app.operation`), `src/api/schemas.ts:87-95`
- **Acceptance criteria:** The "Current" row in the History tab shows the same initiator Overview shows
  for "Last Operation", without switching tabs; older rows are unaffected (no fabricated data).

<a id="ux-b6"></a>

### UX-B6 — The Logs tab has no pod/container identity or selector

- **Severity:** P3 (not reproducible as broken in this single-pod demo app, but a latent gap)
- **Category:** Missing affordance
- **Affected screen:** Application detail, Logs tab
- **Current behaviour:** `logLines()` (`src/screens/application-detail/logs.ts:16-31`) only prefixes a
  line with its pod name when **more than one** distinct `podName` appears in the current buffer
  (`showPod = pods.size > 1`). The screen only ever queries one pod (`useLogStream(contextName, ref, {},
  …)` with an always-empty query, `application-detail-screen.tsx:107`), and there is no pod/container
  selector anywhere in the Logs tab's UI. What looks like a pod name in the frame —

  ```
  │2026-11-27 09:00:00Z  cert-manager-pod-0 0000 level=info msg="heartbeat 0"                                            │
  ```

  (`b6-logs.svg`) — is part of the fabricated log _message text_ the mock generator writes
  (`generateLogLines`, `src/mock/generator.ts:471-476`), not a UI-rendered label; a real backend's log
  lines would not reliably contain their own pod name in the message body.
- **Expected behaviour:** The Logs tab should always show which pod/container it is displaying, and let
  the user choose another one when an application has more than one pod — not rely on the content of the
  log lines themselves.
- **Reproduction:** Open any application → `5` (Logs). No pod/container identity renders anywhere in the
  tab's own chrome (title, tab label, or a header row).
- **Screenshot:** `b6-logs.svg`
- **User impact:** For any real application with more than one pod (the common case for a Deployment),
  there is currently no way to tell, or choose, which pod's logs are showing.
- **Suggested improvement:** Add a small header line above the log content naming the resolved
  pod/container (and, when the application has multiple pods, a selector bound to an unused key in the
  `detail` scope).
- **Alternative approach:** At minimum, always show the pod name as a UI-rendered prefix (drop the
  `pods.size > 1` condition in `logLines`), so it doesn't depend on message content happening to repeat it.
- **Estimated effort:** M (a real selector needs a resource-tree-aware pod list; the "always show the resolved pod"
  alternative is S)
- **Related source files:** `src/screens/application-detail/logs.ts:16-31`,
  `src/screens/application-detail/application-detail-screen.tsx:107`
- **Acceptance criteria:** The Logs tab names the pod/container being displayed at all times, independent
  of how many distinct pod names happen to appear in the buffered lines.

<a id="ux-c2"></a>

### UX-C2 — `Enter` does nothing "open"-like on the resource tree, where it means expand

- **Severity:** P3
- **Category:** Keybinding consistency
- **Affected screen:** Application detail → Resources tab
- **Current behaviour:** c6. On the list, `Space` selects and `Enter` opens the detail screen. On the
  resource tree, `Space` and `Enter` are both bound to `toggleExpand`, so `Enter` — the key the app
  has just trained the user to read as "go deeper" — is a duplicate of `Space`, and there is no
  "open this resource" at all.
- **Expected behaviour:** either `Enter` drills into the selected resource, or the duplication is
  intentional and `Enter` at a leaf node gives feedback rather than silently doing nothing.
- **Reproduction:** `bun run demo` → `Enter` → `2` → `Enter` on a leaf resource
- **Screenshot:** `c6-resources.svg`
- **User impact:** low. One wasted guess. It does make the resource tree the only place where the
  app's most reliable verb has no effect.
- **Suggested improvement:** make `Enter` open a resource-scoped view, keeping `Space` as
  expand/collapse. If that is out of scope, have `Enter` on a leaf show a toast naming what the user
  can do with it instead.
- **Alternative approach:** leave as is and say so in the tab's hint row — the cheapest fix is to
  state it on screen.
- **Estimated effort:** M (resource view) / S (toast or hint)
- **Related source files:** `src/screens/application-detail/`, `src/keybindings/defaults.ts`
- **Acceptance criteria:** `Enter` on a resource row either opens something or produces visible
  feedback; a UI test asserts whichever is chosen.

<a id="ux-c3"></a>

### UX-C3 — Unbound keys are silent on the applications list

- **Severity:** P3
- **Category:** Discoverability / feedback
- **Affected screen:** Applications list
- **Current behaviour:** probed directly — on the applications list, `Esc` (with no filter), `h`, `←`
  and `b` all leave `screen=applications`, `overlay=null`, `toast=-`. Nothing happens and nothing is
  said. `b` is notable because it _is_ bound on the detail screen (rollback).
- **Expected behaviour:** a key that is meaningful elsewhere in the app, pressed where it is not
  bound, is a good moment to teach.
- **Reproduction:** `bun run demo` → `h`, then `b`, then `Esc`
- **Screenshot:** n/a — no visible change is the finding.
- **User impact:** small but recurring for new users, who cannot distinguish "this key does nothing
  here" from "the app is not responding".
- **Suggested improvement:** for the handful of keys bound in another scope but not the current one,
  emit the existing toast: `b: rollback is available on an application's detail screen`. Keep
  genuinely unbound keys silent so the screen does not become noisy.
- **Alternative approach:** do nothing; `?` already lists what is available on the current screen.
- **Estimated effort:** S
- **Related source files:** `src/keybindings/resolver.ts`, keyboard dispatcher in `src/hooks/`
- **Acceptance criteria:** a key bound only in the detail scope, pressed on the list, produces a
  toast naming where it applies; keys bound nowhere stay silent.

<a id="ux-d3"></a>

### UX-D3 — Header connection status truncates to an ambiguous fragment at narrow widths

- **Severity:** P3
- **Category:** Truncation / status legibility
- **Affected screen:** Header, any screen, width ≲ 65
- **Current behaviour:** At 60 columns (`d10-footer-narrow`), the header reads
  `ArgoLume  demo-prod  PRODUCTION   READ-ONLY   DEMO   ● Con…` — `Connected` is cut mid-word to
  `Con…`. `Connecting…` (`connectionSegments`, `src/components/layout/header.tsx:20-23`) would clip
  to the same `Con…` prefix. The icon (`●` vs `◌`) is the only thing still distinguishing the two
  states at this width.
- **Expected behaviour:** Either don't let the connection word truncate below a point where it's
  still unambiguous, or drop the word entirely in favor of the icon once there isn't room, rather
  than show a partial word that reads the same for two different states.
- **Reproduction:** `d10`, resize to 60×40 (any context)
- **Screenshot:** `d10-footer-narrow.svg`
- **User impact:** Minor at this width (icon still differs) but defeats the "status always has text"
  guarantee specifically for connection state once the terminal is narrow enough — the text stops
  being a reliable disambiguator exactly when the layout is already under the most pressure.
- **Suggested improvement:** In `connectionSegments`, drop to icon-only (no word) below a width
  threshold, the same way the dashboard already does for health/sync in compact mode
  (`src/components/layout/dashboard.tsx:29`), instead of letting `Line`'s generic word-boundary
  clipping cut it arbitrarily.
- **Alternative approach:** Reorder header segments so connection status is prioritized over the
  server URL/version (which are already dropped first via `compact`), giving it room to spell out.
- **Estimated effort:** S
- **Related source files:** `src/components/layout/header.tsx:16-35`, `src/components/text/line.tsx:17-33`
- **Acceptance criteria:** No two distinct connection states render the same truncated text at any
  width ≥ 40 (the documented minimum).

<a id="ux-d4"></a>

### UX-D4 — Dashboard summary line silently drops entire sections at medium widths

- **Severity:** P3
- **Category:** Truncation / information loss
- **Affected screen:** Dashboard (applications list), width 80–100
- **Current behaviour:** At 90 columns (`d1-width-90`), the dashboard line is
  `128 apps │ ✔ Healthy 104 ◐ Progressing 7 ✖ Degraded 5 ‖ Suspended 6 ◌ Missing 5 ? …` — the entire
  Sync breakdown (Synced/OutOfSync/Unknown counts) and the Sync Failed counter are gone, cut off
  mid-icon with no ellipsis at the very end to signal more content exists. At 70 columns with icons
  off (`d2-noicon-compact-dashboard`), the cut lands mid-word: `│ Heal 104  Prog 7  Degr 5  Susp 6
  Miss 5  Unkn 1  │ Sync` — "Sync" with nothing after it.
- **Expected behaviour:** At minimum, an ellipsis or a `+N more` style indicator so the user knows
  the dashboard is incomplete rather than assuming "Sync: …" is the whole picture.
- **Reproduction:** `d1`, resize to 90×40 or 70×40
- **Screenshot:** `d1-width-90.svg`, `d2-noicon-compact-dashboard.svg`
- **User impact:** At a common laptop-terminal width (90–100 columns is not unusual), the sync
  breakdown and the sync-failed counter — arguably the single most actionable number on the whole
  screen — silently disappear.
- **Suggested improvement:** Apply the same `compact` logic the dashboard already has for the health
  section (`src/components/layout/dashboard.tsx:28-30`) to the sync section and the sync-failed
  counter too, so the layout degrades in a controlled order (health → sync → sync-failed) instead of
  truncating raw text at an arbitrary character column.
- **Alternative approach:** Make the dashboard two lines when the content doesn't fit one, instead of
  clipping.
- **Estimated effort:** S
- **Related source files:** `src/components/layout/dashboard.tsx`
- **Acceptance criteria:** At any width ≥ 60, either the full dashboard content is visible or a
  visible truncation marker (ellipsis/`+N`) is shown — never a bare cut mid-section with no marker.
- **See also:** UX-A4, UX-B1 — the same underlying dashboard-line truncation, reproduced at a wider
  range of widths here and rated P1 in UX-B1's reading of the same symptom at 120×40.

<a id="ux-d5"></a>

### UX-D5 — Default sort doesn't surface unhealthy apps; nothing groups or highlights them

- **Severity:** P3
- **Category:** Information priority / visual hierarchy
- **Affected screen:** Applications list, default state
- **Current behaviour:** Default sort is `{ key: "name", descending: false }`
  (`src/stores/app-store.ts:141`), so unhealthy apps are scattered alphabetically among healthy ones.
  `d1-default-list`: `alloy` (Healthy) → `alloy-1` (Healthy) → `alloy-2` (**Suspended**) → `alloy-3`
  (Healthy) ... `cert-manager` (**Degraded**) sits between two blocks of Healthy rows. There is no
  row-level highlight for severity — only the per-cell HEALTH/SYNC text+color, which requires
  reading every row individually to notice a problem.
- **Expected behaviour:** This is explicitly one of the things this audit was asked to check ("does
  the most urgent information win the eye"); the honest answer from the real frame is: not by
  default, only through an explicit action (`f` quick filter or `>`/`<`/`!` sort).
- **Reproduction:** `d1-default-list` vs. `d1-not-healthy` (after `f f f f`)
- **Screenshot:** `d1-default-list.svg`, `d1-not-healthy.svg`
- **User impact:** A user landing on the list for the first time (the most common entry point) has
  to either already know to press `f`, or visually scan every HEALTH/SYNC cell top to bottom to spot
  a problem among (in the demo) 128–420 rows.
- **Suggested improvement:** Default sort by severity (worst health/sync first) rather than name — the
  docs already note that sorting by health/sync key puts the worst first when the user does it
  manually (design brief §7); making that the landing state, or auto-applying the "Not Healthy" quick
  filter's ordering as a secondary sort key without changing the primary alphabetical sort, would
  surface the same apps without hiding the rest.
- **Alternative approach:** Leave sort alone, but add a transient banner/toast on load when
  `summary.syncFailed > 0` ("3 apps need attention — press f"), which is cheaper and less disruptive
  than changing the default sort for everyone.
- **Estimated effort:** S (banner) to M (default-sort change, needs a test update since several `tests/ui`
  specs assert alphabetical order as the baseline)
- **Related source files:** `src/stores/app-store.ts:141`, `src/domain/filter.ts`
- **Acceptance criteria:** On first load with ≥1 unhealthy/out-of-sync/failed app, the user can tell
  without any keypress that something needs attention (not just "degraded" text buried in row 40).

<a id="ux-d6"></a>

### UX-D6 — No zebra striping; dense tables rely entirely on column alignment to track rows

- **Severity:** P3
- **Category:** Table readability
- **Affected screen:** Applications list, entity lists
- **Current behaviour:** Every non-cursor row renders on the plain `background` token
  (`isCursor ? "selected" : undefined` in `application-table.tsx:74` and `generic-table.tsx:74`); no
  alternating tint. Confirmed visually across all `d9-*` screenshots and every `d1`/`d3` frame — rows
  are indistinguishable except by their text content.
- **Expected behaviour:** Not a hard requirement — many TUIs skip zebra striping — but worth calling
  out given the table can hold hundreds of rows (420 in `demo-prod`) with 7+ columns, where it's easy
  to lose the current line when the eye jumps from the NAME column to the AGE column at the far right.
- **Reproduction:** `d1-default-list`, any wide table
- **Screenshot:** `d1-default-list.svg`
- **User impact:** Low — the cursor marker is always present — but reading across a row at a glance
  (without moving the cursor) has nothing to anchor on.
- **Suggested improvement:** A very subtle alternating background (e.g. `background` vs. a 2–3%
  lighter/darker tint derived from `surface`) every other row, kept out of the semantic token list so
  it never fights with status colors.
- **Alternative approach:** Leave as-is; this is the lowest-priority item in this report.
- **Estimated effort:** S
- **Related source files:** `src/screens/applications/application-table.tsx`, `src/components/table/generic-table.tsx`
- **Acceptance criteria:** N/A (suggestion, not a defect) — if implemented, verify it doesn't reduce
  contrast for any status color sitting on the "odd" row tint in any theme.

<a id="ux-d7"></a>

### UX-D7 — NAME column truncates at a fixed 48-column cap even with abundant unused width

- **Severity:** P3
- **Category:** Truncation
- **Affected screen:** Applications list, wide terminals
- **Current behaviour:** At 220 columns, with a 6-row filtered result and ~15 blank rows of unused
  vertical space below it, the NAME column still clips `very-long-application-name-for-layout-
  testing-purposes` to `very-long-application-name-for-l…` (`d3-long-name-wide`,
  `d8-table-truncation-wide`) — `maxWidth: 48` in `src/screens/applications/columns.ts:34` is a hard
  ceiling regardless of how much horizontal room the flex algorithm has left over.
- **Expected behaviour:** Either no cap at very wide terminals, or a visibly larger cap that scales
  with available width, since the whole point of a wide terminal is to show more.
- **Reproduction:** `d3`, resize to 220×40 after filtering to `/long`
- **Screenshot:** `d3-long-name-wide.svg`
- **User impact:** Low — the full name is one keypress away in Overview — but it undercuts the
  value of a wide terminal for exactly the column (app identity) a user scans first.
- **Suggested improvement:** Raise or remove `maxWidth` on the NAME column specifically when a side
  preview isn't competing for the space, or scale it (e.g. `min(width * 0.4, 96)`).
- **Alternative approach:** Leave it — 48 columns already fits all but the synthetic layout-testing
  name used in this repo's own demo data; real-world Argo CD app names are rarely this long.
- **Estimated effort:** S
- **Related source files:** `src/screens/applications/columns.ts:30-38`, `src/components/table/columns.ts:36-48`
- **Acceptance criteria:** N/A (low-priority cosmetic suggestion).

<a id="ux-d8"></a>

### UX-D8 — History tab never shows the full revision hash

- **Severity:** P3
- **Category:** Truncation / recoverability
- **Affected screen:** Application detail → History tab
- **Current behaviour:** History always renders `shortRevision()` (7 chars) —
  `src/screens/application-detail/history.ts:15-16,69` — e.g. `d8-history-shortrev`:
  `• b4ccc69  Current`. The 40-character hash is only visible on the Overview tab
  (`c61f4d2a06f66e3e32eec6e2fa43f797f7ad6c3c` in `d8-overview-full`), and only for the _currently
  deployed_ revision, not past history entries.
- **Expected behaviour:** Either show the full hash on History too, or make it clear the short form
  is clickable/copyable, or note that only Overview has the full value.
- **Reproduction:** `d8`, open the app, press `7` (History)
- **Screenshot:** `d8-history-shortrev.svg`
- **User impact:** Low — for a rollback, the 7-char short SHA is normally enough to identify a Git
  commit — but there's no way to get the full hash for a _past_ (non-current) history entry anywhere
  in the UI.
- **Suggested improvement:** None required; note it so a future "copy full revision" action knows
  History currently has no full-hash source for old entries.
- **Alternative approach:** N/A
- **Estimated effort:** S (if addressed at all)
- **Related source files:** `src/screens/application-detail/history.ts:15-16`
- **Acceptance criteria:** N/A (informational finding).

<a id="ux-d9"></a>

### UX-D9 — Loading state is static text with no progress indication

- **Severity:** P3
- **Category:** Loading feedback
- **Affected screen:** Applications list, first load / slow connection
- **Current behaviour:** With `registry.mockLatencyMs: 300`, the frame before data arrives
  (`d7-loading`) is simply `Loading applications…` in both the dashboard line and the body — static
  text, no spinner, no elapsed time, no animation anywhere in `src/` (`grep -r Spinner src` finds
  nothing).
- **Expected behaviour:** Not required to be elaborate, but on a slow or stalled real Argo CD
  connection, a user has no way to tell "still loading" apart from "frozen."
- **Reproduction:** `d7-loading` (300ms mock latency)
- **Screenshot:** `d7-loading.svg`
- **User impact:** Low in the demo (300ms) but could matter against a real, slow Argo CD server
  where "loading" could last many seconds with no visible sign of life.
- **Suggested improvement:** A minimal animated indicator (e.g. cycling `⠋⠙⠹...` or even just an
  elapsed-time counter) reusing the existing `icons.operation.Running` (`↻`) rotation already used
  for the footer's `syncing: N` badge.
- **Alternative approach:** Leave as-is — this is cosmetic polish, not a usability blocker, since the
  loading state is normally brief.
- **Estimated effort:** S
- **Related source files:** `src/screens/applications/applications-screen.tsx:186-187`, `src/components/layout/dashboard.tsx:18`
- **Acceptance criteria:** N/A (polish suggestion).

<a id="ux-d10"></a>

### UX-D10 — Dashboard and body disagree during a persistent context-wide failure

- **Severity:** P3
- **Category:** State consistency
- **Affected screen:** Applications list, `demo-auth-error` (or any context where every request fails)
- **Current behaviour:** `d7-auth-error`: the dashboard line still reads `Loading applications…`
  (`src/components/layout/dashboard.tsx:18`, shown whenever `summary` is `undefined`) while the body
  below it already shows a terminal `✖ Authentication error ... Retrying in 1m`. The two lines on
  screen disagree about what's happening.
- **Expected behaviour:** Once the body has given up and shown an error, the one-line summary
  shouldn't keep claiming the data is still loading.
- **Reproduction:** `d7-auth-error` (context `demo-auth-error`)
- **Screenshot:** `d7-auth-error.svg`
- **User impact:** Low — the error block is unambiguous and sits right below — but it's a small,
  avoidable inconsistency on the error path specifically, which is already a stressful moment for a
  user (something is actually broken).
- **Suggested improvement:** Pass the same `connection?.error` the body already checks
  (`applications-screen.tsx:184`) into `Dashboard`, and show a short `Error` label instead of
  `Loading applications…` when there's no summary _and_ there's an error.
- **Alternative approach:** Hide the dashboard row entirely while in an unrecovered error state.
- **Estimated effort:** S
- **Related source files:** `src/components/layout/dashboard.tsx:18`, `src/screens/applications/applications-screen.tsx:183-187`
- **Acceptance criteria:** When the body shows an error block, the dashboard line never
  simultaneously says "Loading."

<a id="ux-e4"></a>

### UX-E4 — Read-only refusals name the reason but never the remedy, even though the remedy text already exists in code

- **Severity:** P3
- **Category:** Wording / discoverability
- **Affected screen:** Every mutating action in a read-only context (list and detail screens)
- **Current behaviour:** Confirmed across all six keys tested in e9 (`s`, `S`, `r`, `R`, `a`, `b` in
  `demo-prod`): every refusal is exactly `"<Action>" is blocked: context "demo-prod" is read-only` (e.g.
  `"Sync" is blocked: context "demo-prod" is read-only`, `"Rollback" is blocked: context "demo-prod" is
  read-only`). `src/commands/guard.ts:9-19` (`assertWritable`) constructs a richer error with a `hint`:
  `"Remove readOnly from this context in config.yaml and start without --readonly to allow changes."` —
  but every command (`src/commands/sync.tsx:73-76`, `rollback.tsx:40-43`, `auto-sync.tsx:28-31`) checks
  `canMutate(context)` and returns its own short message _before_ `assertWritable()` (and its hint) is ever
  reached. The three-layer defence (UI → guard → HTTP client) is real and all three layers do independently
  refuse, but only the lowest layer's message carries the "what to do instead" text, and that layer never
  actually runs when the UI check already stopped the action.
- **Expected behaviour:** The audit brief asks whether refusals say "why and what the user could do
  instead, or whether anything happens silently." These refusals do say why (clearly and consistently);
  none happen silently (verified: `overlay` stays `none` and `trackedOperations` stays `{}` after every one
  of the six); none say what to do about it.
- **Reproduction:** Start in `demo-prod`; press `s`, `S`, `r`, `R`, `a` on the list, then `Enter` into detail
  and press `b`.
- **Screenshot:** `e9-s.svg`, `e9-S.svg`, `e9-r.svg`, `e9-R.svg`, `e9-a.svg`, `e9-b.svg`
- **User impact:** Low — a reasonably experienced operator knows a read-only context means "edit
  config.yaml or drop `--readonly`," so this isn't likely to block anyone for long. It is a minor
  discoverability gap for a first-time operator who doesn't know that yet.
- **Suggested improvement:** Reuse the existing hint text from `guard.ts` in the UI-layer toast, e.g.
  `"Sync" is blocked: context "demo-prod" is read-only. Remove readOnly from config.yaml to allow
  changes.` — this doesn't weaken the read-only check (still blocked), it only improves the message, and
  the hint text already exists and is already unit-tested for redaction safety.
- **Alternative approach:** Leave the short toast as-is, but have the Help overlay (`?`) or the read-only
  badge itself (`c`, context switcher) link to/mention the config key that controls it.
- **Estimated effort:** S
- **Related source files:** `src/commands/guard.ts:9-19`, `src/commands/sync.tsx:66-76`,
  `src/commands/rollback.tsx:38-59`, `src/commands/auto-sync.tsx:26-35`
- **Acceptance criteria:** A read-only refusal toast includes both the reason and a one-line remedy, for
  all six mutating actions, without changing the fact that the action remains blocked.
- **See also:** `comparative.md` §6 notes "Read-only reminder inside dialogs" was withdrawn as a borrow
  proposal because read-only contexts never open a dialog at all; this entry is about the non-dialog
  toast path that remains.

<a id="ux-e5"></a>

### UX-E5 — `S` (sync with options) is refused with the message "Sync" is blocked, not "Sync Options"

- **Severity:** P3
- **Category:** Wording
- **Affected screen:** Read-only refusal for `syncOptions`
- **Current behaviour:** Confirmed in e9: pressing `S` in `demo-prod` produces the identical toast text as
  `s`: `"Sync" is blocked: context "demo-prod" is read-only`. `src/screens/applications/applications-screen.tsx`
  wires both `sync` and `syncOptions` actions to the same `syncDisabledReason`, and
  `src/commands/sync.tsx:67` hardcodes the action label `"Sync"` regardless of which key triggered it.
- **Expected behaviour:** Not a functional problem — both are correctly blocked — but a user who
  specifically wanted options (prune/force/dry-run) and pressed `S` sees a message that doesn't mention
  options at all, which is a very minor "did my keypress register as what I meant" ambiguity.
- **Reproduction:** In `demo-prod`, press `S`.
- **Screenshot:** `e9-S.svg`
- **User impact:** Negligible — purely cosmetic, does not affect the outcome (still correctly blocked).
- **Suggested improvement:** Pass the actual action label (`"Sync Options"` vs `"Sync"`) into
  `requestSync`'s blocked-message path, matching the per-mode titles already defined in `sync-dialog.tsx`'s
  `MODE_TITLE`.
- **Alternative approach:** Leave as-is; the distinction has no practical consequence.
- **Estimated effort:** S
- **Related source files:** `src/commands/sync.tsx:66-85`
- **Acceptance criteria:** Pressing `S` in a read-only context shows a message naming "Sync Options" (or
  equivalent), while `s` continues to say "Sync."

<a id="ux-f1"></a>

### UX-F1 — Dialogs float with no dimmed backdrop; unrelated table text abuts the dialog border with zero separation

- **Severity:** P3 (cosmetic; nothing is hidden or wrong, but it is visually confusing and was the most
  likely source of the pre-audit "repaint artifact" report — see the disproof at UX-F4)
- **Category:** Layout / dialog
- **Affected screen:** Any dialog over the Applications list (Sync confirm, Sync options, Bulk sync,
  Command palette), at any terminal size where the dialog (max 72 cols) is narrower than the list panel.
- **Current behaviour** (`f3.md` step 2, 80x24): the Confirm Sync dialog is centered with only a few
  columns of margin on each side, and those margins show the **unobscured tail of the underlying table
  row** immediately next to the dialog border, with no gap or dimming:

  ```
  │   │Destination: dev-west-2/alloy                                         │ts │
  │   │Current sync: ● Synced                                                │ts │
  ```

  ("ts" is the last two characters of "argo-rollouts" in the NAMESPACE column of the row the dialog is
  floating over — correctly rendered content, not corruption, but startling out of context.) At wider
  sizes this becomes worse, not better, because the dialog stays capped at 72 columns while the margin
  grows: at 160x50 (`f7.md` step 5) a table row's HEALTH cell runs directly into the dialog's left
  border mid-word:

  ```
  │    catalog-service-2             ✔ Healthy╭─ Confirm Sync ───────────────────────────────────────────────────────╮     Helm                                  │
  │    catalog-service-3             ✔ Healthy│Operation: Sync                                                       │     https://charts.example.com/alloy      │
  ```
- **Expected behaviour:** a modal should read as clearly separated from the screen behind it — either a
  dimmed/greyed backdrop, or the dialog box fully overwriting the rows it overlaps rather than leaving
  slivers of unrelated text touching its border.
- **Reproduction:** `bun run demo`, resize to 80x24 or 160x50, press `s` on any row in the Applications
  list.
- **Screenshot:** none saved (write scope excludes `docs/`); reproduced in
  `phase3/f3.md` step 2 and `phase3/f7.md` step 5 (exact frames quoted above).
- **User impact:** none functionally — the dialog's own content is always fully legible and correctly
  bounded. The impact is purely a "is something broken?" moment, which is exactly what this audit was
  asked to chase down from an earlier report of "stale/overlapping panel borders" after a resize (see
  UX-F4).
- **Suggested improvement:** render a full-width dim/blank backdrop behind the dialog (even a single
  background-color fill across the whole screen at a lower z-index than the dialog) so no foreground text
  survives behind it.
- **Alternative approach:** keep the floating style but add a 1-column empty gutter with the dialog's own
  background color around its border, so adjacent text is never flush against the frame.
- **Estimated effort:** S (a backdrop box) to M (gutter requires touching `Dialog`'s layout math in
  `src/components/dialog/dialog.tsx`).
- **Related source files:** `src/components/dialog/dialog.tsx:22-43` (no backdrop), `src/app.tsx` (where
  overlays are composited over the main screen).
- **Acceptance criteria:** opening any dialog at any terminal size shows no table/list text directly
  touching the dialog's border; either a dimmed backdrop or an empty gutter separates them.

<a id="ux-f5"></a>

### UX-F5 — The "too small" warning becomes unreadable exactly at the sizes where it's most needed

- **Severity:** P3
- **Category:** Minimum viable size / error messaging
- **Affected screen:** the `tooSmall` fallback in `src/app.tsx:125-132`
- **Current behaviour:** the warning text itself is passed through the same `Line`/`clipSegments` path as
  everything else, so it gets truncated at the screen width with no wrapping (`f9.md` steps 4–6):
  - 39x9: `Terminal too small (39x9); need at lea…`
  - 30x8: `Terminal too small (30x8); ne…`
  - 20x5: `Terminal too small …`
- **Expected behaviour:** the one message the app has to deliver when it can't render anything else
  should remain legible, e.g. by wrapping onto multiple lines instead of single-line truncation, since
  there is nothing else competing for the space.
- **Reproduction:** `bun run demo`, resize below 40 columns (e.g. 30x8 or 20x5).
- **Screenshot:** none saved; reproduced in `phase3/f9.md` steps 5–6.
- **User impact:** very low — real terminals are essentially never this small, and the message is still
  present (just truncated), so a user can usually infer "resize me" from the visible fragment.
  Flagging for completeness since the audit specifically asked to check this message's own degradation.
  Not applicable at the documented minimum (40x10) — see UX-C4/Part 2 of the source audit, that boundary
  already works correctly.
- **Suggested improvement:** wrap the warning across 2–3 lines when `width < ~45`, instead of using `Line`
  truncation.
- **Alternative approach:** shorten the message at narrow widths (e.g. drop the parenthetical size).
- **Estimated effort:** S
- **Related source files:** `src/app.tsx:125-132`
- **Acceptance criteria:** at any width ≥ 20 and height ≥ 5, the full "need at least 40x10" requirement
  text is visible (wrapped if necessary), not silently truncated.

<a id="ux-p1"></a>

### UX-P1 — Keyboard Shortcut Customization UI (borrowed from k9s, lazygit hotkeys)

- **Severity:** P3 — Lower priority. YAML editing works for expert users. Would benefit casual users and those with RSI concerns. Can defer. (as scored in `comparative.md` §2)
- **Category:** Not recorded.
- **Affected screen:** Not recorded.
- **Current behaviour:** k9s and lazygit both allow YAML-based keybinding customization (`hotkeys.yaml`, `keybindings.yaml`). ArgoLume supports this in `~/.config/argolume/keybindings.yaml` but _only_ via manual YAML edit.
- **Expected behaviour:** Offer a TUI-based keybinding editor to discover and rebind keys without editing files.
- **Reproduction:** Not recorded.
- **Screenshot:** Not recorded.
- **User impact:** SREs have different muscle memory (Emacs vs. Vim, ortholinear keyboards, RSI concerns). A keybinding picker would let them discover alternatives and remap without memorizing YAML syntax. Currently, users must edit YAML, restart, and retry — high friction.
- **Suggested improvement:** Moderate effort: add a new overlay dialog (like theme picker or context switcher) listing all actions with current key(s) and an edit mode to rebind. Persist to `~/.config/argolume/keybindings.yaml` after confirmation. Restart required to apply (expected, documented).

  Risk: Moderate — needs conflict detection (same key in same scope = error; ambiguous sequences = error). Could break a user's config if they manually edit YAML and then use the picker; document the conflict. UI complexity: showing all 40+ bindings and allowing edit might require a scrollable list and input prompts.

  Conflict check vs. `docs/KEYBINDINGS.md`: no conflicts created. This tool _reads_ the conflict-free defaults and helps users build a conflict-free custom set. Existing conflict detection (in `src/keybindings/resolver.ts`) remains.
- **Alternative approach:** Not recorded.
- **Estimated effort:** Moderate
- **Related source files:** `~/.config/argolume/keybindings.yaml`, `src/keybindings/resolver.ts`
- **Acceptance criteria:** Not recorded.

---

## None

<a id="ux-c4"></a>

### UX-C4 — Reaching the last detail tab costs six presses via `Tab` alone (baseline, not a defect)

- **Severity:** None — baseline
- **Category:** Keyboard ergonomics
- **Affected screen:** Application detail
- **Current behaviour:** c3. `Tab` ×6 reaches History from Overview; `7` reaches it in one press and
  `Shift+Tab` in one going backwards. All three work, and the tab bar numbers them, so the one-press
  route is discoverable. Recorded as a baseline measurement.
- **Expected behaviour:** Not recorded.
- **Reproduction:** Not recorded.
- **Screenshot:** Not recorded.
- **User impact:** Not recorded.
- **Suggested improvement:** none required; optionally confirm `Shift+Tab` appears in the detail
  footer hint, since wrapping backwards is the cheapest route to the last tabs.
- **Alternative approach:** Not recorded.
- **Estimated effort:** S
- **Related source files:** `src/screens/application-detail/`
- **Acceptance criteria:** Not recorded.

<a id="ux-f4"></a>

### UX-F4 — Reported SIGWINCH repaint artifact: not reproduced on the real binary; disproven

- **Severity:** None — disproved
- **Category:** Terminal compatibility / resize
- **Affected screen:** N/A
- **Current behaviour:** the original report described "stale/overlapping panel borders" after resizing
  a live 120x40 session down to 80x24. I reproduced the exact transition against the real binary
  (`bun run src/index.tsx --demo`) via `tui-mcp`, at 120x40 → 80x24 (shrink), 80x24 → 160x50 (grow), and
  160x50 → 60x20 (further shrink), capturing a **PNG screenshot** (what a user actually sees) at every
  step. All four screenshots show a clean, correctly laid-out frame: borders intact, correct columns for
  the new width, correct preview-panel mode, live data updating normally (health counts changed between
  captures, confirming the app kept rendering, not frozen).
  The _text_ `snapshot()` capture from the same `tui-mcp` session, immediately after the 120x40→80x24
  resize, **did** show what looks like the reported symptom — old 120-wide row content (e.g.
  `luster     argo-rollouts  845b580  ⟳ on│`) appended after each 80-wide row, persisting across repeated
  snapshots even as the underlying data kept updating. This did not appear in the PNG screenshot taken at
  the same moment.
- **Expected behaviour:** n/a — explaining what the original observer most likely saw.
- **Reproduction:** `tui-mcp` launch at 120x40, `resize` to 80x24, compare `snapshot()` (plain-text buffer
  read) against `screenshot()` (PNG) of the same session at the same instant.
- **Screenshot:** none saved; four PNG screenshots were shown inline during this session (not
  persisted to the repo) — 120x40 baseline, 80x24 after shrink, 160x50 after grow, 60x20 after a second
  shrink — all clean.
- **User impact:** none — this is not a real bug in ArgoLume. It is very likely an artifact of whatever
  **raw-buffer/text-dump capture method** the original observer used (plausibly something very similar to
  this harness's own `snapshot()` tool, or a terminal multiplexer/recorder that doesn't re-clip its
  internal row buffer to the new column count on `SIGWINCH`), not of the actual terminal display.
- **Suggested improvement:** none needed for ArgoLume. If the original observation came from an internal
  tool or test harness, that tool's buffer-capture logic should re-clip rows to the current terminal width
  after a resize.
- **Alternative approach:** n/a.
- **Estimated effort:** n/a.
- **Related source files:** n/a (not an ArgoLume issue).
- **Acceptance criteria:** n/a — recorded for the record so the original report isn't re-investigated as
  a live bug.

---

## Verified as already implemented

From `comparative.md` §6: five of the six proposals that comparative analysis originally produced were
withdrawn after being checked against captured frames, because ArgoLume already does them or they are
unreachable by design. Recorded here so a reader can see what was checked and rejected, rather than
re-proposing them.

| Proposal                            | Borrowed from    | Why it was withdrawn                                                                                                                                                                                                             |
| ----------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inline keybinding hints in dialogs  | lazygit          | **Already implemented.** Every dialog and overlay renders its keys into its own bottom border: `╰─ Enter:Confirm  Esc:Cancel ─╯`, `╰─ j/k:Scroll 1/65  Esc:Close ─╯`.                                                            |
| Breadcrumb / "where am I" indicator | k9s              | **Already implemented.** The header renders `ArgoLume  demo-dev  DEMO   https://argocd.dev.demo.local  ● Connected  Argo CD v3.6.3+demo` on every screen; the detail panel title is `argocd/alloy` with the tab bar beneath it.  |
| Selection count feedback            | refinement       | **Already implemented.** The panel title reads `╭─ Applications 128 (3 selected) ─…` and each selected row carries a `✓` gutter mark, so count and membership both survive a monochrome terminal.                                |
| Filter match count                  | fzf              | **Already implemented.** The filter row shows matched/total live (`128/128`, `1/128`) and names the active quick filter in brackets (`[OutOfSync]`).                                                                             |
| Read-only reminder inside dialogs   | defensive polish | **Unreachable by design.** Read-only contexts never open an operation dialog at all; a message explains why instead (`docs/KEYBINDINGS.md:130`, `docs/ARCHITECTURE.md:149`), so there is no dialog in which to place a reminder. |

The pattern across all five, in the comparative audit's own words: "the conventions these tools
established are already present in ArgoLume, usually in a more domain-specific form."
