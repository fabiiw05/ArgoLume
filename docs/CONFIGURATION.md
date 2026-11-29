# Configuration

All files are optional. Examples are in [`examples/`](../examples/).

## File locations

| File                     | Default path                           | Purpose                                                         |
| ------------------------ | -------------------------------------- | --------------------------------------------------------------- |
| `config.yaml`            | `~/.config/argolume/config.yaml`       | Settings and contexts                                           |
| `keybindings.yaml`       | `~/.config/argolume/keybindings.yaml`  | Key overrides ([reference](KEYBINDINGS.md))                     |
| `themes/*.yaml`, `*.yml` | `~/.config/argolume/themes/`           | Custom themes                                                   |
| `state.json`             | `~/.local/state/argolume/state.json`   | Last context and theme                                          |
| `argolume.log`           | `~/.local/state/argolume/argolume.log` | Log file (level from `logging.level`; `--debug` forces `debug`) |

| Environment variable  | Effect                                                                           |
| --------------------- | -------------------------------------------------------------------------------- |
| `ARGOLUME_CONFIG_DIR` | Config directory (takes priority over `XDG_CONFIG_HOME`)                         |
| `ARGOLUME_STATE_DIR`  | State directory (takes priority over `XDG_STATE_HOME`)                           |
| `XDG_CONFIG_HOME`     | Config directory becomes `$XDG_CONFIG_HOME/argolume`; absolute paths only        |
| `XDG_STATE_HOME`      | State directory becomes `$XDG_STATE_HOME/argolume`; absolute paths only          |
| `ARGOLUME_DEMO_APPS`  | Positive integer: number of applications in the `demo-dev` context (default 128) |

`--config <file>` replaces only the `config.yaml` path. A missing config file, including one named with
`--config`, results in the defaults.

## Top-level keys

Unknown keys are errors at every level.

| Key                         | Type                             | Default       | Description                                                                                                  |
| --------------------------- | -------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------ |
| `theme`                     | string                           | `tokyo-night` | Theme id (built-in or custom)                                                                                |
| `currentContext`            | string                           | unset         | Initial context when there is no flag or saved context                                                       |
| `contexts`                  | list                             | `[]`          | Argo CD instances; see [Contexts](#contexts)                                                                 |
| `refresh.interval`          | duration                         | `15s`         | Polling interval for applications; minimum `2s`                                                              |
| `refresh.strategy`          | `poll`, `watch`                  | `poll`        | `poll` uses `refresh.interval`; `watch` streams `/api/v1/stream/applications` instead                        |
| `operations.maxConcurrency` | integer, 1-20                    | `3`           | How many applications a bulk sync/refresh acts on at once, so a large selection cannot flood Argo CD         |
| `operations.confirmSync`    | boolean                          | `true`        | Validated; not used yet                                                                                      |
| `operations.confirmPrune`   | boolean                          | `true`        | Validated; not used yet                                                                                      |
| `ui.icons`                  | boolean                          | `true`        | Status glyphs; text labels are always shown                                                                  |
| `ui.ascii`                  | boolean                          | `false`       | ASCII glyphs and dialog/panel borders                                                                        |
| `ui.showDashboard`          | boolean                          | `true`        | Summary line (needs terminal height >= 16)                                                                   |
| `ui.showPreview`            | boolean                          | `true`        | Preview panel: side at width >= 130, otherwise bottom if there is room. `false` also disables the toggle key |
| `ui.showNamespace`          | boolean                          | `true`        | Namespace column in the list                                                                                 |
| `logging.level`             | `debug`, `info`, `warn`, `error` | `info`        | Minimum level written to `argolume.log`; `--debug` overrides it with `debug`                                 |

## Contexts

| Field          | Type             | Default             | Description                                                                                                        |
| -------------- | ---------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `name`         | string, required |                     | Unique. Letters, digits, `.`, `_`, `-`; must start with a letter or digit                                          |
| `server`       | string, required |                     | Server URL, optionally with a root path. `https://` is assumed without a scheme                                    |
| `tokenEnv`     | string           | `ARGOCD_AUTH_TOKEN` | Name of the environment variable holding the API token. If it is empty or unset, requests are sent without a token |
| `credentials`  | object           | unset               | Alternative credential source — see [Credential sources](#credential-sources). Mutually exclusive with `tokenEnv`  |
| `readOnly`     | boolean          | `false`             | Block state-changing requests. `--readonly` forces this for all contexts                                           |
| `production`   | boolean          | `false`             | Show the production badge and color                                                                                |
| `insecure`     | boolean          | `false`             | Disable TLS certificate verification; trusted test environments only                                               |
| `caFile`       | string           | unset               | PEM file with the CA certificate(s) for a private CA. A leading `~` expands to your home directory                 |
| `appNamespace` | string           | unset               | Only list applications in this Application namespace                                                               |
| `projects`     | list of strings  | unset               | Only list applications in these projects                                                                           |
| `timeout`      | duration         | `15s`               | HTTP request timeout                                                                                               |

```yaml
contexts:
  - name: production
    server: https://argocd.example.com
    tokenEnv: ARGOCD_PROD_TOKEN
    readOnly: true
    production: true
    projects: [platform]
    timeout: 30s
```

### Credential sources

Every context picks exactly one credential source. The default is `tokenEnv` (a plain environment
variable); `credentials` configures one of the alternatives below instead. Setting both `tokenEnv` and
`credentials` on the same context is a configuration error, not a precedence rule — remove one.

| `credentials.type` | Fields                      | Use when                                                              |
| ------------------ | --------------------------- | --------------------------------------------------------------------- |
| _(unset)_          | top-level `tokenEnv`        | You already have an Argo CD API token in an environment variable      |
| `cliContext`       | `cliContext`, `configPath?` | You already use the `argocd` CLI (plain login **or** SSO)             |
| `session`          | `username`, `passwordEnv?`  | Instances without API tokens; you log in with a username and password |
| `command`          | `command`, `timeout?`       | The token lives in a password manager or secret store with a CLI      |

#### `cliContext` — import from the argocd CLI (also how SSO is picked up)

Reads the token the official `argocd` CLI already wrote to its own config file
(`~/.config/argocd/config` by default; override with `configPath`). This is opt-in: ArgoLume never reads
that file unless a context asks for it.

```yaml
contexts:
  - name: sso-prod
    server: https://argocd.example.com
    credentials:
      type: cliContext
      cliContext: argocd.example.com # the context name from `argocd context`
```

For an SSO instance, run `argocd login argocd.example.com --sso` once (and again whenever the token
expires — ArgoLume does not perform the OIDC flow itself); ArgoLume then picks up the resulting token on
the next request. Nothing from the CLI config is copied into ArgoLume's own config or state: it is
re-read from disk on every call, so a CLI re-login is picked up automatically without restarting
ArgoLume.

#### `session` — username and password

Calls `POST /api/v1/session` for instances without API tokens. The password is never accepted in
`config.yaml` or on the command line (`--password` is rejected); set `passwordEnv` to an environment
variable, or omit it to be prompted interactively instead. The resulting token is kept in memory only,
for roughly its own lifetime (read from the token's `exp` claim), and is never written to disk.

```yaml
contexts:
  - name: legacy
    server: https://argocd-legacy.example.com
    credentials:
      type: session
      username: admin
      passwordEnv: ARGOCD_LEGACY_PASSWORD
```

Omitting `passwordEnv` shows a password prompt the first time the context needs a token (at startup for
the initial context, or on switching to it). The prompt is masked (dots, not the typed characters) and is
shared by every request waiting on it, so it appears once, not once per in-flight request. Esc cancels
without retrying in a loop — the context shows an "authentication cancelled" error with a hint to press
`Ctrl+R` to try again; a wrong password surfaces the server's rejection the same way and can be retried
with `Ctrl+R` too, without restarting ArgoLume.

#### `command` — an external credential command

Runs an argv array (never a shell string, so there is no shell-injection surface) and treats its trimmed
stdout as the token. The command's own output is never shown in an error; a failure only names the
context and the command that was run.

```yaml
contexts:
  - name: vault-backed
    server: https://argocd.example.com
    credentials:
      type: command
      command: [op, read, "op://vault/argocd/token"]
      timeout: 10s
```

The command only runs again after an authentication failure, not on every request.

### API requests

| Request                           | Query parameters           |
| --------------------------------- | -------------------------- |
| `GET /api/version`                |                            |
| `GET /api/v1/applications`        | `appNamespace`, `projects` |
| `GET /api/v1/applications/{name}` | `appNamespace`             |

## Durations

One or more `<number><unit>` pairs, with units `ms`, `s`, `m`, `h`: `500ms`, `15s`, `1m30s`, `1.5h`.
A bare YAML number is read as seconds (`15` is `15s`). A quoted number without a unit (`"15"`) is invalid.

## Precedence

**Theme**

1. `--theme` (an unknown id is a usage error)
2. Theme saved in `state.json` (chosen in the theme picker)
3. `theme` in `config.yaml`

An unknown saved theme falls back to the configured one. An unknown configured theme is an error when it
is the one selected.

**Context**

1. `--server` (ad-hoc context named after the host; takes priority over `--context`) or `--context`
2. Last used context (`state.json`)
3. `currentContext`
4. First entry in `contexts`

An unknown `--context` is an error. Unknown saved or configured names are skipped. If a configured
context already uses the `--server` hostname as its name, the ad-hoc context gets a `-cli` suffix, so
`--server` always connects to the URL you passed.

## Demo mode

`--demo` replaces configured contexts with `demo-dev`, `demo-stg`, `demo-prod` (production, read-only),
`demo-auth-error` and `demo-network-error`. It neither reads nor writes `state.json` and never contacts
Argo CD. Other settings, keybindings and themes still apply.

## state.json

```json
{
  "lastContext": "production",
  "theme": "nord"
}
```

Written by ArgoLume (file mode `0600`). It never contains credentials. A missing or invalid file is
ignored.

## Validation errors

Invalid `config.yaml` or `keybindings.yaml` stops startup (exit code 1). Credential keys (`token`,
`authToken`, `auth-token`, `password`, `apiToken`, `bearerToken`) are rejected anywhere in
`config.yaml`:

```text
✖ Invalid configuration in /home/me/.config/argolume/config.yaml

  • contexts[0].token — Plaintext credentials are not allowed in configuration files
    ↳ Export the token in an environment variable and reference it with tokenEnv: MY_TOKEN_VAR

See docs/CONFIGURATION.md for the full reference.
```

A schema error:

```text
✖ Invalid configuration in /home/me/.config/argolume/config.yaml

  • refresh.interval — refresh.interval must be at least 2s to avoid overloading Argo CD

See docs/CONFIGURATION.md for the full reference.
```

A context with two credential sources:

```text
✖ Invalid configuration in /home/me/.config/argolume/config.yaml

  • contexts[0].credentials — tokenEnv and credentials are mutually exclusive for context "prod" — remove one

See docs/CONFIGURATION.md for the full reference.
```

## Custom themes

Each `*.yaml` or `*.yml` file in the themes directory defines one theme. Files load in filename order.
An invalid file is skipped with a warning.

| Key          | Type            | Default                     | Description                                                   |
| ------------ | --------------- | --------------------------- | ------------------------------------------------------------- |
| `id`         | string          | file name without extension | Lowercase letters, digits, `-`. An existing id is replaced    |
| `name`       | string          | the id                      | Display name                                                  |
| `extends`    | string          | `tokyo-night`               | Built-in or earlier-loaded theme supplying unspecified colors |
| `appearance` | `dark`, `light` | inherited                   |                                                               |
| `colors`     | map             | `{}`                        | Token to hex color (`"#rgb"` or `"#rrggbb"`; quote it)        |

Tokens:

| Group       | Tokens                                                                                                      |
| ----------- | ----------------------------------------------------------------------------------------------------------- |
| Base        | `background`, `foreground`, `surface`, `border`, `borderFocused`, `primary`, `secondary`, `muted`           |
| Selection   | `selected`, `selectedForeground`                                                                            |
| Messages    | `success`, `warning`, `error`, `info`                                                                       |
| Health      | `healthHealthy`, `healthDegraded`, `healthProgressing`, `healthSuspended`, `healthMissing`, `healthUnknown` |
| Sync        | `syncSynced`, `syncOutOfSync`, `syncUnknown`                                                                |
| Diff        | `diffAdded`, `diffRemoved`                                                                                  |
| Environment | `production`                                                                                                |

Inheritance copies each token as is: overriding `primary` does not change `borderFocused`.

```yaml
id: my-night
name: My Night
extends: tokyo-night
colors:
  primary: "#ff9e64"
  borderFocused: "#ff9e64"
```
