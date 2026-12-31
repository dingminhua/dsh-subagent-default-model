<p align="center">
  <img src="assets/pic_01.png" width="860" alt="dsh-subagent-default-model settings panel" />
</p>

<h1 align="center">dsh-subagent-default-model</h1>

<p align="center"><b>Pick a default model for DeepSeek Harness subagents, with multi-model rotation.</b></p>

<p align="center">
  <a href="README.md">中文</a> ·
  <a href="#install">Install</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="plugin/CHANGELOG.md">Changelog</a> ·
  <a href="https://github.com/dingminhua/dsh-subagent-default-model/issues">Issues</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-subagent-default-model"><img src="https://img.shields.io/npm/v/dsh-subagent-default-model?style=flat-square&label=npm&color=cb3837" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/dsh-subagent-default-model"><img src="https://img.shields.io/npm/d18m/dsh-subagent-default-model?style=flat-square&label=downloads&color=cb3837" alt="npm downloads"></a>
  <a href="https://github.com/dingminhua/dsh-subagent-default-model/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/dingminhua/dsh-subagent-default-model/ci.yml?branch=main&style=flat-square&label=tests" alt="test status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/dingminhua/dsh-subagent-default-model?style=flat-square" alt="MIT license"></a>
  <a href="https://github.com/dingminhua/dsh-subagent-default-model/stargazers"><img src="https://img.shields.io/github/stars/dingminhua/dsh-subagent-default-model?style=flat-square" alt="GitHub stars"></a>
  <a href="https://dshfind.com/plugins/dingminhua/dsh-subagent-default-model"><img src="https://dshfind.com/api/badge/dingminhua/dsh-subagent-default-model" alt="dshfind plugin"></a>
</p>

A standalone [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) bundle plugin. It only handles subagent requests that omit `agentOptions`; explicitly specified models always win, and DSH core packages stay untouched.

## Features

### Three core capabilities

1. **Multi-model distribution (`round-robin` sequential / `random`)** — with 2+ routes configured, decide how parallel subagents are spread: round-robin takes routes in list order and is predictable (10 subagents over 2 routes reliably yields 5/5); random has no fixed pattern. Distribution happens at **delegation time**; a single subagent never switches models mid-run because of the strategy.
2. **Cross-provider failover** — when a subagent hits a **connection-class failure** (rate limit / quota / server / timeout / transport / empty response) or an **auth-class failure** (invalid/expired key: `AUTH`, `INVALID_CREDENTIAL`), it selects the next route from this plugin's `models` list. Candidates come from the whole list, so it **can fail over to a different vendor's model**. Auth failures switch too (with independent per-provider keys, one bad key must not kill the task), but **always emit a warning** naming the provider whose key was refused, so a misconfiguration is never silently masked. **Quota exhaustion (`QUOTA` / `ACCOUNT_QUOTA`) needs no toggle and always switches.** Exhaustion passes the real error through, and the main agent loop is never affected.
   - ⚠️ **The semantics changed in host 0.2.2**: that release fixes the route at step preparation (`agent/request` may adjust controls only; changing provider/model throws), so **the step that failed can no longer be retried on another model**. The plugin now uses `agent.model.select()` to pre-select a healthy route for **subsequent steps/turns**, and surfaces the real error (quota/auth) for the current turn instead of the host's internal guard error. Hosts ≤0.2.1 still switch and retry in place.
3. **Route visibility (for you *and* the subagent)** — two independent channels:
   - **UI rows (for you)**: the trajectory view and conversation view show "Current provider/model: `provider/model`"; a failover switch shows "Switched to", and a resumed session shows "Currently using".
   - **Prompt injection (for the subagent)**: one real prompt line is injected into the subagent's **own context** stating the live provider and model, so it can truthfully answer which model it is running on; when failover changes the route, that line follows on the next step. On by default, and can be switched off.
     > Limitation: the route is only known once the current step's request has gone out, so the line is visible **from step 2 onward**. A subagent that finishes in a single step never sees it — that is a consequence of the ordering, not a defect.

   > Neither replaces the other: UI rows never enter the model's context, and the prompt injection never appears in your UI.

### Other features

- **Single-model default route**: all subagents without an explicit model use one configured route.
- **Per-route reasoning effort**: each model entry can set its own `reasoningEffort`.
- **Full dispatch coverage**: wraps the 0.2.x `startActivation()` plus the legacy `start()` / `startContinuable()`, covering `subagent`, `spawn_teammate`, and any other caller of `ctx.subagents`.
- **`subagent_fork` stands aside by default**: a `fork` child inherits the parent's whole conversation, so the host deliberately keeps it on the parent's route to preserve KV-cache reuse of that prefix. This plugin does **not** reroute it unless you opt in (`applyToForkChildren: true` in the settings card); turning it on re-runs the inherited context once on the new model.
- **Hot settings reload**: the next delegation picks up edited settings immediately.
- **Clean teardown**: Cordis disposal restores the original service methods.
- **Optional icon style**: at the bottom of the Settings page, switch between the default icon and the Claude style; the choice applies at the click to the nav-rail glyph, the plugin card and the picker previews. It lives in this browser (`localStorage`) and changes no routing behaviour; the default remains this plugin's own icon.
- **Native settings card**: configure it under `Settings → Plugins → Subagent default model`.

## How it works

```text
request already carries agentOptions  → passed through untouched (this plugin never reads its settings)
else models[] has >=1 valid entry     → pick one from models[] by strategy (round-robin / random)
else model (+ provider) is non-empty  → use that single route
else                                  → no injection; the host inherits the parent-session route
```

- An explicitly provided `agentOptions` object is never modified.
- A non-empty `models` list takes precedence over the compatibility `model` field.
- Invalid or incomplete entries are ignored; with no valid configuration the parent-session route is used.
- Multi-model strategies support sequential rotation and independent random selection.

## Preview

### Settings panel

Configure one or more model routes, the distribution strategy, and per-route reasoning effort.

![Subagent default model settings panel](assets/pic_01.png)

### Distribution verification

10 subagents split 5/5 between `deepseek-v4-flash` and `Kimi-k3` with the round-robin strategy.

![Subagent default model distribution](assets/pic_02.png)

### Route visibility (Capability 3)

The "Current provider/model: `workbuddy/deepseek-v4.1-flash`" row as it appears in the conversation stream — **rendered for you**, and not put into the model's context.

![Current provider/model row in the conversation stream](assets/pic_03.png)

## Install

Install the published npm version with the DSH plugin command:

```sh
dsh plugin --profile desktop add dsh-subagent-default-model
```

Replace `desktop` with your profile name if you use another one. You can also install directly via npm:

```sh
npm install dsh-subagent-default-model
```

After installing, updating, or removing the bundle, restart the corresponding DSH process; only changing settings does not require a restart.

### Host version requirement

All nine `@deepseek-ai/*` peers are declared as **`>=0.1.7-rc.1 <0.5.0-0`**: the 0.1.7 line and the **entire 0.2.x, 0.3.x and 0.4.x lines** (prereleases and stable releases alike, including the running `0.4.0-rc.1`) are supported; 0.5.0 and later are not declared.

> ⚠️ The ceiling must carry the `-0` suffix (`<0.5.0-0`, not `<0.5.0`). DSH validates peers with
> `semver.satisfies(runtime, range, { includePrerelease: true })`, and that option **disables the
> prerelease-tuple rule**, so `<0.5.0` would admit `0.5.0-rc.1` and silently widen support to an
> unverified line. The old ceiling `<0.3.0-0` did the opposite: it **rejected the running
> `0.3.0-rc.1`**, dropping the whole bundle into `skippedBundles` (`skipping profile bundle`) and
> taking both the plugin and its settings card with it. For the same reason, **a `<0.2.0` ceiling
> is dangerous**: it admits `0.2.0-rc.1` while rejecting stable `0.2.0`.

## Platform support

**Windows, macOS, and Linux are all supported**, with no platform-specific configuration or extra steps.

| Platform | Config path | Status |
| --- | --- | --- |
| Windows | `%USERPROFILE%\.dsh\profiles\<profile>\cordis.patch.yml` | ✅ Supported, covered by CI |
| macOS | `~/.dsh/profiles/<profile>/cordis.patch.yml` | ✅ Supported, covered by CI |
| Linux | `~/.dsh/profiles/<profile>/cordis.patch.yml` | ✅ Supported, covered by CI |

The plugin is **pure JavaScript** — neither the host half nor the client half reads the filesystem, joins paths, spawns processes, or branches on `process.platform`; it only consumes services and events the DSH host exposes, so platform differences are owned by the host. Platform-relevant surfaces that are checked and continuously verified:

- **Cross-platform dependency tree**: `package-lock.json` locks all three Windows optional native builds (x64 / arm64 / ia32), and npm installs only the one matching the current platform; the plugin's direct dependency `@deepseek-ai/schemastery` is pure JS.
- **CRLF-safe**: a Windows checkout may produce CRLF sources (the repo does not pin `core.autocrlf`), and the full suite was verified in that shape.
- **Path derivation**: repository scripts use `fileURLToPath`, avoiding `URL.pathname` folding into a non-existent `\C:\...` on Windows.
- **Test discovery**: `npm test` runs `node --test` and lets Node discover cases itself, rather than relying on shell glob expansion (which does not happen under cmd/PowerShell).

CI runs the same suite on `ubuntu-latest`, `windows-latest`, and `macos-latest`, so the above is continuously verified rather than asserted once. Details in [plugin/README.en.md](plugin/README.en.md#platform-support).

## Configuration

Configure via the Web settings card (Settings → Plugins → dsh-subagent-default-model), or by editing the profile patch `~/.dsh/profiles/<profile>/cordis.patch.yml` — since DSH 0.1.7 that is where settings live, keyed by this plugin's Loader entry id `dsh-subagent-default-model` (the old `~/.dsh/settings.yaml` is no longer used; see [plugin/README.en.md](plugin/README.en.md#configuration)).

### Pin a default model

> **Where to configure it**: the "Subagent default model" page in the Settings panel's left nav (since 2.2.0; earlier releases put it on the plugin's marketplace detail page).
>
> The page reads top to bottom as: one-line summary → three core values → the form → collapsed diagnostics (only useful when triaging a save problem).

```yaml
- id: dsh-subagent-default-model
  name: dsh-subagent-default-model
  config:
    provider: deepseek-official
    model: deepseek-v4-pro
```

### Multi-model rotation

```yaml
- id: dsh-subagent-default-model
  name: dsh-subagent-default-model
  config:
    provider: deepseek-official
    models:
      - deepseek-v4-pro
      - deepseek-v4-flash
      - provider: other-provider
        model: another-model
        reasoningEffort: high
    strategy: round-robin # round-robin | random
```

### Reasoning-effort precheck (instant warning in the settings panel)

While you pick a provider / model / reasoning effort, the panel validates the configured `reasoningEffort` against what the target model actually declares, and shows a red warning inside that route row and next to the save buttons, naming the missing tier.

- **Why it exists**: when the configured effort is not accepted by the target model, the host rejects the request inside `prepareRequest()` — **before** the system prompt is assembled and before any context injection, and **before** the failover error dispatch. The subagent therefore issues nothing at all: the UI shows no context, the parent receives only `failed before it finished / It left no closing message`, and the real code (`UNSUPPORTED_REASONING_EFFORT`) exists only in the session log.
- **Saving is never blocked**: a provider directory can lag (a model's capability declaration may appear after the plugin config, or be temporarily missing in a time window). The warning informs; it does not trap you in a transient state.
- **Unknown is not unsupported**: a provider or model that is not yet in the catalog produces **no warning**. Treating "absent from the directory" as "unsupported" would turn a directory delay into a false alarm.
- The warning clears on its own once the directory refreshes; no need to reopen the panel.

### Connection-failure failover (enabled by default)

When a subagent loop hits a connection-class failure, the plugin automatically switches to another model in the `models` list and retries by `strategy` — **subagents only; the main agent loop is never affected**.

- **Trigger codes**: two families, either one switches.
  - **Connection**: `RATE_LIMIT`, `QUOTA`, `ACCOUNT_QUOTA`, `SERVER`, `TIMEOUT`, `TRANSPORT`, `EMPTY_RESPONSE`, `STREAM_CLOSED`, `INVALID_TOOL_ARGUMENTS`.
  - **Authentication**: `AUTH`, `INVALID_CREDENTIAL`. API keys are independent per provider, so one bad key must not kill the whole task — these **do** switch. Every authentication switch logs a **warn**, flagging that the provider's key may be invalid rather than silently hiding a misconfiguration.
- **Quota exhaustion needs no switch**: on `QUOTA` / `ACCOUNT_QUOTA` the plugin **always switches, even with `failoverEnabled: false`** (issue #4). A subagent dispatched onto a model whose quota is gone fails every request before doing any work, so staying on that route is pointless. `failoverEnabled` only decides whether the other connection/auth failures switch.
- **Queue**: with `round-robin`, switch to the next model in list order.
- **Random**: with `random`, pick any model (without checking whether it was used before).
- **Needs ≥ 2 models**: the feature is inert when `models` has fewer than 2 entries.
- **Exhaustion passes through**: after every model in the list has failed, the real error is passed through — no infinite retry.
- **Two paths, chosen by capability** (the plugin probes `agent.model.select`; nothing to configure):
  - **≤0.2.1**: `agent/request` may rewrite the route, so the failing request is retried on the next model immediately.
  - **≥0.2.2**: the route is fixed during step preparation and rewriting it throws `agent "X": agent/request proposed … after step preparation fixed …`. The plugin first lets the host's `llm-retry` handle transient failures (it backs off; switching would otherwise leave a pointless route change behind even after the retry succeeds), then, once nothing retries, records the next healthy route with `agent.model.select()` and surfaces the original error. **Cost**: a permanent failure (quota exhausted, dead key) ends the current turn instead of continuing transparently; a continuable subagent resumes on the healthy route next time it is woken.
- **Inherited `reasoningEffort` is dropped on switch**: after moving to a new provider/model, request at the default reasoning effort to avoid forcing the main model's effort onto a provider that does not support it.
- **Run-sticky**: subsequent steps of the same subagent run stay on the switched model.
- **Automatic continuation after a switch, covering the whole pool by default**: once the next route is chosen, the plugin wakes the subagent for one more turn so the new route is actually used. The default continuation budget follows the models pool (N distinct routes allow up to N-1 switches, and the real error surfaces only after the whole pool has been tried); an explicit `maxAutoContinues` is honoured as given (`0` disables it, a positive number is the cap), with no silent clamp. The settings card does not expose this key; write it in the profile's `config` to cap it. A small value such as `2` will stop a large pool early.
- **Visible in trajectory**: the provider/model used for each request shows in the subagent's **trajectory view** — after a switch (including failover), a new row `Current provider/model: provider/model` appears, so you can confirm which model the retry/switch actually used.
- This behavior is controlled by the `failoverEnabled` switch (default `true`, gating non-quota failures only; quota exhaustion always switches regardless of it):

```yaml
- id: dsh-subagent-default-model
  name: dsh-subagent-default-model
  config:
    provider: deepseek-official
    models:
      - deepseek-v4-pro
      - deepseek-v4-flash
    failoverEnabled: true # switch model by queue/strategy on non-quota connection failures (quota always switches)
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `provider` | string | — | Provider shared by string model entries. |
| `model` | string | — | Single model ID, kept for backward compatibility. |
| `models` | array | `[]` | List of string or `{ provider, model, reasoningEffort? }` entries. |
| `strategy` | string | `round-robin` | Multi-model distribution strategy. |
| `failoverEnabled` | boolean | `true` | Switch model by queue/strategy inside `models` on non-quota connection/auth failures (subagents only). **Quota exhaustion (`QUOTA` / `ACCOUNT_QUOTA`) always switches regardless of this flag**. |
| `injectRouteContext` | boolean | `true` | Inject one prompt line naming the live provider/model into the subagent's own context (subagents only; injected once the route is known). |
| `reasoningEffort` | string | — | Optional per-route reasoning effort. The panel warns (without blocking the save) when the target model does not declare it. |
| `continueAfterFailover` | boolean | `true` | Wake the subagent for one more turn after a switch, so the selected healthy route is actually used. |
| `maxAutoContinues` | number | `-1` | Maximum consecutive automatic continuations per subagent run. `-1` follows the models pool (N distinct routes allow up to N-1 continuations); `0` disables it; an explicit positive number is honoured as given. |

## Marketplace

The plugin ships with an installable `dsh.bundle` manifest and is published to npm. Community marketplaces usually sync entries from the [Awesome DSH Plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) registry; the submission draft lives at [`awesome-dsh-plugin-submission/dingminhua__dsh-subagent-default-model--plugin.yml`](awesome-dsh-plugin-submission/dingminhua__dsh-subagent-default-model--plugin.yml).

Marketplace screenshots and GitHub README badges are two separate mechanisms:

- **GitHub badges** are generated by the Shields/dshfind image links at the top of this README.
- **Marketplace screenshots** are controlled by the registry `data/screenshots.json`; when unset, the marketplace tries to extract images from the README.
- **Marketplace icon/placeholder** follows each marketplace's own display rules — it is neither a generic `package.json` field nor a README badge.

## Development

```sh
npm --prefix plugin install
npm --prefix plugin test
```

Two focused regression commands are also provided at the repo root:

```sh
node integration.mjs
node prove.mjs
```

Full development notes live in [`DEVELOPMENT.md`](DEVELOPMENT.md); release steps live in [`RELEASING.md`](RELEASING.md).

## Uninstall

```sh
dsh plugin --profile desktop remove dsh-subagent-default-model
```

After restarting DSH the bundle is no longer loaded. Configuration left in the profile patch no longer takes effect and can be removed manually.

## License

This project is released under the [MIT License](LICENSE): **Copyright (c) 2026 LaoDing**.

The MIT License grants permission, free of charge, to any person obtaining a copy of this software to deal in it without restriction, including using, copying, modifying, merging, publishing, distributing, sublicensing, and selling copies, provided that all copies or substantial portions retain the above copyright notice and this permission notice. The software is provided "as is", without warranty of any kind. See [LICENSE](LICENSE) for the full text.
