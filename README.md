# ArgoLume

A terminal UI for [Argo CD](https://argo-cd.readthedocs.io/), built with Bun, TypeScript and OpenTUI.
Browse applications across several Argo CD instances from the keyboard, with explicit context,
production and read-only indicators.

> **Status:** feature-complete against the plan. Releases attach one `.tar.gz` per platform, each
> containing a single `argolume` executable. Install v0.1.1 or newer; v0.1.0 predates that and
> attaches bare binaries that install under the wrong command name. See
> [docs/RELEASING.md](docs/RELEASING.md).

![Application list](docs/images/applications.svg)

## Features

- Application list with health, sync, operation, project, destination and revision columns
- Text and qualifier filtering, quick filters, column sorting
- Application overview: status, destination, sources (including multi-source), sync policy, last
  operation, conditions, images, external URLs, labels
- Detail tabs: Resources (tree), Diff, Manifest, Logs, Events and sync History, each loaded on demand
- Sync (`s`) and sync with options (`S`: prune, dry-run, force), refresh (`r`) and hard refresh (`R`),
  each behind a confirmation dialog, with the operation tracked to completion
- Streamed pod logs with follow mode
- Secret data masked by default in the Diff and Manifest tabs
- Multi-selection (`Space`/`x`) and bulk sync, bounded by `operations.maxConcurrency`
- Command palette (`Ctrl+K`): fuzzy search over everything you can do right now, with its key shown
- Live updates over the watch API with `refresh.strategy: watch`, falling back to polling if it drops
- Rollback to a previous revision, selective sync of individual resources, and an auto-sync toggle
- Read-only screens for ApplicationSets, Projects, Clusters and Repositories (`v` switches view)
- Credentials from an environment variable, the argocd CLI config (including SSO logins), an external
  command such as `op read`, or an interactive username/password login
- Preview panel and health/sync dashboard that adapt to the terminal size
- Multiple contexts with an in-app switcher; credentials and caches are isolated per context
- Polling with backoff on errors, and manual reload; polling never triggers a reconcile
- Read-only contexts, and extra confirmation in contexts marked `production`
- Open an application in the Argo CD Web UI
- 16 built-in themes (10 dark, 6 light) with live preview, plus custom YAML themes
- Customizable keybindings
- Demo mode with mock data

## Screenshots

All generated from `bun run demo` with `scripts/screenshots.ts` — see that script for how.

**Application detail**
![Application detail](docs/images/application-detail.svg)

**Resource tree**
![Resource tree](docs/images/resource-tree.svg)

**Diff**
![Diff](docs/images/diff.svg)

**Sync confirmation**
![Sync confirmation](docs/images/sync-dialog.svg)

**Command palette**
![Command palette](docs/images/command-palette.svg)

**ApplicationSets**
![ApplicationSets](docs/images/applicationsets.svg)

## Install

With [mise](https://mise.jdx.dev/) — it picks the archive for your OS and architecture, verifies its
checksum and installs the command as `argolume`:

```bash
mise use -g github:fabiiw05/ArgoLume        # append @<version> to pin one
argolume --version
```

Or download the archive for your platform from the
[releases](https://github.com/fabiiw05/ArgoLume/releases) page:

```bash
sha256sum -c argolume-<version>-<os>-<arch>.tar.gz.sha256
tar -xzf argolume-<version>-<os>-<arch>.tar.gz
./argolume --version
```

Each archive contains one standalone executable named `argolume`; nothing else is needed at runtime.
To build it yourself instead, see [Quick start](#quick-start) below.

## Requirements (from source)

- [Bun](https://bun.sh/) >= 1.3

The pinned toolchain lives in [`mise.toml`](mise.toml), with checksums in
`mise.lock`. With [mise](https://mise.jdx.dev/) installed, `mise install` gives
you the exact Bun version CI uses; otherwise install Bun yourself.

## Quick start

```bash
mise install                              # or install Bun manually
bun install
bun run demo                              # mock data, no Argo CD needed
bun run dev -- --context production       # use a context from config.yaml
bun src/index.tsx --help
```

## Connecting to Argo CD

1. Create an API token (the account needs the `apiKey` capability):

   ```bash
   argocd account generate-token
   ```

2. Export it in an environment variable:

   ```bash
   export ARGOCD_PROD_TOKEN='<token>'
   ```

3. Create `~/.config/argolume/config.yaml`:

   ```yaml
   contexts:
     - name: production
       server: https://argocd.example.com
       tokenEnv: ARGOCD_PROD_TOKEN
       readOnly: true
       production: true
   ```

To connect without a config entry, use `--server <url>`; the token is read from `$ARGOCD_AUTH_TOKEN`.

See [docs/CONFIGURATION.md](docs/CONFIGURATION.md) and [examples/](examples/).

## CLI options

| Option                 | Description                                                              |
| ---------------------- | ------------------------------------------------------------------------ |
| `-c, --context <name>` | Start with this context from config.yaml                                 |
| `-s, --server <url>`   | Connect to a server not in config.yaml (token from `$ARGOCD_AUTH_TOKEN`) |
| `--readonly`           | Block every state-changing operation for all contexts                    |
| `--theme <id>`         | Color theme (e.g. `tokyo-night`, `catppuccin-mocha`, `dracula`)          |
| `--demo`               | Run against built-in mock data; never contacts Argo CD                   |
| `--config <file>`      | Use an alternative config.yaml                                           |
| `--debug`              | Log at debug level to `$XDG_STATE_HOME/argolume/argolume.log`            |
| `-v, --version`        | Print version                                                            |
| `-h, --help`           | Show help                                                                |

`--demo` cannot be combined with `--server`.

## Keyboard

| Key                  | Action                               |
| -------------------- | ------------------------------------ |
| `j` / `k`, arrows    | Move / scroll                        |
| `g g` / `G`          | Top / bottom                         |
| `Enter`, `l`         | Open details                         |
| `Esc`, `q`, `h`      | Back (detail view)                   |
| `/`                  | Filter                               |
| `f`                  | Cycle quick filter                   |
| `<` / `>` / `!`      | Previous / next sort column, reverse |
| `p`                  | Toggle preview                       |
| `o`                  | Open in Web UI                       |
| `c`                  | Switch context                       |
| `t`                  | Change theme                         |
| `Ctrl+R`             | Reload                               |
| `?`                  | Help                                 |
| `q` (list), `Ctrl+C` | Quit                                 |

Full reference and filter syntax: [docs/KEYBINDINGS.md](docs/KEYBINDINGS.md).

## Themes

`tokyo-night` (default), `catppuccin-mocha`, `catppuccin-latte`, `dracula`, `nord`, `gruvbox`,
`gruvbox-light`, `one-dark`, `github-dark`, `github-light`, `kanagawa`, `kanagawa-lotus`,
`rose-pine`, `rose-pine-dawn`, `solarized-dark`, `solarized-light`.

Custom themes go in `~/.config/argolume/themes/`; see
[Custom themes](docs/CONFIGURATION.md#custom-themes).

## Security

- Tokens come from environment variables. Credential keys such as `token` or `password` in
  `config.yaml` are rejected, as are the `--token`, `--auth-token` and `--password` flags.
- TLS verification is on by default. `insecure: true` is opt-in per context and shows a
  `TLS-INSECURE` badge.
- Read-only mode (`readOnly` or `--readonly`) is designed to be enforced in the UI, the application
  layer and the HTTP client. Phase 1 has no state-changing operations; the client rejects mutating
  requests on read-only contexts before they reach the network.
- Contexts with `production: true` show a `PRODUCTION` badge.
- Demo mode never contacts Argo CD and does not write state.

## Development

```bash
bun test             # unit, integration and UI tests
bun run typecheck
bun run lint
bun run format
bun run build        # standalone binary: dist/argolume
```

Every script is also available as a mise task (`mise tasks` lists them), so
`mise run check` runs typecheck, lint and tests with the pinned Bun version.

- [Plan](docs/PLAN.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Contributor guide](AGENTS.md)

## License

[Apache-2.0](LICENSE)
