// dsh-subagent-default-model client — settings panel for the subagent default model.
// Extracted from @aaravarr/dsh-subagent-max (licensed MIT) and adapted as a
// standalone client entry for this plugin.

window.__ModuleLoader__.load({
  id: "dsh-subagent-default-model",
  factory: function (require) {
    var React = require("react");
    var primitives = require("@deepseek-ai/dsh-client-ui-primitives");
    var Toast = primitives.Toast;
    // ── 图标族适配（DSH 0.1.7 起重命名）──────────────────────────────────
    // 旧命名以尺寸为后缀（IconChevronDownOutline14），新命名改为粗细语义后缀
    // （IconChevronDownOutlineRegular / …Medium）。按名探测取第一个可用的，
    // 全缺失时由使用点渲染自绘字形——把 undefined 直接交给 React.createElement
    // 会在渲染期抛错。
    var IconChevronDown = primitives.IconChevronDownOutlineRegular
      || primitives.IconChevronDownOutlineMedium
      || primitives.IconChevronDownOutline14
      || null;

    // ── GitHub 页面（「鼓励一下」链接目标） ──────────────────────────────
    var DSM_GITHUB_URL = "https://github.com/dingminhua/dsh-subagent-default-model";

    // ── 客户端构建标记（诊断用）──────────────────────────────────────────
    // 出现在设置卡常显的 [diag] 行里。保存失败排查期间，它回答「页面到底
    // 跑的是哪一个 client bundle」——宿主在启动时快照 bundle，页面可能仍
    // 持有旧版本；一眼对出构建号即可排除/坐实这一点。每次改 client.js
    // 排查时必须递增它。
    var DSM_CLIENT_BUILD = "2026-12-31.1";

    // ── plugin icon (LD brand logo, 64px) ────────────────────────────────
    var DSM_ICON = "data:image/png;base64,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";
    var SETTINGS_CSS = ".dsm-model-settings{display:flex;flex-direction:column;gap:14px;margin:0;padding:0}.dsm-model-settings-list{display:flex;flex-direction:column;gap:10px}.dsm-model-settings-route{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) auto;gap:8px;align-items:end;padding:10px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:10px;background:var(--dsw-alias-bg-layer-3,#202126)}.dsm-model-settings-field{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#b8b8b8)}.dsm-model-settings-select{width:100%;max-width:220px;height:32px;padding:0 28px 0 10px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:8px;background:var(--dsw-alias-bg-layer-2,#232529);color:var(--dsw-alias-label-primary,#e6e6e6);font:inherit;font-size:13px;line-height:1.5}.dsm-model-settings-select:focus{outline:2px solid var(--dsw-alias-state-business-primary,#5686fe);outline-offset:1px}.dsm-model-settings-select:disabled{color:var(--dsw-alias-label-tertiary,#999);cursor:default}.dsm-model-settings-remove{height:32px;min-width:32px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#b8b8b8);cursor:pointer;font-size:16px;line-height:1}.dsm-model-settings-remove:hover{color:var(--dsw-alias-state-error-primary,#ef4444);background:var(--dsw-alias-interactive-bg-hover-danger,rgba(242,90,90,.15))}.dsm-model-settings-options{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.dsm-model-settings-strategy{display:flex;align-items:center;gap:8px;white-space:nowrap;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#b8b8b8)}.dsm-model-settings-strategy .dsm-model-settings-select{max-width:150px}.dsm-model-settings-failover{display:flex;align-items:center;gap:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#b8b8b8);cursor:pointer}.dsm-model-settings-failover input[type=checkbox]{cursor:pointer}.dsm-failover-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#999);white-space:nowrap}.dsm-model-settings-inject-route{display:flex;align-items:center;gap:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#b8b8b8);cursor:pointer}.dsm-model-settings-inject-route input[type=checkbox]{cursor:pointer}.dsm-inject-route-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#999)}.dsm-model-settings-apply-fork{display:flex;align-items:center;gap:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#b8b8b8);cursor:pointer}.dsm-model-settings-apply-fork input[type=checkbox]{cursor:pointer}.dsm-apply-fork-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#999)}.dsm-model-settings-footer{border-top:1px solid var(--dsw-alias-border-l2,#36373b);display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:12px 0 4px}.dsm-model-settings-footer-left{display:flex;align-items:center;gap:10px;flex:1;min-width:0}.dsm-model-settings-footer-status{flex:1;min-width:0;color:var(--dsw-alias-label-secondary,#b8b8b8);font-size:12px;line-height:1.5}.dsm-model-settings-footer-error{flex:1;min-width:0;color:var(--dsw-alias-label-error,#ef4444);font-size:12px;line-height:1.5}.dsm-btn{appearance:none;font:inherit;cursor:pointer;border:1px solid transparent;border-radius:8px;padding:5px 14px;font-size:13px;line-height:1.5}.dsm-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#5686fe);outline-offset:1px}.dsm-btn:disabled{opacity:.4;cursor:default}.dsm-btn-outline{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);background:transparent;font-weight:500}.dsm-btn-outline:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-dimmed);background:rgba(255,255,255,.04)}.dsm-btn-primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-3)}.dsm-btn-primary:hover:not(:disabled){opacity:.9}.dsm-model-settings-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#b8b8b8)}.dsm-plugin-card{border:1px solid var(--dsw-alias-border-l2,#36373b);background:var(--dsw-alias-bg-layer-3,#202126);border-radius:12px;list-style:none;transition:border-color .16s,background .16s}.dsm-plugin-card:hover{border-color:var(--dsw-alias-label-dimmed,#777)}.dsm-plugin-card-open{background:var(--dsw-alias-bg-layer-2,#25262b);border-color:var(--dsw-alias-label-dimmed,#777)}.dsm-plugin-card-header{appearance:none;width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer;background:transparent;border:0;border-radius:12px;align-items:center;gap:12px;padding:14px 16px;display:flex}.dsm-plugin-card-header:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#5686fe);outline-offset:-2px}.dsm-plugin-card-head{flex-direction:column;flex:1;gap:4px;min-width:0;display:flex}.dsm-plugin-card-title{color:var(--dsw-alias-label-primary,#e6e6e6);font-size:15px;font-weight:600;line-height:1.4}.dsm-plugin-card-description{color:var(--dsw-alias-label-tertiary,#999);font-size:13px;line-height:1.5}.dsm-plugin-card-chevron{color:var(--dsw-alias-label-tertiary,#999);flex:none;display:inline-flex;transition:transform .16s}.dsm-plugin-card-chevron-open{transform:rotate(180deg)}.dsm-plugin-card-caret{color:inherit;font-size:12px;line-height:1;display:inline-flex}.dsm-plugin-card-body{border-top:1px solid var(--dsw-alias-border-l2,#36373b);margin:0 16px;padding:0 0 8px}.dsm-plugin-card-body .dsm-model-settings{margin:0;padding:12px 0 0;background:transparent;border:0;border-radius:0}.dsm-plugin-card-body .dsm-model-settings-head{display:none}.dsm-plugin-card-icon{width:32px;height:32px;flex:none;border-radius:7px}.dsm-model-settings-cheer{display:inline-flex;align-items:center;gap:4px;flex:none;text-decoration:underline;text-underline-offset:2px;color:var(--dsw-alias-label-tertiary,#999);font-size:13px;line-height:1.5;transition:color .16s}.dsm-model-settings-cheer-star{font-size:12px;line-height:1;display:inline-flex}.dsm-model-settings-cheer:hover{color:var(--dsw-alias-label-primary,#e6e6e6)}.dsm-model-settings-cheer:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#5686fe);outline-offset:2px}.dsm-model-settings-warn{grid-column:1/-1;color:var(--dsw-alias-label-error,#ef4444);font-size:12px;line-height:18px}.dsm-model-settings-warn-list{display:flex;flex-direction:column;gap:4px;color:var(--dsw-alias-label-error,#ef4444);font-size:12px;line-height:18px}.dsm-model-settings-section{display:flex;flex-direction:column;gap:14px}.dsm-settings-heading{margin:0;font-size:16px;font-weight:600;line-height:24px;color:var(--dsw-alias-label-primary,#e6e6e6)}.dsm-settings-intro{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary,#b8b8b8)}.dsm-model-settings-section .dsm-model-settings{margin:0;padding:0;background:transparent;border:0;border-radius:0}.dsm-settings-values{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary,#b8b8b8)}.dsm-settings-values li::marker{color:var(--dsw-alias-label-tertiary,#999)}.dsm-model-settings-diag{display:flex;flex-direction:column;gap:4px}.dsm-model-settings-diag-toggle{appearance:none;font:inherit;cursor:pointer;background:transparent;border:0;padding:2px 0;display:flex;align-items:center;gap:6px;color:var(--dsw-alias-label-tertiary,#999);font-size:12px;line-height:18px;text-align:left;min-width:0}.dsm-model-settings-diag-toggle:hover{color:var(--dsw-alias-label-secondary,#b8b8b8)}.dsm-model-settings-diag-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#5686fe);outline-offset:1px;border-radius:3px}.dsm-model-settings-diag-caret{flex:none;font-size:10px;line-height:1;display:inline-flex}.dsm-model-settings-diag-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-caption,#777)}.dsm-icon-preference{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--dsw-alias-border-l2,#36373b);color:var(--dsw-alias-label-primary,#e6e6e6)}.dsm-icon-preference-copy{display:flex;flex-direction:column;gap:4px;flex:1;min-width:180px;font-size:13px;line-height:20px}.dsm-icon-preference-copy>span{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#999)}.dsm-icon-choices{display:flex;flex-wrap:wrap;gap:6px}.dsm-icon-choices>button{appearance:none;display:inline-flex;align-items:center;gap:8px;font:inherit;font-size:12px;line-height:20px;color:inherit;background:transparent;border:1px solid var(--dsw-alias-border-l2,#777);border-radius:8px;padding:7px 10px;cursor:pointer}.dsm-icon-choices>button[aria-checked=true]{border-color:var(--dsw-alias-brand-primary,#5686fe);background:var(--dsw-alias-bg-layer-2,#25262b)}.dsm-icon-choices>button:hover{border-color:var(--dsw-alias-label-dimmed,#777)}.dsm-icon-choices>button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#5686fe);outline-offset:2px}.dsm-icon-save-error{margin:0;color:var(--dsw-alias-label-error,#ef4444);font-size:12px;line-height:18px}";

    if (typeof document !== "undefined") {
      var cssId = "dsh-subagent-default-model/client.css";
      if (!document.querySelector("style[data-plugin-css='" + cssId + "']")) {
        var styleTag = document.createElement("style");
        styleTag.dataset.plugin = "dsh-subagent-default-model";
        styleTag.dataset.pluginCss = cssId;
        styleTag.textContent = SETTINGS_CSS;
        document.head.appendChild(styleTag);
      }
    }

    // ── 图标样式（可选皮肤）──────────────────────────────────────────────
    //
    // 与同族插件（dsh-connect-workbuddy / dsh-connect-trae）保持一致的实现：
    // 图标外观是**本地偏好**，存在浏览器 localStorage 里，不写进 profile 配置
    // ——它不影响任何行为，也不该被当成"设置"在多台机器之间同步。
    //
    // 默认值是本插件自己的图标（original），不是 Claude 皮肤。这一点是刻意的：
    // 一个从未选过的用户不该在打开页面时就被换成另一种身份标识；皮肤是"选择"，
    // 所以必须由人选。同时 original 也是读不到 localStorage（存储被禁）时的
    // 兜底值，于是首帧与服务端快照一致，不会出现闪一下再换。
    var ICON_STYLE_STORAGE_KEY = "dsh-subagent-default-model.icon-style";
    var DEFAULT_ICON_STYLE = "original";
    var ALTERNATE_ICON_STYLE = "claude";
    var ICON_STYLE_VARIANTS = [DEFAULT_ICON_STYLE, ALTERNATE_ICON_STYLE];

    /** localStorage，或 undefined（被策略禁用 / 非浏览器环境）。 */
    function iconStorage() {
      try {
        return typeof window !== "undefined" && window.localStorage ? window.localStorage : undefined;
      } catch (_storageError) {
        return undefined;
      }
    }

    /**
     * 当前皮肤。比较的是 ALTERNATE_ICON_STYLE 而不是写死的 "claude"：
     * 默认值只声明一次，改默认值时两条分支才会一起动——早期版本把默认值
     * 写成常量、比较却写死另一个字面量，结果"改默认值"根本不生效。
     */
    function iconStyleSnapshot() {
      try {
        var store = iconStorage();
        return store && store.getItem(ICON_STYLE_STORAGE_KEY) === ALTERNATE_ICON_STYLE
          ? ALTERNATE_ICON_STYLE
          : DEFAULT_ICON_STYLE;
      } catch (_readError) {
        return DEFAULT_ICON_STYLE;
      }
    }

    /**
     * 本标签页内的订阅者。
     *
     * 为什么不是自定义 DOM 事件：同标签页的联动是**功能本身**（点一下就要
     * 立刻换），不能挂在 `Event` 构造器的可用性上——vm/旧环境里没有它就
     * 会静默失效。跨标签页的同步仍然走 `storage` 事件，那才是它的语义。
     */
    var iconStyleListeners = [];

    function subscribeIconStyle(listener) {
      iconStyleListeners.push(listener);
      var onStorage = function (event) {
        if (!event || event.key === ICON_STYLE_STORAGE_KEY || event.key === null) listener();
      };
      var removable = typeof window !== "undefined" && typeof window.addEventListener === "function";
      if (removable) window.addEventListener("storage", onStorage);
      return function () {
        var at = iconStyleListeners.indexOf(listener);
        if (at >= 0) iconStyleListeners.splice(at, 1);
        if (removable) window.removeEventListener("storage", onStorage);
      };
    }

    function notifyIconStyle() {
      var listeners = iconStyleListeners.slice();
      for (var index = 0; index < listeners.length; index += 1) listeners[index]();
    }

    /** 写入并广播。写入失败（存储被禁）抛错，由调用方渲染错误提示。 */
    function setIconStyle(value) {
      var store = iconStorage();
      if (!store) throw new Error("localStorage is unavailable");
      store.setItem(ICON_STYLE_STORAGE_KEY, value);
      notifyIconStyle();
    }

    /**
     * 读取当前皮肤的 hook。
     *
     * 这里没有直接用 React.useSyncExternalStore：它要求 React 18+，而测试里
     * 的 React 替身只实现 useState/useEffect。useState + useEffect(subscribe)
     * 的语义与之一致（订阅外部可变源），且两个版本都能跑。
     */
    function useIconStyle() {
      var state = React.useState(iconStyleSnapshot);
      var variant = state[0];
      var setVariant = state[1];
      React.useEffect(function () {
        return subscribeIconStyle(function () {
          setVariant(iconStyleSnapshot());
        });
      }, []);
      return variant;
    }

    /**
     * 画一个插件图标。**不是**组件（不调用 hook），因此可以在 hook 持有者里
     * 直接调用，也可以在预览里按指定 variant 调用。
     *
     * original：本插件的品牌位图（与 dsh-ldvh / workbuddy / trae 同族的 LD 标记）。
     * claude：保留同一 LD 轮廓，用 currentColor 跟随主题文字色——这样深浅主题下
     * 都不会出现一块突兀的白色方块，也不会与宿主自绘图标风格打架。
     */
    function renderPluginIcon(options) {
      var size = typeof options.size === "number" ? options.size : 16;
      var variant = options.variant === ALTERNATE_ICON_STYLE ? ALTERNATE_ICON_STYLE : DEFAULT_ICON_STYLE;
      var shared = {
        className: options.className,
        width: size,
        height: size,
        style: Object.assign({ flexShrink: 0 }, options.style || {}),
        "aria-hidden": "true"
      };
      if (variant === DEFAULT_ICON_STYLE) {
        return React.createElement("img", Object.assign({}, shared, {
          src: DSM_ICON,
          alt: "",
          style: Object.assign({}, shared.style, {
            borderRadius: Math.max(2, Math.round(size / 8)) + "px",
            display: "block",
            objectFit: "contain",
            opacity: options.dimmed === true ? 0.75 : 1
          })
        }));
      }
      return React.createElement("svg", Object.assign({}, shared, {
        viewBox: "0 0 24 24",
        fill: "currentColor",
        "data-icon-style": ALTERNATE_ICON_STYLE,
        "data-plugin-icon": "dsh-subagent-default-model",
        style: Object.assign({}, shared.style, { display: "block", opacity: options.dimmed === true ? 0.75 : 1 })
      }),
        React.createElement("path", { d: "M4.5 5.5h3v11h3l3-3v4l-2 2h-7z" }),
        React.createElement("path", { d: "M10.5 5.5H15a7 7 0 0 1 0 14h-2v-3h2a4 4 0 0 0 0-8h-1.5v2l-3 3z" })
      );
    }

    /**
     * 跟随当前皮肤的画法（组件，持有订阅）。
     *
     * **没有 `variant` 入参，这是刻意的。** 草案里有过 `variant: props.variant ||
     * useIconStyle()`，好让调用方按需覆盖皮肤——那是死代码（没有任何调用方传
     * variant），而且它把 hook 放在了 `||` 右边：传了 variant 的那次渲染会少调
     * 一个 hook，同一个实例下次换 props 重渲染时 React 抛
     * "Rendered fewer hooks than expected"。
     *
     * 需要按指定皮肤画（选择器的预览）时，直接调**非组件**的
     * `renderPluginIcon({ variant })`——它不持有 hook，天然没有这个问题。
     */
    function PluginIcon(props) {
      return renderPluginIcon({
        variant: useIconStyle(),
        size: props.size,
        className: props.className,
        style: props.style,
        dimmed: props.dimmed
      });
    }

    /**
     * 皮肤选择器：每个选项预览真实图标，点一下立即生效并持久化。
     *
     * role=radio + 方向键导航，与同族插件一致：两个互斥选项用单选语义，
     * 键盘用户不需要 Tab 两次才能切换。
     */
    function IconStylePreference(props) {
      var t = props.t;
      var selected = useIconStyle();
      var errorState = React.useState(false);
      var error = errorState[0];
      var setError = errorState[1];
      var choose = function (variant) {
        try {
          setIconStyle(variant);
          setError(false);
        } catch (_writeError) {
          setError(true);
        }
      };
      return React.createElement("div", { className: "dsm-icon-preference" },
        React.createElement("div", { className: "dsm-icon-preference-copy" },
          React.createElement("b", null, t("row.iconStyleLabel")),
          React.createElement("span", null, t("row.iconStyleLead")),
          React.createElement("span", null, t("row.iconStyleHint"))
        ),
        React.createElement("div", {
          className: "dsm-icon-choices",
          role: "radiogroup",
          "aria-label": t("row.iconStyleLabel")
        }, ICON_STYLE_VARIANTS.map(function (variant) {
          return React.createElement("button", {
            key: variant,
            type: "button",
            role: "radio",
            "aria-checked": selected === variant,
            tabIndex: selected === variant ? 0 : -1,
            "data-icon-style-option": variant,
            onKeyDown: function (event) {
              var keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
              if (keys.indexOf(event.key) < 0) return;
              event.preventDefault();
              var next = event.key === "Home"
                ? ICON_STYLE_VARIANTS[0]
                : event.key === "End"
                  ? ICON_STYLE_VARIANTS[ICON_STYLE_VARIANTS.length - 1]
                  : (variant === ICON_STYLE_VARIANTS[0] ? ICON_STYLE_VARIANTS[1] : ICON_STYLE_VARIANTS[0]);
              choose(next);
              var buttons = event.currentTarget && event.currentTarget.parentElement
                ? event.currentTarget.parentElement.querySelectorAll("[role=radio]")
                : null;
              var index = ICON_STYLE_VARIANTS.indexOf(next);
              if (buttons && buttons[index] && typeof buttons[index].focus === "function") buttons[index].focus();
            },
            onClick: function () { choose(variant); }
          },
            renderPluginIcon({ variant: variant, size: 20 }),
            t(variant === ALTERNATE_ICON_STYLE ? "row.iconStyleClaude" : "row.iconStyleOriginal")
          );
        })),
        error ? React.createElement("p", { role: "alert", className: "dsm-icon-save-error" }, t("row.iconStyleSaveFailed")) : null
      );
    }

    // ── locale ───────────────────────────────────────────────────────────
    var SUBAGENT_ROW_LOCALE = "settings.subagentModel";

    // ── 为什么这里**没有**自绘的对话流行 ─────────────────────────────────
    //
    // 曾经有：一个自有节点 kind（`chat-subagent-model-notice`）+ 一个
    // `conversation.chat.node` 渲染器 + 一套配套样式，用来在对话流里画
    // 「上下文注入 · dsh-subagent-default-model · provider/model」。
    //
    // 它存在的前提已经失效。那段绕过针对的是 DSH 0.1.7 的
    // `isVisibleChatNode()`——它当时硬排除 `node.kind === "context"`，于是插件
    // 注入的 `user/message` 在对话流里永远不可见，只能靠自有 kind 才显示。
    // 当前宿主（0.2.2）的可见性规则只排除 `visibility !== "visible"` 与
    // `system-prompt`，`context` 本身是**可见**的，并由
    // `ContextMessageNodeView` → `ContextInjectionRow` 渲染成
    // 「上下文注入 · <producer> · <summary>」，其中 summary 读自
    // `source.summary`、form 只决定展开后的正文。
    //
    // 也就是说：只要注入是真注入（落进 session 的 `user/message`），宿主自己就
    // 会画那一行；再画一条一模一样的，用户会看到两行「上下文注入」。所以自绘
    // 那一套已整段删除，界面行由宿主统一负责，本插件的注入只提供
    // `source.kind` / `form: "notice"` / `summary`。
    var SUBAGENT_ROW_ZH = {
      "row.title": "子代理默认模型（dsh-subagent-default-model）",
      "row.desc": "为 subagent / subagent_fork 选择一个或多个默认路由；清空后子代理继承父会话路由。",
      "section.title": "子代理默认模型",
      "section.intro": "三个核心用途：",
      "section.value1": "多模型分配：按轮换或随机策略，为每次子代理指派池中的一条路由。",
      "section.value2": "跨供应商故障转移：连接失败时自动切到另一家供应商的模型，耗尽才放行真实错误。",
      "section.value3": "路由可见可查：当前供应商与模型显示在轨迹和对话里，并写进子代理自己的上下文。",
      "section.diagToggle": "诊断信息",
      "section.diagHint": "排查保存问题时展开",
      "row.provider": "Provider",
      "row.model": "Model",
      "row.effort": "推理强度",
      "row.add": "添加模型",
      "row.remove": "移除模型",
      "row.strategy": "分配策略",
      "row.roundRobin": "轮换",
      "row.random": "随机",
      "row.inherit": "（继承父会话路由）",
      "row.empty": "尚未指定默认模型，子代理将继承父会话路由。",
      "row.effortDefault": "Default",
      "row.discard": "放弃修改",
      "row.expand": "展开",
      "row.collapse": "收起",
      "row.cheer": "鼓励一下",
      "row.save": "保存",
      "row.saving": "保存中…",
      "row.saved": "已保存",
      "row.incomplete": "请为每个模型路由选择 Provider 和 Model。",
      "row.catalogEmpty": "模型目录尚未就绪（正在等待网关返回供应商与模型）。稍候片刻；若长时间为空，请检查 Provider 插件是否已启用。",
      "row.effortNoDeclaration": "该模型当前未声明任何推理强度；子代理会因 effort 不被支持而一个请求都发不出（清空此项或改选模型）。",
      "row.effortNotDeclared": "该模型当前未声明「{effort}」推理强度；子代理会因此无法启动（改选其它强度或清空此项）。",
      "row.saveFailed": "保存失败（{message}），请重试。",
      "row.settingsUnavailable": "本机宿主未为此插件提供设置存储（{message}），暂时无法保存；请确认插件已在当前 profile 中启用，然后重启 DSH。",
      "row.toastSaved": "子代理默认模型设置已保存。",
      "row.failoverEnabled": "连接类或认证类失败时按队列与策略切换模型（额度耗尽始终自动切换，不受此开关影响）",
      "row.failoverHint": "（需配置 ≥2 个模型；失败时自动切到下一条并继续运行，默认整池试完才停止）。",
      "row.injectRouteContext": "把当前模型与供应商写进子代理上下文",
      "row.injectRouteContextHint": "（子代理从第 2 步起能回答自己跑在哪个模型上；这是一行真实提示词，不是界面显示）。",
      "row.applyToForkChildren": "让 subagent_fork 子代理也使用这里设定的模型",
      "row.applyToForkChildrenHint": "（默认关闭。fork 子代理会继承父会话的完整对话，宿主因此让它留在父路由上，好让这段前缀能复用缓存；开启后它会改用这里的模型，代价是那段继承的上下文要在新模型上重新算一次）。",
      "row.trajectoryModel": "当前供应商/模型",
      "row.iconStyleLead": "外观 —— 插件长什么样，不是它能做什么。",
      "row.iconStyleLabel": "图标样式",
      "row.iconStyleHint": "点一下立即应用到设置页、导航栏与插件卡。默认是本插件自己的图标；另一个皮肤跟随主题的文字颜色。选择只存在当前浏览器里。",
      "row.iconStyleClaude": "Claude 风格",
      "row.iconStyleOriginal": "默认图标",
      "row.iconStyleSaveFailed": "图标选择保存失败，请检查浏览器存储权限。"
    };
    var SUBAGENT_ROW_EN = {
      "row.title": "Subagent default model (dsh-subagent-default-model)",
      "row.desc": "Choose one or more default routes for subagent / subagent_fork; clear them to inherit the parent session route.",
      "section.title": "Subagent default model",
      "section.intro": "Three things this plugin does:",
      "section.value1": "Multi-model assignment: hand each subagent one route from the pool, by rotation or at random.",
      "section.value2": "Cross-provider failover: switch to another vendor's model when a connection fails, surfacing the real error only once the pool is spent.",
      "section.value3": "Visible route: the live provider and model show in the trajectory and conversation, and are written into the subagent's own context.",
      "section.diagToggle": "Diagnostics",
      "section.diagHint": "expand when triaging a save problem",
      "row.provider": "Provider",
      "row.model": "Model",
      "row.effort": "Reasoning strength",
      "row.add": "Add model",
      "row.remove": "Remove model",
      "row.strategy": "Distribution",
      "row.roundRobin": "Round-robin",
      "row.random": "Random",
      "row.inherit": "(inherit parent route)",
      "row.effortDefault": "Default",
      "row.empty": "No default model is selected; subagents inherit the parent route.",
      "row.discard": "Discard",
      "row.expand": "Expand",
      "row.collapse": "Collapse",
      "row.cheer": "Star on GitHub",
      "row.save": "Save",
      "row.saving": "Saving…",
      "row.saved": "Saved",
      "row.incomplete": "Choose a provider and model for every route.",
      "row.catalogEmpty": "The model catalog is not ready yet (waiting for the gateway to report providers and models). Give it a moment; if it stays empty, check whether the provider plugin is enabled.",
      "row.effortNoDeclaration": "This model declares no reasoning efforts right now; subagents will fail to issue any request with the configured effort (clear it or pick another model).",
      "row.effortNotDeclared": "This model does not declare the \"{effort}\" reasoning effort right now; subagents will fail to start (pick another effort or clear it).",
      "row.saveFailed": "Could not save the setting ({message}). Try again.",
      "row.settingsUnavailable": "This Host serves no settings store for the plugin ({message}), so saving is unavailable. Check that the plugin is enabled in the current profile, then restart DSH.",
      "row.toastSaved": "Subagent default model settings saved.",
      "row.failoverEnabled": "Switch models by queue and strategy on connection-class or auth failures (quota exhaustion always switches, regardless of this toggle)",
      "row.failoverHint": "(requires at least 2 configured models; on failure it switches to the next route and keeps going, trying the whole pool by default).",
      "row.injectRouteContext": "Tell subagents which model and provider they run on",
      "row.injectRouteContextHint": "(from step 2 a subagent can answer which model it is; a real prompt line, not a display row).",
      "row.applyToForkChildren": "Also apply these models to subagent_fork children",
      "row.applyToForkChildrenHint": "(off by default. A fork child inherits the parent's full conversation, so the host keeps it on the parent's route to preserve cache reuse of that prefix; turning this on moves it to the configured model and re-runs the inherited context once on the new model).",
      "row.trajectoryModel": "Current provider/model",
      "row.iconStyleLead": "Appearance — what the plugin looks like, not what it may do.",
      "row.iconStyleLabel": "Icon style",
      "row.iconStyleHint": "Takes effect on the click in the settings page, the nav rail and the plugin card. The default is this plugin's own icon; the alternative skin follows the theme's text colour. The choice is stored in this browser only.",
      "row.iconStyleClaude": "Claude style",
      "row.iconStyleOriginal": "Default icon",
      "row.iconStyleSaveFailed": "The icon choice could not be saved. Check browser storage permissions."
    };

    // ── helpers ──────────────────────────────────────────────────────────
    // This plugin's DECLARED Loader entry id = `cordis.patch.yml` `insert.id`.
    // On 0.1.7 the settings namespace IS a Loader entry id, and the Desktop host
    // mounts community bundles as `include:<name>` — so the served name is
    // host-chosen and cannot be assumed here. `configForms.get()` matches the
    // served-namespace directory EXACTLY: binding a namespace nothing serves
    // fails silently (`status: unavailable`, no error, every write refused), so
    // the served name is probed from the describe mirror on every change instead
    // (see `servedNamespaceNow` in the `configForms` block).
    var SUBAGENT_MODEL_SETTINGS_NS = "dsh-subagent-default-model";

    // Decode a stored section into the card's route list.
    //
    // An EMPTY entry is dropped rather than decoded (issue #2). A bare `""` in
    // `models`, or an object with neither provider nor model, carries no route;
    // decoding it (the old behaviour) produced `{ provider: <section provider>,
    // model: "" }` — identical in the UI to a genuine half-filled row, so the
    // user saw a mysterious unfillable row after a restart, with no way to tell
    // it apart from their own draft. `serializeDefaultModels` no longer writes
    // such entries, and this keeps a document written by an older version from
    // resurrecting one.
    function normalizeDefaultModels(value) {
      var result = [];
      if (Array.isArray(value.models) && value.models.length > 0) {
        for (var i = 0; i < value.models.length; i++) {
          var entry = value.models[i];
          if (typeof entry === "string") {
            if (entry === "") continue;
            result.push({ provider: value.provider || "", model: entry, reasoningEffort: "" });
          } else if (entry && typeof entry === "object") {
            if (!entry.provider && !entry.model) continue;
            result.push({ provider: entry.provider || value.provider || "", model: entry.model || "", reasoningEffort: entry.reasoningEffort || "" });
          }
        }
      } else if (value.provider || value.model) {
        result.push({ provider: value.provider || "", model: value.model || "", reasoningEffort: value.reasoningEffort || "" });
      }
      return result;
    }

    function serializeDefaultModels(previousValue, routes, strategy, failoverEnabled, injectRouteContext, applyToForkChildren) {
      // Drop rows with neither a provider nor a model BEFORE anything else
      // (issue #2). `save()` already filters, and this is the second line of
      // defence: an all-empty row used to serialize as a bare `""` (its
      // provider matched the section, so only `route.model` — the empty string
      // — was written), which `normalizeDefaultModels` decoded back into
      // `{ provider: <section provider>, model: "" }` — a row the UI can never
      // complete, re-locking Save on the NEXT start. Filtering here makes that
      // loss impossible regardless of which caller reaches this function.
      routes = (routes || []).filter(function (route) {
        return route && (Boolean(route.provider) || Boolean(route.model));
      });
      var next = Object.assign({}, previousValue || {});
      next.failoverEnabled = failoverEnabled === false ? false : true;
      next.injectRouteContext = injectRouteContext === false ? false : true;
      next.applyToForkChildren = applyToForkChildren === true;
      if (routes.length === 0) {
        next.provider = "";
        next.model = "";
        next.models = [];
        next.strategy = "round-robin";
        delete next.reasoningEffort;
        return next;
      }
      var provider = routes[0].provider;
      var sharedEffort = routes[0].reasoningEffort;
      var allSameEffort = routes.every(function (route) { return route.reasoningEffort === sharedEffort; });
      next.provider = provider;
      next.model = "";
      next.models = routes.map(function (route) {
        // The bare-string (same-provider) form is an OPTIMIZATION, and it is
        // only lossless when the row actually names a model. A row with a
        // provider but no model yet — the normal state right after picking a
        // provider — must stay an explicit object, because the bare form would
        // be `""` and `normalizeDefaultModels` would read that back as a
        // fillable-looking row (issue #2's persistence loop).
        if (route.provider === provider && !route.reasoningEffort && route.model) {
          return route.model;
        }
        var base = { provider: route.provider, model: route.model };
        if (route.reasoningEffort) {
          base.reasoningEffort = route.reasoningEffort;
        }
        return base;
      });
      next.strategy = strategy === "random" ? "random" : "round-robin";
      if (allSameEffort && sharedEffort) {
        next.reasoningEffort = sharedEffort;
      } else {
        delete next.reasoningEffort;
      }
      return next;
    }

    // ── effort capability check ──────────────────────────────────────────
    // A configured `reasoningEffort` that the target model does not declare
    // makes every delegation fail before its first request: the harness
    // assembles no system prompt and injects no context, so the subagent looks
    // like "nothing was injected". The provider catalog is the only source of
    // truth for that capability, and it can lag (a model may declare efforts
    // only after its directory refreshes). Report the mismatch in the panel so
    // the user learns it before saving, instead of diagnosing a silent failure.
    //
    // Pure: given one route and the loaded catalog groups, return the
    // diagnostic key + params, or null when the route is fine or unknown.
    // An unknown provider/model yields null: an absent catalog entry must
    // never be reported as "unsupported" (the model may be valid but simply
    // not advertised yet).
    function checkEffortSupport(route, groups) {
      if (!route || !route.provider || !route.model) return null;
      if (!route.reasoningEffort) return null;
      if (!Array.isArray(groups)) return null;
      var group = null;
      for (var i = 0; i < groups.length; i++) {
        if (groups[i] && groups[i].id === route.provider) { group = groups[i]; break; }
      }
      if (!group || !Array.isArray(group.models)) return null;
      var model = null;
      for (var j = 0; j < group.models.length; j++) {
        if (group.models[j] && group.models[j].id === route.model) { model = group.models[j]; break; }
      }
      if (!model) return null;
      var reasoning = model.reasoning;
      var efforts = reasoning && Array.isArray(reasoning.efforts) ? reasoning.efforts : [];
      if (efforts.length === 0) return { key: "row.effortNoDeclaration", params: {} };
      for (var k = 0; k < efforts.length; k++) {
        if (efforts[k] && efforts[k].id === route.reasoningEffort) return null;
      }
      return { key: "row.effortNotDeclared", params: { effort: route.reasoningEffort } };
    }

    function persistDefaultModels(scope, value) {
      // Every `set()` answers whether the Host ACCEPTED that field, and the
      // chain must stop at the first refusal. Ignoring the answers (which this
      // used to do) turns a half-written section into a "successful" save: the
      // caller sees the promise resolve, the card then compares the verdict
      // against a section that only partially changed, and reports a message
      // built from the SCOPE state instead of the real cause.
      //
      // A refusal (`false`) means the operation never reached the document: the
      // namespace is unbound, the page resolved `persistence: "memory"`, or the
      // Host rejected the write. The scope snapshot explains which, so carry it
      // in the same `notApplied:` shape the successful-but-not-landed case uses
      // — one actionable report, naming the field that was refused.
      var fields = [
        ["provider", value.provider],
        ["model", value.model],
        ["models", value.models],
        ["strategy", value.strategy],
        ["failoverEnabled", value.failoverEnabled === false ? false : true],
        ["injectRouteContext", value.injectRouteContext === false ? false : true],
        ["applyToForkChildren", value.applyToForkChildren === true],
        ["reasoningEffort", value.reasoningEffort || ""]
      ];
      // ONE atomic mutation, when the bound controller offers it.
      //
      // This is the stronger fix, because the six operations are one logical
      // save and only the atomic form keeps them one Host transaction. Written
      // as six independent `set()` calls, each takes its OWN expectedRevision
      // from the controller, and every accepted write makes the controller fold
      // the new revision in. `configEditor.edit()` then reloads the entry, so
      // the fiber identity (and therefore the revision) changes underneath the
      // chain: a later field is refused with a revision conflict while the
      // promise still resolves, the read-back shows the earlier fields only,
      // and Save reports `notApplied:ready:writable=true` — accepted, writable,
      // and mysteriously not applied. `mutate()` sends the whole set against one
      // revision, so it either lands entirely or refuses once, actionably.
      var snapshotPart = function () {
        var snap = scope.getSnapshot();
        return ":" + String(snap ? snap.status : "noScope")
          + ":writable=" + String(snap ? snap.writable : false)
          + ":rev=" + String(snap && snap.revision !== void 0 ? snap.revision : "?");
      };
      var refused = function (field, path) {
        return new Error("notApplied" + snapshotPart() + ":refused=" + field + ":write=" + path);
      };
      // A refusal is usually a revision fence, and the controller has ALREADY
      // recovered by then: `ConfigFormController.mutate()` answers `false` only
      // after `recover()` reloaded Host state into the mirror. One immediate
      // retry therefore carries the fresh revision and is expected to land;
      // only a SECOND refusal is a real failure worth reporting.
      var retryAfterRecovery = function (attempt, write) {
        return Promise.resolve(write()).then(function (accepted) {
          if (accepted !== false) return accepted;
          if (attempt >= 2) return false;
          var refreshed = typeof scope.refresh === "function" ? scope.refresh() : Promise.resolve();
          return Promise.resolve(refreshed).catch(function () { /* refresh is best-effort */ }).then(function () {
            return retryAfterRecovery(attempt + 1, write);
          });
        });
      };
      // Fallback for a controller without `mutate`: sequential, but stop at the
      // first refusal so a partial write is never reported as a success.
      var sequential = function () {
        var chain = Promise.resolve(true);
        fields.forEach(function (entry) {
          chain = chain.then(function () {
            return retryAfterRecovery(1, function () { return scope.set(entry[0], entry[1]); }).then(function (accepted) {
              if (accepted === false) throw refused(entry[0], "sequential");
              return accepted;
            });
          });
        });
        return chain.then(function () { return "sequential"; });
      };
      if (typeof scope.setMany !== "function") return sequential();
      return retryAfterRecovery(1, function () { return scope.setMany(fields); }).then(function (accepted) {
        // `undefined` means the scope had no atomic form to offer (unbound, or a
        // controller without `mutate`). That is NOT a success: treating it as one
        // would report a save that wrote nothing at all. Fall back instead.
        if (accepted === void 0) return sequential();
        if (accepted === false) throw refused("all", "atomic");
        return "atomic";
      });
    }

    function useSettingsScopeSnapshot(scope) {
      var snapshotState = React.useState(scope.getSnapshot());
      React.useEffect(function () {
        function update() { snapshotState[1](scope.getSnapshot()); }
        return scope.subscribe(update);
      }, [scope]);
      return snapshotState[0];
    }

    // ── SubagentModelRow component ───────────────────────────────────────
    function SubagentModelRow(props) {
      var t = props.t;
      var snap = useSettingsScopeSnapshot(props.settingsScope);
      var value = (snap && snap.status === "ready" && snap.value) || {};
      var groupsState = React.useState([]);
      // Seed from the SAVED form when one is held (the mirror may still serve
      // the previous document after a save; observed-live the remounted card
      // then showed the route the user had just deleted). The held form is the
      // ROUTE shape (normalizeDefaultModels output); rebuild a full section
      // from it instead of trusting the lagging mirror. Falls back to the
      // mirror value when nothing is held — the normal, converged case.
      var seedValue = (function () {
        var held = typeof props.settingsScope.savedForm === "function" ? props.settingsScope.savedForm() : null;
        if (held === null || held === void 0) return value;
        try {
          var routes = JSON.parse(held);
          var seed = { ...(value || {}) };
          seed.models = routes.map(function (route) {
            if (route.provider === (value && value.provider) && !route.reasoningEffort) return route.model;
            var entry = { provider: route.provider, model: route.model };
            if (route.reasoningEffort) entry.reasoningEffort = route.reasoningEffort;
            return entry;
          });
          var efforts = routes.map(function (route) { return route.reasoningEffort || ""; });
          if (routes.length > 0 && efforts.every(function (e) { return e === efforts[0] && e !== ""; })) {
            seed.reasoningEffort = efforts[0];
          } else if (routes.length === 0) {
            delete seed.reasoningEffort;
          }
          return seed;
        } catch (_e) {
          return value;
        }
      })();
      var routesState = React.useState(normalizeDefaultModels(seedValue));
      var strategyState = React.useState(seedValue.strategy === "random" ? "random" : "round-robin");
      var failoverEnabledState = React.useState(seedValue.failoverEnabled !== false);
      // Default ON, matching the schema default: `!== false` reads an absent
      // value as enabled, so an existing config that never mentioned the field
      // shows the checkbox ticked and keeps injecting.
      var injectRouteContextState = React.useState(seedValue.injectRouteContext !== false);
      // Default OFF, matching the schema default: fork children keep the parent
      // route so the host's KV-cache reuse of the inherited prefix survives.
      // `=== true` (not `!== false`) reads an absent value as disabled, which is
      // the safe direction for THIS switch — the opposite of injectRouteContext.
      var applyToForkChildrenState = React.useState(seedValue.applyToForkChildren === true);
      var savedState = React.useState(false);
      // The failure REASON, not a boolean. A boolean was dead state here (written
      // but never read), so a refused write produced no visible feedback at all —
      // the button simply appeared to do nothing. The family cards all surface a
      // message (`row.saveError` in workbuddy/trae); this now does the same.
      var saveErrorState = React.useState(null);
      var toastState = React.useState(null);
      var toastSeq = React.useRef(0);
      // `dirtyState` records "the user has interacted", but it is NOT what
      // decides whether Save can be pressed — see `draftDiffers` below.
      var dirtyState = React.useState(false);
      var busyState = React.useState(false);
      React.useEffect(function () {
        var alive = true;
        props.loadCatalog().then(function (groups) {
          if (alive) groupsState[1](groups);
        }).catch(function () {});
        return function () { alive = false; };
      }, []);
      React.useEffect(function () {
        if (dirtyState[0] || busyState[0]) return;
        // The last completed save lives on the SCOPE (plugin lifetime), not in
        // this component: the card unmounts whenever the user leaves the
        // Plugins page, and a value held only in component state would die with
        // it — the remounted card would then re-seed from whatever the mirror
        // answers, which observed-live can still be the PREVIOUS document long
        // after the write landed. Holding it on the scope means the remounted
        // card seeds from what was actually SAVED.
        var saved = typeof props.settingsScope.savedForm === "function" ? props.settingsScope.savedForm() : null;
        if (saved !== null) {
          // A save is held: a mirror still serving the previous document must
          // not overwrite the just-saved form (that is the resurrection). Only
          // a mirror that agrees with the save — i.e. the Host's reload has
          // actually propagated — may re-seed again.
          if (JSON.stringify(normalizeDefaultModels(value)) !== saved) return;
          if (typeof props.settingsScope.clearSavedForm === "function") props.settingsScope.clearSavedForm();
        }
        routesState[1](normalizeDefaultModels(value));
        strategyState[1](value.strategy === "random" ? "random" : "round-robin");
        failoverEnabledState[1](value.failoverEnabled !== false);
        injectRouteContextState[1](value.injectRouteContext !== false);
        applyToForkChildrenState[1](value.applyToForkChildren === true);
        savedState[1](false);
        saveErrorState[1](null);
      }, [snap ? snap.revision : -1, dirtyState[0], busyState[0]]);
      function updateRoute(index, field, nextValue) {
        routesState[1](function (routes) {
          return routes.map(function (route, routeIndex) {
            if (routeIndex !== index) return route;
            var next = { provider: route.provider, model: route.model, reasoningEffort: route.reasoningEffort || "" };
            next[field] = nextValue;
            if (field === "provider") {
              next.model = "";
              next.reasoningEffort = "";
            }
            return next;
          });
        });
        savedState[1](false);
        saveErrorState[1](null);
        dirtyState[1](true);
      }
      function addRoute() {
        // A new row needs a REAL provider to be fillable: the model dropdown is
        // disabled until a provider is chosen, and the provider list is empty
        // when the catalog never loaded. Writing `provider: ""` in that state
        // produced a row the UI could not complete — and, before the gate fix in
        // this release, that row locked Save shut permanently (issue #2).
        //
        // So: refuse the add and say why, using the catalog-empty copy the card
        // already owns. Refusing is recoverable (the user retries once the
        // catalog arrives); a dead row is not.
        var firstGroup = groupsState[0][0];
        if (!firstGroup) {
          saveErrorState[1](t("row.catalogEmpty"));
          return;
        }
        // Pick the first model the group actually advertises, so the row is
        // valid the moment it appears rather than one interaction short of
        // complete. An empty model list still yields `model: ""`, which the
        // save-time filter drops instead of persisting.
        var firstModel = firstGroup.models && firstGroup.models[0] ? firstGroup.models[0].id : "";
        routesState[1](function (routes) {
          return routes.concat({ provider: firstGroup.id, model: firstModel, reasoningEffort: "" });
        });
        savedState[1](false);
        saveErrorState[1](null);
        dirtyState[1](true);
      }
      function removeRoute(index) {
        routesState[1](function (routes) { return routes.filter(function (_, routeIndex) { return routeIndex !== index; }); });
        savedState[1](false);
        saveErrorState[1](null);
        dirtyState[1](true);
      }
      function save() {
        // Attempt the write REGARDLESS of the scope's derived status.
        //
        // `ConfigFormController.mutate()` sends the operation straight to the
        // Host (`remote.settings.mutate`); only `persistence === 'memory'` makes
        // it refuse locally (`enqueue()`), and that case returns `false`, which
        // the verification below already catches and reports. The derived
        // `status`/`writable` come from the describe MIRROR (`derive()`), which is
        // a separate, asynchronously-filled read path — gating a write on it is
        // exactly the "Save can never be pressed" defect, merely relocated from
        // the button into an error message (observed: a bare
        // `settingsUnavailable` with the Host perfectly able to accept the write).
        //
        // So: try, then report what actually happened. That is what the family
        // cards do — `trae`/`workbuddy` disable on `!dirty || saving` and let the
        // write answer for itself.
        if (busyState[0]) return;
        // Validate HERE, not on the button (issue #2).
        //
        // An EMPTY row — both fields blank — is not an error: it is a row the
        // user added and has not reached yet. Drop it rather than refusing the
        // whole save, which also stops the empty string from being persisted
        // (the round-trip loss that turned one stray row into a permanent
        // `model: ""` row and re-locked Save on the next start).
        //
        // A HALF-filled row is still saved, not refused: only the sides the user
        // actually set are meaningful, and `serializeDefaultModels` already
        // handles a model-less entry. Refusing here would reproduce the very
        // defect being fixed — a click that does nothing — just with a message.
        var filledRoutes = routesState[0].filter(function (route) {
          return Boolean(route.provider) || Boolean(route.model);
        });
        var nextValue = serializeDefaultModels(value, filledRoutes, strategyState[0], failoverEnabledState[0], injectRouteContextState[0], applyToForkChildrenState[0]);

        savedState[1](false);
        saveErrorState[1](null);
        busyState[1](true);
        // Which write path persistDefaultModels took ("atomic" | "sequential"),
        // carried into every failure report so one paste is enough to tell the
        // two apart in the field.
        var writePath = "unknown";
        // Compare the stored section against what was just written. A landed
        // write is not immediately visible: `configEditor.edit()` re-creates the
        // entry's fiber, and the describe mirror only learns the new document
        // once that reload commits. So re-read through the scope (which forces a
        // mirror load and re-derives), retrying a few times, and only then judge.
        // Without the retry a perfectly accepted write is reported as
        // `notApplied:ready:writable=true`.
        var fieldDiff = function (acceptedValue) {
          var diffs = [];
          var note = function (field, got, exp) {
            diffs.push(field + "[got=" + JSON.stringify(got) + " exp=" + JSON.stringify(exp) + "]");
          };
          if (acceptedValue.provider !== nextValue.provider) note("provider", acceptedValue.provider, nextValue.provider);
          if (acceptedValue.model !== nextValue.model) note("model", acceptedValue.model, nextValue.model);
          if (acceptedValue.strategy !== nextValue.strategy) note("strategy", acceptedValue.strategy, nextValue.strategy);
          if ((acceptedValue.reasoningEffort || "") !== (nextValue.reasoningEffort || "")) note("reasoningEffort", acceptedValue.reasoningEffort, nextValue.reasoningEffort);
          if ((acceptedValue.failoverEnabled === false ? false : true) !== nextValue.failoverEnabled) note("failoverEnabled", acceptedValue.failoverEnabled, nextValue.failoverEnabled);
          if (JSON.stringify(acceptedValue.models || []) !== JSON.stringify(nextValue.models || [])) note("models", acceptedValue.models, nextValue.models);
          return diffs;
        };
        var assertLanded = function (snap) {
          var acceptedValue = (snap && snap.status === "ready" && snap.value) || {};
          var diffs = fieldDiff(acceptedValue);
          if (diffs.length === 0) return { landed: true, acceptedValue: acceptedValue };
          return {
            landed: false,
            // Name the state that explains a write that did NOT land, so the
            // report stays actionable instead of generic. The field-level diff
            // and the mirror revision turn one paste of this message into
            // enough evidence to tell "the Host refused it", "it landed but the
            // read-back is stale", and "it landed in a different shape" apart.
            reason: "notApplied:" + String(snap ? snap.status : "noScope")
              + ":writable=" + String(snap ? snap.writable : false)
              + ":rev=" + String(snap && snap.revision !== void 0 ? snap.revision : "?")
              + ":write=" + writePath
              + ":diff=" + diffs.join(";")
          };
        };
        var READBACK_ATTEMPTS = 6;
        var READBACK_DELAY_MS = 250;
        var settleReadback = function (attempt) {
          var scope = props.settingsScope;
          var refreshed = scope && typeof scope.refresh === "function" ? scope.refresh() : Promise.resolve();
          return Promise.resolve(refreshed).then(function () {
            var verdict = assertLanded(scope.getSnapshot());
            if (verdict.landed) return verdict;
            if (attempt >= READBACK_ATTEMPTS) return verdict;
            // A reload may still be committing. Wait, then re-read, bounded.
            return new Promise(function (resolve) {
              if (typeof setTimeout !== "function") { resolve(); return; }
              setTimeout(resolve, READBACK_DELAY_MS);
            }).then(function () { return settleReadback(attempt + 1); });
          });
        };
        Promise.resolve().then(function () {
          return props.write(nextValue);
        }).then(function (path) {
          if (typeof path === "string" && path) writePath = path;
          return settleReadback(1);
        }).then(function (verdict) {
          var acceptedValue;
          var mirrorLagged = false;
          if (verdict.landed) {
            acceptedValue = verdict.acceptedValue;
          } else {
            // The write was ACCEPTED by the Host — `persistDefaultModels`
            // resolved, and any refusal would have thrown with `:refused=`.
            // An accepted write IS a landed write: `configEditor.edit()` only
            // resolves after the profile patch is written AND the Loader
            // reconciled, so a still-mismatching read-back can only mean the
            // describe MIRROR is serving the previous document while the
            // reload propagates through it. Reporting that as a failure is
            // precisely the false `notApplied:ready:writable=true` this card
            // became known for — observed live: the patch file held the new
            // value while the read-back kept answering the old one.
            //
            // So take the DRAFT as the saved truth here, and HOLD it: the
            // re-seed effect must not let the lagging mirror overwrite the
            // form (that resurrects deleted routes), so the saved form is
            // recorded in `lastSavedFormRef` and the poll below keeps
            // refreshing the mirror until it agrees, then hands control back.
            acceptedValue = nextValue;
            mirrorLagged = true;
            try {
              console.warn("[dsh-subagent-default-model] write accepted; the read-back mirror is still serving the previous document:", verdict.reason);
            } catch (_e) {}
          }
          // Hold the saved form ON THE SCOPE (plugin lifetime, survives the
          // card unmounting when the user switches away): the re-seed effect
          // only accepts a mirror that agrees with this from now on, and the
          // poll below releases the hold once the mirror converges.
          if (typeof props.settingsScope.setSavedForm === "function") {
            props.settingsScope.setSavedForm(JSON.stringify(normalizeDefaultModels(acceptedValue)));
          }
          routesState[1](normalizeDefaultModels(acceptedValue));
          strategyState[1](acceptedValue.strategy === "random" ? "random" : "round-robin");
          failoverEnabledState[1](acceptedValue.failoverEnabled !== false);
          injectRouteContextState[1](acceptedValue.injectRouteContext !== false);
          dirtyState[1](false);
          busyState[1](false);
          savedState[1](true);
          saveErrorState[1](null);
          toastSeq.current = toastSeq.current + 1;
          toastState[1]({ seq: toastSeq.current, text: t("row.toastSaved") });
          if (mirrorLagged) {
            // Bounded background convergence: keep re-reading the mirror until
            // it serves what the Host verifiably stored. Each load() drives the
            // scope subscription, so when the mirror finally agrees, the held
            // re-seed effect runs with the agreeing value (a no-op against the
            // draft we already seeded) and clears the hold. If the mirror never
            // catches up, the form simply keeps the saved truth — never the
            // stale document it was saved from. The hold lives on the scope,
            // so it survives the card unmounting mid-poll: the remounted card
            // seeds from the saved truth, not the lagging mirror.
            var POLL_ATTEMPTS = 20;
            var POLL_DELAY_MS = 500;
            var pollMirror = function (attempt) {
              var scope = props.settingsScope;
              var held = typeof scope.savedForm === "function" ? scope.savedForm() : null;
              if (held === null || held === void 0) return; // already converged (or a newer save took over)
              var refreshed = scope && typeof scope.refresh === "function" ? scope.refresh() : Promise.resolve();
              Promise.resolve(refreshed).catch(function () {}).then(function () {
                var snapNow = scope ? scope.getSnapshot() : void 0;
                var stored = (snapNow && snapNow.status === "ready" && snapNow.value) || {};
                if (JSON.stringify(normalizeDefaultModels(stored)) === held) {
                  // Converged: release the hold. The mirror-driven re-render
                  // now re-seeds from the agreed document — identical to the
                  // draft — and normal sync resumes.
                  if (typeof scope.clearSavedForm === "function") scope.clearSavedForm();
                  routesState[1](normalizeDefaultModels(stored));
                  strategyState[1](stored.strategy === "random" ? "random" : "round-robin");
                  failoverEnabledState[1](stored.failoverEnabled !== false);
                  injectRouteContextState[1](stored.injectRouteContext !== false);
                  return;
                }
                if (attempt >= POLL_ATTEMPTS) {
                  try { console.warn("[dsh-subagent-default-model] the describe mirror never caught up with the accepted write; the form keeps the saved draft."); } catch (_e) {}
                  return;
                }
                return new Promise(function (resolve) {
                  if (typeof setTimeout !== "function") { resolve(); return; }
                  setTimeout(resolve, POLL_DELAY_MS);
                }).then(function () { return pollMirror(attempt + 1); });
              });
            };
            pollMirror(1);
          }
        }).catch(function (error) {
          busyState[1](false);
          saveErrorState[1](error && error.message ? error.message : "writeRefused");
        });
      }
      function discard() {
        routesState[1](normalizeDefaultModels(value));
        strategyState[1](value.strategy === "random" ? "random" : "round-robin");
        failoverEnabledState[1](value.failoverEnabled !== false);
        injectRouteContextState[1](value.injectRouteContext !== false);
        dirtyState[1](false);
        savedState[1](false);
        saveErrorState[1](null);
        toastState[1](null);
      }
      var hasIncompleteRoute = routesState[0].some(function (route) { return !route.provider || !route.model; });
      var effortWarnings = [];
      routesState[0].forEach(function (route, index) {
        var warning = checkEffortSupport(route, groupsState[0]);
        if (warning !== null) effortWarnings.push({ index: index, key: warning.key, warning: warning });
      });
      // Save gate: `busy || !dirty` — NOTHING else.
      //
      // Two scope gates used to sit here (`snap.status !== "ready"` and
      // `snap.writable === false`) and made Save permanently unclickable while
      // the describe mirror was still answering. `hasIncompleteRoute` was the
      // third, and it produced the same class of deadlock (issue #2): the
      // predicate is NON-MONOTONIC — "add a model row" sets `dirty` (enabling
      // Save) and simultaneously makes `hasIncompleteRoute` true (disabling it),
      // so the two conditions cancel out and the button never lights up. With an
      // empty model catalog the new row's provider cannot even be filled in, so
      // the deadlock is unrecoverable through the UI.
      //
      // The family cards (`trae` / `workbuddy` / `qoder`) never pre-gate on row
      // completeness; they let the click happen and report the refusal. This does
      // the same: `save()` filters empty rows and `saveErrorState` explains any
      // row that is half-filled. A button that refuses to be pressed carries no
      // information about WHAT is wrong — that is the whole defect.
      // Whether the draft differs from what is SAVED (issue #2, defect 4).
      //
      // `dirty` used to be a component-local boolean that only the six input
      // handlers set. The card unmounts when the user leaves the Plugins page,
      // and on remount the draft is re-seeded from `savedForm` — so the form
      // showed the user's values while Save stayed grey, with nothing on screen
      // explaining it. Deriving "has anything changed?" from the DATA makes a
      // remount unable to disagree with what is displayed.
      //
      // The comparison is over the normalized route list plus the three scalar
      // toggles, i.e. exactly what a save would write.
      var draftSignature = JSON.stringify({
        routes: routesState[0].filter(function (route) { return Boolean(route.provider) || Boolean(route.model); }),
        strategy: strategyState[0],
        failoverEnabled: failoverEnabledState[0] !== false,
        injectRouteContext: injectRouteContextState[0] !== false,
        applyToForkChildren: applyToForkChildrenState[0] === true
      });
      var savedSignature = JSON.stringify({
        routes: normalizeDefaultModels(value),
        strategy: value.strategy === "random" ? "random" : "round-robin",
        failoverEnabled: value.failoverEnabled !== false,
        injectRouteContext: value.injectRouteContext !== false,
        applyToForkChildren: value.applyToForkChildren === true
      });
      var draftDiffers = draftSignature !== savedSignature;
      var saveDisabled = busyState[0] || !(dirtyState[0] || draftDiffers);
      var discardDisabled = !dirtyState[0] || busyState[0];
      var routes = routesState[0].map(function (route, index) {
        var group = null;
        for (var groupIndex = 0; groupIndex < groupsState[0].length; groupIndex++) {
          if (groupsState[0][groupIndex].id === route.provider) { group = groupsState[0][groupIndex]; break; }
        }
        var providerChoices = groupsState[0].slice();
        if (route.provider && !group) providerChoices.unshift({ id: route.provider, name: route.provider });
        var modelChoices = group ? (group.models || []).slice() : [];
        if (route.model && !modelChoices.some(function (candidate) { return candidate.id === route.model; })) {
          modelChoices.unshift({ id: route.model, name: route.model });
        }
        var selectedModel = null;
        for (var modelIndex = 0; modelIndex < modelChoices.length; modelIndex++) {
          if (modelChoices[modelIndex].id === route.model) { selectedModel = modelChoices[modelIndex]; break; }
        }
        var effortChoices = selectedModel && selectedModel.reasoning && Array.isArray(selectedModel.reasoning.efforts) ? selectedModel.reasoning.efforts.slice() : [];
        if (route.reasoningEffort && !effortChoices.some(function (candidate) { return candidate.id === route.reasoningEffort; })) {
          effortChoices.unshift({ id: route.reasoningEffort, name: route.reasoningEffort });
        }
        // Non-blocking capability warning: saving is still allowed (a catalog
        // that has not refreshed yet must not trap the user), but a mismatch is
        // surfaced here rather than discovered later as a subagent that starts
        // no request at all.
        var effortWarning = checkEffortSupport(route, groupsState[0]);
        return React.createElement("div", { className: "dsm-model-settings-route", key: index },
          React.createElement("label", { className: "dsm-model-settings-field" },
            t("row.provider"),
            React.createElement("select", {
              className: "dsm-model-settings-select",
              value: route.provider,
              onChange: function (event) { updateRoute(index, "provider", event.target.value); }
            },
              React.createElement("option", { value: "" }, t("row.inherit")),
              providerChoices.map(function (candidate) {
                return React.createElement("option", { key: candidate.id, value: candidate.id }, candidate.name + " (" + candidate.id + ")");
              })
            )
          ),
          React.createElement("label", { className: "dsm-model-settings-field" },
            t("row.model"),
            React.createElement("select", {
              className: "dsm-model-settings-select",
              value: route.model,
              disabled: !route.provider,
              onChange: function (event) { updateRoute(index, "model", event.target.value); }
            },
              React.createElement("option", { value: "" }, t("row.inherit")),
              modelChoices.map(function (candidate) {
                return React.createElement("option", { key: candidate.id, value: candidate.id }, candidate.name || candidate.id);
              })
            )
          ),
          React.createElement("label", { className: "dsm-model-settings-field" },
            t("row.effort"),
            React.createElement("select", {
              className: "dsm-model-settings-select",
              value: route.reasoningEffort || "",
              disabled: !route.model,
              onChange: function (event) { updateRoute(index, "reasoningEffort", event.target.value); }
            },
              React.createElement("option", { value: "" }, t("row.effortDefault")),
              effortChoices.map(function (candidate) {
                return React.createElement("option", { key: candidate.id, value: candidate.id }, candidate.name || candidate.id);
              })
            )
          ),
          React.createElement("button", {
            className: "dsm-model-settings-remove",
            type: "button",
            "aria-label": t("row.remove"),
            title: t("row.remove"),
            onClick: function () { removeRoute(index); }
          }, "\u00d7"),
          effortWarning === null ? null : React.createElement("div", {
            className: "dsm-model-settings-warn",
            role: "status",
            "data-effort-warning": effortWarning.key
          }, t(effortWarning.key, effortWarning.params))
        );
      });
      var diagnostics = typeof props.diagnostics === "function" ? props.diagnostics() : null;
      var diagnosticText = "";
      if (diagnostics) {
        // Always rendered while the save failure is under triage: a ready and
        // writable scope used to hide this row exactly when the interesting
        // failures started. The `build` marker identifies WHICH client bundle is
        // running (the page may be serving a stale one), and `rev` is the
        // mirror revision the next save will be fenced against.
        diagnosticText = "[diag " + DSM_CLIENT_BUILD + "] mirror=" + String(diagnostics.mirrorStatus)
          + " · view.ns=" + String(diagnostics.viewNamespaces)
          + " · bound=" + (diagnostics.bound === null ? "null" : diagnostics.bound)
          + " · candidates=[" + (diagnostics.candidates || []).join(", ") + "]"
          + " · scope=" + String(diagnostics.scopeStatus)
          + " · writable=" + String(diagnostics.writable)
          + " · rev=" + (diagnostics.revision === null || diagnostics.revision === void 0 ? "?" : String(diagnostics.revision));
      }
      // The binding diagnostics are a triage aid, not part of the form: a
      // permanently visible `[diag …]` line reads as an error to anyone who is
      // not debugging. It stays COLLAPSED, one click away, and LAST on the page
      // — the bottom edge is where meta information belongs, so it never pushes
      // the configuration the user came for down the screen.
      var diagOpenState = React.useState(false);
      var diagOpen = diagOpenState[0];
      return React.createElement("section", { className: "dsm-model-settings" },
        // An empty catalog is the cause of "the model cannot be selected": the
        // Provider select then offers only "inherit" and the Model select is
        // disabled behind `!route.provider`. Say so instead of showing a select
        // with nothing in it.
        groupsState[0].length === 0 ? React.createElement("div", {
          className: "dsm-model-settings-hint",
          role: "status",
          "data-catalog-empty": "1"
        }, t("row.catalogEmpty")) : null,
        routes.length ? React.createElement("div", { className: "dsm-model-settings-list" }, routes) : React.createElement("div", { className: "dsm-model-settings-hint" }, t("row.empty")),
        React.createElement("div", { className: "dsm-model-settings-options" },
          React.createElement("button", { type: "button", className: "dsm-btn dsm-btn-outline", onClick: addRoute }, t("row.add")),
          routes.length > 1 ? React.createElement("div", { className: "dsm-model-settings-strategy" },
            React.createElement("span", null, t("row.strategy")),
            React.createElement("select", {
              className: "dsm-model-settings-select",
              value: strategyState[0],
              onChange: function (event) { strategyState[1](event.target.value); savedState[1](false); saveErrorState[1](null); dirtyState[1](true); }
            },
              React.createElement("option", { value: "round-robin" }, t("row.roundRobin")),
              React.createElement("option", { value: "random" }, t("row.random"))
            )
          ) : null
        ),
        React.createElement("label", { className: "dsm-model-settings-failover" },
          React.createElement("input", {
            type: "checkbox",
            checked: failoverEnabledState[0],
            onChange: function (event) { failoverEnabledState[1](event.target.checked); savedState[1](false); saveErrorState[1](null); dirtyState[1](true); }
          }),
          React.createElement("span", null, t("row.failoverEnabled")),
          React.createElement("span", { className: "dsm-failover-hint" }, t("row.failoverHint"))
        ),
        // Tell the subagent which route it is on, by putting one line into its
        // OWN context (a real prompt injection, unlike the display-only rows).
        React.createElement("label", { className: "dsm-model-settings-inject-route" },
          React.createElement("input", {
            type: "checkbox",
            checked: injectRouteContextState[0],
            onChange: function (event) { injectRouteContextState[1](event.target.checked); savedState[1](false); saveErrorState[1](null); dirtyState[1](true); }
          }),
          React.createElement("span", null, t("row.injectRouteContext")),
          React.createElement("span", { className: "dsm-inject-route-hint" }, t("row.injectRouteContextHint"))
        ),
        // Whether the same-context channel (`subagent_fork`) follows this route.
        // Default OFF: a fork child is seeded with the parent conversation and
        // the host keeps its route equal to the parent's so that prefix stays
        // eligible for KV-cache reuse. Turning this on is a deliberate trade,
        // so the hint states the cost rather than just naming the switch.
        React.createElement("label", { className: "dsm-model-settings-apply-fork" },
          React.createElement("input", {
            type: "checkbox",
            checked: applyToForkChildrenState[0],
            onChange: function (event) { applyToForkChildrenState[1](event.target.checked); savedState[1](false); saveErrorState[1](null); dirtyState[1](true); }
          }),
          React.createElement("span", null, t("row.applyToForkChildren")),
          React.createElement("span", { className: "dsm-apply-fork-hint" }, t("row.applyToForkChildrenHint"))
        ),
        hasIncompleteRoute ? React.createElement("div", { className: "dsm-model-settings-hint" }, t("row.incomplete")) : null,
        effortWarnings.length === 0 ? null : React.createElement("div", {
          className: "dsm-model-settings-warn-list",
          role: "status",
          "data-effort-warning-count": String(effortWarnings.length)
        }, effortWarnings.map(function (entry) {
          return React.createElement("div", { key: entry.key + ":" + entry.index }, t(entry.warning.key, entry.warning.params));
        })),
        // Save outcome. The success half was already surfaced as a toast; the
        // FAILURE half used to be written to state nobody rendered, so a refused
        // write looked like a dead button. The value is the write's own message:
        // either a transport/refusal error, or `notApplied:<scopeStatus>:writable=…`
        // a write that was accepted but the stored document did not change — the
        // latter names the exact scope state, which is what makes the report
        // actionable rather than a generic refusal.
        saveErrorState[0] ? React.createElement("div", {
          className: "dsm-model-settings-footer-error",
          role: "alert",
          "data-settings-save-error": String(saveErrorState[0])
        }, String(saveErrorState[0]).indexOf("notApplied:") === 0
          ? t("row.settingsUnavailable", { message: String(saveErrorState[0]) })
          : t("row.saveFailed", { message: String(saveErrorState[0]) })) : null,
        savedState[0] ? React.createElement("div", {
          className: "dsm-model-settings-footer-status",
          role: "status",
          "data-settings-save-status": "saved"
        }, t("row.saved")) : null,
        React.createElement("div", { className: "dsm-model-settings-footer" },
          React.createElement("div", { className: "dsm-model-settings-footer-left" },
            React.createElement("a", {
              className: "dsm-model-settings-cheer",
              href: DSM_GITHUB_URL,
              target: "_blank",
              rel: "noopener noreferrer"
            },
              t("row.cheer"),
              React.createElement("span", { className: "dsm-model-settings-cheer-star", "aria-hidden": "true" }, "\u2605")
            )
          ),
          React.createElement("button", { type: "button", className: "dsm-btn dsm-btn-outline", disabled: discardDisabled, onClick: discard }, t("row.discard")),
          React.createElement("button", { type: "button", className: "dsm-btn dsm-btn-primary", disabled: saveDisabled, onClick: save }, busyState[0] ? t("row.saving") : t("row.save"))
        ),
        diagnosticText ? React.createElement("div", { className: "dsm-model-settings-diag" },
          React.createElement("button", {
            type: "button",
            className: "dsm-model-settings-diag-toggle",
            "aria-expanded": diagOpen ? "true" : "false",
            onClick: function () { diagOpenState[1](!diagOpen); }
          },
            React.createElement("span", { className: "dsm-model-settings-diag-caret" }, diagOpen ? "\u25BE" : "\u25B8"),
            t("section.diagToggle"),
            diagOpen ? null : React.createElement("span", { className: "dsm-model-settings-diag-hint" }, "\u00B7 " + t("section.diagHint"))
          ),
          diagOpen ? React.createElement("div", {
            className: "dsm-model-settings-hint",
            "data-bindings-diag": diagnosticText
          }, diagnosticText) : null
        ) : null,
        toastState[0] ? React.createElement(Toast, { key: toastState[0].seq, text: toastState[0].text, onDone: function () { toastState[1](null); } }) : null
      );
    }

    // ── SubagentModelCard: collapsible card shell (default collapsed) ─────
    function SubagentModelCard(props) {
      // Family pattern (dsh-ldvh / dsh-connect-workbuddy / dsh-sub-cli): on the
      // Plugins page a card is asked for `view: 'summary'` (a one-line glance)
      // or `view: 'page'` (the form itself). Only the page form should default
      // to open — collapsing a summary keeps the list scannable, while an
      // unopened page form hides the settings the user came for.
      if (props.view === "summary") return props.t("row.desc");
      var openState = React.useState(props.view === "page");
      var open = openState[0];
      var setOpen = openState[1];
      var t = props.t;
      var title = t("row.title");
      var description = t("row.desc");
      return React.createElement("li", { className: "dsm-plugin-card" + (open ? " dsm-plugin-card-open" : "") },
        React.createElement("button", {
          type: "button",
          className: "dsm-plugin-card-header",
          "aria-expanded": open,
          "aria-label": t(open ? "row.collapse" : "row.expand") + ": " + title,
          onClick: function () { setOpen(!open); }
        },
          React.createElement(PluginIcon, { className: "dsm-plugin-card-icon", size: 32 }),
          React.createElement("span", { className: "dsm-plugin-card-head" },
            React.createElement("span", { className: "dsm-plugin-card-title" }, title),
            React.createElement("span", { className: "dsm-plugin-card-description" }, description)
          ),
          React.createElement("span", { className: "dsm-plugin-card-chevron" + (open ? " dsm-plugin-card-chevron-open" : "") }, IconChevronDown ? React.createElement(IconChevronDown, { size: 14 }) : React.createElement("span", { className: "dsm-plugin-card-caret" }, "▾"))
        ),
        React.createElement("div", { className: "dsm-plugin-card-body", hidden: !open },
          React.createElement(SubagentModelRow, props)
        )
      );
    }

    // ── SubagentModelSection: the MAIN Settings sidebar page ─────────────
    //
    // Since 0.2.1-rc.5 the general Settings panel exposes a `settings.section`
    // LIST slot: each registration becomes one item in the left-hand nav rail
    // (id / order / label) and one page in the right-hand pane. Third-party
    // plugins use it too (e.g. `dsh-opencode-go` registers `id: "opencode-go"`,
    // `order: 20`), which is exactly the "OpenCode Go" row in the Settings UI.
    //
    // Why a wrapper instead of registering `SubagentModelCard` directly:
    //   - the section component receives `{ t, close }`, NOT `view`, so the
    //     collapsible card would render CLOSED (its open state is seeded from
    //     `props.view === "page"`);
    //   - a Settings page is already a dedicated surface, so a second
    //     collapsible shell around the form is redundant chrome.
    //
    // So the section renders the real form (`SubagentModelRow`) directly, with
    // the same heading + intro the shipped sections use, and a small block of
    // CSS so the form reads as a page rather than a card.
    function SubagentModelSection(props) {
      var t = props.t;
      // The page's one-line intro names the plugin's three values, one sentence
      // each, so a user landing here can tell what the switches below actually
      // buy them. A prose paragraph buried that; three bullets carry it.
      return React.createElement("div", { className: "dsm-model-settings-section" },
        React.createElement("h2", { className: "dsm-settings-heading" }, t("section.title")),
        React.createElement("p", { className: "dsm-settings-intro" }, t("section.intro")),
        React.createElement("ul", { className: "dsm-settings-values" },
          React.createElement("li", null, t("section.value1")),
          React.createElement("li", null, t("section.value2")),
          React.createElement("li", null, t("section.value3"))
        ),
        React.createElement(SubagentModelRow, props),
        // Appearance sits BELOW the form and outside it: it is not a setting of
        // the routing behaviour, it is how the plugin draws itself. Putting it
        // inside the form would make it look like part of the same document —
        // with the same Save button, which it does not use (it applies on click
        // and is stored in the browser, not in the profile). The block carries
        // its own lead line, so no extra wrapper (and no extra CSS class) is
        // needed here.
        React.createElement(IconStylePreference, { t: t })
      );
    }

    // ── apply: inject settings row ───────────────────────────────────────
    // `settingsScope` service was REMOVED in DSH 0.1.7 (settings moved to
    // `configForms` + the plugin's own `Config`). Hard-injecting it would keep
    // this whole client plugin from ever applying.
    //
    // `uiConversation` MUST be declared here, not merely read behind a guard:
    // Cordis does not return `undefined` for an undeclared service — reading
    // `ctx.uiConversation` THROWS `cannot get property "uiConversation" without
    // inject`. Because that read sits in the middle of `apply()`, the throw
    // aborted everything AFTER it — including the `ctx.inject(["configForms"])`
    // block that registers the settings card, so the Plugins page showed no
    // configuration section at all. A `if (ctx.foo && …)` guard cannot protect
    // this: evaluating `ctx.foo` is itself the failure.
    //
    // All seven official consumers (ui-chat / ui-plan / ui-deliverables / …)
    // declare it for exactly this reason. Declaring it is safe: the renderer
    // mounts this plugin only once every dependency is available, and
    // `uiConversation` ships in the same client bundle set as `slots`/`locale`,
    // so it cannot be selectively absent while those are present.
    //
    // `configForms` stays soft (via `ctx.inject`) — unlike `uiConversation` it
    // is optional by design, and `ctx.inject` is the API that waits for it
    // without throwing.
    var inject = ["slots", "locale", "uiConversation"];

    function apply(ctx) {
      // The old `connection.api.llm.models()` seat no longer exists. The model
      // catalog moved again in 0.2.3-alpha.2 / 0.3.x: it now lives on the
      // `models` Remote namespace (`remote.models.catalog()`), while 0.1.7–
      // 0.2.x served it as `remote.session.modelCatalog()`. Probe the NEW seat
      // first and fall back to the OLD one, so one client bundle serves both.
      //
      // Both Remote namespaces are mounted ASYNCHRONOUSLY by `remote.$mount()`
      // (`packages/api/gateway/src/client/index.ts`: `remoteServiceKey(ns)` →
      // `remote.<ns>`, mounted from an async `$mount`). Reading it ONCE during
      // `apply` therefore usually captures `undefined` when the gateway has not
      // finished mounting yet — and because the value was captured, the catalog
      // stayed empty for the lifetime of the page. That is what left the
      // Provider/Model dropdowns permanently blank.
      //
      // Resolve the leaf lazily on EVERY call instead, so a late mount is
      // picked up and a host that only serves one namespace still works.
      // `remote` is held as the lookup root rather than the leaf so the leaf is
      // re-read per call. The official sibling card declares
      // `inject: ['…','remote','remote.session',…]` to have Cordis wait for it;
      // we stay soft-injected (a missing gateway must not withhold the card)
      // and re-probe instead.
      var remoteRoot = typeof ctx.get === "function" ? ctx.get("remote") : undefined;

      // Bounded re-probe budget. Spaced in a browser so a late `remote.$mount()`
      // is picked up; `sleep` degrades to a no-op where `setTimeout` is absent
      // (the Node test sandbox), so the retry PATH stays covered without real
      // waiting.
      var CATALOG_RETRY_ATTEMPTS = 4;
      var CATALOG_RETRY_DELAY_MS = 250;
      var sleep = function (ms) {
        return new Promise(function (resolve) {
          if (typeof setTimeout !== "function") { resolve(); return; }
          setTimeout(resolve, ms);
        });
      };

      /**
       * Resolve the catalog call for THIS probe, preferring the 0.3.x
       * `models` namespace. `null` means neither seat is mounted yet; the
       * bounded retry in `loadCatalog()` then covers the async `$mount()`.
       */
      var catalogCall = function () {
        var modelsRemote = ctx.get ? ctx.get("remote.models") : undefined;
        if (!modelsRemote) modelsRemote = remoteRoot && remoteRoot.models;
        if (modelsRemote && typeof modelsRemote.catalog === "function") {
          return function () { return modelsRemote.catalog(); };
        }
        var sessionRemote = ctx.get ? ctx.get("remote.session") : undefined;
        if (!sessionRemote) sessionRemote = remoteRoot && remoteRoot.session;
        if (sessionRemote && typeof sessionRemote.modelCatalog === "function") {
          return function () { return sessionRemote.modelCatalog(); };
        }
        return null;
      };

      /** One probe. `null` means "not answerable yet" — the retryable case. */
      var loadCatalogOnce = function () {
        var call = catalogCall();
        if (call === null) return Promise.resolve(null);
        // `Promise.resolve().then(call)` also catches a synchronous throw from
        // a Remote proxy that is only half-mounted.
        return Promise.resolve().then(call).then(function (response) {
          if (!response || !response.ok) return null;
          return (response.value && response.value.groups) || [];
        }).catch(function () { return null; });
      };

      /**
       * Load the model catalog, re-probing a BOUNDED number of times while the
       * answer is still empty.
       *
       * A single probe is not enough, and the failure it produces is not
       * cosmetic: `SubagentModelRow` reads this catalog to populate the
       * Provider/Model selects, and `addRoute()` seeds a new route from
       * `groups[0].id`. With an empty catalog `addRoute()` writes
       * `provider: ""`, so the Provider select offers ONLY the "inherit"
       * option, the Model select is disabled behind `!route.provider`, and
       * `hasIncompleteRoute` then keeps Save permanently disabled. The report
       * is "the model cannot be selected at all".
       *
       * The window is real: the Remote namespaces are mounted by an
       * asynchronous `remote.$mount()`, and this plugin deliberately soft-probes
       * them (so a host without the gateway still shows the card) instead of
       * declaring `inject: ['remote','remote.session','remote.models']` the way the official
       * `ui-settings-subagent` card does. Declaring it is what makes the
       * official card wait; soft-probing without a re-probe just reports the
       * moment the probe happened. Re-probing closes that gap on both sides.
       *
       * Stops early on the first non-empty answer, so the common path is one
       * round trip; an empty catalog after the full budget is returned as-is
       * (a host that genuinely has no providers must not spin).
       */
      var loadCatalog = function () {
        var attempt = 0;
        var step = function () {
          return loadCatalogOnce().then(function (groups) {
            if (groups !== null && groups.length > 0) return groups;
            attempt = attempt + 1;
            if (attempt >= CATALOG_RETRY_ATTEMPTS) return groups === null ? [] : groups;
            return sleep(CATALOG_RETRY_DELAY_MS).then(step);
          });
        };
        return step();
      };

      // Register locale for this component.
      //
      // The host `locale` service THROWS when a namespace already holds a locale
      // (`dsh-client-locale`: `locale namespace "…" already has locale "…"`), and
      // Cordis keeps a fiber's registrations alive while `apply` re-runs for its
      // replacement. Registering unconditionally therefore makes the SECOND
      // apply() of this plugin throw at the top of the function — before either
      // card is registered — so the client half never activates and web boot
      // reports `dsh-subagent-default-model: failed`.
      //
      // `ctx.effect` ties the registration to the current fiber: Cordis disposes
      // it before running the replacement, so a re-apply starts from a clean
      // namespace. Same pattern as `dsh-ldvh`/`dsh-sub-cli`.
      ctx.effect(function () {
        var offZh = ctx.locale.register(SUBAGENT_ROW_LOCALE, "zh", SUBAGENT_ROW_ZH);
        var offEn = ctx.locale.register(SUBAGENT_ROW_LOCALE, "en", SUBAGENT_ROW_EN);
        return function () {
          if (typeof offZh === "function") offZh();
          if (typeof offEn === "function") offEn();
        };
      }, "dsh-subagent-default-model: settings copy");

      // ── trajectory: surface the subagent model per request ──────────────
      // agent-loop appends a `request/context` frame (provider/model) whenever
      // the provider or model changes — failover switches trigger it with zero
      // host changes. Register a trajectory definition that renders that frame
      // as a compact "Current provider/model" row inside the subagent's trajectory view.
      if (ctx.uiConversation && ctx.uiConversation.events && typeof ctx.uiConversation.events.register === "function") {
        var trajectoryT = ctx.locale.bind(SUBAGENT_ROW_LOCALE);
        var modelContextDefinition = {
          kind: "trajectory-subagent-model",
          target: "trajectory",
          match: function (event) {
            return event.type === "request/context" ? { id: String(event.seq), role: "start" } : null;
          },
          start: function (_context, match) {
            var event = match.event;
            var data = event.data || {};
            var label = trajectoryT("row.trajectoryModel") + "：" + (data.provider ? data.provider + (data.model ? "/" + data.model : "") : (data.model || ""));
            return {
              kind: "context",
              seq: event.seq,
              time: event.time,
              content: [{ type: "text", text: label }],
              source: { kind: "plugin:dsh-subagent-default-model", form: "notice" }
            };
          },
          update: function (context) { return context.state; },
          buildViewNode: function (context) {
            if (context.state === void 0) return null;
            return {
              key: context.key,
              kind: context.kind,
              id: context.id,
              target: "trajectory",
              anchorSeq: context.state.seq,
              location: context.start && context.start.location ? context.start.location : { kind: "unresolved" },
              data: { kind: "node", node: context.state }
            };
          }
        };
        // `ctx.effect` ties the registration to this fiber, so Cordis disposes it
        // before re-running `apply` for a replacement fiber. Registering BARE is
        // wrong here: `ConversationEventRegistry.register` throws
        // `conversation Definition "<kind>" is already registered` on a duplicate
        // kind, so the second apply would abort — taking the settings-card
        // registration below it down with it. Every official consumer wraps this
        // in `ctx.effect` (ui-plan, ui-deliverables, …).
        ctx.effect(function () {
          return ctx.uiConversation.events.register(modelContextDefinition);
        }, "dsh-subagent-default-model: trajectory model row");


      }

      // The card's settings scope. The `configForms` block below assigns a
      // FORWARDING scope here: the reference stays stable while its target
      // controller re-binds underneath, so the card never needs re-registering
      // (see that block for why pinning one controller is the "card shows but
      // will not save" failure).
      //
      // `runtimeDiagnostics` is filled by the same block and surfaces the
      // live binding state inside the card, so a host whose mirror never
      // answers shows WHY instead of a silently grey Save button.
      var settingsScope = null;
      var runtimeDiagnostics = function () { return null; };
      var subagentRowInjected = function () {
        return {
          settingsScope: settingsScope,
          loadCatalog: loadCatalog,
          write: function (value) {
            return persistDefaultModels(settingsScope, value);
          },
          diagnostics: runtimeDiagnostics
        };
      };

      // `configForms` is the 0.1.7 client settings surface; soft-inject it so the
      // card simply stays absent when the service is unavailable, instead of
      // blocking the whole client plugin.
      //
      // The scope is a FORWARDING scope, following `dsh-connect-trae` — the local
      // sibling running against this same Desktop host. The describe mirror
      // answers ASYNCHRONOUSLY relative to `apply()`, and the Host may serve this
      // bundle under a name that does not exist yet at boot
      // (`include:dsh-subagent-default-model` is exactly such an entry). Binding
      // ONE controller and keeping it is the observed failure: the controller is
      // pinned to its namespace forever, so a card bound to the declared id
      // writes to a namespace the Host does not serve — every write is REFUSED
      // (`No configurable plugin entry "…"`) while the controls stay enabled,
      // because the mirror reports a global `writable` even for a missing
      // namespace. That is the "card appears but will not save" report.
      //
      // The scope therefore forwards every read/write to the CURRENT controller
      // and re-binds whenever the mirror changes; before the mirror lists the
      // namespace it reports `status: 'unavailable', writable: false`, so the card
      // is read-only rather than offering controls that cannot save.
      ctx.inject(["configForms"], function (formsCtx) {
        var forms = formsCtx.configForms;

        // Namespace the mirror ALREADY lists as served, or null while the mirror
        // has not answered yet. Only a namespace that really exists may be bound:
        // guessing is what produces the refused writes described above. The
        // probe also records EVERY candidate it saw, for the in-card diagnostics.
        var seenCandidates = [];
        var servedNamespaceNow = function () {
          seenCandidates = [];
          try {
            var view = forms.describe().getSnapshot().view;
            var namespaces = ((view && view.namespaces) || []).map(function (entry) {
              return entry && entry.ns;
            });
            for (var i = 0; i < namespaces.length; i++) {
              if (typeof namespaces[i] === "string" && /subagent-default-model/i.test(namespaces[i])) {
                seenCandidates.push(namespaces[i]);
              }
            }
            return namespaces.find(function (ns) {
              return ns === SUBAGENT_MODEL_SETTINGS_NS;
            }) ?? namespaces.find(function (ns) {
              return ns === "include:" + SUBAGENT_MODEL_SETTINGS_NS;
            }) ?? namespaces.find(function (ns) {
              return /subagent-default-model/i.test(ns || "");
            }) ?? null;
          } catch (_e) {
            return null;
          }
        };

        var lastBoundNamespace = null;
        var lastMirrorStatus = "unknown";
        var lastSeenViewNamespaces = 0;
        // The last SAVE this plugin completed, serialized. It lives HERE — on
        // the scope, i.e. for the plugin's lifetime — rather than in the card's
        // state, because the card is UNMOUNTED whenever the user switches away
        // from the Plugins page. A ref dies with the unmount, and the remounted
        // card re-seeds itself from whatever the mirror answers then — observed
        // live: the mirror can still serve the PREVIOUS document long after the
        // write verifiably landed, so the remounted card showed the route the
        // user had just deleted. Holding the save here lets the remounted card
        // seed from what was actually SAVED, and the convergence poll release
        // the hold once the mirror agrees.
        var lastSavedForm = null;
        settingsScope = (function () {
          var current;
          var currentOff;
          // Bounded mirror (re)loads. ONE forced read is not enough: the mirror
          // reads through the ASYNCHRONOUS `remote.settings` namespace, so a read
          // issued before that mount settles comes back empty — and the store's
          // own `ensure()` only reads from `idle`, so it will not retry for us.
          // A one-shot attempt therefore leaves the scope unbound FOREVER: the
          // card still renders (it registers unconditionally), but every Save
          // reports that the Host serves no settings store. That is the reported
          // failure, and re-reading until the namespace appears is the fix.
          var MIRROR_LOAD_ATTEMPTS = 6;
          var MIRROR_LOAD_DELAY_MS = 300;
          var loadAttempts = 0;
          var listeners = new Set();
          var notify = function () {
            Array.from(listeners).forEach(function (listener) { listener(); });
          };
          var scope = {
            getSnapshot: function () {
              return current ? current.getSnapshot() : { status: "unavailable", value: void 0, writable: false };
            },
            subscribe: function (listener) {
              listeners.add(listener);
              return function () { listeners.delete(listener); };
            },
            set: function (field, value) {
              return current ? current.set(field, value) : Promise.resolve(false);
            },
            // One atomic mutation for a whole save, when the controller exposes
            // `mutate`. Six independent `set()` calls are six Host transactions,
            // each taking its own expectedRevision; a reload between them makes a
            // later field fail a revision check while the promise still resolves,
            // which the card then reports as `notApplied:ready:writable=true`.
            // `mutate(namespace, ops, revision)` is the controller's own
            // path-addressed, single-revision write, so the save either lands
            // entirely or refuses once. Returns whether the Host accepted it,
            // matching the `set()` contract; `undefined` means this controller
            // has no atomic form and the caller must fall back.
            setMany: function (pairs) {
              if (!current || typeof current.mutate !== "function") return Promise.resolve(void 0);
              var ops = pairs.map(function (pair) {
                return { op: "set", path: [pair[0]], value: pair[1] };
              });
              return Promise.resolve(current.mutate(ops));
            },
            // Force one mirror re-read, then re-derive the bound controller.
            //
            // A write needs this: `configEditor.edit()` persists the profile
            // patch and the Loader RE-CREATES the entry's fiber, so between the
            // write answering and the mirror seeing the new document there is a
            // window where a read-back still returns the PREVIOUS value. The
            // card's Save verification reads exactly that snapshot, so without
            // a forced re-read a landed write is reported as
            // `notApplied:ready:writable=true` — accepted by the Host, invisible
            // to the client. `derive()` cannot cover it either: it is driven by
            // mirror CHANGES, and a reload that changes nothing observable emits
            // none.
            //
            // The bounded attempt counter is deliberately NOT consulted here:
            // this is an explicit, caller-driven refresh (one per read-back
            // attempt), not a boot-time retry loop.
            refresh: function () {
              var loaded;
              try {
                var mirror = forms.describe();
                loaded = mirror && typeof mirror.load === "function" ? Promise.resolve(mirror.load()) : Promise.resolve();
              } catch (_e) {
                loaded = Promise.resolve();
              }
              return loaded.catch(function () { /* re-derive below regardless */ }).then(function () {
                rebind();
              });
            },
            // The last completed save, held for the plugin's LIFETIME (not the
            // card's mount). The card reads it on remount to seed its form from
            // what was actually saved — rather than from a mirror that may still
            // answer the previous document — and clears it once the mirror
            // agrees. See `lastSavedForm` above for why it lives here.
            savedForm: function () {
              return lastSavedForm;
            },
            clearSavedForm: function () {
              lastSavedForm = null;
            },
            setSavedForm: function (form) {
              lastSavedForm = form;
            }
          };
          // Force one mirror read, then arrange the next bounded attempt. The
          // read's own store update usually triggers `rebind` through the mirror
          // subscription; the timer only covers the case where it does not.
          var scheduleMirrorLoad = function () {
            if (loadAttempts >= MIRROR_LOAD_ATTEMPTS) return;
            loadAttempts = loadAttempts + 1;
            var loaded;
            try {
              var mirror = forms.describe();
              if (!mirror || typeof mirror.load !== "function") return;
              loaded = Promise.resolve(mirror.load());
            } catch (_e) {
              loaded = Promise.resolve();
            }
            loaded.catch(function () { /* attempt below still runs */ }).then(function () {
              if (current !== void 0) return;
              if (loadAttempts >= MIRROR_LOAD_ATTEMPTS) return;
              if (typeof setTimeout !== "function") { rebind(); return; }
              setTimeout(rebind, MIRROR_LOAD_DELAY_MS);
            });
          };
          var rebind = function () {
            try {
              var snapshot = forms.describe().getSnapshot();
              lastMirrorStatus = snapshot.status;
              lastSeenViewNamespaces = ((snapshot.view && snapshot.view.namespaces) || []).length;
            } catch (_e) { /* diagnostics only */ }
            var namespace = servedNamespaceNow();
            lastBoundNamespace = namespace;
            var next = namespace === null ? void 0 : forms.get(namespace);
            if (next !== current) {
              if (typeof currentOff === "function") currentOff();
              current = next;
              currentOff = current && typeof current.subscribe === "function" ? current.subscribe(notify) : void 0;
              notify();
            }
            // Still unbound: the mirror has not listed the namespace yet, so ask
            // it again (bounded) rather than latching read-only for the session.
            if (next === void 0) scheduleMirrorLoad();
          };
          rebind();
          try {
            var describe = forms.describe();
            if (describe && typeof describe.subscribe === "function") describe.subscribe(rebind);
          } catch (_e) { /* no mirror surface: the card stays read-only */ }
          return scope;
        })();

        // One-shot runtime diagnostics for the card: the exact facts a grey Save
        // button hides — did the mirror answer, what namespaces does it list for
        // this plugin, and which one got bound. The revision rides along because
        // a save that fails at a constant revision never reached the Host at
        // all, while one that fails across RISING revisions is being refused on
        // the fence — the single most useful number when triaging a save.
        runtimeDiagnostics = function () {
          var snap = settingsScope ? settingsScope.getSnapshot() : void 0;
          return {
            mirrorStatus: lastMirrorStatus,
            viewNamespaces: lastSeenViewNamespaces,
            candidates: seenCandidates,
            bound: lastBoundNamespace,
            scopeStatus: snap ? snap.status : "unavailable",
            writable: snap ? snap.writable === true : false,
            revision: snap && snap.revision !== void 0 ? snap.revision : null
          };
        };

        // ── Main Settings sidebar page (`settings.section`) ──────────────
        //
        // The plugin's configuration used to live ONLY in the Plugins page's
        // `plugins.bundle.config` / `plugins.row.config` keyed slots. Starting
        // with 0.2.1-rc.5 the general Settings panel exposes a `settings.section`
        // LIST slot, and third-party plugins (e.g. dsh-opencode-go) use it to
        // put their own page in the left-hand nav rail. The request is to MOVE
        // the settings there, so those two registrations are gone and the form
        // is now a first-class Settings section.
        //
        // Capability probe: `settings.section` does not exist on hosts before
        // 0.2.1-rc.5, and this plugin still supports 0.1.7. `slots.inject()`
        // on an undeclared slot waits forever rather than throwing, so a
        // registration there would simply never appear — but probing first
        // makes the intent explicit and keeps the diagnostics honest. We use
        // `getVersion`, the same API the shipped settings shell uses to rebuild
        // its nav rows, and fall back to a no-op when it is unavailable.
        // A DECLARATION probe, not a version compare: `specOf` is the renderer's
        // own `specDynamic` accessor and answers `undefined` for a slot the host
        // never declared (`slots.inject()` would then wait forever and the page
        // would simply never appear). Probing keeps the console honest instead
        // of leaving a silent no-op.
        //
        // NO declaration probe. `slots.inject()` already IS the probe: it waits
        // for the declaration and runs the callback only once the slot exists,
        // doing nothing at all on a host that never declares it. A probe built
        // on an accessor the service may not expose turns "not supported here"
        // into "never registers anywhere" — which is exactly how 2.1.16/2.1.17
        // shipped a page nobody could see. Let the host answer.
        {
          try {
            ctx.slots.inject("settings.section", function () {
              // The page and its nav glyph are registered together, in ONE
              // `inject` callback, and both disposers are returned as a pair.
              //
              // Two separate `slots.inject()` calls look equivalent but are not:
              // each waits on its own declaration, and the glyph's cell is only
              // meaningful while the page's id exists. Registering them from the
              // same callback makes the pairing structural instead of a
              // convention, and Cordis disposes both with this fiber.
              var disposers = [];
              disposers.push(ctx.slots.register({
                name: "settings.section",
                id: "dsh-subagent-default-model",
                // After the shipped sections (account -10, general 0, models 10,
                // plugins 15, agent-presets 20) and alongside other third-party
                // pages; 30 keeps us last without colliding with a built-in.
                order: 30,
                label: function () { return ctx.locale.bind(SUBAGENT_ROW_LOCALE)("section.title"); },
                locale: SUBAGENT_ROW_LOCALE,
                inject: subagentRowInjected
              }, SubagentModelSection));
              // Nav-rail glyph, addressed by the SAME id as the page: the shell
              // renders `renderSlot("settings.section.icon", …, { only: row.id })`,
              // so an unmatched id simply never appears and the default gear
              // stays. `inline: true` on this slot wraps the cell in a <span>,
              // hence an <img> sized to the owner's requested edge.
              // Same reasoning as the page: `inject` waits for the declaration,
              // so an unconditional call is safe and a probe is not.
              {
                var iconInject = null;
                try {
                  iconInject = ctx.slots.inject("settings.section.icon", function () {
                    var iconDisposer = ctx.slots.register({
                      name: "settings.section.icon",
                      id: "dsh-subagent-default-model",
                      locale: SUBAGENT_ROW_LOCALE
                    }, function (iconProps) {
                      var edge = iconProps && typeof iconProps.size === "number" ? iconProps.size : 16;
                      // Follows the saved icon skin, so switching to the Claude
                      // style repaints the rail glyph too — otherwise the choice
                      // would only reach the plugin card and look half-applied.
                      return React.createElement(PluginIcon, {
                        size: edge,
                        dimmed: iconProps && iconProps.active === false
                      });
                    });
                    disposers.push(iconDisposer);
                    return iconDisposer;
                  });
                } catch (_iconInjectError) {
                  iconInject = null;
                }
                if (typeof iconInject === "function") disposers.push(iconInject);
              }

              return function () {
                for (var index = 0; index < disposers.length; index += 1) {
                  var dispose = disposers[index];
                  if (typeof dispose === "function") dispose();
                }
              };
            });
          } catch (error) {
            console.error('[dsh-subagent-default-model] settings.section page failed to register (host provider unaffected):', error);
          }
        }
      });
    }

    // `checkEffortSupport` is exported as a pure test seam (same convention as
    // the host half's `settingsSectionInstaller`); the module loader only reads
    // `apply` / `inject`.
    return { apply: apply, inject: inject, checkEffortSupport: checkEffortSupport };
  }
});
