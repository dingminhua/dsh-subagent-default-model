// Regression guard for the `@deepseek-ai/*` peer range contract.
//
// This plugin targets the DSH 0.1.7 line and later. The 0.1.7 line removed the
// `settingsScope` client service and the `settings.plugin.item` slot, deleted
// `SettingsProvider` / `installSettingsSection` from `@deepseek-ai/dsh-settings`,
// deleted the `agent/session-start` event, and made the plugin's own `Config`
// the settings surface. 0.1.6 and older hosts are no longer supported, so every
// peer range pins the `>=0.1.7-rc.1` floor.
//
// ── WHY THE CEILING IS `<0.5.0-0` ───────────────────────────────────────────
//
// The ceiling was `<0.2.0` while only the 0.1.7 line existed. That range is a
// trap, because the HOST does not evaluate it with default semver options.
// `@deepseek-ai/dsh-app-boot` checks every peer with:
//
//     semver.satisfies(runtimeVersion, range, { includePrerelease: true })
//
// `includePrerelease` DISABLES the prerelease-tuple rule, so `<0.2.0` admits
// `0.2.0-rc.1` (a prerelease below the bound) while the same range REJECTS the
// stable `0.2.0`. The practical result was the worst possible split: every
// 0.2.0 prerelease loaded the plugin, and the stable 0.2.0 release — the day it
// shipped — would have failed `evaluatePluginCompatibility`, made
// `loadProfileDirectory` throw for this bundle, and dropped the plugin
// (host AND client halves) into `skippedBundles` with a startup warning.
//
// `<0.3.0-0` stated that intent for the 0.2.x line, but it also excluded the
// whole 0.3.x line — including the running `0.3.0-rc.1` — once that line
// shipped.
//
// `0.4.0-rc.1` (installed 2026-12-27) changed the failure-event contract:
// `agent/request-error` was REMOVED and the loop now dispatches the broader
// `agent/request-finish` after every attempt. The plugin's failover listener
// was migrated to that event (with the 0.4.0 payload shape: `reason.failure` /
// `config.provider`), so the 0.4.x line is now admitted too. The ceiling is
// `<0.5.0-0`: admit 0.1.7+, the entire 0.2.x, 0.3.x and 0.4.x lines
// (prereleases and stable releases alike), and stop before 0.5.0. The `-0`
// suffix is still what excludes the NEXT line's prerelease (`0.5.0-rc.1`),
// which plain `<0.5.0` would admit under `includePrerelease`.
//
// The earlier version of this file modelled semver by hand with the
// prerelease-tuple rule ALWAYS on — i.e. with the host's actual options absent.
// It therefore asserted that `0.2.0-rc.1` must be rejected, which is the exact
// opposite of what the host does, and the guard passed while the real gate was
// already admitting 0.2.0 prereleases. The model below is fixed to the host's
// options, and prefers the real `semver` package when it resolves.

import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, sep } from "node:path";
import test from "node:test";
import vm from "node:vm";

import { HOST_HOMES, findRunningHostVersion, readFileFromAsar } from "../test-helpers/host-asar.mjs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const PEERS = Object.keys(pkg.peerDependencies ?? {});

/** The range every peer must declare: 0.1.7 floor, stop before 0.5.0. */
const EXPECTED_RANGE = /^>=\s*0\.1\.7-rc\.1\s*<\s*0\.5\.0-0$/;

/**
 * Every host version this plugin is actually developed against.
 *
 * The list MUST spell out each prerelease explicitly. `includePrerelease:
 * true` lets the range admit the whole `0.2.x` line, so a list that only
 * names `0.2.0-rc.2` and the stable `0.2.1` never asserts the exact
 * spelling of a real, running host — and a range that rejected only that one
 * spelling would still leave every guard here green.
 *
 * The list has gone stale four times (2.1.5, 2.1.6, 2.1.8, 2.1.10): each time
 * a host upgrade landed and the version was only discovered by reading the app
 * bundle. `the RUNNING host version must be admitted` below derives the
 * installed version from the app bundle itself, so a stale list fails the
 * suite instead of waiting to be noticed.
 *
 * `0.2.1-rc.4` and `0.2.1-rc.5` were both published before this plugin ran on
 * either, so BOTH are listed: the running-host check only pins whichever
 * version is installed on the current machine, and a machine still on rc.4
 * must not fail a suite that was already reviewed for it.
 *
 * `0.2.5-rc.1` used to sit at the end of this list and NEVER EXISTED — no
 * `@deepseek-ai/dsh*` package was ever published under it. It matched the peer
 * range (so nothing failed) and inflated the list with a version the plugin was
 * never reviewed against, which is the opposite of what the list is for. It was
 * removed when `0.2.2-rc.2` was added below.
 *
 * `0.2.2-rc.2` is the release that FLATTENED `SubagentActivationSpec` (nested
 * `request` → an interface that extends `SubagentStartRequest`). Listing the
 * version is what makes the guard fail loudly on a fresh host upgrade; it does
 * not by itself detect a contract change, which is why that one was found by
 * diffing the packed packages.
 *
 * `0.2.2-rc.3` was reviewed package by package: nothing under the
 * plugin-facing surface (`core`, `subagent`, `llm`, `settings`, `session`,
 * `boot`) changed except `package.json` versions, and every contract landmark
 * the plugin depends on sits at the SAME line as in rc.2. Adding the version
 * is still required — the guard asserts the list, not the peer range.
 *
 * `0.2.2-rc.4` is listed even though this machine never installed it: the list
 * records every host the plugin has been REVIEWED against, and a machine still
 * on rc.4 must not fail a suite that was already reviewed for it. Nothing
 * guards that for you — the running-host assertion below pins only the version
 * actually installed, so a skipped rc has no automatic check.
 *
 * rc.3 → rc.5 changed only web search plus one new failure code
 * (`CONTENT_REFUSED`); no agent, session, or subagent package changed across
 * the two releases, and every landmark below still sits at the rc.3 line.
 *
 * `0.2.3-alpha.1` … `0.2.3-alpha.4` and `0.3.0-alpha.1` are the intermediate
 * releases crossed by the 0.2.2-rc.5 → 0.3.0-rc.1 upgrade. The peer range
 * `<0.3.0-0` admitted all of them, so they were shippable hosts; the delta is
 * reviewed here guide by guide and they are listed as reviewed, not guessed.
 *
 * `0.3.0-rc.1` was reviewed guide by guide on 2026-12-13 (two real breaks:
 * the peer ceiling and `INVALID_TOOL_ARGUMENTS`, plus the `models` Remote
 * migration in the client). `0.3.0-rc.2` followed on 2026-12-14 with only
 * Computer-Use guides. `0.3.0-rc.3`/`rc.4`/`rc.5` (installed 2026-12-25) add
 * no new upgrade-guide directory beyond `v0.3.0-rc.2`, and the rc.5 source
 * still carries every landmark the plugin depends on; they are listed as
 * reviewed so a machine on any of those three hosts passes the same suite.
 *
 * `0.4.0-alpha.1` … `0.4.0-rc.1` (installed 2026-12-27) are the 0.4.x line
 * crossed by the 0.3.0-rc.5 → 0.4.0-rc.1 upgrade. ONE real break reaches this
 * plugin: from `0.4.0-alpha.1` the loop REMOVED `agent/request-error` and
 * dispatches `agent/request-finish` after every attempt, with the failure at
 * `reason.failure` and the provider at `config.provider`. The failover
 * listener was migrated to handle both events; the other host landmarks the
 * three capabilities rely on (`startActivation` flat spec, `agent.model.select`,
 * `agent.followup`, `agent/status`, `agent/pre-step` — unchanged) were checked
 * against the installed rc.1 source. All four releases are listed as reviewed.
 * `0.4.0-rc.1` is what runs here now.
 */
const ADMITTED_HOST_VERSIONS = [
	"0.2.0-rc.1", "0.2.0-rc.2", "0.2.0",
	"0.2.1-rc.1", "0.2.1-rc.2", "0.2.1-rc.3", "0.2.1-rc.4", "0.2.1-rc.5", "0.2.1",
	"0.2.2-rc.1", "0.2.2-rc.2", "0.2.2-rc.3", "0.2.2-rc.4", "0.2.2-rc.5",
	"0.2.3-alpha.1", "0.2.3-alpha.2", "0.2.3-alpha.3", "0.2.3-alpha.4",
	"0.3.0-alpha.1", "0.3.0-rc.1", "0.3.0-rc.2", "0.3.0-rc.3", "0.3.0-rc.4", "0.3.0-rc.5",
	"0.4.0-alpha.1", "0.4.0-alpha.2", "0.4.0-alpha.3", "0.4.0-rc.1", "0.4.0-rc.2"
];

/** The exact options `dsh-app-boot` passes to `semver.satisfies`. */
const HOST_SEMVER_OPTIONS = { includePrerelease: true };

// ── the real semver, when it happens to resolve ─────────────────────────────
//
// `semver` is what the host evaluates these ranges with, so when it is present
// it is the best available cross-check on the fallback below. It is NOT a
// declared dependency of this plugin: it reaches the tree only through npm's
// peer auto-install (root devDep `dsh-settings` -> `dsh-config-editor` ->
// peer `dsh-app-boot` -> dep `semver`). The guard therefore never REQUIRES it —
// the fallback is the authority, pinned by its own tests — and simply uses it
// for extra fidelity when the transitive install is there.
const realSemver = (() => {
	try {
		return createRequire(import.meta.url)("semver");
	} catch {
		return undefined;
	}
})();

/** Parse `1.2.3-alpha.4` into `{ parts:[1,2,3], pre:["alpha",4] }`. */
function parse(version) {
	const [core, ...rest] = String(version).trim().split("-");
	const parts = core.split(".").map(Number);
	const pre = rest.length > 0 ? rest.join("-").split(".") : [];
	return { parts, pre };
}

/** Compare two prerelease identifier lists per the semver spec. */
function comparePre(a, b) {
	if (a.length === 0 && b.length === 0) return 0;
	if (a.length === 0) return 1; // release > prerelease
	if (b.length === 0) return -1;
	for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
		const x = a[i];
		const y = b[i];
		if (x === undefined) return -1;
		if (y === undefined) return 1;
		const xn = /^\d+$/.test(x);
		const yn = /^\d+$/.test(y);
		if (xn && yn) {
			if (Number(x) !== Number(y)) return Number(x) < Number(y) ? -1 : 1;
		} else if (xn !== yn) {
			return xn ? -1 : 1; // numeric identifiers sort before alphanumeric
		} else if (x !== y) {
			return x < y ? -1 : 1;
		}
	}
	return 0;
}

/** Total order over two versions; -1 | 0 | 1. */
function compare(a, b) {
	const pa = parse(a);
	const pb = parse(b);
	for (let i = 0; i < 3; i += 1) {
		if (pa.parts[i] !== pb.parts[i]) return pa.parts[i] < pb.parts[i] ? -1 : 1;
	}
	return comparePre(pa.pre, pb.pre);
}

/**
 * Fallback evaluator replicating `semver.satisfies(range, version, { includePrerelease: true })`.
 *
 * The load-bearing difference from a default-options model: with
 * `includePrerelease` there is **no prerelease-tuple rule**. A prerelease
 * version is compared against each comparator by the plain total order, so
 * only the bound's own ordering matters. That is why `<0.2.0` ADMITS
 * `0.2.0-rc.1` (`0.2.0-rc.1` sorts below `0.2.0`) while rejecting the stable
 * `0.2.0` — the inversion the previous version of this file asserted backwards.
 *
 * Handles a comparator set of `>=` / `>` / `<` / `<=` / `=` terms joined by
 * whitespace, and `||` alternation — which is exactly the grammar the peer
 * ranges in `package.json` use. Any other operator (`^`, `~`, `x`-ranges,
 * hyphen ranges) THROWS rather than answering, because a hand-rolled
 * reimplementation of caret/tilde desugaring is itself a source of wrong
 * answers: an earlier draft of this fallback silently reported `false` for
 * every `^`/`~` range. Throwing keeps the guarantee that this evaluator either
 * agrees with node-semver or is obviously unable to answer.
 */
function satisfiesFallback(range, version) {
	const groups = String(range).split("||").map((group) => group.trim()).filter(Boolean);
	return groups.some((group) => {
		const comparators = group.split(/\s+/).filter(Boolean).map((token) => {
			const m = /^(>=|<=|>|<|=)?(.*)$/.exec(token);
			const op = m[1] ?? "";
			const bound = m[2];
			if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(bound)) {
				throw new Error(`satisfiesFallback cannot evaluate comparator ${JSON.stringify(token)}; use the real semver package`);
			}
			return { op, version: bound };
		});
		return comparators.every(({ op, version: cv }) => {
			const cmp = compare(version, cv);
			switch (op) {
				case ">=": return cmp >= 0;
				case ">": return cmp > 0;
				case "<=": return cmp <= 0;
				case "<": return cmp < 0;
				case "=":
				case "": return cmp === 0;
				default: throw new Error(`satisfiesFallback does not implement the "${op}" operator`);
			}
		});
	});
}

/** Evaluate one range the way the HOST does: through the real semver when present. */
function satisfies(range, version) {
	return realSemver === undefined
		? satisfiesFallback(range, version)
		: realSemver.satisfies(version, range, HOST_SEMVER_OPTIONS);
}

// ── tests ───────────────────────────────────────────────────────────────────

// The authoritative evaluator is the cross-validated fallback above, NOT the
// `semver` package. `semver` is deliberately NOT a declared dependency of this
// plugin: it reaches the tree only as a transitive auto-install (root devDep
// `dsh-settings` -> `dsh-config-editor` -> peer `dsh-app-boot` -> dep `semver`).
// Gating CI on an undeclared transitive would break the build the day npm's peer
// resolution changes, and this repository's convention is that tests are
// self-contained. So `semver` is used as an opportunistic FIDELITY cross-check:
// when present it validates the fallback against the host's own library, and
// when absent the assertions still run on the fallback — which is only trusted
// because `test/fallbackAgreement` below pins its semantics to the host's.

test("the fallback implements the HOST's includePrerelease semantics, not bare semver", () => {
	// This is the exact bug class the previous version of this file embodied: it
	// modelled the prerelease-tuple rule as always on and therefore asserted the
	// OPPOSITE of what the host does. Pin both inverted rows directly on the
	// fallback, so the guard holds even with no `semver` package in the tree.
	const oldRange = ">=0.1.7-rc.1 <0.2.0";
	assert.equal(
		satisfiesFallback(oldRange, "0.2.0-rc.1"),
		true,
		"with includePrerelease the old <0.2.0 ceiling ADMITS 0.2.0-rc.1 (a prerelease sorts below the bound)"
	);
	assert.equal(
		satisfiesFallback(oldRange, "0.2.0"),
		false,
		"and it REJECTS stable 0.2.0 — the P0 inversion the bare-options model got backwards"
	);
	// The ceiling actually adopted must behave the other way round.
	const adopted = ">=0.1.7-rc.1 <0.5.0-0";
	assert.equal(satisfiesFallback(adopted, "0.2.0"), true, "the adopted ceiling admits stable 0.2.0");
	assert.equal(satisfiesFallback(adopted, "0.3.0-rc.1"), true, "the adopted ceiling admits the 0.3.0 line");
	assert.equal(satisfiesFallback(adopted, "0.4.0-rc.1"), true, "the adopted ceiling admits the 0.4.0 prerelease");
	assert.equal(satisfiesFallback(adopted, "0.5.0-rc.1"), false, "the -0 suffix still refuses the next line's prerelease");
});

test("the fallback agrees with the real semver when that package is available", () => {
	// Fidelity check, not the authority: `semver.satisfies(v, r,
	// { includePrerelease: true })` is literally what `dsh-app-boot` runs, so an
	// agreement here means the fallback speaks the host's dialect. Skipped with a
	// printed note when the transitive install is absent, so a missing optional
	// cross-check is visible rather than silently assumed.
	if (realSemver === undefined) {
		console.log("# note: semver is not installed; fallback semantics are pinned by the test above");
		return;
	}
	const ranges = [
		">=0.1.7-rc.1 <0.2.0",
		">=0.1.7-rc.1 <0.3.0",
		">=0.1.7-rc.1 <0.3.0-0",
		">=0.1.7-rc.1 <0.4.0-0",
		">=0.1.7-rc.1 <0.5.0-0",
		"0.1.7-rc.1",
		">0.1.7",
		"<=0.2.0",
		">=0.1.7-rc.1",
		">=0.1.7-rc.1 <0.2.0 || >=0.3.0 <0.4.0"
	];
	const versions = [
		"0.1.6", "0.1.7-alpha.1", "0.1.7-rc.1", "0.1.7-rc.2", "0.1.7", "0.1.8-rc.1",
		"0.1.8", "0.2.0-rc.1", "0.2.0-rc.2", "0.2.0", "0.2.1", "0.2.5-rc.1",
		"0.3.0-rc.1", "0.3.0", "0.3.1", "0.4.0-rc.1", "0.4.0", "0.4.1", "0.5.0-rc.1", "0.5.0", "1.0.0"
	];
	for (const range of ranges) {
		for (const version of versions) {
			assert.equal(
				satisfiesFallback(range, version),
				realSemver.satisfies(version, range, HOST_SEMVER_OPTIONS),
				`fallback disagreed with semver for range ${range} at version ${version}`
			);
		}
	}
});

test("the fallback refuses grammar it does not implement instead of answering", () => {
	// A wrong boolean is worse than an exception: the previous hand-modelled
	// evaluator answered confidently and was wrong about the very case that
	// mattered. Caret/tilde/x-ranges must therefore throw.
	for (const range of ["^0.1.7-rc.1", "~1.2.3", "1.x"]) {
		assert.throws(
			() => satisfiesFallback(range, "1.2.3"),
			/satisfiesFallback/,
			`${range} is outside the fallback's grammar and must throw`
		);
	}
});

test("every declared @deepseek-ai peer pins the 0.1.7-rc.1 floor and the 0.5.0 ceiling", () => {
	assert.ok(PEERS.length > 0, "expected at least one declared peer");
	for (const peer of PEERS) {
		const range = pkg.peerDependencies[peer];
		assert.match(
			range,
			EXPECTED_RANGE,
			`${peer} must declare >=0.1.7-rc.1 <0.5.0-0 (0.1.7 floor, admit the whole 0.2.x, 0.3.x and 0.4.x lines)`
		);
	}
});

test("the range admits the 0.1.7 floor and later releases on that line", () => {
	const range = pkg.peerDependencies["@deepseek-ai/dsh-settings"];
	for (const version of ["0.1.7-rc.1", "0.1.7-rc.2", "0.1.7", "0.1.8", "0.1.9"]) {
		assert.equal(satisfies(range, version), true, `expected ${version} to satisfy the peer range`);
	}
});

test("REGRESSION: the whole 0.2.x line is admitted, stable release included", () => {
	// This is the P0 the `<0.2.0` ceiling caused. Under the host's
	// `includePrerelease: true` options the old range admitted 0.2.0
	// PRERELEASES but rejected the stable `0.2.0`, so shipping 0.2.0 would have
	// dropped this bundle into `skippedBundles`. Every 0.2.x spelling that can
	// become the running host version must be admitted.
	//
	// `0.2.1-rc.1` is listed explicitly because it IS a shippable runtime: DSH
	// Desktop 0.2.1-rc.1 ran this plugin in the field. The older list jumped from
	// `0.2.0-rc.2` straight to the stable `0.2.1`, so the exact spelling of a
	// real, running host was never asserted — a regression that rejected only
	// `0.2.1-rc.1` would have left this guard green.
	//
	// `0.2.1-rc.2` was added after DSH Desktop moved to it: the same lesson,
	// re-learned. `0.2.1-rc.3` was added after the next host upgrade, and it
	// is the version this plugin is running against right now. Every host
	// version this plugin is actually developed against belongs in this list
	// the moment it becomes the running host.
	const range = pkg.peerDependencies["@deepseek-ai/dsh-settings"];
	for (const version of ADMITTED_HOST_VERSIONS) {
		assert.equal(
			satisfies(range, version),
			true,
			`expected ${version} to satisfy the peer range (a stable 0.2.0 host must load this plugin)`
		);
	}
});

test("the range excludes the next major line, prereleases included", () => {
	const range = pkg.peerDependencies["@deepseek-ai/dsh-settings"];
	// `0.5.0-rc.1` is why the ceiling is `<0.5.0-0`: plain `<0.5.0` would admit
	// it under `includePrerelease`, silently widening support to an unreviewed line.
	for (const version of ["0.5.0-rc.1", "0.5.0", "0.5.1", "1.0.0"]) {
		assert.equal(satisfies(range, version), false, `expected ${version} to be excluded`);
	}
});

test("the HOST's own evaluator accepts this manifest, when its source is readable", async (t) => {
	// Run the HOST's real `evaluatePluginCompatibility` rather than re-modelling
	// its rule. Two things must be handled honestly, because an earlier version
	// of this test got BOTH wrong and passed while asserting nothing:
	//
	//   1. READING THE SOURCE. The host lives inside `app.asar`, which plain Node
	//      ESM cannot import (`ERR_MODULE_NOT_FOUND` — an asar is one archive file,
	//      not a directory). Worse, the module's own bare imports (`semver`, …)
	//      would not resolve even from an extracted copy. So rather than import
	//      it, READ THE TEXT of the evaluator and exercise it with a tiny
	//      `vm` sandbox whose imports we satisfy ourselves.
	//   2. REPORTING THE SKIP. If the host cannot be found, the test must SKIP
	//      LOUDLY (`t.skip`), never `return` — a silent return is counted as a
	//      pass and inflates the suite's apparent coverage.
	//
	// The host's own gate is what rejected the earlier review's false alarm:
	// `semver.satisfies(v, range)` WITHOUT `{ includePrerelease: true }` says
	// `0.2.1-rc.1` is unsatisfied, which reads as a broken peer range. The host
	// passes that option, so the range was fine.
	const homes = HOST_HOMES;

	const evaluator = findHostEvaluator(homes);
	if (evaluator === void 0) {
		// Loud, not silent: the skip is visible in the test name output.
		t.skip("no DSH installation found (set DSH_APP_BOOT to an app.asar to enable this check)");
		return;
	}

	// `unmetRequirements` is the host's judgement. `engines.dsh` wins when
	// present; otherwise every dsh peer must satisfy the runtime version.
	// The list must contain the version this plugin is ACTUALLY developed
	// against: `0.2.1-rc.3` is the shipping DSH Desktop at the time of
	// writing, and asserting only "some 0.2.x" is what let the list go stale
	// before.
	const unmetRequirements = evaluator;
	for (const runtime of ["0.1.7-rc.1", "0.2.0-rc.2", "0.2.1-rc.1", "0.2.1-rc.2", "0.2.1-rc.3", "0.2.1"]) {
		const unmet = unmetRequirements(pkg, runtime);
		assert.deepEqual(
			unmet,
			{},
			`the host must accept this manifest on ${runtime}, got ${JSON.stringify(unmet)}`
		);
	}

	// And it must still REJECT the shape this guard exists to prevent: a range
	// that drops exactly one 0.2.x spelling.
	const narrow = {
		name: pkg.name,
		version: pkg.version,
		peerDependencies: { "@deepseek-ai/dsh-settings": ">=0.1.7-rc.1 <0.2.0 || >=0.2.0 <0.2.1-0 || >=0.2.1 <0.3.0-0" }
	};
	assert.notDeepEqual(
		unmetRequirements(narrow, "0.2.1-rc.1"),
		{},
		"a range that rejects 0.2.1-rc.1 must be reported as unmet"
	);
});

test("the RUNNING host version must be admitted by the peer range", async (t) => {
	// The list of host versions this plugin is developed against has gone stale
	// TWICE (2.1.5, 2.1.6): a host upgrade landed, the plugin kept working, and
	// the version nobody had asserted was the version actually running. Both
	// times the gap was closed by hand, in the same commit as the upgrade — a
	// ritual, and rituals are exactly what a busy week drops.
	//
	// So the running host now CHECKS ITSELF IN. The installed DSH Desktop
	// version is read out of the app bundle, and two things are asserted:
	//
	//   1. the peer range admits it (the host would otherwise drop this bundle
	//      into `skippedBundles` — the plugin AND its settings card vanish);
	//   2. it is spelled out in `ADMITTED_HOST_VERSIONS`, so the explicit
	//      prerelease list cannot drift away from reality either.
	//
	// Without a host on this machine the check SKIPS LOUDLY. A silent skip
	// would be the same "passes while asserting nothing" failure this file has
	// already fixed twice.
	const homes = HOST_HOMES;

	const running = findRunningHostVersion(homes);
	if (running === undefined) {
		t.skip("no DSH installation found (set DSH_APP_BOOT to an app.asar to enable this check)");
		return;
	}

	const range = pkg.peerDependencies["@deepseek-ai/dsh-settings"];
	assert.equal(
		satisfies(range, running),
		true,
		`the running host ${running} must satisfy the peer range ${range}`
	);
	assert.equal(
		ADMITTED_HOST_VERSIONS.includes(running),
		true,
		`the running host ${running} must be listed in ADMITTED_HOST_VERSIONS (the explicit prerelease list)`
	);
});

/**
 * Locate and extract the host's `unmetRequirements` implementation.
 *
 * Reads `dsh-app-boot` out of an already-extracted tree when present, else
 * straight out of an `app.asar`. The asar is parsed HERE, by hand, because the
 * previous version shelled out to the `asar` npm package — which is not a
 * dependency of this repo, so `require.resolve("asar")` always threw, the catch
 * swallowed it, and this test silently skipped on every machine. That is the
 * same "passes while asserting nothing" failure the skip-not-return fix was
 * supposed to end, one layer down. An asar header is trivial to read: a 16-byte
 * preamble, then a UTF-8 JSON directory tree, then the raw file bytes.
 *
 * Returns a `(manifest, runtime) => unmet` function evaluated in a `vm`
 * sandbox, or `undefined` when no host source can be read at all.
 *
 * @param {readonly string[]} homes - candidate app.asar paths, or a plugin dir.
 * @returns {((manifest: object, runtime: string) => object)|undefined} the evaluator.
 */
function findHostEvaluator(homes) {
	const relative = join("dsh", "node_modules", "@deepseek-ai", "dsh-app-boot", "lib", "index.js");
	const sources = [];
	for (const home of homes) {
		try {
			if (existsSync(home) && statSync(home).isDirectory()) {
				// An already-extracted tree (the review workflow uses these).
				const direct = join(home, relative);
				if (existsSync(direct)) sources.push(readFileSync(direct, "utf8"));
				continue;
			}
			if (!home.endsWith(".asar")) continue;
			const source = readFileFromAsar(home, relative.split(sep).join("/"));
			if (source !== undefined) sources.push(source);
		} catch {
			// Different layout, corrupt archive, or unreadable file; keep looking.
		}
	}
	for (const source of sources) {
		const fn = extractUnmetRequirements(source);
		if (fn !== void 0) return fn;
	}
	return undefined;
}


/**
 * Pull `unmetRequirements` out of the host bundle and wire it to the real semver.
 *
 * The host bundles that function together with its helpers; rather than
 * re-implement the rule, take the function's own source text and run it in a
 * sandbox that supplies exactly the names it closes over.
 *
 * @param {string} source - `dsh-app-boot/lib/index.js` text.
 * @returns {((manifest: object, runtime: string) => object)|undefined} evaluator.
 */
function extractUnmetRequirements(source) {
	const start = source.indexOf("function unmetRequirements(");
	if (start < 0) return undefined;
	// Brace-match to the end of the function body.
	let depth = 0;
	let index = source.indexOf("{", start);
	const from = index;
	for (; index < source.length; index += 1) {
		if (source[index] === "{") depth += 1;
		else if (source[index] === "}") {
			depth -= 1;
			if (depth === 0) break;
		}
	}
	const body = source.slice(start, index + 1);
	const helpers = ["objectOf$1", "satisfies"].map((name) => {
		const at = source.indexOf(`function ${name}(`);
		if (at < 0) return "";
		let d = 0;
		let i = source.indexOf("{", at);
		for (; i < source.length; i += 1) {
			if (source[i] === "{") d += 1;
			else if (source[i] === "}") {
				d -= 1;
				if (d === 0) break;
			}
		}
		return source.slice(at, i + 1);
	});
	if (helpers.some((text) => text === "")) return undefined;
	const sandbox = vm.createContext({ semver: createRequire(import.meta.url)("semver") });
	vm.runInContext(`${helpers.join("\n")}\n${body}\n`, sandbox);
	const candidate = sandbox.unmetRequirements;
	if (typeof candidate !== "function") return undefined;
	return (manifest, runtime) => JSON.parse(JSON.stringify(candidate(manifest, runtime)));
}

test("pre-floor 0.1.7 prereleases are excluded (alpha < rc.1)", () => {
	// The pin is `>=0.1.7-rc.1`, so earlier prereleases of the SAME tuple are
	// below the floor and correctly rejected — support starts at rc.1 exactly.
	const range = pkg.peerDependencies["@deepseek-ai/dsh-settings"];
	for (const version of ["0.1.7-alpha.1", "0.1.7-alpha.2", "0.1.7-beta.1"]) {
		assert.equal(satisfies(range, version), false, `expected ${version} to be below the floor`);
	}
});

test("the range excludes pre-0.1.7 hosts (removed APIs)", () => {
	const range = pkg.peerDependencies["@deepseek-ai/dsh-settings"];
	for (const version of ["0.1.5-rc.1", "0.1.5-rc.2", "0.1.6-alpha.1", "0.1.6", "0.1.2-alpha.1"]) {
		assert.equal(satisfies(range, version), false, `expected ${version} (pre-0.1.7) to be excluded`);
	}
});

test("HOST SEMANTICS: includePrerelease is what a bare-options model gets wrong", () => {
	// The previous test file modelled the prerelease-tuple rule as always on and
	// therefore asserted `0.2.0-rc.1` must be REJECTED by `<0.2.0`. With the
	// host's actual options it is ADMITTED. Pin that difference through
	// `satisfies()` — the same evaluator the range assertions above use, whether
	// it resolves to the real `semver` or the fallback (`satisfiesFallback` is
	// pinned independently by the earlier test, so this holds either way).
	const oldRange = ">=0.1.7-rc.1 <0.2.0";
	assert.equal(
		satisfies(oldRange, "0.2.0-rc.1"),
		true,
		"under includePrerelease the old <0.2.0 ceiling ADMITTED 0.2.0-rc.1"
	);
	assert.equal(
		satisfies(oldRange, "0.2.0"),
		false,
		"under includePrerelease the old <0.2.0 ceiling REJECTED stable 0.2.0 — the P0"
	);
});
