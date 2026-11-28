# Keybindings

Defaults are defined in [`src/keybindings/defaults.ts`](../src/keybindings/defaults.ts). Press `?` in
the app to see the active bindings.

## Global

Active on the list and detail screens.

| Keys     | Action     | Description              |
| -------- | ---------- | ------------------------ |
| `ctrl+c` | `quit`     | Exit ArgoLume            |
| `?`      | `help`     | Show help                |
| `c`      | `contexts` | Switch context           |
| `t`      | `themes`   | Change theme             |
| `ctrl+r` | `reload`   | Reload data from Argo CD |

## List

| Keys                  | Action          | Description                          |
| --------------------- | --------------- | ------------------------------------ |
| `j`, `down`           | `moveDown`      | Move down                            |
| `k`, `up`             | `moveUp`        | Move up                              |
| `g g`, `home`         | `top`           | Go to top                            |
| `G`, `end`            | `bottom`        | Go to bottom                         |
| `ctrl+d`, `pagedown`  | `pageDown`      | Page down                            |
| `ctrl+u`, `pageup`    | `pageUp`        | Page up                              |
| `enter`, `l`, `right` | `open`          | Open details                         |
| `/`                   | `filter`        | Filter applications                  |
| `esc`                 | `clearFilter`   | Clear filter (text and quick filter) |
| `f`                   | `cyclePreset`   | Cycle quick filter                   |
| `>`                   | `sortNext`      | Sort by next column                  |
| `<`                   | `sortPrev`      | Sort by previous column              |
| `!`                   | `sortReverse`   | Reverse sort order                   |
| `p`                   | `togglePreview` | Toggle preview panel                 |
| `o`                   | `openBrowser`   | Open in Argo CD Web UI               |
| `q`                   | `quit`          | Quit                                 |

## Detail

| Keys                    | Action        | Description            |
| ----------------------- | ------------- | ---------------------- |
| `j`, `down`             | `scrollDown`  | Scroll down            |
| `k`, `up`               | `scrollUp`    | Scroll up              |
| `g g`, `home`           | `top`         | Go to top              |
| `G`, `end`              | `bottom`      | Go to bottom           |
| `ctrl+d`, `pagedown`    | `pageDown`    | Page down              |
| `ctrl+u`, `pageup`      | `pageUp`      | Page up                |
| `o`                     | `openBrowser` | Open in Argo CD Web UI |
| `esc`, `q`, `h`, `left` | `back`        | Back to list           |

## Dialog

Help, context switcher and theme picker.

| Keys                  | Action     | Description |
| --------------------- | ---------- | ----------- |
| `j`, `down`, `ctrl+n` | `moveDown` | Move down   |
| `k`, `up`, `ctrl+p`   | `moveUp`   | Move up     |
| `enter`               | `confirm`  | Select      |
| `esc`, `q`            | `cancel`   | Close       |

## Input

While typing a filter.

| Keys    | Action   | Description                 |
| ------- | -------- | --------------------------- |
| `enter` | `submit` | Apply                       |
| `esc`   | `cancel` | Cancel and clear the filter |

## Scope rules

- Text input focused: only `input` bindings apply; other keys go to the input.
- Dialog open: only `dialog` bindings apply.
- Otherwise: the screen scope (`list` or `detail`), then `global`. The screen scope wins when both bind
  the same key.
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
- Conflicts are not detected. Within a scope, the action listed first in the tables above wins.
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
