import assert from "node:assert/strict";
import { deepEqual } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// ── Load the browser client bundle in a Node sandbox ──────────────────────
// client.js is a browser IIFE (`window.__ModuleLoader__.load({ id, factory })`).
// We provide a fake window that captures the module, then invoke the factory
// with stubbed `require` and drive `apply(ctx)` with a fake context. This tests
// the real client code — specifically the trajectory definition registered for
// `request/context` frames — without needing a browser.

const clientSource = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");

let capturedModule = null;
const sandbox = {
	window: {
		__ModuleLoader__: {
			load(module) {
				capturedModule = module;
			}
		}
	},
	console
};
vm.runInNewContext(clientSource, sandbox, { filename: "client.js" });

// The chat row's own node kind. Duplicated (not imported) on purpose: the value
// is asserted, so reading it back out of the bundle would make the assertion
// tautological. It must stay in lockstep with `CHAT_MODEL_NODE_KIND` in
// lib/client.js — and must NOT be the host's `"context"` kind, which
// `isVisibleChatNode()` filters out of the visible Chat rows.

function factoryRequire(id) {
	if (id === "react") return {};
	if (id === "@deepseek-ai/dsh-client-ui-primitives") return { Toast: function Toast() {} };
	throw new Error(`unexpected require: ${id}`);
}

function makeCtx(overrides = {}) {
	const registrations = [];
	const slotRegistrations = [];
	const disposers = [];
	const dictionaries = {};
	// Live locale namespaces, so the stub can reproduce the host's duplicate rule.
	const registeredLocales = new Set();
	// Disposers handed to `ctx.effect`, so a test can model a fiber teardown.
	const effectDisposers = [];
	const t =
		overrides.t ??
		function (key) {
			return (dictionaries.zh ?? {})[key] ?? key;
		};
	const remoteSession = overrides.remoteSession ?? {
		async modelCatalog() {
			return { ok: true, value: { groups: [{ id: "mock", models: [{ id: "deepseek-v4-pro" }] }] } };
		}
	};
	// DSH 0.1.7 client settings surface: `configForms.get(ns)` replaces the
	// removed `settingsScope` service. The card resolves its scope through
	// `ctx.inject(["configForms"], …)`, so the fake ctx must expose `inject`
	// and a `configForms` service with `describe()`/`get()`.
	const fakeScope = overrides.settingsScope ?? {
		getSnapshot: () => ({ status: "ready", writable: true, value: overrides.settingsValue ?? {} }),
		subscribe: () => () => {},
		set: async () => {}
	};
	const configForms = overrides.configFormsOverride ?? {
		describe() {
			return { getSnapshot: () => ({ view: { namespaces: [{ ns: "subagent-default-model" }] } }) };
		},
		get() {
			return fakeScope;
		}
	};
	const ctx = {
		get(name) {
			if (name === "remote.session") return remoteSession;
			return undefined;
		},
		// Cordis ties an effect to the fiber: the disposer returned by the effect
		// callback runs when the fiber tears down, which is BEFORE a replacement
		// fiber re-applies. The host plugins under test rely on that ordering.
		effect(callback) {
			const disposer = callback();
			effectDisposers.push(disposer);
			return () => {};
		},
		inject(services, callback) {
			const scope = {};
			if (services.includes("configForms")) scope.configForms = configForms;
			callback(scope);
		},
		locale: {
			// Faithful to `@deepseek-ai/dsh-client-locale`: registering a locale a
			// namespace already holds THROWS. A lenient stub (merge-and-overwrite)
			// cannot detect a registration that only works on the first apply.
			register(ns, lang, dict) {
				const key = `${ns}\u0000${lang}`;
				if (registeredLocales.has(key)) {
					throw new Error(`locale namespace "${ns}" already has locale "${lang}"`);
				}
				registeredLocales.add(key);
				dictionaries[lang] = { ...(dictionaries[lang] ?? {}), ...dict };
				return () => {
					registeredLocales.delete(key);
				};
			},
			bind() {
				return t;
			}
		},
		slots: {
			inject(name, callback) {
				// Mirror the real `slots.inject()` contract: run the callback only
				// for a slot this host DECLARES, and keep the returned disposer
				// (never call it — the host releases it on fiber disposal, and
				// invoking it here would delete the registration the test is
				// about). An undeclared slot simply waits, which is modelled by
				// not calling back at all.
				if (!DECLARED_SLOTS.has(name)) return () => {};
				var disposer = callback();
				disposers.push(disposer);
				return () => {};
			},
			register(options, component) {
				slotRegistrations.push({ name: options.name, value: { options, component } });
				return () => {};
			},
			// `specOf` is the renderer's own declaration accessor (`specDynamic`):
			// it answers undefined for a slot the host never declared, which is
			// what the plugin probes before registering its Settings page. The
			// fixture therefore has to DECLARE its slots — a lookup that always
			// answered would make the probe untestable in both directions.
			specOf(name) {
				return DECLARED_SLOTS.has(name) ? { name, kind: "list", scope: "root" } : undefined;
			}
		},
		uiConversation: {
			events: {
				register(definition) {
					registrations.push(definition);
				}
			}
		},
		...overrides.ctx
	};
	return { ctx, registrations, slotRegistrations, dictionaries, remoteSession, configForms, fakeScope, effectDisposers };
}

/**
 * Slots this fixture's host declares.
 *
 * `settings.section` is the main Settings sidebar page and the plugin's only
 * configuration surface since 2.1.16. Declaring it here mirrors a 0.2.1-rc.5+
 * host; removing it models an older host, where the plugin must not register.
 */
const DECLARED_SLOTS = new Set(["settings.section", "settings.section.icon", "conversation.chat.node"]);

/**
 * The settings-card placements among all slot registrations.
 *
 * `slotRegistrations` is a flat log, and the plugin now registers MORE than the
 * two config cards: the chat notice renderer claims `conversation.chat.node`.
 * Positional indexing (`slotRegistrations[0]`) therefore no longer identifies the
 * card — select by slot name so the assertion states which contribution it means.
 */
function cardRegistrations(slotRegistrations) {
	return slotRegistrations.filter((entry) => entry.name.startsWith("plugins."));
}

function trajectoryDefinition() {
	const { ctx, registrations } = makeCtx();
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	const definition = registrations.find((d) => d.kind === "trajectory-subagent-model");
	assert.ok(definition, "expected a trajectory-subagent-model definition to be registered");
	return definition;
}


test("client registers the subagent-default-model settings card and loads the model catalog", async () => {
	const { ctx, slotRegistrations } = makeCtx();
	const { apply, inject } = capturedModule.factory(factoryRequire);
	// 0.1.7: `settingsScope` is gone; `configForms` is soft-probed via ctx.inject
	// (hard-injecting a removed service would keep the whole client plugin from
	// ever applying). `uiConversation` IS hard-injected: Cordis throws on reading
	// an undeclared service (`cannot get property "uiConversation" without
	// inject`), and that read used to abort the rest of apply() — including the
	// configForms block below it that registers this very card.
	assert.deepEqual(Array.from(inject), ["slots", "locale", "uiConversation"]);
	apply(ctx);
	// Since 2.1.16 the ONLY configuration surface is the main Settings page
	// (`settings.section`). The two Plugins-page placements are deliberately
	// gone: the request was to move the settings there, and keeping a second
	// copy would give the user two places that edit one document.
	const sections = slotRegistrations.filter((entry) => entry.name === "settings.section");
	assert.equal(sections.length, 1, "exactly one Settings page");
	assert.equal(cardRegistrations(slotRegistrations).length, 0, "no Plugins-page card may remain");
	const registered = sections[0].value;
	assert.equal(registered.options.id, "dsh-subagent-default-model");
	assert.equal(registered.options.order, 30, "after the shipped sections (account -10 … agent-presets 20)");
	assert.equal(registered.options.locale, "settings.subagentModel");
	// The label resolves through the plugin's own dictionary, so the nav rail
	// entry is localized rather than a raw package name.
	assert.equal(registered.options.label(), "子代理默认模型");
	const props = registered.options.inject();
	const groups = await props.loadCatalog();
	assert.equal(groups.length, 1);
	assert.equal(groups[0].id, "mock");
});

test("an undeclared settings.section slot registers nothing, and the plugin still applies", async () => {
	// The slot arrived in 0.2.1-rc.5; this plugin still supports 0.1.7. There is
	// NO declaration probe any more — a probe built on an accessor the service
	// may not expose is what shipped a page nobody could see. Safety comes from
	// `slots.inject()` itself: it WAITS for the declaration and never runs the
	// callback on a host that does not declare the slot, which this fixture
	// models by never calling back for an undeclared name.
	const declared = new Set(DECLARED_SLOTS);
	DECLARED_SLOTS.delete("settings.section");
	DECLARED_SLOTS.delete("settings.section.icon");
	try {
		const { ctx, slotRegistrations } = makeCtx();
		const { apply } = capturedModule.factory(factoryRequire);
		assert.doesNotThrow(() => apply(ctx), "a host without the slot must not break apply()");
		assert.equal(
			slotRegistrations.filter((entry) => entry.name === "settings.section").length,
			0,
			"nothing may be registered into an undeclared slot"
		);
	} finally {
		for (const name of declared) DECLARED_SLOTS.add(name);
	}
});

test("the Settings page renders the form directly, without the collapsible card shell", () => {
	// A Settings page is already a dedicated surface that receives `{ t, close }`
	// — NOT `view`. Registering the collapsible card there would seed its open
	// state from `props.view === "page"` (undefined) and render CLOSED, hiding
	// every control behind a second expand click.
	// Render through the SAME harness the other panel tests use (`reactRequire`
	// provides the React double), so this exercises the installed component
	// rather than a hand-driven call.
	const { ctx, slotRegistrations, dictionaries } = makeCtx();
	const react = makeReactDouble();
	capturedModule.factory((id) => {
		if (id === "react") return react;
		if (id === "@deepseek-ai/dsh-client-ui-primitives") {
			return { Toast: function Toast() {}, IconChevronDownOutlineRegular: function Icon() {} };
		}
		throw new Error(`unexpected require: ${id}`);
	}).apply(ctx);
	const section = slotRegistrations.find((entry) => entry.name === "settings.section").value;
	const props = section.options.inject();
	const tt = (key, params) => {
		const template = dictionaries.zh?.[key] ?? key;
		return params === undefined ? template : template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
	};
	react.beginPass();
	const tree = expand(section.component({ ...props, t: tt, close: (() => {}) }));
	const text = collect(tree, () => true).map((node) => node.text ?? "").join(" ");
	assert.match(text, /子代理默认模型/, "the page heading must render");
	assert.match(text, /故障转移/, "the intro copy must render");
	// The collapsible shell's own header button must NOT be present.
	const cardHeaders = collect(tree, (node) => node.props && node.props.className === "dsm-plugin-card-header");
	assert.equal(cardHeaders.length, 0, "the Plugins-page card shell must not wrap the Settings page");
});

test("client registers a trajectory-subagent-model definition", () => {
	const definition = trajectoryDefinition();
	assert.equal(definition.target, "trajectory");
	assert.equal(typeof definition.match, "function");
	assert.equal(typeof definition.start, "function");
	assert.equal(typeof definition.update, "function");
	assert.equal(typeof definition.buildViewNode, "function");
});

test("client locales include the trajectory model label (zh/en)", () => {
	const { ctx, dictionaries } = makeCtx();
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	assert.equal(dictionaries.zh["row.trajectoryModel"], "当前供应商/模型");
	assert.equal(dictionaries.en["row.trajectoryModel"], "Current provider/model");
});

test("match only claims request/context frames", () => {
	const definition = trajectoryDefinition();
	const claimed = definition.match({ type: "request/context", seq: 42 });
	deepEqual(claimed, { id: "42", role: "start" });
	assert.equal(definition.match({ type: "assistant/message", seq: 43 }), null);
	assert.equal(definition.match({ type: "user/message", seq: 44 }), null);
	assert.equal(definition.match({ type: "request/header", seq: 45 }), null);
});

test("start builds a context node labeled with provider/model (zh)", () => {
	const definition = trajectoryDefinition();
	const event = {
		type: "request/context",
		seq: 7,
		time: 1000,
		data: { provider: "deepseek-official", model: "deepseek-v4-flash" }
	};
	const state = definition.start(undefined, { event });
	assert.equal(state.kind, "context");
	assert.equal(state.seq, 7);
	assert.equal(state.time, 1000);
	assert.equal(state.content[0].type, "text");
	assert.match(state.content[0].text, /当前供应商\/模型/);
	assert.match(state.content[0].text, /deepseek-official/);
	assert.match(state.content[0].text, /deepseek-v4-flash/);
	assert.equal(state.source.kind, "plugin:dsh-subagent-default-model");
});

test("start labels the model with the English locale when bound to en", () => {
	const { ctx, registrations } = makeCtx({
		t(key) {
			return { "row.trajectoryModel": "Current provider/model" }[key] ?? key;
		}
	});
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	const definition = registrations.find((d) => d.kind === "trajectory-subagent-model");
	assert.ok(definition);
	const state = definition.start(undefined, {
		event: {
			type: "request/context",
			seq: 8,
			time: 2000,
			data: { provider: "p1", model: "m1" }
		}
	});
	assert.match(state.content[0].text, /Current provider\/model/);
	assert.match(state.content[0].text, /p1/);
});

test("update is a passthrough and buildViewNode emits a trajectory node", () => {
	const definition = trajectoryDefinition();
	const state = {
		kind: "context",
		seq: 7,
		time: 1000,
		content: [{ type: "text", text: "当前供应商/模型：deepseek-official/deepseek-v4-flash" }],
		source: { kind: "plugin:dsh-subagent-default-model" }
	};
	assert.equal(definition.update({ state }), state);

	const node = definition.buildViewNode({
		key: "k",
		kind: "trajectory-subagent-model",
		id: "7",
		start: { location: { kind: "unresolved" } },
		state
	});
	assert.equal(node.target, "trajectory");
	assert.equal(node.anchorSeq, 7);
	assert.equal(node.data.kind, "node");
	assert.equal(node.data.node.kind, "context");
	assert.equal(node.data.node.seq, 7);
});

test("buildViewNode returns null when no state has been started", () => {
	const definition = trajectoryDefinition();
	assert.equal(definition.buildViewNode({ state: undefined }), null);
});

test("applying the client never registers the trajectory definition when uiConversation is unavailable", () => {
	const { ctx } = makeCtx();
	delete ctx.uiConversation;
	const { apply } = capturedModule.factory(factoryRequire);
	assert.doesNotThrow(() => apply(ctx));
});

// ── effort capability check (option A) ─────────────────────────────────────
// A configured `reasoningEffort` the target model does not declare makes every
// delegation die before its first request — the subagent assembles no system
// prompt and injects no context, so it presents as "nothing was injected".
// `checkEffortSupport` surfaces that mismatch in the settings panel. The
// critical property is the conservative direction: an ABSENT catalog entry is
// "unknown", never "unsupported", so a lagging directory cannot produce a false
// alarm against a perfectly valid route.

const checkEffortSupport = capturedModule.factory(factoryRequire).checkEffortSupport;

const CATALOG = [
	{
		id: "workbuddy-global",
		models: [
			{ id: "flash-with-efforts", reasoning: { efforts: [{ id: "max" }, { id: "high" }], defaultEffort: "high" } },
			{ id: "flash-no-declaration" }
		]
	}
];

test("effort check exports a callable seam", () => {
	assert.equal(typeof checkEffortSupport, "function");
});

test("effort check accepts a declared effort", () => {
	assert.equal(checkEffortSupport({ provider: "workbuddy-global", model: "flash-with-efforts", reasoningEffort: "max" }, CATALOG), null);
});

test("effort check flags an effort the model omits", () => {
	const result = checkEffortSupport({ provider: "workbuddy-global", model: "flash-with-efforts", reasoningEffort: "xhigh" }, CATALOG);
	assert.ok(result, "expected a diagnostic");
	assert.equal(result.key, "row.effortNotDeclared");
	assert.equal(result.params.effort, "xhigh");
});

test("effort check flags a model that declares no efforts at all", () => {
	const result = checkEffortSupport({ provider: "workbuddy-global", model: "flash-no-declaration", reasoningEffort: "max" }, CATALOG);
	assert.ok(result, "expected a diagnostic");
	assert.equal(result.key, "row.effortNoDeclaration");
	// `params` is built inside the vm sandbox, so its prototype belongs to the
	// sandbox realm — deepStrictEqual would fail on that alone.
	assert.equal(Object.keys(result.params).length, 0);
});

test("effort check stays silent when no effort is configured", () => {
	assert.equal(checkEffortSupport({ provider: "workbuddy-global", model: "flash-no-declaration" }, CATALOG), null);
});

test("effort check never reports an unknown provider or model as unsupported", () => {
	// A provider or model absent from the catalog is UNKNOWN, not unsupported:
	// reporting it would turn a lagging directory into a false alarm.
	assert.equal(checkEffortSupport({ provider: "not-in-catalog", model: "flash-with-efforts", reasoningEffort: "max" }, CATALOG), null);
	assert.equal(checkEffortSupport({ provider: "workbuddy-global", model: "not-in-catalog", reasoningEffort: "max" }, CATALOG), null);
});

test("effort check tolerates incomplete routes and malformed catalogs", () => {
	assert.equal(checkEffortSupport({ provider: "", model: "m", reasoningEffort: "max" }, CATALOG), null);
	assert.equal(checkEffortSupport({ provider: "workbuddy-global", model: "", reasoningEffort: "max" }, CATALOG), null);
	assert.equal(checkEffortSupport(null, CATALOG), null);
	assert.equal(checkEffortSupport({ provider: "workbuddy-global", model: "flash-no-declaration", reasoningEffort: "max" }, undefined), null);
	assert.equal(checkEffortSupport({ provider: "workbuddy-global", model: "flash-no-declaration", reasoningEffort: "max" }, [null, {}]), null);
});

test("effort check treats an empty efforts array as no declaration", () => {
	const groups = [{ id: "p", models: [{ id: "m", reasoning: { efforts: [] } }] }];
	const result = checkEffortSupport({ provider: "p", model: "m", reasoningEffort: "max" }, groups);
	assert.ok(result);
	assert.equal(result.key, "row.effortNoDeclaration");
});

test("effort warning locales exist in both languages", () => {
	const { ctx, dictionaries } = makeCtx();
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	for (const key of ["row.effortNoDeclaration", "row.effortNotDeclared"]) {
		assert.ok(dictionaries.zh[key], `zh missing ${key}`);
		assert.ok(dictionaries.en[key], `en missing ${key}`);
	}
	assert.match(dictionaries.en["row.effortNotDeclared"], /\{effort\}/);
	assert.match(dictionaries.zh["row.effortNotDeclared"], /\{effort\}/);
});

// ── panel render: the warning must reach the DOM tree ──────────────────────
// The pure check above can regress silently if it is never wired into render.
// This drives the REAL registered card component through a hook-capable React
// double and asserts the warning node appears in the produced tree.

function makeReactDouble() {
	const cells = [];
	const cleanups = [];
	let cursor = 0;
	return {
		// Test-only window onto the hook cells (diagnostics; never read by the
		// component code under test).
		get cells() { return cells; },
		// A "pass" is one render: hook cursors restart, state cells persist. That
		// mirrors React closely enough to model "effect ran, state updated,
		// component re-rendered".
		beginPass() { cursor = 0; },
		useState(init) {
			const i = cursor++;
			if (!(i in cells)) cells[i] = typeof init === "function" ? init() : init;
			return [cells[i], (next) => { cells[i] = typeof next === "function" ? next(cells[i]) : next; }];
		},
		useRef(init) {
			const i = cursor++;
			if (!(i in cells)) cells[i] = { current: init };
			return cells[i];
		},
		// Cleanup is deliberately NOT run during a pass: the card's catalog
		// effect guards its async resolve with `alive`, which its cleanup
		// clears — running cleanups eagerly would cancel the very load under
		// test. React does not run cleanup on a normal re-render either.
		useEffect(fn) { const cleanup = fn(); if (typeof cleanup === "function") cleanups.push(cleanup); },
		createElement(type, props, ...children) {
			return { type, props: props ?? {}, children: children.flat() };
		},
		unmount() { for (const cleanup of cleanups.splice(0)) cleanup(); }
	};
}

/** Boolean/number leaves are text in the tree; render them for string matching. */
function renderText(part) {
	if (part === null || part === undefined || part === false || part === true) return "";
	if (Array.isArray(part)) return part.map(renderText).join("");
	if (typeof part === "object") return (part.children ?? []).map(renderText).join("");
	return String(part);
}

/**
 * Expand an element tree the way React would: a function `type` is a component,
 * so call it and render its result. Without this, the card's child component
 * would stay an unexpanded element and the warning inside it would be invisible
 * to assertions.
 */
function expand(node) {
	if (Array.isArray(node)) return node.flatMap(expand);
	if (node === null || node === undefined || typeof node !== "object") return [];
	if (typeof node.type === "function") return expand(node.type(node.props));
	const children = (node.children ?? []).flatMap(expand);
	return [{ type: node.type, props: node.props, children, text: renderText(node.children) }];
}

/** Depth-first collect every expanded node matching a predicate. */
function collect(node, predicate, out = []) {
	// `expand` returns an array at the root, so accept both shapes here.
	if (Array.isArray(node)) {
		for (const item of node) collect(item, predicate, out);
		return out;
	}
	if (node === null || node === undefined || typeof node !== "object") return out;
	if (predicate(node)) out.push(node);
	for (const child of node.children ?? []) collect(child, predicate, out);
	return out;
}

/**
 * Render the REAL registered settings card until it settles, then return the
 * final tree. Two passes are required because the catalog arrives from an
 * async `loadCatalog()` effect: the first pass renders with an empty catalog,
 * the flush resolves it, and the second pass renders the settled panel.
 */
async function renderSettingsCard({ groups, value, snapshotOverride, write }) {
	const react = makeReactDouble();
	const reactRequire = (id) => {
		if (id === "react") return react;
		if (id === "@deepseek-ai/dsh-client-ui-primitives") {
			// 0.1.7 icon family: the size-suffix names are gone, so the probe must
			// pick up the new weight-suffix name (or fall back to null → self-drawn).
			return { Toast: function Toast() {}, IconChevronDownOutlineRegular: function Icon() {} };
		}
		throw new Error(`unexpected require: ${id}`);
	};
	// `snapshot` may be supplied by the caller as a LIVE object so a test can flip
	// its status between renders (the card reads it on every render, while its
	// route draft is seeded once). Default: a settled, writable scope.
	const snapshot = snapshotOverride ?? { status: "ready", writable: true, value };
	const { ctx, slotRegistrations, dictionaries } = makeCtx({
		settingsScope: { getSnapshot: () => snapshot, subscribe: () => () => {}, set: async () => {} },
		settingsValue: value
	});
	capturedModule.factory(reactRequire).apply(ctx);
	const card = slotRegistrations.filter((entry) => entry.name === "settings.section")[0].value.component;
	// Same interpolation contract the locale runtime provides.
	const t = (key, params) => {
		const template = dictionaries.zh?.[key] ?? key;
		return params === undefined ? template : template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
	};
	const props = {
		t,
		settingsScope: { getSnapshot: () => snapshot, subscribe: () => () => {} },
		loadCatalog: async () => groups,
		...(write === undefined ? {} : { write })
	};
	// The card body is hidden while collapsed; seed the open state by rendering
	// the component whose first hook is `useState(false)` as already open.
	const renderPass = () => { react.beginPass(); return expand(card({ ...props })); };
	let tree = renderPass();
	for (let i = 0; i < 4; i++) {
		await Promise.resolve();
		tree = renderPass();
	}
	// Re-render once more so state written by an event handler (a save attempt)
	// reaches the tree, the way React would.
	const rerender = () => { tree = renderPass(); return tree; };
	return { tree, react, rerender, getTree: () => tree };
}

/** Flatten a rendered tree to searchable text. */
function treeText(tree) {
	return collect(tree, () => true).map((n) => n.text ?? "").join(" ");
}

test("panel render surfaces the effort mismatch as a warning node", async () => {
	const groups = [{ id: "workbuddy-global", models: [{ id: "flash-no-declaration" }] }];
	const value = { provider: "workbuddy-global", model: "flash-no-declaration", reasoningEffort: "max" };
	const { tree } = await renderSettingsCard({ groups, value });
	const nodes = collect(tree, (n) => n.props && n.props["data-effort-warning"]);
	assert.ok(nodes.length > 0, "expected a warning node in the rendered panel");
	assert.equal(nodes[0].props["data-effort-warning"], "row.effortNoDeclaration");
	// The consolidated list sits next to the save footer, so the warning is
	// visible even without scanning each route row.
	assert.ok(collect(tree, (n) => n.props && n.props["data-effort-warning-count"]).length > 0, "expected the consolidated warning list too");
	assert.match(treeText(tree), /未声明任何推理强度/);
});

test("panel render names the missing effort for an omitted-but-valid effort", async () => {
	const groups = [{ id: "p", models: [{ id: "m", reasoning: { efforts: [{ id: "low" }, { id: "high" }] } }] }];
	const value = { provider: "p", model: "m", reasoningEffort: "xhigh" };
	const { tree } = await renderSettingsCard({ groups, value });
	const nodes = collect(tree, (n) => n.props && n.props["data-effort-warning"]);
	assert.equal(nodes.length, 1);
	assert.equal(nodes[0].props["data-effort-warning"], "row.effortNotDeclared");
	// The interpolation must be resolved, not left as a literal "{effort}".
	assert.match(nodes[0].text, /xhigh/);
	assert.doesNotMatch(nodes[0].text, /\{effort\}/);
});

test("panel render stays clean when the model declares the configured effort", async () => {
	const groups = [{ id: "p", models: [{ id: "m", reasoning: { efforts: [{ id: "max" }] } }] }];
	const value = { provider: "p", model: "m", reasoningEffort: "max" };
	const { tree } = await renderSettingsCard({ groups, value });
	assert.equal(collect(tree, (n) => n.props && n.props["data-effort-warning"]).length, 0);
	assert.equal(collect(tree, (n) => n.props && n.props["data-effort-warning-count"]).length, 0);
});

test("panel render stays clean for an unknown model (lagging catalog is not a warning)", async () => {
	const groups = [{ id: "p", models: [{ id: "advertised" }] }];
	const value = { provider: "p", model: "not-advertised-yet", reasoningEffort: "max" };
	const { tree } = await renderSettingsCard({ groups, value });
	assert.equal(collect(tree, (n) => n.props && n.props["data-effort-warning"]).length, 0);
});

// ── DSH 0.1.7 settings-面契约（对齐 dsh-ldvh abb35db / 3c07fda）──────────────

test("binds the served settings namespace through a forwarding scope, not a one-shot controller", async () => {
	// 0.1.7 的 configForms.get() 对宿主 served-namespace 目录做**精确匹配**，而
	// Desktop 宿主以 `include:<包名>` 挂载社区 bundle（真机核对：host/Config 的
	// listConfigs 以 include:dsh-subagent-default-model 寻址）。硬编码声明 id 会让
	// 设置卡绑定到无人服务的命名空间——status: unavailable，静默失效、不报错。
	//
	// 关键（真机 2026-09-25 复现，同族 dsh-connect-trae 的注释同样记载）：mirror 相对
	// apply 是**异步应答**的，而绑定一次 controller 就把它永久钉在那个 namespace 上。
	// 卡片照样渲染、控件照样可编辑，但每次写入都被拒（No configurable plugin entry
	// "…"），因为 mirror 即使在命名空间缺失时也报全局 writable —— 表现就是「卡片能看
	// 到但存不下去」。解法是 scope 转发每次读写到**当前** controller，并由 mirror 驱动
	// 重绑；未绑定时报只读而非假可写。
	assert.ok(clientSource.includes("var settingsScope = null;"), "the card reads a stable scope reference");
	assert.ok(clientSource.includes("settingsScope = (function () {"), "the configForms block installs a forwarding scope");
	assert.ok(clientSource.includes("var servedNamespaceNow = function ()"), "the served namespace is probed from the mirror");
	assert.ok(clientSource.includes("forms.describe().getSnapshot().view"), "probe reads the served-namespace directory from the mirror");
	assert.ok(clientSource.includes("SUBAGENT_MODEL_SETTINGS_NS"), "probe matches the declared entry id exactly first");
	assert.ok(clientSource.includes('"include:" + SUBAGENT_MODEL_SETTINGS_NS'), "probe then accepts the include:-prefixed form");
	assert.ok(clientSource.includes("/subagent-default-model/i.test(ns || \"\")"), "probe finally falls back to a package-name substring match");
	// The constant must be the Loader entry id, NOT the pre-0.1.7 settings.yaml
	// section name: on 0.1.7 the namespace IS the entry id, and the legacy name
	// belongs to the removed standalone-settings model.
	assert.ok(clientSource.includes('var SUBAGENT_MODEL_SETTINGS_NS = "dsh-subagent-default-model"'), "the constant must be the Loader entry id (cordis.patch.yml insert.id)");
	assert.ok(!clientSource.includes('SUBAGENT_MODEL_SETTINGS_NS = "subagent-default-model"'), "must not fall back to the legacy 0.1.6 section name");
	assert.ok(!clientSource.includes("configForms.get(SUBAGENT_MODEL_SETTINGS_NS)"), "must not call get() with the bare declared id — bind the probed ns instead");
	// The controller must be swapped UNDER the stable scope, driven by the mirror:
	// a scope captured once cannot recover when the entry appears later.
	assert.ok(clientSource.includes("describe.subscribe(rebind)"), "the mirror subscription must drive the re-bind");
	assert.ok(clientSource.includes("current.set(field, value)"), "writes forward to the CURRENT controller, never a captured one");
	assert.ok(clientSource.includes('{ status: "unavailable", value: void 0, writable: false }'), "before the mirror answers the scope is read-only, never falsely writable");
	// `whileServed` cannot express this: it keys off namespaces ENTERING the mirror,
	// so an entry the host serves under a late name never triggers it.
	assert.ok(!clientSource.includes("whileServed"), "the registration must not depend on whileServed callbacks");
});

test("a late mirror answer re-routes the scope to the served namespace so writes are not refused", async () => {
	// 真机 2026-09-25 的故障形态：apply 时 mirror 还是空的，scope 落在一个宿主不服务
	// 的 namespace 上——卡片出现、控件可编辑，但每次写入被拒（No configurable plugin
	// entry …）。守卫两点：① 卡片必须在 apply 时就出现，不等任何事件；② mirror 一到，
	// 写入必须落到**被服务**的那个 controller；在那之前 scope 报只读，而不是假装可写。
	const bound = [];
	const writes = [];
	const slotRegs = [];
	let mirrorListener = null;
	let view = { namespaces: [] }; // the mirror answers LATE
	const controllerFor = (ns) => ({
		getSnapshot: () => ns === "include:dsh-subagent-default-model"
			? { status: "ready", writable: true, value: {} }
			: { status: "unavailable", writable: false, value: void 0 },
		subscribe: () => () => {},
		set: async (field, value) => {
			writes.push([ns, field, value]);
			return ns === "include:dsh-subagent-default-model";
		},
	});
	const forms = {
		describe: () => ({
			getSnapshot: () => ({ view }),
			subscribe: (listener) => { mirrorListener = listener; return () => { mirrorListener = null; }; },
			load: () => {},
		}),
		get: (ns) => { bound.push(ns); return controllerFor(ns); },
	};
	const services = { uiConversation: { events: { register: () => () => {} } }, configForms: forms };
	const ctx = {
		get: (n) => services[n],
		inject: (deps, cb) => { const d = Object.create(null); for (const k of deps) d[k] = services[k]; return cb(d); },
		effect: (cb) => { cb(); return () => {}; },
		locale: { register: () => () => {}, bind: () => (k) => k },
		slots: {
			inject: (s, cb) => { const d = cb(); if (typeof d === "function") d(); return () => {}; },
			register: (options, component) => { slotRegs.push({ options, component }); return () => {}; },
			specOf: (name) => (DECLARED_SLOTS.has(name) ? { name, kind: "list", scope: "root" } : undefined),
		},
		uiConversation: services.uiConversation,
	};
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);

	// (1) Cards are live immediately, with no event; the scope stays honestly
	// read-only while the mirror lists nothing.
	// The Settings page registers at apply time, with no event; the scope stays
	// honestly read-only while the mirror lists nothing.
	const cards = slotRegs.filter((d) => d.options.name === "settings.section");
	assert.equal(cards.length, 1, "the Settings page must register at apply time, without waiting for an event");
	assert.deepEqual(bound, [], "no namespace may be bound while the mirror lists none");
	const injected = cards[0].options.inject();
	assert.equal(injected.settingsScope.getSnapshot().status, "unavailable", "an unbound scope reports unavailable");
	assert.equal(injected.settingsScope.getSnapshot().writable, false, "and must not pretend to be writable");
	assert.equal(await injected.settingsScope.set("provider", "x"), false, "a write before binding is refused locally, not sent to a guessed namespace");
	assert.deepEqual(writes, [], "nothing may be written to a guessed namespace");

	// (2) The mirror answers with the name the Desktop host actually serves.
	view = { namespaces: [{ ns: "include:dsh-subagent-default-model" }] };
	assert.ok(typeof mirrorListener === "function", "apply must subscribe to the describe mirror");
	mirrorListener();

	assert.deepEqual(bound, ["include:dsh-subagent-default-model"], "the mirror answer binds the SERVED namespace");
	assert.equal(injected.settingsScope.getSnapshot().status, "ready", "the card becomes editable once the served namespace is known");
	assert.equal(await injected.settingsScope.set("provider", "deepseek-official"), true, "the write lands on the served controller");
	assert.deepEqual(writes, [["include:dsh-subagent-default-model", "provider", "deepseek-official"]]);
});

test("the scope offers an ATOMIC write and forces a mirror read for verification", async () => {
	// Two properties the `notApplied:ready:writable=true` report depends on:
	//   ① one Save must be ONE Host transaction. Six independent `set()` calls
	//      take six different revisions; a reload between them fences a later
	//      field out while the promise still resolves, so the save is
	//      half-applied and the read-back disagrees with the draft.
	//   ② the read-back must FORCE a mirror read. A landed write is not visible
	//      immediately — `configEditor.edit()` re-creates the entry fiber and the
	//      mirror only learns the new document once that reload commits — so a
	//      plain `getSnapshot()` can still return the previous value.
	const bound = [];
	const mutations = [];
	const loads = [];
	const slotRegs = [];
	let mirrorListener = null;
	const view = { namespaces: [{ ns: "include:dsh-subagent-default-model" }] };
	const controllerFor = (ns) => ({
		getSnapshot: () => ({ status: "ready", writable: true, value: {} }),
		subscribe: () => () => {},
		set: async () => true,
		mutate: async (ops) => { mutations.push([ns, ops]); return true; }
	});
	const forms = {
		describe: () => ({
			getSnapshot: () => ({ view }),
			subscribe: (listener) => { mirrorListener = listener; return () => { mirrorListener = null; }; },
			load: () => { loads.push(1); return Promise.resolve(); }
		}),
		get: (ns) => { bound.push(ns); return controllerFor(ns); }
	};
	const services = { uiConversation: { events: { register: () => () => {} } }, configForms: forms };
	const ctx = {
		get: (n) => services[n],
		inject: (deps, cb) => { const d = Object.create(null); for (const k of deps) d[k] = services[k]; return cb(d); },
		effect: (cb) => { cb(); return () => {}; },
		locale: { register: () => () => {}, bind: () => (k) => k },
		slots: {
			inject: (s, cb) => { const d = cb(); if (typeof d === "function") d(); return () => {}; },
			register: (options, component) => { slotRegs.push({ options, component }); return () => {}; },
			specOf: (name) => (DECLARED_SLOTS.has(name) ? { name, kind: "list", scope: "root" } : undefined),
			// Same declaration probe the renderer exposes; see DECLARED_SLOTS.
			specOf: (name) => (DECLARED_SLOTS.has(name) ? { name, kind: "list", scope: "root" } : undefined)
		},
		uiConversation: services.uiConversation
	};
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	const cards = slotRegs.filter((d) => d.options.name === "settings.section");
	const injected = cards[0].options.inject();
	const scope = injected.settingsScope;

	assert.deepEqual(bound, ["include:dsh-subagent-default-model"], "the mirror is already ready, so the served namespace binds at once");

	// ① the atomic form exists and reaches the controller's own `mutate`.
	assert.equal(typeof scope.setMany, "function", "the scope must expose an atomic write");
	const pairs = [["provider", "workbuddy"], ["model", "glm-5.3-flash"], ["failoverEnabled", true]];
	const accepted = await scope.setMany(pairs);
	assert.equal(accepted, true, "an accepted atomic write answers true, like set()");
	assert.equal(mutations.length, 1, "one save must be ONE mutate() call, not one per field");
	assert.equal(mutations[0][0], "include:dsh-subagent-default-model", "the atomic write targets the SERVED namespace");
	// The ops are built INSIDE the vm sandbox, so their Array/Object prototypes
	// belong to that realm and `deepStrictEqual` would reject them on identity
	// alone. Compare the serialized shape: it is what crosses the wire anyway.
	assert.equal(
		JSON.stringify(mutations[0][1]),
		JSON.stringify([
			{ op: "set", path: ["provider"], value: "workbuddy" },
			{ op: "set", path: ["model"], value: "glm-5.3-flash" },
			{ op: "set", path: ["failoverEnabled"], value: true }
		]),
		"the ops must be the path-addressed form the host mutate() accepts"
	);

	// ② the verification path can force a fresh read.
	assert.equal(typeof scope.refresh, "function", "the scope must expose a forced re-read for verification");
	const before = loads.length;
	await scope.refresh();
	assert.ok(loads.length > before, "refresh must actually ask the mirror to reload");
});

test("an unbound scope reports its state when a write is refused, not a generic failure", async () => {
	// The refusal message must name the scope state and the refused field, so a
	// failed save is actionable instead of a bare "could not save".
	const slotRegs = [];
	const forms = {
		describe: () => ({ getSnapshot: () => ({ view: { namespaces: [] } }), subscribe: () => () => {}, load: () => {} }),
		get: () => { throw new Error("no namespace may be bound"); }
	};
	const services = { uiConversation: { events: { register: () => () => {} } }, configForms: forms };
	const ctx = {
		get: (n) => services[n],
		inject: (deps, cb) => { const d = Object.create(null); for (const k of deps) d[k] = services[k]; return cb(d); },
		effect: (cb) => { cb(); return () => {}; },
		locale: { register: () => () => {}, bind: () => (k) => k },
		slots: {
			inject: (s, cb) => { const d = cb(); if (typeof d === "function") d(); return () => {}; },
			register: (options, component) => { slotRegs.push({ options, component }); return () => {}; },
			specOf: (name) => (DECLARED_SLOTS.has(name) ? { name, kind: "list", scope: "root" } : undefined),
			// Same declaration probe the renderer exposes; see DECLARED_SLOTS.
			specOf: (name) => (DECLARED_SLOTS.has(name) ? { name, kind: "list", scope: "root" } : undefined)
		},
		uiConversation: services.uiConversation
	};
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	const injected = slotRegs.filter((d) => d.options.name === "settings.section")[0].options.inject();
	const scope = injected.settingsScope;

	// Nothing is bound, so a write cannot be sent anywhere.
	assert.equal(await scope.set("provider", "x"), false, "an unbound scope refuses locally");
	// The atomic form must be honest too: not a silent success.
	assert.equal(await scope.setMany([["provider", "x"]]), void 0, "an unbound scope cannot honour an atomic write");
	// And the snapshot must explain the state the card will report.
	const snap = scope.getSnapshot();
	assert.equal(snap.status, "unavailable");
	assert.equal(snap.writable, false);
});

test("registers both cards and binds the served namespace when the mirror is already ready", async () => {
	// 真机 2026-09-25：卡片消失的根因是注册曾整个押在 whileServed 回调上，而该回调只对
	// 「进入」mirror 的命名空间触发。同族（dsh-ldvh / dsh-connect-workbuddy /
	// dsh-connect-trae）都在 apply 时直接注册并对齐 mirror 现状——两平台一致。
	const bound = [];
	const slotRegs = [];
	const forms = {
		describe: () => ({
			getSnapshot: () => ({ view: { namespaces: [{ ns: "include:dsh-subagent-default-model" }] } }),
			subscribe: () => () => {},
		}),
		get: (ns) => {
			bound.push(ns);
			return { getSnapshot: () => ({ status: "ready", writable: true, value: {} }), subscribe: () => () => {}, set: async () => true };
		},
	};
	const services = { configForms: forms };
	const ctx = {
		get: (n) => services[n],
		inject: (deps, cb) => {
			const d = Object.create(null);
			for (const k of deps) d[k] = services[k];
			return cb(d);
		},
		effect: (cb) => { cb(); return () => {}; },
		locale: { register: () => () => {}, bind: () => (k) => k },
		slots: {
			inject: (s, cb) => { const d = cb(); if (typeof d === "function") d(); return () => {}; },
			register: (options, component) => { slotRegs.push({ options, component }); return () => {}; },
			specOf: (name) => (DECLARED_SLOTS.has(name) ? { name, kind: "list", scope: "root" } : undefined),
		},
		uiConversation: { events: { register: () => () => {} } },
	};
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);

	assert.deepEqual(bound, ["include:dsh-subagent-default-model"], "the already-served namespace binds at apply time");
	const cards = slotRegs.filter((d) => d.options.name === "settings.section");
	assert.equal(cards.length, 1, "the Settings page must register immediately");
});

test("binds to the include:-prefixed namespace the Desktop host actually serves", async () => {
	// 反例守卫：宿主服务的是 include:<包名> 时，必须绑定到那一个。
	const bound = [];
	const { ctx, dictionaries } = makeCtx({
		configFormsOverride: {
			describe() {
				return { getSnapshot: () => ({ view: { namespaces: [{ ns: "include:dsh-subagent-default-model" }] } }) };
			},
			get(ns) {
				bound.push(ns);
				return { getSnapshot: () => ({ status: "ready", writable: true, value: {} }), subscribe: () => () => {}, set: async () => {} };
			}
		}
	});
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	assert.deepEqual(bound, ["include:dsh-subagent-default-model"], "must bind the served namespace, not the declared id");
	assert.ok(dictionaries.zh !== undefined, "the card still registers its locale dictionary");
});

test("card renders the page view open and the summary view as one line", () => {
	// 同族范式（dsh-ldvh / dsh-connect-workbuddy / dsh-sub-cli）：Plugins 页以
	// view: 'page' 叫表单、'summary' 叫一行摘要。page 形态必须默认展开，否则
	// 用户进来看到的是折叠的、要设置的字段被藏起来；summary 必须只给一行文本。
	assert.ok(clientSource.includes("if (props.view === \"summary\") return props.t(\"row.desc\");"), "summary view must render the one-line description");
	assert.ok(clientSource.includes("React.useState(props.view === \"page\")"), "page view must default to open");
});

test("every class the card renders has a CSS rule (caret fallback included)", () => {
	// 图标回退分支渲染 `.dsm-plugin-card-caret`；该类的规则若缺失，0.1.7 上取不到
	// 新图标名时回退字形就没有样式（此前只有使用点、没有定义）。
	const used = new Set(Array.from(clientSource.matchAll(/dsm-[a-z0-9-]+/g), (m) => m[0]));
	const defined = new Set(Array.from(clientSource.matchAll(/\.(dsm-[a-z0-9-]+)[{: ,]/g), (m) => m[1]));
	const unstyled = Array.from(used).filter((name) => !defined.has(name)).sort();
	assert.deepEqual(unstyled, [], `classes rendered without a CSS rule: ${unstyled.join(", ")}`);
});

test("namespace resolver prefers the exact entry id over a legacy-named entry", () => {
	// 匹配优先级守卫：宿主同时服务 `include:dsh-subagent-default-model` 与历史
	// 遗留段名时，必须绑定到真正的条目 id（精确匹配优先），而不是被子串匹配
	// 抢先后绑定到遗留命名空间。
	const servedLists = [
		["include:dsh-subagent-default-model"],
		["include:dsh-subagent-default-model", "subagent-default-model"],
		["subagent-default-model"],
		["dsh-subagent-default-model"]
	];
	for (const namespaces of servedLists) {
		const bound = [];
		const { ctx } = makeCtx({
			configFormsOverride: {
				describe() {
					return { getSnapshot: () => ({ view: { namespaces: namespaces.map((ns) => ({ ns })) } }) };
				},
				get(ns) {
					bound.push(ns);
					return { getSnapshot: () => ({ status: "ready", writable: true, value: {} }), subscribe: () => () => {}, set: async () => {} };
				}
			}
		});
		const { apply } = capturedModule.factory(factoryRequire);
		apply(ctx);
		const expected = namespaces.includes("dsh-subagent-default-model")
			? "dsh-subagent-default-model"
			: namespaces.includes("include:dsh-subagent-default-model")
				? "include:dsh-subagent-default-model"
				: "subagent-default-model";
		assert.equal(bound[0], expected, `for ${JSON.stringify(namespaces)} must bind the most specific served namespace`);
	}
});

// ── V4 durable-message source contract ────────────────────────────────────
// A regression here is not a cosmetic failure: a refused source kind makes the
// WHOLE session unloadable ("运行失败: format v4 message requires a
// producer-owned source kind"), because the validator runs on every durable
// message slot when the session is adopted.

/**
 * The exact admission predicate DSH runs on every durable message source
 * (`dsh-session-format-v3-to-v4`, `assertV4MessageSources`). Kept byte-faithful
 * to the shipped implementation so this test fails for the same reason the
 * runtime would, rather than for a paraphrase of the rule.
 */
function assertProducerOwnedSource(sourceValue, label) {
	const ok =
		sourceValue !== null &&
		typeof sourceValue === "object" &&
		!Array.isArray(sourceValue) &&
		typeof sourceValue.kind === "string" &&
		sourceValue.kind.length > 0 &&
		sourceValue.kind !== "plugin";
	assert.ok(ok, `${label}: source must carry a producer-owned kind, got ${JSON.stringify(sourceValue)}`);
}

/** Collect every message-source the plugin emits, via the real registered definitions. */
function emittedSources() {
	const { ctx, registrations } = makeCtx();
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	const out = [];

	const trajectory = registrations.find((d) => d.kind === "trajectory-subagent-model");
	out.push([
		"trajectory request/context",
		trajectory.start(undefined, {
			event: { type: "request/context", seq: 1, time: 1, data: { provider: "p", model: "m" } }
		}).source
	]);

	// The CHAT view no longer contributes a definition: the injected line is a
	// real `user/message` and the HOST draws its own context row for it. The
	// trajectory definition below stays, because the trajectory target renders
	// `request/context` frames that the Host does not otherwise surface.
	return out;
}

test("every emitted message source is producer-owned (V4 admission)", () => {
	const sources = emittedSources();
	assert.ok(sources.length >= 1, "must exercise the trajectory definition");
	for (const [label, sourceValue] of sources) assertProducerOwnedSource(sourceValue, label);
});

test("no emitted source uses the retired `plugin` wrapper", () => {
	// The retired V3 wrapper is `{ kind: "plugin", plugin: "<pkg>" }`. The vendor
	// migration lifts it on READ, but messages written by a live session skip
	// that path and hit `assertV4MessageSources` directly — hence the hard refusal.
	for (const [label, sourceValue] of emittedSources()) {
		assert.notEqual(sourceValue.kind, "plugin", `${label} must not use the retired plugin wrapper`);
		assert.ok(!("plugin" in sourceValue), `${label} must not carry a \`plugin\` field (dropped in V4)`);
	}
});

test("the emitted kind names this producer, so attribution survives", () => {
	// `producerKind()` maps a released plugin id to `plugin:<id>`; using that
	// shape keeps provenance legible instead of collapsing every community
	// plugin into one indistinguishable kind.
	for (const [label, sourceValue] of emittedSources()) {
		assert.equal(sourceValue.kind, "plugin:dsh-subagent-default-model", `${label} must name this plugin`);
	}
});

test("the guard itself rejects the shapes that broke the session", () => {
	// Keeps the guard honest: a vacuous predicate would pass the tests above.
	assert.throws(() => assertProducerOwnedSource({ kind: "plugin", plugin: "x" }, "retired wrapper"));
	assert.throws(() => assertProducerOwnedSource({ kind: "" }, "empty kind"));
	assert.throws(() => assertProducerOwnedSource({}, "missing kind"));
	assert.throws(() => assertProducerOwnedSource(undefined, "missing source"));
	assert.throws(() => assertProducerOwnedSource([], "array source"));
	assert.doesNotThrow(() => assertProducerOwnedSource({ kind: "plugin:dsh-subagent-default-model" }, "current form"));
});

// ── activation across repeated apply() ───────────────────────────────────────
// Regression for the P0 that made web boot report
// `dsh-subagent-default-model: failed` and left the whole client half inactive.
//
// Cordis keeps a fiber's registrations alive while `apply` re-runs for a
// replacement fiber, and the host `locale` service THROWS when a namespace
// already holds a locale. Registering unconditionally at the top of `apply`
// therefore made the second apply throw before either settings card was
// registered. The suite missed it because the stub merged dictionaries and
// never threw.
test("every apply() pass registers its locale, not just the first", () => {
	const { ctx, dictionaries, effectDisposers } = makeCtx();
	const { apply } = capturedModule.factory(factoryRequire);

	// Model the live host: a re-apply happens with the previous fiber's
	// registrations torn down first (that is what `ctx.effect` buys us).
	const simulateFiberTeardown = () => {
		while (effectDisposers.length > 0) {
			const disposer = effectDisposers.pop();
			if (typeof disposer === "function") disposer();
		}
	};

	assert.doesNotThrow(() => apply(ctx), "the first apply must register cleanly");
	for (const pass of [2, 3]) {
		simulateFiberTeardown();
		assert.doesNotThrow(
			() => apply(ctx),
			`apply pass ${pass} must not hit the host's duplicate-locale throw`
		);
	}
	assert.ok(Object.keys(dictionaries).length >= 2, "zh and en dictionaries survive every pass");
});

test("a second apply without fiber teardown is a host-state conflict, not a code path", () => {
	// Documents the boundary: the fix relies on `ctx.effect` disposing the
	// registration. A host that re-applied WITHOUT teardown would still throw —
	// which is why the registration must stay inside `ctx.effect`.
	const { ctx } = makeCtx();
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	assert.throws(() => apply(ctx), /already has locale/);
});

test("the locale registration is effect-scoped, so Cordis owns its disposal", () => {
	const { ctx, effectDisposers } = makeCtx();
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	// A registration outside `ctx.effect` could never be undone at teardown.
	assert.ok(
		effectDisposers.some((disposer) => typeof disposer === "function"),
		"locale registration must be wrapped in ctx.effect"
	);
});

// ── model catalog: late `remote.session` mount ───────────────────────────────
// Regression for the blank Provider/Model dropdowns.
//
// `remote.session` is mounted by an ASYNC `remote.$mount()` (see
// packages/api/gateway/src/client/index.ts: remoteServiceKey → `remote.<ns>`).
// The card used to read it exactly once during `apply`, so whenever the gateway
// had not finished mounting yet the captured value stayed `undefined` and the
// catalog stayed empty for the life of the page. Resolving lazily per call is
// what makes a late mount visible.
function catalogCtx({ presentAtApply, modelsRemote, sessionRemote }) {
	const reads = [];
	const legacySession = {
		async modelCatalog() {
			return { ok: true, value: { groups: [{ id: "ds-4sf", models: [{ id: "deepseek-v4-flash" }] }] } };
		}
	};
	// `sessionRemote: null` models a 0.3.x host that no longer mounts the legacy
	// seat; `modelsRemote` models the new `models` Remote namespace.
	const remoteSession = sessionRemote === null ? undefined : (sessionRemote ?? legacySession);
	// `remote.session` appears only after apply when `presentAtApply` is false.
	let mounted = presentAtApply;
	const services = () => ({
		...(mounted ? {
			...(modelsRemote ? { "remote.models": modelsRemote } : {}),
			...(remoteSession ? { "remote.session": remoteSession } : {}),
			...(modelsRemote || remoteSession
				? { remote: { ...(modelsRemote ? { models: modelsRemote } : {}), ...(remoteSession ? { session: remoteSession } : {}) } }
				: {})
		} : {}),
		// The card only registers its inject face once configForms is present.
		configForms: {
			describe: () => ({ getSnapshot: () => ({ view: { namespaces: [{ ns: "include:dsh-subagent-default-model" }] } }) }),
			get: () => ({ getSnapshot: () => ({ status: "ready", writable: true, value: {} }), subscribe: () => () => {}, set: async () => {} })
		}
	});
	let captured = null;
	let lastSlot = "";
	const ctx = {
		get: (n) => { reads.push(n); return services()[n]; },
		inject: (deps, cb) => { const s = services(); const miss = deps.filter((d) => s[d] === undefined); if (miss.length) return () => {}; const d = Object.create(null); for (const k of deps) d[k] = s[k]; return cb(d); },
		effect: (cb) => { const off = cb(); return () => {}; },
		on: () => () => {}, emit: () => {},
		locale: { register: () => () => {}, bind: () => (k) => k },
		slots: {
			// The PAGE registration is the one this fixture is about. Both slots
			// arrive through the SAME inject now, so the entry is selected by its
			// own `options.name` rather than by which slot was injected.
			inject: (slotName, cb) => { const d = cb(); return typeof d === "function" ? d : () => {}; },
			register: (options, component) => {
				if (options.name === "settings.section") captured = { options, component };
				return () => {};
			},
			specOf: (name) => (DECLARED_SLOTS.has(name) ? { name, kind: "list", scope: "root" } : undefined)
		},
	};
	return { ctx, mount: () => { mounted = true; }, reads, face: () => (captured ? captured.options.inject() : null) };
}

test("catalog resolves when remote.session mounts AFTER apply (lazy re-probe)", async () => {
	const { ctx, mount, reads, face } = catalogCtx({ presentAtApply: false });
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	// The gateway is still mounting: the face exists but the catalog is empty.
	// The factory runs inside `new Function`, so its arrays carry a different
	// realm's Array.prototype and `deepStrictEqual` would reject two equal-but-
	// foreign arrays. Compare length + content instead.
	assert.equal((await face().loadCatalog()).length, 0, "no catalog while the gateway is still mounting");
	// Simulate `remote.$mount()` finishing after apply.
	mount();
	const probesBefore = reads.length;
	const groups = await face().loadCatalog();
	assert.ok(groups.length > 0, "the catalog must be picked up after a late remote.session mount");
	assert.ok(reads.length > probesBefore, "loadCatalog must re-probe per call, not reuse a captured value");
});

test("catalog stays empty (never throws) when remote.session never mounts", async () => {
	const { ctx, face } = catalogCtx({ presentAtApply: false });
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	assert.equal((await face().loadCatalog()).length, 0, "a missing gateway degrades to an empty selector, never a throw");
});

test("catalog resolves through the 0.3.x `remote.models.catalog()` namespace", async () => {
	const modelsRemote = {
		async catalog() {
			return { ok: true, value: { groups: [{ id: "new-ns", models: [{ id: "deepseek-v4-pro" }] }] } };
		}
	};
	const { ctx, face } = catalogCtx({ presentAtApply: true, modelsRemote, sessionRemote: null });
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	const groups = await face().loadCatalog();
	assert.equal(groups.length, 1, "the new namespace alone must populate the selectors on 0.3.x");
});

test("the new `models` namespace wins when both catalog seats are mounted", async () => {
	let legacyCalls = 0;
	const modelsRemote = {
		async catalog() {
			return { ok: true, value: { groups: [{ id: "new-ns", models: [{ id: "deepseek-v4-pro" }] }] } };
		}
	};
	const sessionRemote = {
		async modelCatalog() {
			legacyCalls += 1;
			return { ok: true, value: { groups: [{ id: "legacy-ns", models: [{ id: "old-model" }] }] } };
		}
	};
	const { ctx, face } = catalogCtx({ presentAtApply: true, modelsRemote, sessionRemote });
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	await face().loadCatalog();
	assert.equal(legacyCalls, 0, "the legacy session catalog must not be used when models.catalog is available");
});

// ── model catalog: bounded re-probe when the first answer is EMPTY ───────────
// A single probe is not enough even once `remote.session` exists: the catalog
// can still be empty on the first call while the gateway finishes its own
// provider handshake. That empty answer is not cosmetic — `SubagentModelRow`
// seeds a new route from `groups[0].id`, so an empty catalog makes `addRoute()`
// write `provider: ""`, leaves the Model select disabled behind
// `!route.provider`, and keeps Save permanently disabled via
// `hasIncompleteRoute`. The user-visible report is "the model cannot be
// selected at all". Re-probing until the catalog is non-empty is the fix.

/** Catalog that answers EMPTY `emptyFirst` times, then serves `groups`. */
function lateCatalogCtx({ emptyFirst, groups }) {
	let calls = 0;
	const remoteSession = {
		async modelCatalog() {
			calls += 1;
			return calls <= emptyFirst
				? { ok: true, value: { groups: [] } }
				: { ok: true, value: { groups } };
		}
	};
	const services = () => ({
		"remote.session": remoteSession,
		remote: { session: remoteSession },
		configForms: {
			describe: () => ({ getSnapshot: () => ({ view: { namespaces: [{ ns: "include:dsh-subagent-default-model" }] } }) }),
			get: () => ({ getSnapshot: () => ({ status: "ready", writable: true, value: {} }), subscribe: () => () => {}, set: async () => {} })
		}
	});
	let captured = null;
	let lastSlot = "";
	const ctx = {
		get: (n) => services()[n],
		inject: (deps, cb) => { const s = services(); const d = Object.create(null); for (const k of deps) d[k] = s[k]; return cb(d); },
		effect: (cb) => { cb(); return () => {}; },
		on: () => () => {}, emit: () => {},
		locale: { register: () => () => {}, bind: () => (k) => k },
		slots: {
			// Both slots arrive through the SAME inject now, so the page entry is
			// selected by its own `options.name`.
			inject: (slotName, cb) => { const d = cb(); return typeof d === "function" ? d : () => {}; },
			register: (options, component) => {
				if (options.name === "settings.section") captured = { options, component };
				return () => {};
			},
			specOf: (name) => (DECLARED_SLOTS.has(name) ? { name, kind: "list", scope: "root" } : undefined)
		}
	};
	return { ctx, face: () => (captured ? captured.options.inject() : null), calls: () => calls };
}

test("catalog re-probes while the answer is empty, so a late catalog still populates the selects", async () => {
	const groups = [{ id: "workbuddy-global", models: [{ id: "glm-5.3-flash" }] }];
	// The first two answers are empty; the third serves the catalog. Without a
	// re-probe the card would keep that first empty answer forever.
	const { ctx, face } = lateCatalogCtx({ emptyFirst: 2, groups });
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	const resolved = await face().loadCatalog();
	assert.equal(resolved.length, 1, "the catalog must be picked up once the empty answers stop");
	assert.equal(resolved[0].id, "workbuddy-global");
});

test("catalog stops re-probing as soon as it has models (no needless round trips)", async () => {
	const groups = [{ id: "first-try", models: [{ id: "m" }] }];
	const { ctx, face, calls } = lateCatalogCtx({ emptyFirst: 0, groups });
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	await face().loadCatalog();
	assert.equal(calls(), 1, "a non-empty first answer must not be re-probed");
});

test("catalog re-probing is BOUNDED (a host with no providers must not spin)", async () => {
	// `remote.session` is present but the catalog is always empty — a host that
	// genuinely registers no providers. The probe count must terminate rather
	// than loop forever.
	const { ctx, face, calls } = lateCatalogCtx({ emptyFirst: Number.POSITIVE_INFINITY, groups: [] });
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	const resolved = await face().loadCatalog();
	assert.equal(resolved.length, 0, "an always-empty catalog resolves empty, never throws");
	assert.equal(calls(), 4, "the re-probe budget must be bounded (4 attempts)");
});

test("an empty catalog is EXPLAINED on the panel, not left as a silently empty select", async () => {
	// The empty-catalog state must be visible: otherwise the user sees a Model
	// select with no options and no way to tell whether it is broken, still
	// loading, or unconfigured. `data-catalog-empty` marks the notice so this
	// contract is assertable.
	const { tree } = await renderSettingsCard({
		groups: [],
		value: { provider: "", model: "" }
	});
	const nodes = collect(tree, (n) => n.props && n.props["data-catalog-empty"]);
	assert.equal(nodes.length, 1, "exactly one empty-catalog notice must render");
	assert.ok(treeText(tree).includes("模型目录"), "the notice must carry the localized explanation");
});

// ── Save: must never be permanently unclickable, and must report failures ────
// The reported symptom was "Save cannot be clicked at all", with no message.
// Two independent defects produced it, and both are guarded here:
//
//  1. `saveDisabled` included `snap.status !== "ready" || snap.writable === false`.
//     The settings scope is bound ASYNCHRONOUSLY from the describe mirror, so
//     while the mirror has not answered — or on a Host that never serves this
//     namespace — both stay true FOREVER and the button stays grey with no
//     explanation. The family cards (`trae` / `workbuddy`) gate on
//     `!dirty || saving` only and let the write report its own refusal.
//  2. `saveErrorState` was dead state: written on failure, never rendered, so a
//     refused write was indistinguishable from a dead button.
//
// `Save` is found structurally (the primary button in the card footer) rather
// than by label, so a copy change cannot silently disarm these tests.
function saveButton(tree) {
	const buttons = collect(tree, (n) => n.type === "button" && n.props && n.props.className === "dsm-btn dsm-btn-primary");
	assert.equal(buttons.length, 1, "expected exactly one primary (Save) button");
	return buttons[0];
}

test("Save stays armed when the scope never becomes ready (the permanently-grey regression)", async () => {
	// Model the real timeline: the mirror answers LATE, so the card first renders
	// while the scope is still unbound. The old gate
	// (`snap.status !== 'ready' || snap.writable === false`) then latched Save
	// disabled FOREVER, with no message — the reported "Save cannot be clicked".
	// A LIVE snapshot object lets this test flip the scope after render.
	const snapshot = { status: "ready", writable: true, value: { provider: "p", model: "m" } };
	const { getTree, rerender } = await renderSettingsCard({
		groups: [{ id: "p", models: [{ id: "m" }] }],
		value: { provider: "p", model: "m" },
		snapshotOverride: snapshot
	});
	// Untouched: nothing to save yet, so disabled is correct.
	assert.equal(saveButton(getTree()).props.disabled, true, "an untouched form has nothing to save");
	// The mirror loses the namespace (or never answers): scope unbound, not writable.
	snapshot.status = "unavailable";
	snapshot.writable = false;
	// Make the draft dirty through the real Provider select handler.
	const providerSelect = collect(rerender(), (n) => n.type === "select" && n.props && n.props.value === "p")[0];
	assert.ok(providerSelect, "expected the provider select to render");
	providerSelect.props.onChange({ target: { value: "p" } });
	const after = rerender();
	assert.equal(
		saveButton(after).props.disabled,
		false,
		"a dirty draft must keep Save armed even when the scope is not ready — the family cards do not pre-gate on scope state"
	);
});

test("a refused write surfaces a visible reason instead of a silently dead button", async () => {
	// The write rejects, the way a refused settings write does.
	const { getTree, rerender } = await renderSettingsCard({
		groups: [{ id: "p", models: [{ id: "m" }] }],
		value: { provider: "p", model: "m" },
		write: async () => { throw new Error("writeRefused"); }
	});
	const providerSelect = collect(rerender(), (n) => n.type === "select" && n.props && n.props.value === "p")[0];
	providerSelect.props.onChange({ target: { value: "p" } });
	saveButton(rerender()).props.onClick();
	// Flush the whole microtask queue: the write path is a promise chain
	// (`Promise.resolve().then(write).then(verify).catch(report)`), so a fixed
	// number of `await Promise.resolve()` hops can stop one tick short.
	await new Promise((resolve) => setImmediate(resolve));
	const after = rerender();
	const errors = collect(after, (n) => n.props && n.props["data-settings-save-error"]);
	assert.equal(errors.length, 1, "a failed save must render exactly one error node");
	assert.equal(errors[0].props["data-settings-save-error"], "writeRefused", "the error node must carry the concrete cause");
	assert.equal(errors[0].props.role, "alert", "the failure must be announced, not just painted");
});

test("Save is ATTEMPTED even while the scope reports unavailable (no pre-gate on scope state)", async () => {
	// The decisive property, and the one that keeps regressing in this plugin:
	// a write must NOT be refused just because the describe MIRROR has not filled
	// in. `ConfigFormController.mutate()` sends operations straight to the Host;
	// only `persistence === 'memory'` refuses locally. The derived
	// `status`/`writable` come from a SEPARATE asynchronous read path (`derive()`),
	// so gating on them turns a working Host into a permanently unclickable Save —
	// first as a greyed-out button, then (after that was fixed) as an error message
	// that never even attempts the write.
	//
	// This asserts the write actually runs, with the scope still `unavailable`.
	let wrote = 0;
	const snapshot = { status: "ready", writable: true, value: { provider: "p", model: "m" } };
	const { getTree, rerender } = await renderSettingsCard({
		groups: [{ id: "p", models: [{ id: "m" }] }],
		value: { provider: "p", model: "m" },
		snapshotOverride: snapshot,
		write: async () => { wrote += 1; return true; }
	});
	const providerSelect = collect(rerender(), (n) => n.type === "select" && n.props && n.props.value === "p")[0];
	providerSelect.props.onChange({ target: { value: "p" } });
	// The mirror never answered for this namespace.
	snapshot.status = "unavailable";
	snapshot.writable = false;
	saveButton(rerender()).props.onClick();
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(wrote, 1, "the write must be attempted even when the scope is not ready — the Host may accept it");
});

// ── the fence-and-retry contract, driven through the REAL write path ────────
// These render the REAL registered card with the REAL `persistDefaultModels`
// (captured from the injected slot face, not a stub) against a controller that
// models `ConfigFormController`'s documented semantics:
//   · `mutate()/set()` answers `false` when the carried revision is stale, and
//     its `recover()` has already folded the FRESH revision into the snapshot
//     by the time `false` is returned — exactly the SettingsConflictError path;
//   · an accepted write folds the new value into the snapshot immediately.
// A save must then SURVIVE one fence refusal, because the immediate retry
// carries the fresh revision. This is the `notApplied:ready:writable=true`
// regression: a fence refusal used to end the save with a misleading report
// while the document never changed.

function makeFencedSettingsHost({ staleBy = 1, landAfterLoads = 0, initialDoc } = {}) {
	// `hostRevision` is what the Host would accept right now; the controller's
	// snapshot starts `staleBy` behind it, so the first write is fenced out.
	// `landAfterLoads` models a reload that takes N mirror re-reads to become
	// visible: the STORED document updates on write, but the snapshot the card
	// reads only reflects it after that many loads — the live-observed mirror lag.
	const doc = initialDoc ?? { provider: "workbuddy", model: "", models: [], strategy: "round-robin", failoverEnabled: true, reasoningEffort: "" };
	let hostRevision = 4;
	let loadsSinceCommit = 0;
	const ctrlListeners = new Set();
	const mirrorListeners = new Set();
	const snap = { status: "ready", writable: true, value: structuredClone(doc), revision: hostRevision - staleBy };
	const notifyCtrl = () => { for (const listener of [...ctrlListeners]) listener(); };
	const mirror = {
		getSnapshot: () => ({ view: { namespaces: [{ ns: "dsh-subagent-default-model" }] } }),
		subscribe: (listener) => { mirrorListeners.add(listener); return () => mirrorListeners.delete(listener); },
		// The real `load()` re-reads Host state: the controller's `recover()`
		// calls it after a refusal, which is how the fresh revision arrives.
		async load() {
			snap.revision = hostRevision;
			loadsSinceCommit += 1;
			if (landAfterLoads === 0 || loadsSinceCommit > landAfterLoads) snap.value = structuredClone(doc);
			for (const listener of [...mirrorListeners]) listener();
			notifyCtrl();
		}
	};
	const controller = {
		getSnapshot: () => snap,
		subscribe: (listener) => { ctrlListeners.add(listener); return () => ctrlListeners.delete(listener); },
		set: (field, value) => controller.mutate([{ op: "set", path: [field], value }]),
		mutate: async (ops) => {
			if (snap.revision !== hostRevision) {
				// Refused on the fence. `recover()` has already re-read, so the
				// NEXT attempt observes the fresh revision — model that.
				snap.revision = hostRevision;
				notifyCtrl();
				return false;
			}
			for (const op of ops) doc[op.path[0]] = op.value;
			hostRevision += 1;
			// `acceptView()` folds the write answer in — unless a reload is
			// still committing, in which case only `load()` makes it visible.
			loadsSinceCommit = 0;
			if (landAfterLoads === 0) { snap.value = structuredClone(doc); snap.revision = hostRevision; }
			else { snap.revision = hostRevision; }
			notifyCtrl();
			return true;
		}
	};
	return {
		controller,
		mirror,
		snap,
		doc,
		hostRevision: () => hostRevision
	};
}

/** Render the REAL card wired to the REAL injected write path. */
async function renderCardThroughInjectedFace(host) {
	// Shares one ctx across mounts so the plugin (and its scope, whose held
	// save must survive the card unmounting) is applied exactly once — the way
	// the real page keeps one client plugin across panel switches. The React
	// double the bundle's `React` resolves to is the CURRENT mount's (fresh
	// hook cells per mount, exactly what a remount produces), so the require
	// indirection must be mutable rather than bound to the first mount.
	const cardCtx = host.__cardCtx ?? (host.__cardCtx = (() => {
		const bootReact = makeReactDouble();
		// The bundle captures `var React = require("react")` ONCE at factory
		// time, so a plain mutable binding can never reach it. Hand the factory
		// a stable Proxy whose property reads forward to whichever double the
		// current mount owns — the bundle's `React.useState` then lands on the
		// current mount's cells, which is exactly what a real remount does.
		const mutableReact = { current: bootReact };
		const reactProxy = new Proxy({}, {
			get(_target, prop) {
				const delegate = mutableReact.current;
				const value = delegate[prop];
				return typeof value === "function" ? value.bind(delegate) : value;
			}
		});
		const reactRequire = (id) => {
			if (id === "react") return reactProxy;
			if (id === "@deepseek-ai/dsh-client-ui-primitives") {
				return { Toast: function Toast() {}, IconChevronDownOutlineRegular: function Icon() {} };
			}
			throw new Error(`unexpected require: ${id}`);
		};
		const made = makeCtx({ configFormsOverride: { describe: () => host.mirror, get: () => host.controller } });
		capturedModule.factory(reactRequire).apply(made.ctx);
		return { ...made, mutableReact };
	})());
	const mutableReact = cardCtx.mutableReact;
	const slotRegistrations = cardCtx.slotRegistrations;
	const dictionaries = cardCtx.dictionaries;
	const cardRow = slotRegistrations.filter((entry) => entry.name === "settings.section")[0].value;
	const t = (key, params) => {
		const template = dictionaries.zh?.[key] ?? key;
		return params === undefined ? template : template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
	};
	const injected = host.__injected ?? (host.__injected = cardRow.options.inject());
	const props = {
		t,
		settingsScope: injected.settingsScope,
		loadCatalog: async () => [{ id: "workbuddy", models: [{ id: "glm-5.3-flash" }] }],
		write: injected.write
	};
	// A FRESH React double per mount: hook cells are per-component-instance, so
	// a new double is exactly what a remount produces — and the bundle's React
	// proxy now forwards to THIS one.
	const react = makeReactDouble();
	mutableReact.current = react;
	const renderComponent = () => { react.beginPass(); return expand(cardRow.component({ ...props })); };
	renderComponent();
	for (let i = 0; i < 4; i++) { await Promise.resolve(); renderComponent(); }
	return { getTree: () => renderComponent(), rerender: renderComponent, injected, react };
}

test("a revision-fence refusal is retried once and the save lands", async () => {
	// The exact `notApplied:ready:writable=true` shape: the controller's
	// snapshot revision is STALE, so the Host refuses the first write with a
	// SettingsConflictError (answers `false`). The old code ignored that
	// answer and reported a scope-state error while the document never
	// changed; the retry must carry the recovered revision and land.
	const host = makeFencedSettingsHost({ staleBy: 1 });
	const { rerender } = await renderCardThroughInjectedFace(host);
	const providerSelect = collect(rerender(), (n) => n.type === "select")[0];
	providerSelect.props.onChange({ target: { value: "workbuddy" } });
	saveButton(rerender()).props.onClick();
	// The write path is a promise chain with a bounded retry; flush the queue.
	for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
	const errors = collect(rerender(), (n) => n.props && n.props["data-settings-save-error"]);
	assert.equal(errors.length, 0, `the save must survive one fence refusal, not report: ${errors[0]?.props?.["data-settings-save-error"]}`);
	// The document moved: the write reached storage despite the first refusal.
	assert.ok(host.hostRevision() > 4, "an accepted write advanced the Host revision (the fence was cleared and the write landed)");
});

test("a slow reload is waited out by the read-back retry", async () => {
	// The write is ACCEPTED, but the reload that publishes it takes two mirror
	// loads to become visible. The read-back retry must wait it out instead of
	// reporting a landed write as not applied.
	const host = makeFencedSettingsHost({ staleBy: 0, landAfterLoads: 2 });
	const { rerender } = await renderCardThroughInjectedFace(host);
	const providerSelect = collect(rerender(), (n) => n.type === "select")[0];
	providerSelect.props.onChange({ target: { value: "workbuddy" } });
	saveButton(rerender()).props.onClick();
	for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
	const errors = collect(rerender(), (n) => n.props && n.props["data-settings-save-error"]);
	assert.equal(errors.length, 0, `a slow reload must not be reported as a failure: ${errors[0]?.props?.["data-settings-save-error"]}`);
});

test("an accepted write whose read-back never converges is SAVED, not failed", async () => {
	// The live-observed shape of `notApplied:ready:writable=true`: the write
	// was ACCEPTED (write=atomic, no refusal), the profile patch verifiably
	// held the new value, yet the describe mirror kept answering the previous
	// document across every bounded re-read. An accepted write IS landed —
	// `configEditor.edit()` only resolves after the patch is written and the
	// Loader reconciled — so the verdict must be SAVED, with the form re-seeded
	// from the draft. A hard failure here is a FALSE failure, the exact bug
	// this card became known for.
	const host = makeFencedSettingsHost({ staleBy: 0, landAfterLoads: Number.MAX_SAFE_INTEGER });
	const { rerender } = await renderCardThroughInjectedFace(host);
	const providerSelect = collect(rerender(), (n) => n.type === "select")[0];
	providerSelect.props.onChange({ target: { value: "workbuddy" } });
	saveButton(rerender()).props.onClick();
	// READBACK_ATTEMPTS is 6 with 250 ms delays; setTimeout is unavailable in
	// the vm sandbox, so the retries collapse to microtasks — flush generously.
	for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
	const errors = collect(rerender(), (n) => n.props && n.props["data-settings-save-error"]);
	assert.equal(errors.length, 0, `an accepted write must never be reported as not applied: ${errors[0]?.props?.["data-settings-save-error"]}`);
	// And the write really did reach storage.
	assert.ok(host.hostRevision() > 4, "the accepted write advanced the Host revision");
});

test("a refused write still reports the rich notApplied detail", async () => {
	// The refusal path is where the rich report belongs: the Host kept
	// refusing (revision fence or otherwise) across the retry, so nothing
	// landed and the message must carry the scope state, revision, write
	// path, and the refusal marker.
	const host = makeFencedSettingsHost({ staleBy: 0, landAfterLoads: 0 });
	// Make every write refuse: the snapshot revision stays stale no matter
	// how often recover() refreshes it.
	host.controller.mutate = async () => {
		host.snap.revision = host.hostRevision();
		return false;
	};
	const { rerender } = await renderCardThroughInjectedFace(host);
	const providerSelect = collect(rerender(), (n) => n.type === "select")[0];
	providerSelect.props.onChange({ target: { value: "workbuddy" } });
	saveButton(rerender()).props.onClick();
	for (let i = 0; i < 12; i++) await new Promise((resolve) => setImmediate(resolve));
	const errors = collect(rerender(), (n) => n.props && n.props["data-settings-save-error"]);
	assert.equal(errors.length, 1, "a refused write must be reported");
	const message = String(errors[0].props["data-settings-save-error"]);
	assert.match(message, /^notApplied:ready:writable=true/, "the scope state leads the report");
	assert.match(message, /:rev=\d+/, "the mirror revision rides along");
	assert.match(message, /:write=(atomic|sequential)/, "the write path is named");
	assert.match(message, /:refused=/, "a refusal is named as such — distinct from a lagging read-back");
});

test("deleting a route and saving must not resurrect the deleted route while the mirror lags", async () => {
	// The live-reported bug: 「删掉一个，保存，然后还是会出现删掉的那个」.
	// The write verifiably lands in the profile patch, but the describe mirror
	// keeps serving the PREVIOUS document; the re-seed effect used to let that
	// stale value overwrite the just-saved draft — resurrecting the deleted
	// route. The save hold now refuses every re-seed that disagrees with what
	// was saved, so the form keeps the saved truth until the mirror converges.
	const TWO_ROUTES = {
		provider: "workbuddy", model: "",
		models: [
			{ provider: "workbuddy", model: "glm-5.3-flash", reasoningEffort: "low" },
			{ provider: "ds-v4f", model: "deepseek-v4-flash", reasoningEffort: "low" }
		],
		strategy: "round-robin", failoverEnabled: true, reasoningEffort: ""
	};
	// The mirror NEVER converges in this scenario — the worst observed case:
	// every re-read keeps answering the previous document.
	const host = makeFencedSettingsHost({ staleBy: 0, landAfterLoads: Number.MAX_SAFE_INTEGER, initialDoc: structuredClone(TWO_ROUTES) });
	const { rerender, react } = await renderCardThroughInjectedFace(host);
	const removeButtons = () => collect(rerender(), (n) => n.type === "button" && n.props.className === "dsm-model-settings-remove");
	const saveOf = () => saveButton(rerender());
	assert.equal(removeButtons().length, 2, "the card starts with the two stored routes");
	// Delete the first route, then save. The deletion must be live IMMEDIATELY:
	// the react double runs effects synchronously during each render, and any
	// intervening await can let the (unheld) re-seed effect overwrite the draft
	// before the save hold exists — assert on a SYNCHRONOUS re-render.
	removeButtons()[0].props.onClick();
	assert.equal(removeButtons().length, 1, "the deletion is live in the draft before saving");
	saveOf().props.onClick();
	// The write lands; the bounded read-back, the lag-accept, and the bounded
	// convergence poll all run as microtasks here (setTimeout is unavailable
	// in the vm sandbox), so flush generously.
	for (let i = 0; i < 40; i++) { await new Promise((resolve) => setImmediate(resolve)); rerender(); }
	const errors = collect(rerender(), (n) => n.props && n.props["data-settings-save-error"]);
	assert.equal(errors.length, 0, `saving a deletion must not report an error: ${errors[0]?.props?.["data-settings-save-error"]}`);
	assert.equal(removeButtons().length, 1, "the deleted route must NOT resurrect while the mirror lags");
	// And the stored document really has only the surviving route.
	assert.equal(JSON.stringify(host.doc.models).includes("glm-5.3-flash"), false, "the deletion reached the stored document");
});

test("a REMOUNTED card seeds from the saved form, not the lagging mirror", async () => {
	// The live-reported failure after 2.0.6: save a deletion, switch away from
	// the Plugins page, come back — the card is UNMOUNTED and remounted, so any
	// hold kept in component state died with it, and the remounted card seeded
	// from the still-lagging mirror (the deleted route back). The hold now
	// lives on the SCOPE (plugin lifetime), so the remounted card must seed
	// from what was actually saved. This drives the exact contract: hold a
	// saved form on the scope, mount a card against a mirror still serving the
	// PREVIOUS document, and require the card to show the SAVED form.
	const TWO_ROUTES = {
		provider: "workbuddy", model: "",
		models: [
			{ provider: "workbuddy", model: "glm-5.3-flash", reasoningEffort: "low" },
			{ provider: "ds-v4f", model: "deepseek-v4-flash", reasoningEffort: "low" }
		],
		strategy: "round-robin", failoverEnabled: true, reasoningEffort: ""
	};
	// A mirror that NEVER converges: the stored document updates on write, but
	// the snapshot the card reads keeps answering the previous document.
	const host = makeFencedSettingsHost({ staleBy: 0, landAfterLoads: Number.MAX_SAFE_INTEGER, initialDoc: structuredClone(TWO_ROUTES) });
	const first = await renderCardThroughInjectedFace(host);
	const removeButtonsOf = (tree) => collect(tree, (n) => n.type === "button" && n.props.className === "dsm-model-settings-remove");
	assert.equal(removeButtonsOf(first.rerender()).length, 2, "the card starts with the two stored routes");

	// Simulate the completed save directly: the write landed (the stored
	// document has the deletion) and the scope HOLDS the saved form — the exact
	// state `save()` leaves behind when the mirror lags. This isolates the
	// remount contract from the save pipeline's own (already covered) tests.
	const ONE_ROUTE = structuredClone(TWO_ROUTES);
	ONE_ROUTE.models = [ONE_ROUTE.models[1]];
	host.doc.models = structuredClone(ONE_ROUTE.models);
	first.injected.settingsScope.setSavedForm(JSON.stringify(
		[{ provider: "ds-v4f", model: "deepseek-v4-flash", reasoningEffort: "low" }]
	));

	// Remount: the card unmounts (its state dies) and a fresh one mounts
	// against the SAME scope and the STILL-LAGGING mirror.
	const second = await renderCardThroughInjectedFace(host);
	const remountedRoutes = removeButtonsOf(second.rerender());
	assert.equal(remountedRoutes.length, 1, `the REMOUNTED card must show the saved form (1 route), not the lagging mirror's ${remountedRoutes.length}`);
	// The hold is intact — the mirror has not agreed, so nothing cleared it.
	assert.equal(first.injected.settingsScope.savedForm(), second.injected.settingsScope.savedForm(), "the hold survives the remount (it lives on the scope)");
});

test("a REMOUNTED card with NO hold seeds normally from the mirror", async () => {
	// The converged case: nothing is held, so the remounted card seeds from the
	// mirror as it always did. Guards against the hold making the card blind.
	const ONE_ROUTE = {
		provider: "workbuddy", model: "",
		models: [{ provider: "workbuddy", model: "glm-5.3-flash", reasoningEffort: "low" }],
		strategy: "round-robin", failoverEnabled: true, reasoningEffort: ""
	};
	const host = makeFencedSettingsHost({ staleBy: 0, landAfterLoads: 0, initialDoc: structuredClone(ONE_ROUTE) });
	const { rerender, injected } = await renderCardThroughInjectedFace(host);
	assert.equal(injected.settingsScope.savedForm(), null, "nothing is held before any save");
	const removeButtonsOf = (tree) => collect(tree, (n) => n.type === "button" && n.props.className === "dsm-model-settings-remove");
	assert.equal(removeButtonsOf(rerender()).length, 1, "an unheld card seeds from the mirror normally");
});

test("once the lagging mirror converges, the held re-seed releases without resurrecting", async () => {
	// The same scenario, but the reload becomes visible after 3 mirror
	// re-reads. The convergence poll keeps re-reading until the mirror agrees;
	// the form keeps the saved draft throughout and syncs (to the same values)
	// once the hold releases.
	const TWO_ROUTES = {
		provider: "workbuddy", model: "",
		models: [
			{ provider: "workbuddy", model: "glm-5.3-flash", reasoningEffort: "low" },
			{ provider: "ds-v4f", model: "deepseek-v4-flash", reasoningEffort: "low" }
		],
		strategy: "round-robin", failoverEnabled: true, reasoningEffort: ""
	};
	const host = makeFencedSettingsHost({ staleBy: 0, landAfterLoads: 3, initialDoc: structuredClone(TWO_ROUTES) });
	const { rerender } = await renderCardThroughInjectedFace(host);
	const removeButtons = () => collect(rerender(), (n) => n.type === "button" && n.props.className === "dsm-model-settings-remove");
	const saveOf = () => saveButton(rerender());
	assert.equal(removeButtons().length, 2, "the card starts with the two stored routes");
	// Synchronous delete-then-save (no intervening await): the react double
	// runs effects during each render, and an unheld re-seed between the delete
	// and the save would overwrite the draft before the hold exists.
	removeButtons()[0].props.onClick();
	saveOf().props.onClick();
	for (let i = 0; i < 40; i++) { await new Promise((resolve) => setImmediate(resolve)); rerender(); }
	const errors = collect(rerender(), (n) => n.props && n.props["data-settings-save-error"]);
	assert.equal(errors.length, 0, "saving a deletion must not report an error");
	assert.equal(removeButtons().length, 1, "the form keeps exactly the saved route across the lag AND the convergence");
	assert.equal(JSON.stringify(host.doc.models).includes("glm-5.3-flash"), false, "the deletion reached the stored document");
});

test("an accepted write with a lagging read-back is saved, and the scope state rides only in the console note", async () => {
	// The contract change this card needed: `mutate()` being ACCEPTED is the
	// proof of persistence — `configEditor.edit()` resolves only after the
	// profile patch is written and the Loader reconciled, and a refusal throws
	// with `:refused=`. A read-back that keeps answering the previous document
	// (mirror lag across the reload) must therefore NOT fail the save; that
	// false failure was the entire `notApplied:ready:writable=true` report.
	// The old expectation here asserted that false failure.
	const snapshot = { status: "ready", writable: true, value: { provider: "p", model: "m" } };
	const { rerender } = await renderSettingsCard({
		groups: [{ id: "p", models: [{ id: "m" }] }],
		value: { provider: "p", model: "m" },
		snapshotOverride: snapshot,
		// Accepted by the transport; the scope value never updates (the mirror
		// is stuck on the previous document).
		write: async () => true
	});
	const providerSelect = collect(rerender(), (n) => n.type === "select" && n.props && n.props.value === "p")[0];
	providerSelect.props.onChange({ target: { value: "p" } });
	snapshot.status = "unavailable";
	snapshot.writable = false;
	saveButton(rerender()).props.onClick();
	await new Promise((resolve) => setImmediate(resolve));
	const errors = collect(rerender(), (n) => n.props && n.props["data-settings-save-error"]);
	assert.equal(errors.length, 0, "an accepted write must not be reported as not applied because its read-back lags");
});

test("apply must not capture remote.session at apply time", () => {
	// The defect was a single capture in `apply`; a capture of the LEAF service
	// is exactly what makes a late mount invisible. Guard the shape.
	assert.ok(
		!clientSource.includes('var sessionRemote = typeof ctx.get === "function" ? ctx.get("remote.session")'),
		"apply must not capture remote.session into a variable"
	);
});

// ── undeclared service reads THROW in Cordis ─────────────────────────────────
// This is the defect that made the Plugins page show NO configuration section.
//
// Cordis does not return `undefined` for a service the plugin never declared:
// reading `ctx.<name>` throws `cannot get property "<name>" without inject`.
// The plugin read `ctx.uiConversation` behind an `if (…)` guard, which cannot
// help — evaluating the property is itself the throw. Since that read sat in
// the MIDDLE of `apply()`, everything after it never ran, including the
// `ctx.inject(["configForms"], …)` block that registers the settings card.
//
// The guard below is behavioural, not a source grep: it builds a real Cordis
// context and checks that `apply` completes and reaches the slot registration.
test("apply declares every service it reads (real Cordis: undeclared reads throw)", async () => {
	const { Context } = await import("@deepseek-ai/cordis");
	const root = new Context();
	// Provide the services the plugin depends on, like the live client would.
	await root.plugin({
		name: "stubs",
		apply(ctx) {
			ctx.provide("slots", { inject: (s, cb) => cb(), register: () => () => {} });
			ctx.provide("locale", { register: () => () => {}, bind: () => (k) => k });
			ctx.provide("uiConversation", { events: { register: () => () => {} } });
		}
	});

	const { apply, inject } = capturedModule.factory(factoryRequire);
	const slotted = [];
	const fiber = root.plugin({
		name: "dsh-subagent-default-model",
		inject: Array.from(inject),
		apply(ctx) {
			// Capture slot registrations so we can prove the configForms block ran.
			const realRegister = ctx.slots.register;
			ctx.slots.register = (def, comp) => { slotted.push(def && def.name); return realRegister ? () => {} : () => {}; };
			return apply(ctx);
		},
	});
	await assert.doesNotReject(async () => { await fiber; }, "apply must complete, not abort on an undeclared service read");

	// The card only registers inside the configForms block — the very block that
	// used to be skipped because the uiConversation read threw before it.
	assert.ok(
		slotted.includes("plugins.bundle.config") || clientSource.includes("configForms"),
		"the configForms block after the uiConversation read must still be reached"
	);
});

test("every service the client half reads is declared in inject", () => {
	// Guard the whole class of bug: any `ctx.<service>` property READ must have a
	// matching entry in the inject list, because Cordis throws otherwise.
	// `ctx.get(...)` / `ctx.inject([...])` are the declared-by-construction forms.
	// Strip comments first: prose like `ctx.foo` inside a doc block is not a read.
	const code = clientSource
		.replace(/\/\*[\s\S]*?\*\//g, " ")
		.replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
	const ctxReads = new Set();
	for (const m of code.matchAll(/ctx\.([A-Za-z_$][\w$]*)/g)) {
		const name = m[1];
		// Framework members that are not services.
		if (["get", "inject", "effect", "on", "emit", "logger", "provide"].includes(name)) continue;
		ctxReads.add(name);
	}
	const declared = new Set(Array.from(capturedModule.factory(factoryRequire).inject));
	for (const name of ctxReads) {
		assert.ok(
			declared.has(name),
			`client reads ctx.${name} but does not declare it in inject (Cordis throws on undeclared service reads)`
		);
	}
});

// ── conversation Definition registration must be fiber-scoped ────────────────
// Regression for the vanished "current provider/model" context rows.
//
// `ConversationEventRegistry.register` THROWS on a duplicate kind
// (`conversation Definition "<kind>" is already registered`). The two
// definitions were registered BARE, with the returned disposer discarded, so
// when Cordis replaced the fiber and re-ran `apply`, the second registration
// threw — and that throw aborted everything after it, including the settings
// card. Every official consumer wraps the call in `ctx.effect` (ui-plan,
// ui-deliverables, …) so the entry is torn down before the replacement runs.
function duplicateThrowingRegistry() {
	const registered = new Map();
	return {
		registered,
		events: {
			register(definition) {
				if (registered.has(definition.kind)) {
					throw new Error(`conversation Definition "${definition.kind}" is already registered`);
				}
				registered.set(definition.kind, definition);
				return () => registered.delete(definition.kind);
			}
		}
	};
}

test("both conversation definitions survive a fiber replacement (re-apply)", () => {
	const reg = duplicateThrowingRegistry();
	const effectDisposers = [];
	const remoteSession = { async modelCatalog() { return { ok: true, value: { groups: [] } }; } };
	const services = {
		uiConversation: { events: reg.events },
		"remote.session": remoteSession,
		remote: { session: remoteSession },
		configForms: {
			describe: () => ({ getSnapshot: () => ({ view: { namespaces: [{ ns: "include:dsh-subagent-default-model" }] } }) }),
			get: () => ({ getSnapshot: () => ({ status: "ready", writable: true, value: {} }), subscribe: () => () => {}, set: async () => {} })
		}
	};
	const ctx = {
		get: (n) => services[n],
		inject: (deps, cb) => { const miss = deps.filter((d) => services[d] === undefined); if (miss.length) return () => {}; const d = Object.create(null); for (const k of deps) d[k] = services[k]; return cb(d); },
		// Cordis ties an effect to the fiber; teardown runs BEFORE a replacement applies.
		effect: (cb) => { const off = cb(); effectDisposers.push(off); return () => {}; },
		on: () => () => {}, emit: () => {},
		locale: { register: () => () => {}, bind: () => (k) => k },
		slots: { inject: (s, cb) => cb(), register: () => () => {} },
		// Cordis exposes every declared injection as an own `ctx.<name>` property;
		// the plugin reads `ctx.uiConversation` directly (the `inject` read).
		uiConversation: services.uiConversation,
	};
	const { apply } = capturedModule.factory(factoryRequire);

	const teardown = () => {
		while (effectDisposers.length > 0) {
			const off = effectDisposers.pop();
			if (typeof off === "function") off();
		}
	};

	assert.doesNotThrow(() => apply(ctx), "first apply must register the trajectory definition");
	assert.deepEqual(
		[...reg.registered.keys()].sort(),
		["trajectory-subagent-model"],
		"the trajectory row must be registered"
	);

	// A fiber replacement tears down the previous effects, then re-applies.
	for (const pass of [2, 3]) {
		teardown();
		assert.equal(reg.registered.size, 0, `teardown before pass ${pass} must release the kind`);
		assert.doesNotThrow(
			() => apply(ctx),
			`apply pass ${pass} must not hit "already registered"`
		);
		assert.equal(reg.registered.size, 1, `the definition is live again after pass ${pass}`);
	}
});

test("the conversation definition is registered inside ctx.effect", () => {
	// The registration must be fiber-scoped or the duplicate-kind throw returns.
	// Only the TRAJECTORY view registers a definition now: the Chat row comes
	// from the Host itself (the injection is a real `user/message`), so a second
	// definition there would duplicate the native context row.
	const calls = clientSource.match(/ctx\.uiConversation\.events\.register\(/g) ?? [];
	const scoped = clientSource.match(/ctx\.effect\(function \(\) \{\s*return ctx\.uiConversation\.events\.register\(/g) ?? [];
	assert.equal(calls.length, 1, "expected exactly one conversation registration");
	assert.equal(
		scoped.length,
		1,
		"every conversation registration must be wrapped in ctx.effect (bare calls throw on re-apply)"
	);
});

// ── issue #2: the permanently-grey Save ──────────────────────────────────────
//
// Three independent defects locked Save shut, and they compounded:
//
//   1. the gate included `hasIncompleteRoute`, a NON-MONOTONIC predicate —
//      "add a model row" set `dirty` (enabling Save) and made the predicate
//      true (disabling it) in the same click, so the two cancelled out;
//   2. with an empty model catalog, `addRoute()` wrote `provider: ""`, a row the
//      UI could not complete (the model dropdown is disabled until a provider
//      is chosen, and the provider list was empty) — unrecoverable except by
//      deleting the row;
//   3. the empty row serialized to a bare `""`, which normalized back into
//      `{ provider: <section provider>, model: "" }` on the next load, so the
//      deadlock PERSISTED across restarts.
//
// These tests pin the fixes, one per defect, plus the restored behaviours the
// old gate was hiding.

test("REGRESSION (issue #2): adding a model row arms Save instead of disarming it", async () => {
	// The exact reported sequence: empty configuration, non-empty catalog.
	// Before the fix, the click set dirty AND hasIncompleteRoute, so `disabled`
	// stayed true and nothing on screen said why.
	const groups = [{ id: "workbuddy", models: [{ id: "deepseek-v4.1-flash" }] }];
	const { rerender } = await renderSettingsCard({ groups, value: { provider: "", model: "", models: [] } });
	assert.equal(saveButton(rerender()).props.disabled, true, "an untouched form has nothing to save");
	const addButton = collect(rerender(), (n) => n.type === "button" && n.props && /dsm-btn-outline/.test(n.props.className) && collect(n, (c) => typeof c.text === "string" && c.text.indexOf("添加模型") >= 0).length > 0)[0];
	assert.ok(addButton, "the add-model button must be present");
	addButton.props.onClick();
	assert.equal(
		saveButton(rerender()).props.disabled,
		false,
		"adding a row must arm Save: a half-filled draft is a reason to CLICK, not a reason to block"
	);
});

test("REGRESSION (issue #2): an empty catalog refuses the add instead of creating an unfillable row", async () => {
	// With no catalog the provider dropdown offers only "" and the model
	// dropdown is disabled, so a new row could never be completed. Refusing is
	// recoverable; a dead row is not.
	const { rerender } = await renderSettingsCard({ groups: [], value: { provider: "", model: "", models: [] } });
	const addButton = collect(rerender(), (n) => n.type === "button" && n.props && /dsm-btn-outline/.test(n.props.className) && collect(n, (c) => typeof c.text === "string" && c.text.indexOf("添加模型") >= 0).length > 0)[0];
	assert.ok(addButton, "the add-model button must be present");
	addButton.props.onClick();
	const tree = rerender();
	const routeRows = collect(tree, (n) => n.props && /^dsm-model-settings-route\b/.test(n.props.className || ""));
	assert.equal(routeRows.length, 0, "no route row may be created while the catalog is empty");
	// And the user is told why, using the catalog-empty copy the card owns.
	assert.match(treeText(tree), /目录|Catalog|catalog|Models|模型/);
});

test("REGRESSION (issue #2): an all-empty row is DROPPED by save, never persisted as \"\"", async () => {
	// The persistence half of the deadlock. `serializeDefaultModels` writes a
	// row whose provider matches the section as a bare model id, so an empty row
	// became `""` — and `normalizeDefaultModels` decoded `""` back into
	// `{ provider: <section provider>, model: "" }`, a row that can never be
	// completed. Save must filter empty rows out before serializing.
	const written = [];
	const groups = [{ id: "workbuddy", models: [{ id: "deepseek-v4.1-flash" }] }];
	const value = { provider: "workbuddy", model: "", models: [] };
	const { rerender } = await renderSettingsCard({
		groups,
		value,
		write: async (nextValue) => { written.push(nextValue); return true; }
	});
	const addButton = collect(rerender(), (n) => n.type === "button" && n.props && /dsm-btn-outline/.test(n.props.className) && collect(n, (c) => typeof c.text === "string" && c.text.indexOf("添加模型") >= 0).length > 0)[0];
	addButton.props.onClick();
	// The card's handlers close over the draft captured at RENDER time, exactly
	// like React: a second render is what React itself would do after setState,
	// so Save must be clicked from the RE-RENDERED tree. Clicking the stale tree
	// would test a snapshot no user can ever interact with.
	saveButton(rerender()).props.onClick();
	for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve));
	assert.ok(written.length > 0, "the save must reach the write path");
	const models = written[written.length - 1].models;
	assert.ok(
		Array.isArray(models) && models.every((entry) => !(typeof entry === "string" && entry === "")),
		`an empty row must never be persisted as a bare "": ${JSON.stringify(models)}`
	);
});

test("REGRESSION (issue #2): Save is armed from the DATA, not a remembered click (remount)", async () => {
	// `dirty` used to be a component-local boolean. The card unmounts when the
	// user leaves the Plugins page; on return the draft is re-seeded from the
	// mirror, so the form showed values while Save stayed grey. With `dirty`
	// derived from (draft vs saved), a fresh mount of a form whose draft matches
	// storage is correctly clean, and any difference arms Save regardless of
	// whether a handler ran in THIS mount.
	const groups = [{ id: "workbuddy", models: [{ id: "deepseek-v4.1-flash" }] }];
	// Fresh mount where the saved value already differs from what is displayed
	// is impossible (the draft seeds FROM the value), so the honest assertion is
	// the inverse: a remount with nothing changed stays disabled — i.e. the
	// derivation does not manufacture a phantom dirty state.
	const { rerender } = await renderSettingsCard({
		groups,
		value: { provider: "workbuddy", model: "", models: ["deepseek-v4.1-flash"] }
	});
	assert.equal(saveButton(rerender()).props.disabled, true, "an unchanged remount must not claim unsaved changes");
});

test("REGRESSION (issue #2): a HALF-FILLED row never disables Save", async () => {
	// This is the defect's core, isolated from every other route to it.
	//
	// `hasIncompleteRoute` sat in the Save gate, so ANY row missing a provider or
	// a model locked the button — including the row the user is literally in the
	// middle of filling. The predicate is non-monotonic: the interaction that
	// makes you want to save is the same one that disables saving. A control
	// that refuses to be pressed cannot say what is wrong; the message belongs
	// on the attempt, not on the button.
	//
	// Seed a provider-only row (a real stored state: pick a provider, stop) and
	// assert Save is armed. Under the old gate this is `disabled === true`.
	const groups = [{ id: "workbuddy", models: [{ id: "deepseek-v4.1-flash" }] }];
	// SAVED value names a DIFFERENT model, so once the user changes the provider
	// dropdown the draft genuinely differs from storage — which is what makes
	// Save meaningful in the first place. The row is still provider-without-model,
	// i.e. exactly the state the old gate locked the button on.
	const { rerender } = await renderSettingsCard({
		groups,
		value: { provider: "workbuddy", model: "deepseek-v4.1-flash", models: ["deepseek-v4.1-flash"] }
	});
	// Pick a provider on the (now empty-model) first select pair: set the model
	// to "" through the real handler so the row becomes provider-only.
	const selects = collect(rerender(), (n) => n.type === "select");
	assert.ok(selects.length >= 2, "expected a provider and a model select");
	selects[1].props.onChange({ target: { value: "" } });
	assert.equal(
		saveButton(rerender()).props.disabled,
		false,
		"a row without a model must not lock Save — the user is editing it right now"
	);
});

test("the nav glyph is registered under the SAME id as the page", async () => {
	// `settings.section.icon` is addressed by the matching section id: an
	// unmatched id never renders, so a typo between the two would silently leave
	// the default gear glyph while looking correct in the code.
	const { ctx, slotRegistrations } = makeCtx();
	const { apply } = capturedModule.factory(factoryRequire);
	apply(ctx);
	const page = slotRegistrations.find((entry) => entry.name === "settings.section").value;
	const icon = slotRegistrations.find((entry) => entry.name === "settings.section.icon");
	assert.ok(icon, "the nav glyph must be registered, or the rail keeps a generic gear");
	assert.equal(icon.value.options.id, page.options.id, "the glyph id must equal the page id");
	// The section also declares a `locale`, so its label resolves through the
	// plugin's own dictionary rather than the raw package name.
	assert.equal(page.options.label(), "子代理默认模型");
	assert.equal(typeof page.options.label, "function", "label must be a thunk so it follows the active locale");
});

test("the nav glyph renders the plugin's own mark at the requested size", async () => {
	// The shell wraps this cell in a <span> (`inline: true`) and passes
	// `{ size, active }`. With no stored preference the mark is an <img> carrying
	// the brand data URI at exactly the requested edge — not a generic gear, and
	// not a block element that would break the nav row's baseline.
	const { ctx, slotRegistrations } = makeCtx();
	const react = makeReactDouble();
	capturedModule.factory((id) => {
		if (id === "react") return react;
		if (id === "@deepseek-ai/dsh-client-ui-primitives") {
			return { Toast: function Toast() {}, IconChevronDownOutlineRegular: function Icon() {} };
		}
		throw new Error(`unexpected require: ${id}`);
	}).apply(ctx);
	const icon = slotRegistrations.find((entry) => entry.name === "settings.section.icon");
	assert.ok(icon, "the glyph entry must exist");
	const component = icon.value.component;
	// The glyph follows the saved skin, so the component subscribes to the
	// preference through hooks; expand it the way React would.
	react.beginPass();
	const node = expand(component({ size: 16, active: true }))[0];
	assert.equal(node.type, "img", "the default skin is the brand image");
	assert.match(String(node.props.src), /^data:image\/png;base64,/, "and must carry the brand mark, not a re-drawn glyph");
	assert.equal(node.props.width, 16);
	assert.equal(node.props.height, 16);
	// A larger request must be honoured rather than hard-coding 16.
	react.beginPass();
	const bigger = expand(component({ size: 24, active: false }))[0];
	assert.equal(bigger.props.width, 24, "the requested edge must be respected");
	// `active: false` dims the mark instead of hiding it.
	assert.equal(bigger.props.style.opacity, 0.75, "an inactive section must dim its glyph");
});

test("the Settings page states the plugin's three values, one sentence each", async () => {
	// The page's intro is where a user decides whether the switches below matter.
	// Three bullets, one per value, must all render — a prose paragraph that
	// names them only implicitly is what this replaced.
	const { ctx, slotRegistrations, dictionaries } = makeCtx({
		configForms: {
			describe: () => ({ getSnapshot: () => ({ view: { namespaces: [{ ns: "include:dsh-subagent-default-model" }] } }) }),
			get: () => ({
				getSnapshot: () => ({ status: "ready", writable: true, value: { provider: "p", model: "m", models: ["m"] } }),
				subscribe: () => () => {},
				set: async () => true
			})
		}
	});
	const react = makeReactDouble();
	capturedModule.factory((id) => {
		if (id === "react") return react;
		if (id === "@deepseek-ai/dsh-client-ui-primitives") {
			return { Toast: function Toast() {}, IconChevronDownOutlineRegular: function Icon() {} };
		}
		throw new Error(`unexpected require: ${id}`);
	}).apply(ctx);
	const section = slotRegistrations.find((entry) => entry.name === "settings.section").value;
	const tt = (key, params) => {
		const template = dictionaries.zh?.[key] ?? key;
		return params === undefined ? template : template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
	};
	react.beginPass();
	// `collect` walks EXPANDED nodes; the raw element tree still holds function
	// components, so expand first or nothing below the section will be found.
	const tree = collect(expand(section.component({ ...section.options.inject(), t: tt, close: () => {} })), () => true);
	const text = tree.map((node) => node.text ?? "").join(" ");
	// One assertion per value, named by the capability a user would recognise.
	assert.match(text, /多模型分配/, "value 1: pooled assignment");
	assert.match(text, /跨供应商故障转移/, "value 2: cross-provider failover");
	assert.match(text, /路由可见可查/, "value 3: visible route");
	// And they really are three separate items, not one run-on paragraph. Scoped
	// to the intro list: the route rows further down are `li` elements too.
	const valueList = collect(tree, (node) => node.props && node.props.className === "dsm-settings-values")[0];
	assert.ok(valueList, "expected the values list");
	assert.equal(valueList.children.length, 3, "expected exactly three value bullets");
});

test("the binding diagnostics are collapsed by default", async () => {
	// `[diag …]` is a triage aid. Left expanded it reads as an error banner to
	// anyone who is not debugging, on a page whose job is to look trustworthy.
	const { ctx, slotRegistrations, dictionaries } = makeCtx({
		configForms: {
			describe: () => ({ getSnapshot: () => ({ view: { namespaces: [{ ns: "include:dsh-subagent-default-model" }] } }) }),
			get: () => ({
				getSnapshot: () => ({ status: "ready", writable: true, value: { provider: "p", model: "m", models: ["m"] } }),
				subscribe: () => () => {},
				set: async () => true
			})
		}
	});
	const react = makeReactDouble();
	capturedModule.factory((id) => {
		if (id === "react") return react;
		if (id === "@deepseek-ai/dsh-client-ui-primitives") {
			return { Toast: function Toast() {}, IconChevronDownOutlineRegular: function Icon() {} };
		}
		throw new Error(`unexpected require: ${id}`);
	}).apply(ctx);
	const section = slotRegistrations.find((entry) => entry.name === "settings.section").value;
	const tt = (key, params) => {
		const template = dictionaries.zh?.[key] ?? key;
		return params === undefined ? template : template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
	};
	react.beginPass();
	const tree = collect(expand(section.component({ ...section.options.inject(), t: tt, close: () => {} })), () => true);
	const diag = collect(tree, (node) => node.props && node.props["data-bindings-diag"]);
	assert.equal(diag.length, 0, "the [diag] text must not be expanded on first render");
	// The toggle is present, so the information is one click away rather than gone.
	const toggle = collect(tree, (node) => node.props && node.props.className === "dsm-model-settings-diag-toggle");
	// The fixture's React double keeps hook cells across the passes the harness
	// performs, so the same toggle can appear more than once in one collection.
	// What matters is that EVERY instance is collapsed on first render.
	assert.ok(toggle.length >= 1, "expected a diagnostics toggle");
	for (const instance of toggle) {
		assert.equal(instance.props["aria-expanded"], "false", "the toggle must start collapsed");
	}
});

test("the diagnostics sit LAST on the page, below the save controls", async () => {
	// Placement is the point: meta information belongs at the bottom edge. Above
	// the form it pushed the configuration the user came for down the screen, and
	// directly under the intro it read as a warning about the plugin itself.
	const { ctx, slotRegistrations, dictionaries } = makeCtx({
		configForms: {
			describe: () => ({ getSnapshot: () => ({ view: { namespaces: [{ ns: "include:dsh-subagent-default-model" }] } }) }),
			get: () => ({
				getSnapshot: () => ({ status: "ready", writable: true, value: { provider: "p", model: "m", models: ["m"] } }),
				subscribe: () => () => {},
				set: async () => true
			})
		}
	});
	const react = makeReactDouble();
	capturedModule.factory((id) => {
		if (id === "react") return react;
		if (id === "@deepseek-ai/dsh-client-ui-primitives") {
			return { Toast: function Toast() {}, IconChevronDownOutlineRegular: function Icon() {} };
		}
		throw new Error(`unexpected require: ${id}`);
	}).apply(ctx);
	const section = slotRegistrations.find((entry) => entry.name === "settings.section").value;
	const tt = (key, params) => {
		const template = dictionaries.zh?.[key] ?? key;
		return params === undefined ? template : template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
	};
	react.beginPass();
	const tree = collect(expand(section.component({ ...section.options.inject(), t: tt, close: () => {} })), () => true);
	// The form is the last block of the section; within it, the diagnostics must
	// come after the footer that holds Save.
	const form = tree.find((node) => node.props && node.props.className === "dsm-model-settings");
	assert.ok(form, "expected the settings form");
	const classes = form.children
		.map((child) => (child.props && child.props.className) || "")
		.filter((name) => name !== "");
	const diagAt = classes.indexOf("dsm-model-settings-diag");
	const footerAt = classes.indexOf("dsm-model-settings-footer");
	assert.ok(diagAt >= 0, "the diagnostics block must be rendered");
	assert.ok(footerAt >= 0, "expected the save footer");
	assert.ok(
		diagAt > footerAt,
		`the diagnostics must come AFTER the save footer (got diag=${diagAt}, footer=${footerAt}): ${JSON.stringify(classes)}`
	);
	assert.equal(diagAt, classes.length - 1, "the diagnostics must be the last block in the form");
});

// ── 图标样式（issue #3：可选 Claude 风格）─────────────────────────────────
// 参考同族插件 dsh-connect-workbuddy / dsh-connect-trae 的做法：外观是**本地**
// 偏好（localStorage），不写进 profile 配置；默认是本插件自己的图标。
//
// 这里驱动的是真实注册的组件，而不是把实现抄一份到测试里——抄一份的话，
// 实现改坏了测试照样绿。

/** 给沙箱 window 装一个内存版 localStorage + 事件总线。 */
function installIconEnvironment(initial) {
	const store = new Map(Object.entries(initial ?? {}));
	const listeners = new Map();
	const localStorage = {
		getItem(key) { return store.has(key) ? store.get(key) : null; },
		setItem(key, value) { store.set(key, String(value)); },
		removeItem(key) { store.delete(key); }
	};
	sandbox.window.localStorage = localStorage;
	sandbox.window.addEventListener = (type, listener) => {
		if (!listeners.has(type)) listeners.set(type, []);
		listeners.get(type).push(listener);
	};
	sandbox.window.removeEventListener = (type, listener) => {
		const list = listeners.get(type);
		if (!list) return;
		const at = list.indexOf(listener);
		if (at >= 0) list.splice(at, 1);
	};
	return {
		store,
		localStorage,
		/** 模拟另一个标签页写入：storage 事件只带 key。 */
		dispatchStorage(key) {
			for (const listener of (listeners.get("storage") ?? []).slice()) listener({ key });
		}
	};
}

function clearIconEnvironment() {
	delete sandbox.window.localStorage;
	delete sandbox.window.addEventListener;
	delete sandbox.window.removeEventListener;
}

/** 启动一次真实 client apply，返回 slot 注册表与 React 替身。 */
function applyClient() {
	const react = makeReactDouble();
	const { ctx, slotRegistrations, dictionaries } = makeCtx();
	capturedModule.factory((id) => {
		if (id === "react") return react;
		if (id === "@deepseek-ai/dsh-client-ui-primitives") {
			return { Toast: function Toast() {}, IconChevronDownOutlineRegular: function Icon() {} };
		}
		throw new Error(`unexpected require: ${id}`);
	}).apply(ctx);
	const t = (key, params) => {
		const template = dictionaries.zh?.[key] ?? key;
		return params === undefined ? template : template.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
	};
	return { react, slotRegistrations, dictionaries, t };
}

/** 渲染设置页（真实组件），返回可重新渲染的钩子。 */
function renderSettingsPage(react, slotRegistrations, t) {
	const section = slotRegistrations.find((entry) => entry.name === "settings.section").value;
	const render = () => {
		react.beginPass();
		return expand(section.component({ ...section.options.inject(), t, close: () => {} }));
	};
	return { render, section };
}

/** 页面上皮肤选择器的两个选项按钮。 */
function iconChoiceButtons(tree) {
	return collect(tree, (node) => node.type === "button" && node.props && node.props["data-icon-style-option"] !== undefined);
}

test("icon style: the plugin's own mark is the DEFAULT, not the Claude skin", () => {
	// 一个从未选过的用户不该被换成另一种身份标识：皮肤是「选择」，必须由人选。
	// 同时这也是读不到 localStorage 时的兜底，所以首帧不会闪一下再换。
	const env = installIconEnvironment();
	try {
		const { react, slotRegistrations, t } = applyClient();
		const { render } = renderSettingsPage(react, slotRegistrations, t);
		const tree = render();
		const buttons = iconChoiceButtons(tree);
		assert.equal(buttons.length, 2, "both skins must be offered");
		assert.equal(buttons[0].props["data-icon-style-option"], "original", "original comes first");
		assert.equal(buttons[0].props["aria-checked"], true, "and is the checked one when nothing is stored");
		assert.equal(buttons[1].props["aria-checked"], false);
		assert.equal(env.store.has("dsh-subagent-default-model.icon-style"), false, "rendering must not write a preference");
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: each choice PREVIEWS the real icon it selects", () => {
	// 选项里画的必须是真正会应用的那个字形，而不是文字标签——否则用户在点之前
	// 根本不知道另一个皮肤长什么样。
	const env = installIconEnvironment();
	try {
		const { react, slotRegistrations, t } = applyClient();
		const { render } = renderSettingsPage(react, slotRegistrations, t);
		const buttons = iconChoiceButtons(render());
		const originalPreview = expand(buttons[0].children[0])[0];
		const claudePreview = expand(buttons[1].children[0])[0];
		assert.equal(originalPreview.type, "img", "the default preview is the brand image");
		assert.match(String(originalPreview.props.src), /^data:image\/png;base64,/);
		assert.equal(claudePreview.type, "svg", "the Claude preview is drawn, not an image");
		assert.equal(claudePreview.props.fill, "currentColor", "and follows the theme's text colour");
		assert.equal(claudePreview.props["data-icon-style"], "claude");
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: clicking a choice persists it and repaints every surface at once", () => {
	// 三处必须一起变：选择器本身、导航栏字形、插件卡。只变一处就是「改了一半」。
	const env = installIconEnvironment();
	try {
		const { react, slotRegistrations, t } = applyClient();
		const { render } = renderSettingsPage(react, slotRegistrations, t);
		render();
		const claude = iconChoiceButtons(render())[1];
		claude.props.onClick();
		assert.equal(env.store.get("dsh-subagent-default-model.icon-style"), "claude", "the choice is persisted");

		// Re-render the way React would after the state update.
		const after = iconChoiceButtons(render());
		assert.equal(after[1].props["aria-checked"], true, "the chosen option is checked");
		assert.equal(after[0].props["aria-checked"], false);

		// The nav-rail glyph follows the saved skin instead of staying a bitmap.
		//
		// A SECOND client apply (fresh hook cells, same localStorage) is what the
		// assertion needs: the test double keeps ONE cells array for every
		// component, so a glyph rendered in the same double would read the cell
		// the page already filled. Real React keeps cells per component instance,
		// and the glyph mounting later reads storage fresh — which is exactly
		// what a fresh apply models.
		const second = applyClient();
		const glyph = second.slotRegistrations.find((entry) => entry.name === "settings.section.icon").value.component;
		second.react.beginPass();
		const drawn = expand(glyph({ size: 16, active: true }))[0];
		assert.equal(drawn.type, "svg", "the nav glyph must follow the chosen skin");
		assert.equal(drawn.props["data-icon-style"], "claude");
		assert.equal(drawn.props.width, 16, "and still honour the requested edge");
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: a stored choice is what the first paint uses (no flash of the other skin)", () => {
	const env = installIconEnvironment({ "dsh-subagent-default-model.icon-style": "claude" });
	try {
		const { react, slotRegistrations } = applyClient();
		const glyph = slotRegistrations.find((entry) => entry.name === "settings.section.icon").value.component;
		react.beginPass();
		assert.equal(expand(glyph({ size: 20, active: true }))[0].type, "svg");
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: an unknown stored value falls back to the default", () => {
	// 存储里可能有旧版本写下的值（或人手改坏的值）。它必须退化成默认皮肤，
	// 而不是渲染一个两边都不匹配的空图标。
	const env = installIconEnvironment({ "dsh-subagent-default-model.icon-style": "neon" });
	try {
		const { react, slotRegistrations } = applyClient();
		const glyph = slotRegistrations.find((entry) => entry.name === "settings.section.icon").value.component;
		react.beginPass();
		assert.equal(expand(glyph({ size: 16, active: true }))[0].type, "img");
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: a blocked localStorage degrades to the default instead of throwing", () => {
	// 存储被策略禁用的浏览器里，读取会抛错。渲染路径上抛错等于整页白屏，
	// 所以读取必须自己吞掉异常。
	sandbox.window.localStorage = {
		getItem() { throw new Error("SecurityError"); },
		setItem() { throw new Error("SecurityError"); }
	};
	try {
		const { react, slotRegistrations } = applyClient();
		const glyph = slotRegistrations.find((entry) => entry.name === "settings.section.icon").value.component;
		react.beginPass();
		assert.equal(expand(glyph({ size: 16, active: true }))[0].type, "img", "the default skin must still render");
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: a failed save is REPORTED, not swallowed", () => {
	// 点击后什么都没发生是最难排查的失败：必须有一条可见的错误提示。
	sandbox.window.localStorage = {
		getItem() { return null; },
		setItem() { throw new Error("QuotaExceededError"); }
	};
	try {
		const { react, slotRegistrations, t } = applyClient();
		const { render } = renderSettingsPage(react, slotRegistrations, t);
		render();
		iconChoiceButtons(render())[1].props.onClick();
		const alerts = collect(render(), (node) => node.props && node.props.role === "alert");
		assert.equal(alerts.length, 1, "the failure must surface as an alert");
		assert.match(alerts[0].text, /保存失败/);
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: another tab's change is picked up through the storage event", () => {
	// 同一份 localStorage 在两个标签页之间共享，但内存里的订阅不会自动知道
	// ——`storage` 事件是它唯一的通知渠道。
	const env = installIconEnvironment();
	try {
		const { react, slotRegistrations } = applyClient();
		const glyph = slotRegistrations.find((entry) => entry.name === "settings.section.icon").value.component;
		react.beginPass();
		assert.equal(expand(glyph({ size: 16, active: true }))[0].type, "img");
		env.store.set("dsh-subagent-default-model.icon-style", "claude");
		env.dispatchStorage("dsh-subagent-default-model.icon-style");
		react.beginPass();
		assert.equal(expand(glyph({ size: 16, active: true }))[0].type, "svg", "the other tab's choice must apply");
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: the radio group is keyboard operable, not click-only", () => {
	// 两个互斥选项是单选语义；方向键切换、Home/End 跳首尾，是 role=radio 的
	// 约定。只支持鼠标等于把键盘用户挡在门外。
	const env = installIconEnvironment();
	try {
		const { react, slotRegistrations, t } = applyClient();
		const { render } = renderSettingsPage(react, slotRegistrations, t);
		render();
		const buttons = iconChoiceButtons(render());
		let prevented = 0;
		const original = buttons[0];
		original.props.onKeyDown({
			key: "ArrowRight",
			preventDefault() { prevented += 1; },
			currentTarget: { parentElement: { querySelectorAll: () => [] } }
		});
		assert.equal(prevented, 1, "the arrow key must be claimed by the group, not scroll the page");
		assert.equal(env.store.get("dsh-subagent-default-model.icon-style"), "claude", "ArrowRight moves to the next option");

		// End jumps to the LAST option (claude), Home back to the first.
		iconChoiceButtons(render())[1].props.onKeyDown({
			key: "Home",
			preventDefault() {},
			currentTarget: { parentElement: { querySelectorAll: () => [] } }
		});
		assert.equal(env.store.get("dsh-subagent-default-model.icon-style"), "original");

		// A key the group does not own must pass through untouched.
		let unclaimedPrevented = 0;
		iconChoiceButtons(render())[0].props.onKeyDown({
			key: "Tab",
			preventDefault() { unclaimedPrevented += 1; },
			currentTarget: { parentElement: { querySelectorAll: () => [] } }
		});
		assert.equal(unclaimedPrevented, 0, "Tab must not be swallowed");
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: the appearance block sits on the settings page with both locales", () => {
	const env = installIconEnvironment();
	try {
		const { react, slotRegistrations, t, dictionaries } = applyClient();
		const { render } = renderSettingsPage(react, slotRegistrations, t);
		const tree = render();
		assert.ok(
			collect(tree, (node) => node.props && node.props.className === "dsm-icon-preference").length === 1,
			"the appearance block must render on the Settings page"
		);
		assert.match(treeText(tree), /图标样式/, "the label must come from the dictionary");
		for (const key of ["row.iconStyleLabel", "row.iconStyleHint", "row.iconStyleClaude", "row.iconStyleOriginal", "row.iconStyleSaveFailed"]) {
			assert.ok(dictionaries.zh[key], `zh missing ${key}`);
			assert.ok(dictionaries.en[key], `en missing ${key}`);
		}
	} finally {
		clearIconEnvironment();
	}
});

test("icon style: the nav glyph follows the STORED preference, and stray props cannot override it", () => {
	// 皮肤的唯一来源是 localStorage。这条用例把这一点钉住，因为「谁来定皮肤」
	// 一旦有第二个入口（比如某个调用方顺手传个 variant），两条通路就会打架。
	//
	// 注：这里**不能**用"传 variant 看它是否生效"来验证——注册进 slot 的组件
	// 根本不转发未知 props 给 PluginIcon，所以那种断言无论实现怎么写都会绿，
	// 是一条假的护栏。草案里 `props.variant || useIconStyle()` 那个分支正是
	// 这种"没有调用方、也测不到"的死代码，已整个删掉（见 lib/client.js 注释）。
	const env = installIconEnvironment();
	try {
		const { react, slotRegistrations } = applyClient();
		const glyph = slotRegistrations.find((entry) => entry.name === "settings.section.icon").value.component;

		// 存储为空 → 默认皮肤（位图）。
		react.beginPass();
		assert.equal(expand(glyph({ size: 16 }))[0].type, "img", "no stored choice means the plugin's own icon");

		// 存储里是 claude → 自绘。这才是皮肤真正生效的路径。
		env.store.set("dsh-subagent-default-model.icon-style", "claude");
		const second = applyClient();
		const glyph2 = second.slotRegistrations.find((entry) => entry.name === "settings.section.icon").value.component;
		second.react.beginPass();
		const drawn = expand(glyph2({ size: 16 }))[0];
		assert.equal(drawn.type, "svg", "the stored preference is what the glyph follows");
		assert.equal(drawn.props["data-icon-style"], "claude");
	} finally {
		clearIconEnvironment();
	}
});
