# Keybindings

Defaults are defined in [`src/keybindings/defaults.ts`](../src/keybindings/defaults.ts). Press `?` in
the app to see the active bindings.

## Global

Active on the list and detail screens.

| Keys     | Action     | Description                                                               |
| -------- | ---------- | ------------------------------------------------------------------------- |
| `ctrl+c` | `quit`     | Exit ArgoLume                                                             |
| `?`      | `help`     | Show help                                                                 |
| `c`      | `contexts` | Switch context                                                            |
| `t`      | `themes`   | Change theme                                                              |
| `ctrl+r` | `reload`   | Reload data from Argo CD                                                  |
| `ctrl+k` | `palette`  | Open command palette                                                      |
| `v`      | `views`    | Switch view (Applications/ApplicationSets/Projects/Clusters/Repositories) |

## List

| Keys                  | Action           | Description                          |
| --------------------- | ---------------- | ------------------------------------ |
| `j`, `down`           | `moveDown`       | Move down                            |
| `k`, `up`             | `moveUp`         | Move up                              |
| `g g`, `home`         | `top`            | Go to top                            |
| `G`, `end`            | `bottom`         | Go to bottom                         |
| `ctrl+d`, `pagedown`  | `pageDown`       | Page down                            |
| `ctrl+u`, `pageup`    | `pageUp`         | Page up                              |
| `enter`, `l`, `right` | `open`           | Open details                         |
| `/`                   | `filter`         | Filter applications                  |
| `esc`                 | `clearFilter`    | Clear filter (text and quick filter) |
| `f`                   | `cyclePreset`    | Cycle quick filter                   |
| `>`                   | `sortNext`       | Sort by next column                  |
| `<`                   | `sortPrev`       | Sort by previous column              |
| `!`                   | `sortReverse`    | Reverse sort order                   |
| `p`                   | `togglePreview`  | Toggle preview panel                 |
| `o`                   | `openBrowser`    | Open in Argo CD Web UI               |
| `s`                   | `sync`           | Sync application                     |
| `S`                   | `syncOptions`    | Sync with options                    |
| `r`                   | `refresh`        | Refresh application                  |
| `R`                   | `hardRefresh`    | Hard refresh (force reconciliation)  |
| `q`                   | `quit`           | Quit                                 |
| `space`, `x`          | `toggleSelect`   | Toggle selection of this application |
| `ctrl+a`              | `selectAll`      | Select all visible applications      |
| `X`                   | `clearSelection` | Clear selection                      |
| `a`                   | `toggleAutoSync` | Enable or disable auto-sync          |

Sync, refresh and hard refresh always ask for confirmation first, and are unavailable in read-only
contexts. See [Operations](#operations). `s`/`S` act on the current multi-selection when one exists,
otherwise on the cursor row.

## Detail

| Keys                    | Action           | Description                                               |
| ----------------------- | ---------------- | --------------------------------------------------------- |
| `j`, `down`             | `scrollDown`     | Scroll down                                               |
| `k`, `up`               | `scrollUp`       | Scroll up                                                 |
| `g g`, `home`           | `top`            | Go to top                                                 |
| `G`, `end`              | `bottom`         | Go to bottom                                              |
| `ctrl+d`, `pagedown`    | `pageDown`       | Page down                                                 |
| `ctrl+u`, `pageup`      | `pageUp`         | Page up                                                   |
| `o`                     | `openBrowser`    | Open in Argo CD Web UI                                    |
| `esc`, `q`, `h`, `left` | `back`           | Back to list                                              |
| `s`                     | `sync`           | Sync application (or the Resources tab selection, if any) |
| `S`                     | `syncOptions`    | Sync with options                                         |
| `r`                     | `refresh`        | Refresh application                                       |
| `R`                     | `hardRefresh`    | Hard refresh                                              |
| `b`                     | `rollback`       | Roll back to a previous revision                          |
| `a`                     | `toggleAutoSync` | Enable or disable auto-sync                               |

### Detail tabs

| Keys        | Action                       | Description                                       |
| ----------- | ---------------------------- | ------------------------------------------------- |
| `tab`       | `nextTab`                    | Next tab                                          |
| `shift+tab` | `prevTab`                    | Previous tab                                      |
| `1` … `7`   | `tabOverview` … `tabHistory` | Jump to a tab                                     |
| `enter`     | `toggleExpand`               | Expand or collapse a resource                     |
| `space`     | `toggleExpand`               | Expand or collapse a resource                     |
| `F`         | `toggleFollow`               | Toggle log follow mode                            |
| `m`         | `toggleMask`                 | Toggle masking of Secret data                     |
| `x`         | `toggleSelect`               | Toggle selection of this resource (Resources tab) |
| `X`         | `clearSelection`             | Clear the resource selection                      |

Tabs are Overview (`1`), Resources (`2`), Diff (`3`), Manifest (`4`), Logs (`5`), Events (`6`) and
History (`7`). Each tab loads its data only when it is opened.

## ApplicationSets / Projects / Clusters / Repositories

Four read-only screens, reached with `v` (see [Views](#views)), each answering a question the
application list cannot: which generators and owned applications an ApplicationSet has, why a sync is or
is not permitted for a project (destinations, source repos, role policies), whether a cluster is reachable
and which namespaces it is scoped to, and whether a repository has credentials configured (never the
credential itself).

| Keys                    | Action     | Description                   |
| ----------------------- | ---------- | ----------------------------- |
| `j`, `down`             | `moveDown` | Move down                     |
| `k`, `up`               | `moveUp`   | Move up                       |
| `g g`, `home`           | `top`      | Go to top                     |
| `G`, `end`              | `bottom`   | Go to bottom                  |
| `ctrl+d`, `pagedown`    | `pageDown` | Page down                     |
| `ctrl+u`, `pageup`      | `pageUp`   | Page up                       |
| `esc`, `q`, `h`, `left` | `back`     | Back to the applications list |

A terminal wide enough to show a preview panel shows the full detail of the selected row (owned
applications and conditions; destinations, source repos and role policies; or namespaces and the
connection message) next to the list, same as the application list's preview.

A permission error (403) from any of these four endpoints is shown as a clear "Permission denied"
message, the same generic error rendering used everywhere else — not a broken screen or an empty list
that looks like there is nothing there.

## Views

`v` works from any screen and opens a dialog listing all five views (Applications, ApplicationSets,
Projects, Clusters, Repositories). `Enter` jumps to the selected one; `Esc` closes without changing the
screen. It uses the same [Dialog](#dialog) keys.

## Operations

Sync, hard refresh and any other change is confirmed in a dialog that names the context, the
application and what will happen.

- `s` syncs with safe defaults: no prune, no force, no dry-run.
- `S` opens the options dialog first, where prune, dry-run, force and the apply strategy can be
  toggled. Prune and force need a second, explicit acknowledgement.
- In a context marked `production`, the application name must be typed to confirm.
- Read-only contexts never open an operation dialog; a message explains why.
- `r` only re-reads the application; `R` makes Argo CD reconcile it, so it is confirmed like a change.
  Neither is ever triggered by polling.
- Secret data is masked in the Diff and Manifest tabs unless `m` is pressed.

### Bulk operations

With a multi-selection (`space`/`x`, `ctrl+a`, cleared with `X`), `s` and `S` act on every selected
application instead of the cursor row.

- The dialog lists every affected application and the options, and always requires a confirmation step —
  a bulk change is dangerous in itself, so there is no one-keypress path.
- In a `production` context, the **context** name must be typed to confirm, since there is no single
  application name.
- At most `operations.maxConcurrency` applications are synced at a time (see
  [Configuration](CONFIGURATION.md)). One failure does not stop the rest, and the outcome is reported as
  a single summary of what succeeded and what failed.

### Selective sync

On the Resources tab, `x` selects the resource under the cursor for the next sync; `X` clears the
selection. Only resources Argo CD actually tracks sync for (`status.resources[]`) can be selected
individually — selecting a Pod or other live child selects its managed parent (e.g. a Deployment)
instead, with a message explaining the substitution. With a non-empty selection, `s` opens a
confirmation that lists exactly which resources are included and syncs only those, instead of the whole
application.

### Rollback

`b` rolls an application back to a previous sync revision (`POST …/rollback`), confirmed with the
target and currently-deployed revision shown side by side and the application name typed — in every
context, not only production, since this is the most destructive action available. Argo CD does not
reject a rollback when auto-sync is enabled; the controller just re-syncs forward again right after, so
`b` refuses and explains instead of opening the dialog in that case.

### Auto-sync

`a` enables or disables automated sync (`PUT …/spec`), with `prune` and `selfHeal` as its own toggles
when enabling. The confirmation states what changes going forward: with Self Heal on, Argo CD reverts
manual changes to match Git; with Prune on, resources removed from Git are deleted automatically.

## Command palette

`Ctrl+K` lists everything you can do on the current screen, with the key for each, and filters as you
type. Enter runs the selected action; Esc closes. While it is open, `↑`/`↓` (or `Ctrl+P`/`Ctrl+N`) move
the selection and every other key goes into the search box.

Actions that exist but are currently unavailable — a sync in a read-only context, for example — are
listed with the reason instead of being hidden, and do nothing when run.

## Dialog

Help, context switcher, theme picker, view switcher and confirmation dialogs.

| Keys                  | Action     | Description |
| --------------------- | ---------- | ----------- |
| `j`, `down`, `ctrl+n` | `moveDown` | Move down   |
| `k`, `up`, `ctrl+p`   | `moveUp`   | Move up     |
| `enter`               | `confirm`  | Select      |
| `esc`, `q`            | `cancel`   | Close       |

## Palette

While the command palette is open. Only non-text keys are bound, so letters, digits, space and
backspace reach its search box.

| Keys             | Action     | Description         |
| ---------------- | ---------- | ------------------- |
| `down`, `ctrl+n` | `moveDown` | Move down           |
| `up`, `ctrl+p`   | `moveUp`   | Move up             |
| `enter`          | `run`      | Run selected action |
| `esc`            | `cancel`   | Close               |

## Input

While typing a filter, typing a confirmation name into a dialog, or entering a session-login password.
The most recently mounted text entry owns these two keys, so a password prompt opened over the
applications screen takes them away from the filter until it closes.

| Keys    | Action   | Description                                                |
| ------- | -------- | ---------------------------------------------------------- |
| `enter` | `submit` | Apply (sign in, for the password prompt)                   |
| `esc`   | `cancel` | Cancel (clears the filter, or cancels the password prompt) |

## Scope rules

- Text input focused: only `input` bindings apply; other keys go to the input.
- Command palette open: only `palette` bindings apply; every other key goes into its search box.
- Any other dialog open: only `dialog` bindings apply.
- Otherwise: the screen scope (`list`, `detail` or `entities` for the ApplicationSets/Projects/Clusters/
  Repositories screens), then `global`. The screen scope wins when both bind the same key.
- `Ctrl+C` always exits and cannot be rebound.

## Key syntax

- Characters are written as typed: `j`, `?`, `>`. Uppercase `G` means Shift+g.
- Modifiers are joined with `+`: `ctrl+p`, `alt+x`, `shift+tab`. `meta` and `option` mean `alt`.
- Named keys: `enter`, `esc`, `space`, `tab`, `up`, `down`, `left`, `right`, `pageup`, `pagedown`,
  `home`, `end`, `backspace`, `delete`. Aliases include `return`, `escape`, `pgup`, `pgdn`, `del`.
- Modifiers and named keys are case-insensitive, as is the letter in `ctrl+<letter>`.
- Sequences are separated by spaces (`g g`). Each key must follow the previous one within 1 second.

## Customization

Create `~/.config/argolume/keybindings.yaml`:

```yaml
global:
  reload: [ctrl+r, R]
list:
  top: "g g"
  togglePreview: v
```

- Format: `scope: { action: key }` or `scope: { action: [keys] }`.
- An override replaces the whole key list of that action. `[]` unbinds it.
- Unknown scopes, unknown actions and invalid keys stop startup with an error.
- Conflicts within a scope are detected at startup and reported the same way: two actions bound to the
  same key, or an ambiguous sequence prefix (e.g. binding `g` alone while `g g` is also bound — the
  resolver could not tell which one you meant). The error names the offending scope, action and key.
  Defaults are guaranteed conflict-free.
- The help overlay (`?`) marks bindings that came from `keybindings.yaml` with `(custom)`.
- Quote YAML special characters, e.g. `"?"`, `"!"`, `">"`.

## Filter syntax

Press `/`. The list updates as you type. Space-separated terms must all match; matching is
case-insensitive.

| Term                           | Matches                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `text`                         | Substring of name, project, destination namespace or cluster                                              |
| `name:`                        | Name contains value                                                                                       |
| `project:`, `proj:`            | Project contains value                                                                                    |
| `ns:`, `namespace:`            | Destination namespace contains value                                                                      |
| `appns:`                       | Application namespace contains value                                                                      |
| `cluster:`, `dest:`            | Destination cluster or server contains value                                                              |
| `repo:`                        | A source repository URL contains value                                                                    |
| `health:`                      | Health status starts with value (`Healthy`, `Progressing`, `Degraded`, `Suspended`, `Missing`, `Unknown`) |
| `sync:`                        | Sync status starts with value (`Synced`, `OutOfSync`, `Unknown`)                                          |
| `auto:`                        | `on`, `true`, `yes`, `enabled`: auto-sync enabled; any other value: disabled                              |
| `op:`                          | `op:failed`: failed sync; otherwise the operation phase starts with value, e.g. `op:running`              |
| `label:key`, `label:key=value` | Label exists, or has exactly that value                                                                   |
| `-term`                        | Negation, e.g. `-health:healthy`                                                                          |

A term with an unknown qualifier is matched as text against the name.

Example: `project:obs sync:out -health:healthy`

### Quick filters

`f` cycles through these; they combine with the text filter.

| Quick filter | Query                |
| ------------ | -------------------- |
| All          | none                 |
| OutOfSync    | `sync:outofsync`     |
| Degraded     | `health:degraded`    |
| Progressing  | `health:progressing` |
| Not Healthy  | `-health:healthy`    |
| Sync Failed  | `op:failed`          |

### Sorting

`>` and `<` cycle through `name`, `project`, `health`, `sync`, `namespace`, `cluster`, `lastSync`,
`age`, starting ascending; `!` reverses. Ascending puts the most problematic health/sync statuses first,
and the most recent first for `lastSync` and `age`.
