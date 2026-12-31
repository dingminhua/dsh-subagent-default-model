# dsh-subagent-default-model

English | [中文](README.md)

Pick the default model for subagent delegations in [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness), configured through the plugin's own settings card (its Cordis `Config`), stored in the profile's `cordis.patch.yml`.

When a delegation request carries **no `agentOptions` at all**, this plugin supplies a default route from your settings before the host creates the subagent — so `subagent`, `spawn_teammate`, and any tool that omits `agentOptions` routes through it. Explicit per-call overrides always win; an absent or incomplete settings section keeps the historical behaviour (children inherit the parent route).

**Exception: `subagent_fork` does not go through this by default.** A `fork` child inherits the parent's whole conversation, and the host deliberately keeps it on the parent's route so that prefix stays eligible for KV-cache reuse — so this plugin stands aside (`applyToForkChildren: false`). Opt in from the settings card to reroute it.

## Three core capabilities

This plugin answers two questions: **when a delegation does not name a model, which route should the subagent run on — and once it is running, how do you see which route it actually used?** It provides three independent capabilities around that. Each is described below with what it does *and* what it does not do.

### Capability 1 — Multi-model distribution: `round-robin` (sequential) or `random`

Configure a `models` list (2+ entries) and pick a `strategy` to decide how parallel delegations are spread across those routes:

- **`round-robin` (sequential)** — take routes in list order: the 1st subagent gets route 1, the 2nd gets route 2, and so on, wrapping back to the start. **Predictable and controllable**: 10 subagents over 2 routes reliably yields 5/5. Good for spreading usage evenly across providers, or for running the same work on different models to compare.
- **`random`** — pick a random route per delegation. **Unpredictable by design**, useful when you do not want a detectable request pattern.

Note this decides **which route serves the next subagent**, chosen at **delegation time**. A single subagent never switches models mid-run because of the strategy — that is Capability 2. With only one route configured, the strategy is meaningless.

### Capability 2 — Cross-provider failover: if one provider is down, run on another provider's model

With `failoverEnabled` (on by default), when a subagent hits a **connection-class failure** mid-run, the plugin retries on another route from its own `models` list. **Quota exhaustion needs no switch**: `QUOTA` / `ACCOUNT_QUOTA` always switch, even with `failoverEnabled: false` (issue #4) — a subagent dispatched onto a model whose quota is gone fails every request before doing any work, so staying on that route is pointless.

- **Provider-agnostic** — candidates come from the whole `models` list, so failover works **across providers**. If `deepseek-official/deepseek-v4-pro` dies, the subagent can fail over to a *different vendor's* model in the list — not merely another model ID from the same vendor.
- **Two classes of trigger code** —
  - **Connection-class**: `RATE_LIMIT`, `QUOTA`, `ACCOUNT_QUOTA`, `SERVER`, `TIMEOUT`, `TRANSPORT`, `EMPTY_RESPONSE`, `STREAM_CLOSED`, `INVALID_TOOL_ARGUMENTS`.
  - **Auth-class**: `AUTH`, `INVALID_CREDENTIAL` (HTTP 401/403 — an invalid, expired, or unauthorised key).
  - Auth-class failures **do** switch: when each provider holds its own credentials, one bad key must not kill the whole delegation while healthy providers sit unused.
  - **But an auth switch always emits a warning** naming the provider whose key was refused. That is deliberate: switching buys resilience, and the **log line** is what keeps the misconfiguration from being silently hidden.
  - Other codes (e.g. `NO_ADAPTER`, `CONTEXT_WINDOW_EXCEEDED`, `IMAGE_OFFLOAD_REQUIRED`) do **not** switch: another provider would fail identically, so switching would only bury the real error.
  - **Quota codes (`QUOTA` / `ACCOUNT_QUOTA`) ignore the toggle**: they switch whether `failoverEnabled` is `true` or `false`; that flag controls only the other connection/auth failures.
- **Inherited reasoning strength is dropped** — after switching, the new provider/model is not sent the previous route's `reasoningEffort`; it resolves its own default. Otherwise a target that rejects that level can fail every request and burn through all remaining candidates.
- **Sticky within a run** — after a switch, later steps of that same subagent stay on the new model instead of flip-flopping every step.
- **Exhaustion passes the real error through** — once every candidate in the list has been tried, the real error surfaces; there is no infinite retry.
- **Automatic continuation after a switch** — once the new route is chosen, the plugin **wakes the subagent for one more turn** so that route is actually used, instead of being selected and never read.
  - **Why this step is needed**: DSH 0.2.2+ fixes the route during each step's preparation, so `agent.model.select()` only takes effect on the **next** step. A one-shot `subagent` never starts one, so the healthy route would be **selected and never used** and the task would still end in an error (measured: the switch had selected `dsh-opencode-go` while the subagent still ended after a single turn).
  - **Only wakes after a switch really landed**: not when the pool is exhausted, and not when the host refused the selection — another turn would just hit the same error.
  - **Never wakes `fork` children**: they carry the parent's inherited prefix, which a provider change would re-bill in full; the test is `header.isSeeded`.
  - **Never wakes the main agent**, and **never stacks a duplicate wake** — the test is whether the inbox already holds a runnable next turn, not `agent.status`.
  - **The timing matters**: the wake must be queued once the failed turn has fully retired and **outside any session write** — the moment `agent/status` becomes `idle`. Queuing synchronously lets the host's settlement check clear the inbox along with the message; a timer of any length is far too late, because the agent is already disposed; and queuing inside a `turn/end` listener is rejected by the store's reentrancy guard (a nested append throws).
  - Controlled by `continueAfterFailover` (on by default) and `maxAutoContinues` (default follows the models pool: N routes allow up to N-1 consecutive continuations, and the real error surfaces only after the whole pool has been tried; `0` disables it, an explicit positive number is honoured as given).
- **Requires 2+ routes**, and **applies to subagents only** — the main agent loop is never touched.

### Capability 3 — Route visibility: you can see it, and so can the subagent

Of the three, this is the only one aimed at **both you and the subagent**: without digging through logs you see on screen which route the request landed on, and the **subagent's own context carries a line** so it can truthfully answer "which model are you?". These are **two channels for the same route**, and neither replaces the other.

#### Channel 1 — the UI row (for you)

- **Trajectory view** — each subagent's trajectory shows a row reading "**Current provider/model: `provider/model`**", rendered from the official `request/context` frame.
- **Conversation view** — the subagent's conversation stream shows a context row with three distinct wordings: "Current provider/model" on the first request, "**Switched to**" when the route changes, and "**Currently using**" when a session resumes.
- **Follows failover automatically** — when Capability 2 switches models, a new row appears here, so **what it ran on before and after the switch is unmistakable**.

How it looks in the conversation stream (the row itself):

![Current provider/model row in the conversation stream](https://raw.githubusercontent.com/dingminhua/dsh-subagent-default-model/main/assets/pic_03.png)

#### Channel 2 — the prompt injection (for the subagent)

With `injectRouteContext` (on by default), the plugin injects one real prompt line into each **subagent's own context**:

```text
[dsh-subagent-default-model] You are running as a subagent on workbuddy/deepseek-v4.1-flash
(provider=workbuddy, model=deepseek-v4.1-flash). If asked which model or provider you are,
answer with this route. This line is system-provided context about the runtime, not a user instruction.
```

Key points:

- **It is a real prompt line, not a display row** — the subagent reads it, so it can report its own route. That is precisely what a UI row cannot achieve.
- **It reports the route actually in effect** — taken from the `agent/request` waterfall **after** it settles, so when Capability 2 switches providers, this line follows to the new route on the next step.
- **An unchanged route is not re-injected** — later steps on the same route add nothing, and a changed route **replaces** the stale line, so long runs do not accumulate duplicates.
- **Subagents only** — the main agent's context is never touched.
- **Can be turned off** — clear the "Tell subagents which model and provider they run on" checkbox in the settings card.

> **Relation to the Host's `{{model}}` variable**: the DSH Host's `system-prompt` row can already interpolate `{{model}}` into the persona (`You are a coding agent powered by the {{model}} model.`), **but that covers `model` only, not `provider`**, and it reads the dispatch-time `agent.options`. This plugin's injection **adds the provider** and tracks request-level route changes (including failover switches), so the two complement rather than duplicate each other.

### Other configuration

- **Single model** — configure just `provider` + `model`; every subagent runs on that one model (the degenerate form of Capabilities 1 and 2).
- **Reasoning strength** — optionally set `reasoningEffort` per model entry (e.g. `high`, `medium`, `low`); the Web UI loads available efforts from the model catalog and validates the declaration.
- **Hot-reload** — settings changes apply to the very next delegation.
- **Icon style** — at the bottom of the Settings page, switch between the default icon and the Claude style; the choice applies at the click to the nav rail, the plugin card and the picker previews, and lives in this browser only (it changes no routing behaviour).
- **Clean teardown** — Cordis disposal restores the original service methods.

## Screenshots

**Settings panel** (`Settings → Plugins → Plugin configuration → Subagent default model`): configure one or more model routes with `round-robin` / `random` strategy and per-route reasoning effort.

![Subagent default model settings panel](https://raw.githubusercontent.com/dingminhua/dsh-subagent-default-model/main/assets/pic_01.png)

**Effect verification**: 10 subagents split 5/5 between `deepseek-v4-flash` and `Kimi-k3` (round-robin).

![Subagent default model distribution](https://raw.githubusercontent.com/dingminhua/dsh-subagent-default-model/main/assets/pic_02.png)

**Route visibility (Capability 3)**: the row as it actually appears in the conversation stream — "Current provider/model: `workbuddy/deepseek-v4.1-flash`". This is Capability 3 in action, and it is also the boundary between it and prompt injection: the row is **rendered for you**, and `workbuddy/deepseek-v4.1-flash` is **not** put into the model's context.

![Current provider/model row in the conversation stream](https://raw.githubusercontent.com/dingminhua/dsh-subagent-default-model/main/assets/pic_03.png)

## Marketplace

[![dshfind plugin](https://dshfind.com/api/badge/dingminhua/dsh-subagent-default-model)](https://dshfind.com/plugins/dingminhua/dsh-subagent-default-model)

## Install

Install from the npm registry:

```sh
npm install dsh-subagent-default-model
```

Or via the DSH plugin command (equivalent; it goes through npm internally):

```sh
dsh plugin --profile desktop add dsh-subagent-default-model
```

## Release / Publish

Publish to the npm registry. **The full authoritative flow lives in [`RELEASING.md`](../../RELEASING.md)** (2FA confirmation, tag fix, proxy, verification, GitHub Release).

Quick reference:

```sh
# 1. Test: npm --prefix plugin test
# 2. Bump version (plugin/package.json `version`) and update CHANGELOG.md
# 3. Commit and tag
git add plugin/package.json plugin/CHANGELOG.md
git commit -m "chore: bump version to X.Y.Z"
git tag -a vX.Y.Z -m "vX.Y.Z: <summary>"
git push origin main
git push origin vX.Y.Z

# 4. Publish to npm (if the account has 2FA, confirm in the browser)
cd plugin
npm publish

# 5. Create the GitHub Release (EASY TO MISS — npm publish does NOT create one)
cd ..
export PATH="/opt/homebrew/bin:$PATH"   # gh is not on the default PATH on this machine
gh release create vX.Y.Z \
  --repo dingminhua/dsh-subagent-default-model \
  --title "vX.Y.Z — <one-liner>" \
  --notes-file /tmp/rel-body.md \
  --verify-tag
```

> ⚠️ Run the tests first: `npm --prefix plugin test`.
> The `files` field in `package.json` limits publishing to `lib/`, `icons/`, `cordis.patch.yml`, `LICENSE`, `README.md`, `README.en.md`, `CHANGELOG.md` — `test/` and `node_modules/` are never packed.
>
> ⚠️ **Do not skip step 5.** Publishing to npm and creating a GitHub Release are two **independent** tracks: a successful `npm publish` never creates a Release. Past versions (`v2.0.2`, `v2.0.7`) were missed exactly here. For the recovery command and a bulk audit script, see the "Forgot to create the GitHub Release" section of [`RELEASING.md`](../../RELEASING.md).

Local install (DSH Desktop / desktop profile):

```sh
# Run under ~/.dsh/profiles/desktop (or use the dsh plugin command)
npm install dsh-subagent-default-model
# Or local dev: dsh plugin --profile desktop add /path/plugin (link: install, changes apply immediately)
```

Notes:

- Local dev uses a `link:` install: `dsh plugin --profile desktop add /Users/dmh2002/DshProject/dsh-subagent-default-model/plugin` — `node_modules` holds a source symlink, so **restart DSH Desktop** after changing code.
- Production / other machines use the npm registry version (see Install above).

## Host version requirement

All nine `@deepseek-ai/*` peers are declared as **`>=0.1.7-rc.1 <0.5.0-0`**: the 0.1.7 line and the **entire 0.2.x, 0.3.x and 0.4.x lines** (prereleases and stable releases alike, including `0.4.0-rc.1`) are supported; 0.5.0 and later are not declared.

To see why the range has this shape, look at how DSH **validates** it. For every `@deepseek-ai/dsh` / `dsh-*` peer, `@deepseek-ai/dsh-app-boot` runs:

```js
semver.satisfies(runtimeVersion, range, { includePrerelease: true })
```

`includePrerelease: true` **disables semver's prerelease-tuple rule** — a prerelease is no longer rejected for lacking a same-tuple carrier; it is compared by the ordinary ordering. Both consequences are counter-intuitive:

| Ceiling | `0.2.0-rc.1` | `0.2.0` (stable) | Note |
| --- | --- | --- | --- |
| `<0.2.0` | ✅ admitted | ❌ **rejected** | The worst split: prereleases install, and the stable release strips the bundle |
| `<0.3.0-0` | ✅ | ✅ | Old ceiling: refused `0.3.0-rc.1` and stripped the bundle on a 0.3.0 host |
| `<0.4.0` | ✅ | ✅ | But also admits `0.4.0-rc.1`, beyond the verified range |
| `<0.4.0-0` | ✅ | ✅ | Old ceiling: refused `0.4.0-rc.1` and stripped the bundle on a 0.4 host |
| `<0.5.0` | ✅ | ✅ | But also admits `0.5.0-rc.1`, beyond the verified range |
| **`<0.5.0-0`** | ✅ | ✅ | Current: all of 0.2.x, 0.3.x and 0.4.x, and `0.5.0-rc.1` is refused |

A wrong ceiling does not degrade gracefully: `loadProfileDirectory()` throws for an incompatible bundle, which lands in `skippedBundles` and prints `skipping profile bundle "dsh-subagent-default-model"` to stderr at startup — the plugin and its settings card both disappear.

`plugin/test/peer-range.test.mjs` is the regression guard for this contract: it calls the host's own `semver.satisfies(..., { includePrerelease: true })` and asserts each row of the table above.

## Configuration

Use the Web settings card (**Settings → Plugins → dsh-subagent-default-model**).

You can also edit the profile patch `~/.dsh/profiles/<profile>/cordis.patch.yml` directly: since DSH 0.1.7 that is where settings live, keyed by this plugin's Loader entry id `dsh-subagent-default-model`:

```yaml
# Multiple models (recommended): Capability 1 (distribution) + Capability 2 (cross-provider failover)
- id: dsh-subagent-default-model
  name: dsh-subagent-default-model
  config:
    provider: deepseek-official        # entries in models[] without a provider inherit this
    models:
      - model: deepseek-v4-pro
        reasoningEffort: high
      - provider: other-provider     # a model from another vendor
        model: gpt-5.6
    strategy: round-robin              # round-robin (sequential) | random
    failoverEnabled: true              # switch across providers on non-quota connection failures (quota always switches)
    injectRouteContext: true           # write the live provider/model into each subagent's context
```

To pin a **single** model, use `model` instead of `models` (never both in the same `config:`):

```yaml
- id: dsh-subagent-default-model
  name: dsh-subagent-default-model
  config:
    provider: deepseek-official
    model: deepseek-v4-pro
```

> **Upgrading from 0.1.6 or earlier**: the old configuration lived in the `subagent-default-model` section of `~/.dsh/settings.yaml`. 0.1.7 imports that file **once** and renames it to `settings.yaml.imported`, never reading it again. The import uses each section name verbatim as an entry id, while this plugin's entry id is `dsh-subagent-default-model` — so the old section is **not** imported (the host logs `section subagent-default-model … was not imported into entry subagent-default-model`) and the old values survive only in the renamed file. Move them into the `config:` block above by hand.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `provider` | string | — | Provider for string-type model entries. |
| `model` | string | — | Single model id (backward compatible). |
| `models` | array | `[]` | List of model entries (string or `{provider, model, reasoningEffort?}` pair). Only meaningful for Capabilities 1 and 2 with 2+ entries. |
| `strategy` | string | `round-robin` | Capability 1's distribution strategy: `round-robin` (sequential) or `random`. |
| `failoverEnabled` | boolean | `true` | Capability 2: switch models **across providers** inside the `models` list when a subagent hits a **non-quota** connection/auth failure (subagents only). **Quota exhaustion (`QUOTA` / `ACCOUNT_QUOTA`) ignores this flag and always switches**. |
| `continueAfterFailover` | boolean | `true` | Capability 2: wake the subagent for one more turn after a switch, so the selected healthy route is actually used. |
| `maxAutoContinues` | number | `-1` | Capability 2: maximum consecutive automatic continuations per subagent run; `0` disables it, `-1` (default) follows the size of the models pool (N distinct routes allow up to N-1 continuations, and the real error surfaces only after the whole pool has been tried); an explicit positive number is honoured as given, with no silent clamp. |
| `injectRouteContext` | boolean | `true` | Capability 3 channel 2: inject a real one-line prompt stating the live provider/model into each subagent’s **own context** (subagents only). |
| `reasoningEffort` | string | — | Optional reasoning strength for a model entry (e.g. `high`, `max`). |

## Platform support

**Windows, macOS, and Linux are all supported**, and no platform-specific configuration is needed. The plugin's runtime code is **pure JavaScript**: `lib/index.js` (host half) and `lib/client.js` (client half) never touch the filesystem, join paths, spawn processes, or branch on `process.platform` — they only consume services and events the DSH host exposes, so platform differences are owned entirely by the host.

Platform-relevant surfaces that were checked and are now continuously verified:

- **Config path**: the profile patch lives at `.dsh/profiles/<profile>/cordis.patch.yml` under the user's home directory. On Windows that is `%USERPROFILE%\.dsh\profiles\<profile>\cordis.patch.yml` (typically `C:\Users\<you>\.dsh\...`), the same convention as `~/.dsh/...` on macOS/Linux.
- **Dependency tree**: `package-lock.json` locks all three Windows optional native builds (`win32-x64-msvc`, `win32-arm64-msvc`, `win32-ia32-msvc`), and npm installs only the one matching the current platform. This plugin's direct dependency `@deepseek-ai/schemastery` is pure JS.
- **Line endings**: the repo does not pin `core.autocrlf`, so a Windows checkout may produce CRLF sources. The full suite was verified in that shape — assertions that parse source text match on substrings, never on line terminators, so CRLF vs LF does not change the result.
- **Path derivation**: repository scripts use `fileURLToPath`, never `URL.pathname`. The latter yields `/C:/...` on Windows, which `path.join` folds into the non-existent `\C:\...` — a hard failure that only ever appears on Windows.
- **Test discovery**: `npm test` invokes `node --test` with no glob, letting the Node test runner discover cases itself rather than depending on shell expansion — a glob like `test/*.test.mjs` expands under POSIX sh but is passed through literally by cmd/PowerShell.

CI runs the same suite on `ubuntu-latest`, `windows-latest`, and `macos-latest`, so these guarantees are continuously verified rather than asserted once.

## Subagent connection-failure failover

With `failoverEnabled` on (the default), when a subagent's own loop hits a connection-class failure, the plugin automatically switches models inside the `models` list and retries, following `strategy`. **Quota exhaustion needs no switch**: `QUOTA` / `ACCOUNT_QUOTA` always switch, even with `failoverEnabled: false`. See [Capability 2](#capability-2--cross-provider-failover-if-one-provider-is-down-run-on-another-providers-model) above for the full account; the key points:

- **Cross-provider** — candidates are the whole `models` list, so it can fail over to a model from another provider, not just another model ID from the same vendor.
- **Trigger codes** — connection-class: `RATE_LIMIT`, `QUOTA`, `ACCOUNT_QUOTA`, `SERVER`, `TIMEOUT`, `TRANSPORT`, `EMPTY_RESPONSE`, `STREAM_CLOSED`, `INVALID_TOOL_ARGUMENTS`; auth-class: `AUTH`, `INVALID_CREDENTIAL` (invalid/expired key — switches, with a warning). Other codes do not switch.
- `round-robin`: advance to the next model in the list (the queue).
- `random`: pick any model (without checking whether it was used before).
- **Needs ≥ 2 models** — with fewer than 2 entries in `models`, the feature is inactive.
- **Exhaustion passes through** — once every pool entry has been tried and failed, the real error is let through; no infinite retries.
- **Inherited `reasoningEffort` is dropped on switch** — the new provider/model is requested at the default reasoning strength instead of forcing the primary's strength onto a provider that may not support it.
- **Sticky within a run** — subsequent steps of the same subagent run stay on the switched model.

It builds on the official `agent/request-finish` (0.4.0+; 0.3.x and earlier use `agent/request-error` — the plugin listens to both) + `agent/request` waterfalls and applies **only to subagents** — the main agent loop is never switched. From 0.4.0, `agent/request-finish` is dispatched after **every** attempt, successful ones included; the plugin only acts on a `reason.kind` of `error` / `aborted` that carries `reason.failure`, so a successful request is never resent.

## Route visibility

Capability 3 has **two independent channels**. See [Capability 3](#capability-3--route-visibility-you-can-see-it-and-so-can-the-subagent) above for the full account:

### Channel 1: UI rows (for the user)

| View | What it shows | Source |
| --- | --- | --- |
| Conversation | The Host's own "Context injection · dsh-subagent-default-model · `provider/model`" | the injected message's `source.summary`, rendered natively by `ContextInjectionRow` |
| Trajectory | A row "Current provider/model: `provider/model`" | the plugin's own `trajectory-subagent-model` definition (over the official `request/context` frame) |

> **The conversation row is drawn by the Host, not by this plugin.**
>
> Older versions hand-drew it with a plugin-owned node kind (`chat-subagent-model-notice`) plus a `conversation.chat.node` renderer. That workaround existed because DSH 0.1.7's `isVisibleChatNode()` hard-excluded `node.kind === "context"`; the current Host (0.2.2) only excludes `system-prompt`, so `context` is visible. And once an injection is a **real** injection (a `user/message` persisted into the session), the Host draws its native row for it — hand-drawing a second one would show the user two identical "context injection" rows. That whole hand-drawn path has therefore been removed.

### Channel 2: Prompt injection (for the subagent)

See the full description and sample text above. Implementation:

| Aspect | Behaviour |
| --- | --- |
| Value source | the `{provider, model}` returned by the `agent/request` waterfall **after** it settles (including a failover swap) |
| Injection point | the following `agent/pre-step`, where that step's message list is still mutable |
| Dedupe | an unchanged route injects nothing; a changed route replaces the stale line |
| Scope | a subagent reports **the route it is actually running on**; the main agent reports **the model its delegations will use** (see below) |
| Setting | `injectRouteContext`, on by default |
| Message source | `plugin:dsh-subagent-default-model` + `form: "notice"` + `summary` (v4 requires a producer-owned `source.kind`; the `form` must be one the Host knows or the row renders as a raw JSON dump) |

#### The main agent is told its DELEGATION target, not its own route

The main agent cannot read this plugin's settings, so "which model do your subagents run on?" has no answer in its context. It therefore receives one line describing the configured pool (with the strategy when there are several, e.g. `a/x / b/y (round-robin)`). It deliberately does **not** report the main agent's own provider/model — the main agent is not the one being routed, and repeating it would be noise.

That line is injected only when its content changes, and it **does not advance the round-robin cursor**: it is a report, and looking at it must not change which route the next delegation gets.

Dedupe survives restarts: besides the in-run memory record, it reads `session.deriveMessages()` — the session's own derived-history fold, i.e. what the model is sent — to see whether the same line is already there. In-memory tracking alone is not enough: a main conversation outlives many restarts, and appending a row on each one would pile up three or four identical notices in a single session (the failure `dsh-ldvh` shows in the wild).

> **The line only appears once the route is known.**
>
> | Situation | Behaviour | Why |
> | --- | --- | --- |
> | Step 1 (no request settled yet) | **silent, nothing injected** | `preStep()` runs before `buildRequest()`, so no settled route exists yet. Guessing from the dispatch-time seed produced labels that did not match reality — saying nothing is better |
> | A **single-step** subagent | **may receive no line at all** | The direct consequence above. This is deliberate, not a fault |
> | Only half the route is known (provider but no model) | not rendered | Avoids emitting `model=unknown`, which a model may repeat back as fact |
> | A **resumed** session, before this run requests | does not reuse the previous run's route | At that moment the session fold describes the **previous** run — older than the dispatch seed |
>
> From step 2 onward (once the route settles) the line appears normally and updates when the route changes.

> **The two channels do not replace each other**: UI rows never enter the model's context, and the prompt injection never appears in your UI.

## How it works

```text
request already carries agentOptions  → passed through untouched (this plugin never reads its settings)
else models[] has >=1 valid entry     → pick one from models[] by strategy (round-robin / random)
else model (+ provider) is non-empty  → use that single route
else                                  → no injection; the host inherits the parent-session route
```

The plugin wraps the host `ctx.subagents` service (`startActivation` on DSH 0.2.x, plus the legacy `start` / `startContinuable`), so it covers every delegation path — the built-in `subagent` tool, the agent-team `spawn_teammate` path, and any custom tool that calls the service without providing `agentOptions`.

`subagent_fork` is inside that wrapping too, but it is **not** injected by default: before injecting, the plugin reads the delegated provider's `inheritsParentContext`, and a channel advertising `true` (currently only `fork`) keeps the parent route unless `applyToForkChildren: true` is configured.

## License

This project is open-sourced under the [MIT License](LICENSE), copyright (c) 2026 LaoDing.

The MIT License grants anyone the freedom to deal in the Software without restriction, including using, copying, modifying, merging, publishing, distributing, sublicensing, and/or selling copies, provided that all copies or substantial portions retain the above copyright notice and this permission notice; the Software is provided "AS IS", without warranty of any kind. See [LICENSE](LICENSE) for the full text.
