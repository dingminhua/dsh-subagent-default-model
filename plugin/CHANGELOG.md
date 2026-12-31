# Changelog

## 2.5.1 (2026-12-31)

### 大模型池不再被默认续跑上限截断（issue #5）

用户配置了 **12 个模型**（部分是 workbuddy、trae 的免费积分模型，容易 429），但同一个子代理在连续失败 3 轮后就以错误结束，后面 9 个模型从未被请求。根因在本插件，不在宿主：

- **默认上限 2**：`maxAutoContinues` 默认 2，首轮加 2 次自动续跑共 3 条路由，之后 `onSwitched` 打到上限便不再唤醒子代理，而 `switchForNextStep` 其实已经选中了第 4 条，只是没有下一轮去用它。截图中的 `已重试模型请求（5/5）` 是宿主 `dsh-llm-retry` 对**同一条路由**的重试，与插件无关。
- **隐藏的第二道硬上限**：`ceiling()` 里的 `Math.min(10, ...)` 即使显式配置 12 也静默截到 10，导致 12 条池里第 12 条永远轮不到被请求。原来的「真实边界是池子大小（N 条最多切 N-1 次）」文档与实际行为不符。

### Changed

- **`maxAutoContinues` 默认值由 `2` 改为 `-1`，表示跟随模型池大小**：N 条不同路由最多续跑 N-1 次，每条被切换到的路由都会真正被请求，整池全部失败后才放行真实错误。模型池仍是真实边界，没有新增无限重试。
- **去掉 `Math.min(10, ...)` 硬截断**：显式正整数按配置生效（`0` 仍关闭自动续跑），不再被静默封顶。选择 `-1` 作哨兵值（而非让字段解析为 `undefined`）是因为宿主 `projectForm()` 会丢弃解析为 undefined 的字段，会让该配置项从设置表单消失。
- **设置卡片提示同步**：`failoverHint` 中英文改为「需配置 ≥2 个模型；失败时自动切到下一条并继续运行，默认整池试完才停止」，`DSM_CLIENT_BUILD` 递增为 `2026-12-31.1`。设置表单仍不暴露 `maxAutoContinues`（需限制时写在 profile 的 `config` 里）。
- **依赖/宿主登记**：`ADMITTED_HOST_VERSIONS` 补入本机新装宿主 `0.4.0-rc.2`（与 `0.4.0-rc.1` 的 `agent/request-finish` 契约一致，已核对）。

### Added / Tests

- **新增 6 条 issue #5 回归**（`failover.test.mjs`，用 0.4.0+ 的真实 `agent/request-finish` 负载逐轮驱动）：12 条池默认完整尝试并唤醒 11 次；显式 `maxAutoContinues: 2` 仍只唤醒 2 次；显式 `0` 完全不唤醒；16 条池显式 `15` 不再被截到 10；默认预算按去重后的有效路由数计算；schema 默认标记为 `-1`。
- `peer-range.test.mjs` 的显式宿主版本列表同步。全量 `node --test`：`240 → 246`，`fail 0`、`skipped 0`。

### Docs

- 四份 README（根目录与 `plugin/` 的中英）同步 `maxAutoContinues` 默认语义（`-1` 跟随池、`0` 关闭、显式值生效），并在根目录 README 配置表补上 `continueAfterFailover` / `maxAutoContinues` 两行。

## 2.5.0 (2026-12-27)

### 适配宿主 0.4.0-rc.1：`agent/request-error` 已移除，故障转移迁到 `agent/request-finish`

宿主升级到 **`0.4.0-rc.1`**（2026-12-27 安装）后，2.4.1 的 9 条 peer 上界 `<0.4.0-0` 不接受它，`list_bundles` 报 `incompatible-version`，整个 bundle 被拒绝加载——不是某个功能降级，而是**三项能力全部没有运行**。本版完成适配，`link:` 安装的插件只需在宿主里重新加载即可生效（`plugin_manager set_bundle` 实测 `application: "applied"`，`warnings: []`）。

1. **版本声明**：9 个 `@deepseek-ai/*` peer 统一由 `>=0.1.7-rc.1 <0.4.0-0` 放宽为 **`>=0.1.7-rc.1 <0.5.0-0`**（放行 0.4.x 线含 `0.4.0-rc.1`，仍用 `-0` 挡住 `0.5.0-rc.1`）。`package-lock.json` 同步。`ADMITTED_HOST_VERSIONS` 补入跨版本升级经过的 `0.4.0-alpha.1`、`alpha.2`、`alpha.3`、`0.4.0-rc.1` 四个已核对版本。放宽后 `list_bundles` 中本插件条目不再带 `error`，`rows` 恢复为实际条目；在当前宿主里重新加载后 `listConfigs` 可查到 `include:dsh-subagent-default-model`，且插件注入当前路由的提示词行出现在会话上下文中（第三项能力**实测生效**）。
2. **真实接口破坏：失败事件更名（0.4.0-alpha.1 起）**。逐版从 npm 拉取 `dsh-agent-loop` 验证：`0.3.0-rc.2`～`rc.5` 仍派发 `agent/request-error`，**从 `0.4.0-alpha.1` 起该事件被整个删除**，`0.4.0-rc.1` 的 `dsh-agent-loop` 里它出现 0 次（全宿主包 0 命中）；循环改为在**每次**尝试结束后派发 `agent/request-finish`，成功也派发。负载形状也变了：失败原因在 `reason.failure`（原 `payload.failure`），provider 在 `config.provider`（原 `payload.provider`），只有 `reason.kind` 为 `"error"` / `"aborted"` 才是失败（`"stop"` 是成功）。迁移指南：`docs/upgrade-guide/v0.3.0-rc.4/agent-request-finish-event/`。
3. **实现（一个处理器、两个入口）**：集中在 `plugin/lib/index.js` 的 `installFailover()` 里，把原先内联的 `agent/request-error` 监听体提取为 `handleFailure(payload, next)`；随后注册两个监听器——旧宿主（≤ 0.3.x）的 `agent/request-error` 原样交给 `handleFailure`；0.4.0+ 的 `agent/request-finish` 先检查 `reason.kind` 是 `"error"` 或 `"aborted"` 且 `reason.failure !== undefined`（否则 `next()` 原样放行，**成功请求绝不被重发、绝不消耗池位**），再把它归一成 `{ ...payload, provider: config.provider ?? payload.provider, failure: reason.failure }` 交给同一个 `handleFailure`。两种事件共享同一份 `pending` 记账，因此步骤/轮次去重、池耗尽守卫、额度类恒切换、非额度类受 `failoverEnabled` 门控、主代理 origin 门禁、AUTH 告警（现在读 `config.provider`）全部保持 2.4.1 的语义。卸载时两个监听器一起 dispose。
4. **其余宿主面逐一核对（未变，仅版本声明需要改）**：`ctx.subagents.startActivation(spec)` 仍为扁平 spec、`getProvider` 仍在；`agent.model.select()`、`agent.followup()`、`agent/status`、`agent/disposed`、`agent/request` 瀑布（仍强制 step 内路由固定）、`agent/pre-step`、`request/context`、`request/header`、`session.requestContext()`、`session.deriveMessages()`、`settings.section` slot、`configForms`、`uiConversation.events.register` 均在 0.4.0-rc.1 中存在；`DEFAULT_RETRYABLE_CODES` 为 EMPTY_RESPONSE / INVALID_TOOL_ARGUMENTS / RATE_LIMIT / SERVER / TIMEOUT / TRANSPORT（QUOTA 仍不在默认重试里，插件仍看得到）；`dsh-llm` 的 finish 只有 `stop` / `error` / `aborted` 三种 kind。0.4.0 把关联服务键改为冒号形式，但 Cordis 仍有 `.`→`:` 的过渡归一化，本插件的 `ctx.get("remote.models")` / `remote.session` 继续可用；**尚未迁移**到冒号写法，留待宿主移除兼容层前处理（届时会另发一版）。另 `ctx.on()` 第三参数布尔值简写已废除，本插件监听器只用两参数，不受影响。
5. **新增回归（12 条，`failover.test.mjs`）**：新增 `dispatchRequestFinish()` 夹具按 0.4.0 真实形状派发（无顶层 `provider`、`config.provider`、`reason`），覆盖——`reason.kind:"error"` 的失败切到下一条路由；**成功（`stop`）不切换、不改写下游值、不消耗池位**（随后仍可完整切换）；非 error/aborted 的未知 kind 原样透传；`error` 但无 `failure` 透传；`aborted`（signal 未中止，如适配器归类为 ABORTED 的传输错误）仍切换；用户取消（signal 已中止）不切换；`failoverEnabled:false` 时 `RATE_LIMIT` 不切换而 `QUOTA` 仍切换；下游 `llm-retry` 返回 `{kind:"retry"}` 时让位不切；AUTH 告警文案取 `config.provider` 而非 `(unknown)`；主代理（origin root）不受影响；可续跑子代理在 `request-finish` 失败后自动续跑并被唤醒；同一 step 跨 `request-finish` 的重复失败只切换一次、下一 step 可再切。既有「只装一个引擎」用例补断言 `agent/request-finish` 监听器恰好 1 个。**原有 228 条旧事件用例全部保持通过**，证明双监听对旧宿主无语义回退。
6. **文档**：四份 README（根目录与 `plugin/` 的中英）的 peer 区间与支持表更新为 `<0.5.0-0`（0.4.x 全放行）；`plugin/README*.md` 写明故障转移基于 `agent/request-finish`（0.3.x 及更早为 `agent/request-error`，两种都监听）且成功结束不会被重发；`DEVELOPMENT.md` 增加 0.4.0 事件迁移的教训（成功也派发、字段改名、本地单测用旧 devDeps 看不见断裂、升级要在真实宿主核对）。

### Tests

`228 → 240`，`fail 0`、`skipped 0`。`peer-range.test.mjs` 12 pass、`failover.test.mjs` 61 pass、`failover-codes.test.mjs` 9 pass。本轮未改客户端代码，`DSM_CLIENT_BUILD` 不变。

## 2.4.1 (2026-12-25)

### 额度耗尽自动切换不再需要开关（issue #4「额度耗尽 就不会自动切换模型了吗？」）

子代理被派去跑一个额度已耗尽的模型时，**`QUOTA` / `ACCOUNT_QUOTA` 现在无论如何都会自动切换到 `models` 列表里的下一条路由**，不再受 `failoverEnabled` 约束。用户明确要求「子代理被派去跑一个已耗尽额度的模型，需要自动切换，不需要开关」：a subagent dispatched onto a dead-quota route fails every request before doing any work，把它留在那条路由上没有任何可取之处。

- **只放开额度类**：`failoverEnabled` 仍然控制其余连接类 / 认证类失败（`RATE_LIMIT`、`SERVER`、…、`AUTH` 等），关闭时它们照旧不切换。开关默认仍是 `true`，字段与设置页复选框保持不变，只更新文案说明。`continueAfterFailover` / `maxAutoContinues` 与 `failoverEnabled` 是三个独立字段，本次**未改动**，默认值下（都开）额度切换仍会自动续跑让新路由真正被使用。
- **实现**：`failoverView` 不再检查 `failoverEnabled`（它只负责「池里有没有至少两个不同路由」），新增 `failoverAllowedFor(state, code)` 作为唯一门禁：额度码恒真，其余看 `failoverEnabled !== false`。`agent/request-error` 的旧宿主路径、0.2.2+ 的 `switchForNextStep`（其内部重读 view 时不会再被开关挡掉）以及 `agent/request` 旧路径改写都走这一个判断。旧路径在 pending 记录里带上失败码，`agent/request` 重放前按该码再判一次，因此从失败到重建请求之间保存设置也能实时生效（非额度类关掉即不改写；额度类仍不受影响）。新增导出常量 `QUOTA_FAILOVER_CODES = ["QUOTA","ACCOUNT_QUOTA"]`。
- **新增回归（9 条）**：`failoverEnabled: false` 时 `QUOTA` / `ACCOUNT_QUOTA` 在旧宿主路径仍返回 `{kind:"retry"}`；0.2.2+ 路径仍 `agent.model.select()` 到下一条；同条件下 `RATE_LIMIT` 仍不切换；可续跑子代理在开关关闭时仍被唤醒继续；不传任何开关（默认）时 quota 失败切换并续跑；旧路径重放前把设置保存为关闭，非额度类不再改写、额度类仍然改写。原「failover is inert when failoverEnabled is false」测试改为显式使用非额度码，保证开关对非额度码的含义没有悄悄改变。另在 `failover-codes.test.mjs` 加一条护栏：`QUOTA_FAILOVER_CODES` 必须恰好是 `QUOTA` 与 `ACCOUNT_QUOTA`，且两者都在触发码集合里（否则绕过开关的判断会变成死代码），并再跑一遍实际切换。
- **UI**：设置页复选框文案改为「连接类或认证类失败时按队列与策略切换模型（额度耗尽始终自动切换，不受此开关影响）」，提示改为「需配置 ≥2 个模型」；英文同步。`DSM_CLIENT_BUILD` 递增为 `2026-12-25.1`。
- **文档**：根目录与 `plugin/` 的中英四份 README 的触发码列表补上此前漏写的 `INVALID_TOOL_ARGUMENTS`，并写明额度类不受开关约束、仅 subagent 生效、仍需 ≥2 条路由、池耗尽仍放行真实错误。
- **已知边界（未改）**：仍只作用于子代理，主代理循环不切换；`models` 只有 1 条（或全是同一条路由的重复）时没有候选可切；真实错误仍要等整池试完才放行；宿主在 `prepareRequest` 阶段（早于 `agent/request-error`）抛出的错误不经过本插件；个别 provider 把 402/403 归类为 `PERMISSION_DENIED`（宿主失败码词表里没有这个码），本次未把它加入切换集。

### Tests

`219 → 228`，`fail 0`、`skipped 0`。根目录 `integration.mjs` 21 pass、`prove.mjs` 1 pass。

## 2.4.0 (2026-12-13)

### 适配宿主 0.2.2-rc.5 → 0.3.0-rc.1

宿主升级到 **`0.3.0-rc.1`**（2026-12-13 安装）后，插件因 peer 上界 `<0.3.0-0` 被宿主判定 `incompatible-version`、整包落入 `skippedBundles`（本轮 `list_bundles` 实测：`dsh-subagent-default-model@2.3.0` 的 9 条 peer 全部不满足 `runtimeVersion=0.3.0-rc.1`）。本版完成核查与适配，**`link:` 安装无需重装即可生效**。

1. **版本声明**：9 个 `@deepseek-ai/*` peer 统一由 `>=0.1.7-rc.1 <0.3.0-0` 放宽为 **`>=0.1.7-rc.1 <0.4.0-0`**（放行整个 0.2.x 与 0.3.x 线，含 `0.3.0-rc.1`；仍用 `-0` 挡住 `0.4.0-rc.1`）。`package-lock.json` 同步。`ADMITTED_HOST_VERSIONS` 补入跨版本升级经过的 `0.2.3-alpha.1`～`alpha.4`、`0.3.0-alpha.1` 与 `0.3.0-rc.1`；「the RUNNING host version must be admitted」自检按预期先失败、补齐后通过。
2. **失败码对齐（真实行为变化）**：宿主自 0.2.3-alpha.2 起把「模型输出的工具参数不是合法 JSON」从 `MALFORMED_RESPONSE` 改报 **`INVALID_TOOL_ARGUMENTS`**（`MALFORMED_RESPONSE` 此后只表示流/协议违规），且默认重试策略已重试该码。它不是「适配器解析 bug」那种无法分辨的歧义，而是别的模型能改对的输出缺陷，故加入 `FAILOVER_TRIGGER_CODES`。`failover-codes` 词表守卫此前按预期报 `host failure codes neither switched nor documented: INVALID_TOOL_ARGUMENTS`，补齐后转绿。
3. **模型目录迁移（真实行为变化）**：0.2.3-alpha.3 把目录从 `remote.session.modelCatalog()` 迁到 **`remote.models.catalog()`**（`models` Remote namespace）。客户端改为**优先新座位、回退旧座位**，并保留每次调用惰性重探（异步 `remote.$mount()` 的窗口仍在），因此一份 client bundle 同时服务 0.1.7–0.2.x 与 0.3.x。新增两条用例：只有 `remote.models` 时目录可用；两个座位都在时以 `models` 为准。`DSM_CLIENT_BUILD` 递增为 `2026-12-13.1`。

升级指南按 `v0.2.2-rc.5` → `v0.2.3-alpha.1/2/3/4` → `v0.3.0-alpha.1` 逐目录核对（目标 0.3.0-rc.1 没有对应目录）。除上面两项外，其余条目均落在插件未触碰的面：`agent-creation-registry` / `declarative-agent-config`（插件不创建 Agent、不用 `config.agents`）、`subagent-continuable-provider`（插件只读 `inheritsParentContext`，未实现 provider）、`cordis-emit-error-isolation` / `cordis-listener-removal-snapshot`（插件不 `ctx.emit`、不在监听器里注销监听器）、`client-packages-dynamic-plugins`（浏览器侧包根 import 仍被宿主兼容承诺覆盖，宿主 web 组合已挂载 ui-slots/ui-primitives/ui-dockkit 三行）、`general-settings-group-slots`（插件用 `settings.section` 列表 slot，不替换通用设置内置行）、`react-19` / `useTheme` / `responsive`（插件不手工构造完整 Slot props）、`session-panel-*` 与 `sessionActivities`（插件未使用）、pi-ai 目录变更（插件不硬编码模型 ID）、`node-24-22-3`（Desktop 自带 Node 24.22.3）。

`subagents.startActivation()` 的扁平 spec、`agent/pre-step` / `agent/request` / `agent/request-error` 瀑布、`agent.model.select()` 等契约在 0.3.0-rc.1 上重新 grep 核对，位置虽有移动但语义未变；`settings.section`、`configForms` 转发 scope、trajectory 事件定义等手搓面由现有用例继续覆盖。

### Tests

本轮测试 `217 → 219`，`fail 0`、`skipped 0`。升级前两条红字按护栏设计出现：`the RUNNING host 0.3.0-rc.1 must satisfy the peer range` 与 `INVALID_TOOL_ARGUMENTS` 未登记；分别由版本声明与失败码集修复。

## 2.3.0 (2026-11-26)

### Added

**图标样式可选：在设置页里切换「默认图标 / Claude 风格」（issue #3）。**

做法照抄同族的 `dsh-connect-workbuddy` / `dsh-connect-trae`（三个插件同属一套视觉语言，用户不该在插件之间看到三种不同的"外观设置"）：

- **位置** —— 设置页表单下方，独立一块「图标样式」。它**不在表单里**、也不用那个 Save 按钮：外观不是路由行为的一部分，点一下立即生效。
- **默认是本插件自己的图标**，不是 Claude 皮肤。一个从未选过的用户不该在打开页面时就被换成另一种身份标识——皮肤是「选择」，所以必须由人选。`original` 同时也是读不到 `localStorage`（存储被策略禁用）时的兜底值，于是首帧与快照一致，不会闪一下再换。
- **三处一起变** —— 选择器预览、设置侧边栏的导航字形、插件卡头部。只变一处就是「改了一半」。
- **Claude 皮肤保留同一 LD 轮廓，用 `currentColor` 跟随主题文字色** —— 深浅主题下都不会出现一块突兀的白色方块，也不会与宿主自绘图标打架。
- **存在浏览器里，不写进 profile 配置** —— 它不影响任何行为，也不该被当成"设置"在多台机器之间同步。同标签页立即联动，跨标签页走 `storage` 事件。

实现上的两个坑（都已写进注释）：

1. **默认值只声明一次。** 早期草案把默认值写成常量、比较却写死另一个字面量，于是「改默认值」根本不生效。现在比较的是 `ALTERNATE_ICON_STYLE`。
2. **`PluginIcon` 不接受 `variant` 入参。** 草案里有过 `variant: props.variant || useIconStyle()`，想让调用方按需覆盖皮肤。两个问题：没有任何调用方传它（死代码），而且 hook 在 `||` 右边——传了 variant 的那次渲染少调一个 hook，同一实例下次换 props 重渲染时 React 抛 "Rendered fewer hooks than expected"。修法不是补断言，而是把入口去掉：要按指定皮肤画（选择器预览）就调**非组件**的 `renderPluginIcon({ variant })`，它不持有 hook。

`React.useSyncExternalStore` 没有用：它要求 React 18+，而测试替身只实现 `useState`/`useEffect`。改用 `useState` + `useEffect(subscribe)`，语义一致且两个版本都能跑。

### Tests

`206 → 217`，`skip 0`。新增 11 条，驱动的是**真实注册的组件**而不是抄一份实现：

- 默认皮肤是 `original`，且渲染本身不写偏好；
- 两个选项各自预览**真正会应用**的那个字形（位图 vs 自绘）；
- 点选后持久化，并且选择器与导航字形同时跟随；
- 存储里已有选择时，首帧就按它画（不闪）；
- 存储里是未知值（旧版本或人手改坏）时退化成默认；
- `localStorage` 读取抛错时不白屏；
- 写入失败必须**报出来**（`role=alert`），不是静默吞掉；
- 另一个标签页改选择后经 `storage` 事件同步；
- 单选组可键盘操作（方向键 / Home / End，且不吞 Tab）；
- 外观块确实出现在设置页，五个文案键中英文齐全；
- 导航字形只跟随**存储值**，皮肤只有一个来源。

**变异验证 7/7 命中**：默认值改成 `claude` → 7 条红；删掉联动通知 → 1 条红；读取不吞异常 → 1 条红；保存失败不报错 → 1 条红；导航字形固定位图 → 5 条红；存储未知值不兜底 → 1 条红；去掉键盘处理 → 1 条红。

**另用真实 React 18 复核**（`react-dom/server` 的 `renderToStaticMarkup`）：默认位图、已存 claude 时自绘且尺寸被尊重、整页渲染出 2 个 radio 与两枚预览、清除存储后选中态回到 `original`。`node:test` 里的 React 替身不做 hook 数量校验，这一层是替身覆盖不到的。

### Changed

- 客户端构建标记 `2026-11-06.1` → `2026-11-26.1`（诊断行据此判断页面跑的是哪个 bundle）。
- 设置侧边栏字形与插件卡图标改用同一个 `PluginIcon`，不再各自内联 `<img>`。


## 2.2.6 (2026-11-19)

### Fixed

**故障转移的触发码集补上两个真实会发生的失败：`STREAM_CLOSED` 与 `ACCOUNT_QUOTA`。**

这张清单是 2026-08 写 failover v1.0.0 时照着**当时**宿主会抛的码定的，之后宿主陆续加码，而**没有任何测试比对过两张表**。到 0.2.2-rc.5 为止，缺的两个恰好都是本功能存在的理由：

| 码 | 宿主在哪里抛 | 为什么该切换 |
| --- | --- | --- |
| `STREAM_CLOSED` | `dsh-llm-deepseek:2096`「stream ended before message_stop」、`dsh-llm-pi-ai:1688`「event stream ended without done/error」 | 流在响应中途断掉，是「这家坏了、换一家就好」的典型场景。此前插件把它原样放行，子代理直接以错误结束 |
| `ACCOUNT_QUOTA` | `dsh-llm-deepseek-account:87` —— 把账号余额耗尽的 `QUOTA` **改写**成这个码 | 与 `QUOTA`（清单里一直有）是同一件事，只是把「账号额度」与「单 key 额度」分开表达。结果唯一一个明说「这个账号没钱了」的码，恰恰是唯一不触发切换的码 |

判据：**码集要对「宿主真的会抛什么」负责，不是对「当年常量表里写了什么」负责。**

仍然**故意不切换**的码（理由已逐条写进测试文件）：`CONTENT_REFUSED`（内容被拒，换一家也一样被拒）、`CONTEXT_WINDOW_EXCEEDED` / `IMAGE_OFFLOAD_REQUIRED` / `INVALID_REQUEST`（请求本身有问题）、`UNKNOWN_MODEL` / `MODEL_UNSUPPORTED`（切换会掩盖配置里的笔误）、`MALFORMED_RESPONSE`（可能是供应商坏了，也可能是适配器的恒定 bug，插件分不出来，赌错会烧光整池）。

### Added

**护栏：码集与宿主词表的自动对齐（此前完全裸奔）。**

新增 `plugin/test/failover-codes.test.mjs`，两层：

1. **词表层（静态）** —— 从运行中的 `app.asar` 里解析宿主自己的 `LLM_FAILURE_CODES` 表，要求每个码要么在切换集里、要么在 `DELIBERATELY_ABSENT` 里写明理由。宿主下次加码时，**这条用例会红**，而不是等到几个月后有人手工发现。
2. **行为层（动态）** —— 对每个码真实驱动插件自己的 `agent/request-error` 监听器，断言到底切不切。观察点是 `agent.model.select()` 是否被调用：在 0.2.2 上切换走这条路，瀑布的返回值**两种情况都是 `undefined`**，只看返回值等于什么都没断言。

另有两条针对性回归：`STREAM_CLOSED` / `ACCOUNT_QUOTA` 必须切换；且必须走**连接类**路径而不是认证类（否则每次都要打一条误导性的「凭据被拒」warn）。

`FAILOVER_ELIGIBLE_CODES` 与 `FAILOVER_TRIGGER_CODE_SET` 改为导出常量（与 `volatileField` / `Config` 同类的测试接缝）：测试直接读模块，**不再手抄一份清单**——抄一份的话，清单改了它照样绿，护栏就成了装饰。

### Tests

`198 → 206`，`skip 0`。新增 8 条：

- 宿主词表可读（并校验解析结果的规模，防止解析退化成两三条让后续断言全部空转）；
- 每个宿主码要么切换、要么有文档；
- 「故意不切」与「切换集」互斥；
- 「故意不切」里的码必须仍存在于宿主词表（防止过期决策变成噪音）;
- 行为：切换集里的每个码真的会切；
- 行为：文档记为不切的每个码真的不切；
- 回归：`STREAM_CLOSED` / `ACCOUNT_QUOTA` 会切；
- 回归：两者走连接类路径，不打凭据 warn。

**变异验证 3/3 命中**：删 `STREAM_CLOSED` → 2 条红；删 `ACCOUNT_QUOTA` → 2 条红；把 `CONTENT_REFUSED` 误加进切换集 → 2 条红（互斥检查 + 行为检查）。

### Changed

- 双语文档（根 `README` 与 `plugin/README` 各两份）的连接类触发码清单同步补上这两个码。


## 2.2.5 (2026-11-19)

### 兼容性核查：DSH Desktop 0.2.2-rc.3 → rc.4 → rc.5

宿主由 `0.2.2-rc.2` 一路升到 **`0.2.2-rc.5`**（2026-11-18 安装）。**插件运行逻辑零改动**（`plugin/lib/index.js` / `plugin/lib/client.js` 未动一行）——本版只做核查与清单维护。

两个区间分开记：rc.2 → rc.3 见下节（2.2.5 起草时核查过），rc.3 → rc.5 见本节。

#### rc.3 → rc.5：只有 10 个包有真实代码改动，全部在插件未触碰的面

| 包 | 改动 | 与本插件的关系 |
| --- | --- | --- |
| `dsh-web` / `dsh-tool-web` | 搜索提供方改为**按模型路由自动选择**：DeepSeek 模型走旧版 Messages 搜索（不按次收费），其余路由走 DeepSeek Search API；`WebSearchRequest` 新增 `llmProvider` | 与本插件无关（不碰 `ctx.web`） |
| `dsh-web-search-deepseek` / `dsh-web-deepseek-api` | 跟随上述改造 | 与本插件无关 |
| `dsh-client-ui-settings-web-search` | 「网页搜索提供方」菜单新增**自动选择** | 与本插件无关 |
| `dsh-bundle-base` | 组合不再固定 `web.searchProvider` | 与本插件无关 |
| `dsh-llm` | **新增失败码 `CONTENT_REFUSED`**（内容安全拒答，取代原来的 `MALFORMED_RESPONSE`） | 见下方「需要决定的一项」 |
| `dsh-llm-deepseek` | 拒答时先 `yield usage` 再抛错（已消耗的 token 照常计费）；`stop_reason: "refusal"` 映射到 `CONTENT_REFUSED` | 同上 |
| `dsh-experimental-liveshare` | 隧道 worker 的 owner 凭据时限 | 与本插件无关 |
| `dsh-tool-cordis` | 内嵌的 `SERVICE_API` 目录：`ctx.web` 的搜索选择规则补上按路由分支，`WebSearchRequest` 增加 `llmProvider` | 纯文档字符串 |

**插件依赖的 8 个包在 rc.3 → rc.5 全程零改动**：`dsh-agent-loop`、`dsh-agent`、`dsh-session`、`dsh-subagent`、`dsh-tool-subagent`、`dsh-settings`、`dsh-app-boot`、`cordis`（逐文件比对，只有 `package.json` 版本号）。

#### 契约复核（`0.2.2-rc.5` 实测，与 rc.3 逐位相同）

| 检查项 | 结论 |
| --- | --- |
| 插件加载与注入 | ✅ 已挂载（`include:dsh-subagent-default-model`），`Config` 投影出全部 10 个 volatile 字段（`provider` / `model` / `models` / `strategy` / `failoverEnabled` / `injectRouteContext` / `reasoningEffort` / `applyToForkChildren` / `continueAfterFailover` / `maxAutoContinues`） |
| `preStep()` → `buildRequest()` 时序 | ✅ `:679` / `:1031`；`request/context` 仍在 `:1088` append |
| `inbox.claim()` 先抽干 | ✅ `:683`，仍在 `:698` 的 `agent/pre-step` 之前 |
| `agent/pre-step` / `agent/request-error` / `agent/request` | ✅ `:698` / `:942` / `:1007`，`agent/request` 仍未移除、仍派发 |
| `agent/request` 的硬校验 | ✅ 仍在 `:1013`——改了 `provider` / `model` / `reasoningEffort` 就抛错 |
| `agent/disposed` | ✅ `:1448` |
| `session.requestContext()` / `deriveMessages()` | ✅ `dsh-session` `:1708` / `:1753` |
| `agent.model.select()` | ✅ `dsh-agent` `model-selection.js:88`（2.2.3 的故障转移落点） |
| `agent.followup()` | ✅ `dsh-agent-loop` `:579`（2.2.3 的自动续跑） |
| 派发入口 | ✅ `startActivation(spec)`（`dsh-subagent` `:3018`），**spec 仍是扁平形状**，2.2.2 的形状自适应（探测键 `prompt`）继续正确 |
| `provider.capabilities.agentOptions` | ✅ spawn / fork 两个 in-process provider 都仍声明 `agentOptions: true` |
| `request/header` 的 `reason` | ✅ `initial` / `resume` / `change` / `series` 四种未变（`:1045` / `:1051` / `:1056`） |
| `Symbol.for("cordis.original")` | ✅ `cordis` `:39` |
| 客户端槽位 | ✅ `settings.section` 与 `settings.section.icon` 都有本插件 occupant 且 `active: true` |
| peer 区间覆盖 | ✅ `>=0.1.7-rc.1 <0.3.0-0` 放行 rc.3 / rc.4 / rc.5（`semver.satisfies` 实测 true），仍挡住 `0.3.0-rc.1` |

#### 升级指南这次终于跟上了

`docs/upgrade-guide/` 新增两个目录（此前最新是 `v0.2.2-rc.1`）：

- `v0.2.2-rc.3/deepseek-refusal-code` —— 拒答错误码从 `MALFORMED_RESPONSE` 改为 `CONTENT_REFUSED`；
- `v0.2.2-rc.4/web-search-deepseek-model-default` —— DeepSeek 模型上的搜索默认改用旧版 Messages 搜索。

两条**都落在插件未触碰的面上**，无需迁移。`0.2.2-rc.2`（扁平化 `SubagentActivationSpec`）依旧没有指南，那条只能靠逐包比对发现。

#### rc.2 → rc.3：11 个包有真实代码改动

| 包 | 改动 | 与本插件的关系 |
| --- | --- | --- |
| `dsh-client-ui-sidebar` | 新增 `sidebar.session.action` HOC 槽 | 插件只注册 `settings.section` / `settings.section.icon`，不碰侧栏会话行 |
| `dsh-client-ui-workspace` | Workspace picker 重整为 `WorkspacePickerFactory` | 与本插件无关 |
| `dsh-client-ui-directory-picker-browse` / `-native` | 跟随上述 picker 改造 | 与本插件无关 |
| `dsh-client-ui-primitives` | 新增 `IconUploadOutline{Regular,Medium}` | 纯新增；插件只用到 `Toast` 与 `IconChevronDown*`，全部仍在 |
| `dsh-deepseek-chat-import` | **新包**：DeepSeek 聊天记录导入为 Session | 与本插件无关；rc.3 唯一新增的 bundle |
| `dsh-session-log-export` | 归档导出容错：单个附件读不出来时记入 `missing` 继续导出 | 与本插件无关 |
| `dsh-cordis-client-runner` | 内嵌 `CLIENT_SLOT_API` 行号引用 | 纯文档字符串 |
| `dsh-tool-cordis` | 内嵌 `SERVICE_API` 新增 `deepseekChatImport.limits` | 纯文档字符串 |
| `dsh-agent-preset` | `dsh-doc` skill 的 `references/packages.md` 增一行 | 纯文档 |
| `dsh-official-bundles` | 把 `@deepseek-ai/dsh-deepseek-chat-import` 列入三个 bundle 清单 | 与本插件无关 |

#### rc.2 → rc.3 的契约复核（行号与 rc.2 逐位相同）

`core` / `subagent` / `llm` / `settings` / `session` / `boot` 六组共 57 个文件**全部只是 `package.json` 版本号**。当时逐项复核的结论与上面的 rc.5 表一致，唯一的差别是失败码词表当时还只有 `RATE_LIMIT` / `QUOTA` / `EMPTY_RESPONSE` / `CONTEXT_WINDOW_EXCEEDED` 等；`CONTENT_REFUSED` 是 rc.4 才加进来的。

### Fixed

- **「应当通过」的宿主版本清单第六次滞后**：清单停在 `0.2.2-rc.3`。2.1.8 加的自检用例照例直接失败：

  ```text
  ✖ the running host 0.2.2-rc.5 must be listed in ADMITTED_HOST_VERSIONS
  ```

  补 `0.2.2-rc.4` **与** `0.2.2-rc.5`：跨版本升级必须把跳过的版本一并列上，否则一台仍停在 rc.4 的机器上跑同一份已评审清单会失败。

  变异验证（**注意只有一半测得出来**）：删掉 `0.2.2-rc.5` → `fail 1`；删掉 `0.2.2-rc.4` → **仍然 `fail 0`**，因为这台机器装的是 rc.5，而该用例只断言本机那一个版本。这是「清单记录的是已评审集合，不是本机版本」那条判据的实证——**rc.4 那一行没有任何测试替你守着**，只能靠人记得补。

  > 这道自检只覆盖**版本号漏列**，不覆盖**契约变化**。rc.2 那次扁平化 spec 的破坏性变更正是它看不见的——那次是靠逐包 diff 发布物找到的。

### Docs

`DEVELOPMENT.md`：

1. 「宿主升级流程」第 1 步换成可直接粘贴的一行命令（asar 内不能 `ls`/`cat`，但能 `node` 读），新增第 4 步「逐包比对发布物」，并把 `skipped` 必须为 0 写进判据。
2. 契约行号表：表头 `rc.3` / `rc.5` 改为全称 `0.2.1-rc.3` / `0.2.1-rc.5`（与 `0.2.2-rc.3` 撞名，核对时极易看错列），新增 `0.2.2-rc.3` 与 `0.2.2-rc.5` 两列（两者行号完全相同）。
3. 新增一张「2.2.3 / 2.2.4 之后额外依赖的契约」表：`agent.model.select()`、`agent.followup()`、`session.deriveMessages()`、`agent.disposed`、失败码词表、`cordis.original`。
4. 「逐包比对」一节补 rc.2 → rc.3 与 rc.3 → rc.5 的实操结论，并新增判据：**关键词零命中不等于契约没了**（失败码在 `dsh-llm`、`cordis.original` 定义在 `cordis`，搜错包会得出反结论）。

> 升级指南从 rc.3 起补上了（见上），但 `0.2.2-rc.2` 仍然缺席。发布物比对依旧是发现契约变化的唯一可靠手段。

### Tests

全量：`tests 198 / pass 198 / fail 0 / skipped 0`（用例数与 2.2.4 相同，本版未新增用例）。

### 需要决定的一项（尚未改动，等你定）

核对失败码时发现插件**当前切换的码集与实际会发生的失败对不上**。这不是本次升级引入的，是 8 月底 failover v1.0.0 写定码集后、宿主陆续加码造成的。下表是**实测**——用插件真实的 `agent/request-error` 监听器跑出来的，不是读常量：

| 失败码 | 宿主会不会抛 | 插件是否切换 |
| --- | --- | --- |
| `RATE_LIMIT` / `QUOTA` / `SERVER` / `TIMEOUT` / `TRANSPORT` / `EMPTY_RESPONSE` | 会 | ✅ 切换 |
| `AUTH` / `INVALID_CREDENTIAL` | 会 | ✅ 切换 |
| `STREAM_CLOSED` | **会**（`dsh-llm-deepseek:2096`、`dsh-llm-pi-ai:1688`：流在 `message_stop` 前断掉） | ❌ **不切换** |
| `ACCOUNT_QUOTA` | **会**（`dsh-llm-deepseek-account:87`，账号额度耗尽时把 `QUOTA` 改写成它） | ❌ **不切换** |
| `MALFORMED_RESPONSE` | 会（SSE 坏帧） | ❌ 不切换（宿主自己标了 `retryChoice`，但换一家未必还会坏） |
| `CONTENT_REFUSED` | 会（内容拒答） | ❌ 不切换（**正确**：换一家也会被拒） |

前两条是实质缺口：**流被中断**和**账号额度耗尽**恰好都是换一家供应商很可能成功的场景，却直接放行错误、结束子代理。`docs/per-model-retry-design.md` 的原始需求是「连接类失败就换」，`STREAM_CLOSED` 正属于连接类。

另有一处文档不一致：2.1.10 的核查表把 `ACCOUNT_QUOTA` 列为「已核对」的失败码，但插件源码里从来没有它。

**没有动它**，因为这是行为变更（会让上面两种失败从此触发切换），不属于「升级跟进」的范围。要修的话单独起一版。

## 2.2.4 (2026-11-13)

### Changed

**上下文注入改成真正的「宿主看得见」的注入行；主代理也开始收到一条。**

用户指出的问题很具体：注入行此前只是本插件**自绘的修饰**，宿主并不知道它的存在。

- **`form` 从 `"route-context"` 改为 `"notice"`。** 这是根因。宿主 `dsh-client-ui-chat` 只认识
  `instructions / catalog / snapshot / notice / relay / recall` 六个 form
  （`KNOWN_FORMS`），别的值一律 `contextForm() === null` 并被丢给 `OpaqueBody`
  ——于是那一行既没有摘要、展开也只有一坨原始 JSON。改用它认识的 `notice`
  并补上 `source.summary`（`provider/model`），宿主自己的
  `ContextInjectionRow` 才会画出「上下文注入 · dsh-subagent-default-model · minmax/MiniMax-M3.1-Flash」。
- **删掉自绘的对话行。** `chat-subagent-model-notice` 节点 kind、`SubagentModelNoticeRow`
  渲染器、`conversation.chat.node` 注册与整套样式全部移除。它存在的理由是
  DSH 0.1.7 的 `isVisibleChatNode()` 会硬排除 `node.kind === "context"`；当前宿主
  （0.2.2）只排除 `system-prompt`。而只要注入是真注入（落进 session 的
  `user/message`），宿主**必然**自己画一行——再自绘一条就是两行「上下文注入」。
- **主代理现在也收到一行。** 内容是设置里的默认派发模型（多模型时带策略），
  因为这份设置在主代理的上下文里读不到，「你的子代理跑在哪个模型上」原本无从回答。
  它报的是**派发目标**，不是主代理自己的 provider/model。这一行不推进轮换游标：
  它只是报告，看一眼不该改变下一次派发拿到哪条路由。

- **跨重启去重。** 内存里的「本行已注入」记录随进程消失，而主对话能活过很多次重启，
  每次重启追加一行就会像 `dsh-ldvh` 那样在一个会话里堆出三四条相同通知
  （实测该插件会话中 `ldvh=3` / `ldvh=4`）。现在除内存记录外，还会读
  `session.deriveMessages()`——会话自己的派生历史折叠（即发给模型的那份）——判断同一行
  是否已存在。读取器不存在时（旧宿主 / 精简 fixture）退回内存记录，不会让瀑布报错。

### Removed

- `chat-subagent-model` 会话视图定义、`SubagentModelNoticeRow` 渲染器、
  `CHAT_MODEL_NODE_KIND` 常量、`row.chatModelInitial` / `row.chatModelChange` /
  `row.chatModelResume` / `row.noticeLabel` 四条 locale 词条与 `.dsm-notice-*` 样式。
  轨迹视图（`trajectory-subagent-model`）保留：它渲染的是 `request/context` 帧，
  宿主不会自己呈现。

## 2.2.3 (2026-11-13)

### Added

**切换后自动续跑：故障转移选中的健康路由，现在真的会被用上。**

2.2.2 修好了「在 0.2.2 上不再抛错」，但只做到一半。`agent.model.select()` 的结果要到**下一步**的准备阶段才被读取，而一次性 `subagent` 没有下一步——于是选中的健康路由**从未被使用**，任务照样以 `error` 结束。

实机复现（池里 `minmax` 已耗尽额度、`dsh-opencode-go` 健康）：子代理被派到 `minmax`，返回
`429 … 已达到 Token Plan 用量上限`，失败转移把下一条路由选好了，会话却只有 **1 个 turn** 就结束；再手动发一条消息，同一个子代理立刻在 `dsh-opencode-go` 上跑完。**切换是自动的，续跑不是**——这就是缺口。

现在失败转移在 `select()` 真正落地之后，通过 `agent.followup()` 唤醒子代理一轮，让新路由被用到：

- **只在真的切换成功时唤醒**。唤醒由失败转移路径直接回调触发（不是在同一个瀑布上再加一个监听器），所以池耗尽、或宿主拒绝了 `select()` 时都不会唤醒——那种情况下下一轮只会撞同一个错误，白烧一次请求。`failoverView` 还会按 `provider+model+effort` 去重，因为重复路由会让 `model.select()` 静默变成空操作。
- **唤醒消息的 `source.kind` 是 `plugin:dsh-subagent-default-model`，不是 `user`**。否则转录会把它渲染成人自己敲的消息：用户没说过这句话，也无从分辨。
- **不唤醒 fork 子代理**。判据是 `header.isSeeded === true`——header 没有 `backend` 字段，这是「带 fork 继承前缀」唯一的持久证据。它那 14 万 token 的继承前缀换到新供应商要全额重算，正是本插件在 `applyToForkChildren` 上已经拒绝付的代价。
- **不唤醒主代理**，同所有其他功能的 `origin === "subagent"` 门禁。
- **排队时机是这套机制的关键**，同时受两条硬约束夹击：
  - **不能太早**：`failureAt`（由紧随其后的 `agent/error` 置位）会让宿主的收敛判断短路成 `"ready"`，排进去的消息连同收件箱一起被清掉。
  - **不能太晚**：宿主判定 `"ready"` 后立刻销毁 agent，任何定时器醒来时对象都已不在。
  - **不能在 `turn/end` 里排**：`session/event` 监听器是在 `Session.append()` **内部**同步调用的，此时存储仍标记该条目为「发布中」，任何嵌套 append 都会被拒——实测报错 `session append cannot reenter while another append is being published`，于是唤醒抛异常、被日志吞掉、续跑全部消失。（这一版曾用 `setImmediate` 侥幸绕开，那依赖持久化刷盘时的 I/O 让出，不是排序保证。）
  - **正确时机是 `agent/status` 变为 `idle`**：`setPhase()` 在 `kick()` 的 `finally` 里同步发出它，此时候选的 `turn/end` 已提交（`failureAt` 已清除）、且不在任何 append 期间、又早于管理器的收敛检查。在此时排入收件箱，既不会被清除，也不会被销毁。
- **不重复唤醒**：判据是**收件箱**（`inbox.nextTurn` 是否已有排队），而不是 `agent.status`——后者在失败瞬间恒为 `running`，用它把关会拦掉每一次唤醒。
- **有上限**：`maxAutoContinues`（默认 2，0 关闭）。真实边界仍是池子大小（N 条最多切 N-1 次）；这个上限只为「运行中改配置」这种极端情况兜底。

### Configuration

两个新键：

| 键 | 默认 | 含义 |
| --- | --- | --- |
| `continueAfterFailover` | `true` | 切换后是否唤醒子代理再跑一轮。设 `false` 恢复 2.2.2 的行为（只切不续） |
| `maxAutoContinues` | `2` | 单个子代理运行最多连续自动续跑几次；`0` 等于关闭 |

### Fixed

**`strategy: "random"` 会把刚失败的那条路由再抽一次，导致整条切换链静默失效。**

随机分支原来是一句朴素的

```js
return Math.floor(Math.random() * entries.length);
```

它既不查 `tried`，也不排除**刚刚失败的那条**。抽中死路由时，`model.select()` 把「新选择」与当前选择一比，相等，于是直接返回、**不写 `model/selection`**——切换等于没发生：续跑的那一轮仍请求同一条死路由，子代理再次失败。

实机诊断把两种结果并排拍了下来：

```
selecting minmax/MiniMax-M3.1-Flash        (before=minmax/MiniMax-M3.1-Flash)
after select, current() 未变, seq 未变      ← 判等跳过，切换白做

selecting dsh-opencode-go/deepseek-v4.1-flash  (before=minmax/MiniMax-M3.1-Flash)
after select, current() 已变, seq 33→34        ← 真正写入，切换生效
```

修法：随机也只在**真正可用**的候选里抽——先剔除本次运行已试过的，再剔除当前正在服务（即刚失败）的那条；都剔完了才退回朴素随机，让调用方自己的池耗尽判断如实报错。

同时补了 3 项回归测试：两条路线的池重复 200 次不得抽回死路由、三条路线的池重复 100 次同理，并把原有的随机用例从「不查重」改成「不得重选」。

### Fixed（代码审查发现，均已补回归测试）

1. **`random` 仍会抽回已经失败过的路由。** `tried` 只记录「切换到的」索引，最初失败的那条从未进入。于是从第二次切换起，它既不是 `served`、也不在 `tried`，又能被抽中——实测三条路线的池：**300 次第二次切换里有 136 次回到最初那条死路由**，而 `entries.length - 1` 的上限使第三条路线**从未被尝试**。修法：切换前把「刚失败的那条」也记入 `tried`（新旧宿主两条路径都修）。
2. **`installAutoContinue` 被安装两次。** 重构（定时器改为回调）留下的旧调用还在 `installFailover` 末尾，导致两套引擎、两套监听器，且第一个引擎的返回值被丢弃。已删除。
3. **唤醒时机改为订阅 `agent/status` 的 `idle` 转换。** 原先的 `setImmediate` 能成功，靠的是「管理器在 `flushFinalState()` 里 await 持久化刷盘、因此让出一次 I/O」——这是持久化层的副作用，不是排序保证。中途曾改成订阅 `turn/end`，但那**更糟**：`session/event` 监听器运行在 `Session.append()` 内部，`agent.followup()` 的嵌套 append 被存储的重入守卫直接拒绝（实测 `session append cannot reenter while another append is being published`），唤醒抛异常后被日志吞掉，续跑全部消失——而在测试夹具里这个错误完全看不见。`agent/status` 是唯一同时满足「`turn/end` 已提交」「不在 append 期间」「早于收敛检查」的时机。
4. **`maxAutoContinues` 实际是每 turn 而非每 run。** 引擎原本在每个 `agent/pre-step` 删除计数器，而续跑的一轮必然从这个钩子开始，等于每轮重置预算：`maxAutoContinues: 1` 仍会排第二次续跑。已改为只在 `agent/disposed` 释放。
5. **重复路由的池会让 `select()` 静默失效。** 池里两条解析出同一个 provider/model 时（如 `["a","a"]`），宿主比较相等后不写 `model/selection`，插件却仍记一次切换并唤醒。已在 `failoverView` 按 provider+model+effort 去重。
10. **续跑轮无法再次切换（本轮引入又修复）。** 失败转移的分步守卫只比较 `step`、不比较 `turn`，而续跑的一轮从 `step 1` 重新开始——于是新一轮的首个失败被当成「这一 step 已经切过」而被拒，**一次性子代理因此最多只能切一次**，池里第三条路线永远用不到。实测三条路线只切到第二条；守卫改为同时比较 `turn` 与 `step` 后恢复正常（四条池可依次切到第三、第四条）。
9. **仅 effort 不同的池会选中它当前所在的那一条。** `session.requestContext()` 不带 `reasoningEffort`，只按 provider+model 定位服务路由会指到错误的条目，于是选回子代理已经在用的 effort——宿主比较 effort，判等后静默跳过。改为用 `agent.model.current()`（含 effort）定位。
6. **唤醒消息曾断言「你现在跑在不同且健康的供应商上」**——当选择是空操作、或目标立刻也失败时，这句话是假的。已改为不声称健康状况。
7. **英文 README 未同步**：`continueAfterFailover` / `maxAutoContinues` 与续跑说明只写进了中文版。已补齐。
8. **测试大面积空转**：多个「不会唤醒」的用例在延迟回调执行前就断言，把守卫删掉仍然全绿；池耗尽用例三次派发都在同一步，根本没走到耗尽分支。已全部修正，并对每个守卫做了变异验证（删掉即红）。

### End-to-end verification (live, 2026-11-13)

池中 `minmax/MiniMax-M3.1-Flash` 已耗尽额度、`dsh-opencode-go/deepseek-v4.1-flash` 健康。一次派发三个子代理（`strategy: random`），三者呈现完全相同的预期轨迹：

```
turn 1 -> error        （命中 minmax，429 用量上限）
turn 2 -> completed    （自动切到 dsh-opencode-go 并跑完）
```

会话日志逐帧核对：

| 帧 | 路由 |
| --- | --- |
| `request/header` seq 13 | `minmax/MiniMax-M3.1-Flash` |
| `request/context` seq 14 | `minmax/MiniMax-M3.1-Flash` |
| `model/selection` seq 33 | `dsh-opencode-go/deepseek-v4.1-flash` |
| `request/header` seq 43 | `dsh-opencode-go/deepseek-v4.1-flash` |
| `request/context` seq 44 | `dsh-opencode-go/deepseek-v4.1-flash` |
| `assistant/message` seq 45 | 由 `dsh-opencode-go/deepseek-v4.1-flash` 生成 |

**全程没有任何人工干预**：第 2 轮由插件自己唤醒，切换由插件自己完成。这就是「一个代理不能用时切到另一个并继续工作」的完整闭环。

### Verified

206 项测试全绿，其中约 15 项覆盖续跑：正常唤醒、池耗尽不唤醒、主代理不唤醒、fork 不唤醒、开关关闭、失败码不合格、已在排队的收件箱不重复排队、上限为 0。

## 2.2.2 (2026-11-13)

### Fixed

**宿主 0.2.2-rc.2 把 `startActivation(spec)` 的 spec 扁平化了，默认模型注入因此静默失效。**

rc.2 起 `SubagentActivationSpec` 不再嵌套 `request`，而是直接继承 `SubagentStartRequest`：

```ts
// <= 0.2.2-rc.1
{ provider, label, signal, delivery, request: { prompt, parent, agentOptions, … } }
// >= 0.2.2-rc.2
{ provider, label, signal, delivery, prompt, parent, agentOptions, … }
```

插件包装的正是这个方法，而它只读 `spec.request`。在 rc.2 上拿到 `undefined` 后，`applyDefaultModelFor` 首行原样返回，**spec 原封不动透传给宿主**——子代理退回继承父路由，两处池配置一条都没生效。

**为什么没被测试拦住**：夹具只造嵌套形状，`183/183` 全绿；这个缺陷也没有升级指南（`docs/upgrade-guide/` 里没有 `v0.2.2-rc.2` 目录），只能靠逐包 `npm pack` + `diff` 发布物发现。

**为什么在界面上看不出来**：`injectRouteContext` 仍然工作，它读的是会话自己的 `request/context`，所以「当前供应商/模型」照常渲染——只是显示的永远是父路由。两个功能一个坏一个正常，反而更像「配置没写对」。

实机证据（升级后立即复现）：子代理会话的派发描述符为
`{"provider":"spawn","agentProvider":"workbuddy","agentModel":"deepseek-v4.1-flash"}`，
而 `workbuddy` 是父会话路由，配置池里只有 `minmax/MiniMax-M3.1-Flash` 与 `dsh-opencode-go/deepseek-v4.1-flash`。升级前的同类描述符是正确的 `minmax/MiniMax-M3.1-Flash`。

### Changed

注入改为**形状自适应**，一个构建同时服务新旧宿主：

- 读：`activationRequestOf(spec)` 探测键用 `prompt`（`SubagentStartRequest` 里的必填字段），顶层有它就是扁平；有嵌套 `request` 则优先用它。
- 写：`withActivationRequest()` 按原形状还原——扁平宿主拿到的是注入后的对象本身，嵌套宿主拿到 `{ ...spec, request }`。
- 不注入时仍返回**原 spec 引用**：宿主会比较 spec/request 的身份，无谓的拷贝是静默的行为变更。

### Tests

`188/188`（183 → 188），`skip 0`。新增 5 条扁平 spec 用例：注入 / 显式路由优先 / 空配置继承 / fork 默认不注入 / fork 打开 `applyToForkChildren` 后跟随池。

变异验证 2/2 命中：把读法改回 `spec.request`、或回写时不还原扁平形状，都会让其中 2 条失败。

`ADMITTED_HOST_VERSIONS` 补入 `0.2.2-rc.2`，并**删除从未存在过的 `0.2.5-rc.1`**（npm 上没有任何 `@deepseek-ai/dsh*` 发布过该版本；它一直匹配 peer 区间，所以从未报错，只是虚增了「已评审版本」集合）。

`peer-range` 的「running host must be admitted」用例在修复前按预期失败：`the running host 0.2.2-rc.2 must be listed in ADMITTED_HOST_VERSIONS`——这条护栏第五次发挥作用的记录在 `DEVELOPMENT.md`。

## 2.2.1 (2026-11-10)

### Fixed

**注入的路由行晚了一步，两步以内结束的子代理根本看不到。**

实机验证时，四个子代理里只有两个「更正」了自己的路由；其余在本应回答时答「未知」。查宿主源码后确认不是它们偷懒，而是投递时机错了：

```js
// dsh-agent-loop / preStep()
const claimed = this.inbox.claim(target, position.turn);   // ← 先把 next-step 抽干
const decision = await this.dispatch.waterfall("agent/pre-step", { messages: claimed, ... });
```

`claim()` 在 waterfall **之前**就把 `next-step` 清空了。旧实现是在 waterfall 里 `agent.inbox.prepend("next-step", …)`，所以那行只能被**下一次** `preStep()` 认领——它必然晚一步到达模型。一步结束的子代理永远看不到；两步的也是到最后才看到。

这直接违背了这一功能的原始承诺（「子代理因此能回答自己跑在哪个模型上」）。

### Changed

注入改为写进 `decision.messages`：

```js
return { ...decision, messages: [...decision.messages, message] };
```

这样一次投递同时得到两个效果：

1. **当前步就能看到**——`decision.messages` 正是 `step()` 要发送的消息列表；
2. **持久进历史**——`step()` 会把每一条 append 成 `user/message`，所以后续步骤无需重复注入也能看到。

因此 inbox 不再参与投递，去掉了「清理未认领副本」的逻辑，并删除随之成为孤儿的 `isRouteContextMessage`。

### 仍然存在、且无法通过实现消除的限制

路由要等**当前步的请求**发出后才知道（`request/context`），而 `preStep()` 在它之前运行。所以：

- 第 1 步没有可信的路由可报——用 `agent.options` 的派发时种子去猜，正是本项目早已修过的 bug（子代理实际跑在 `ds41`，却被标成 `glm`）；
- 因此这一行**从第 2 步起**才可见；**一步就结束的子代理仍然看不到**。这是时序决定的，不是遗漏。
- 附带代价：注入使该步消息非空，于是「本来要收尾的轮次」会多跑一步（循环只在 `turnEnds && messages.length === 0` 时结束）。去重保证每个路由最多一次，所以一定收敛——旧实现同样如此，只是它把行又推迟了一步。

README（中英）与设置页开关说明都已改成如实描述：「从第 2 步起」。

### Tests

`183/183`（180 → 183），`skip 0`。新增三条守卫：

- 路由一确定就在**同一步**投递（断言 inbox 里不留残余），这条正是旧实现的失败点；
- 投递一次即持久：后续两步不重复注入，历史里恰好一份；
- 路由中途变化时投递新值，同一路由永不重复投递。

夹具也做了对应改造：`dispatchPreStep` 现在模拟 `step()` 把 `decision.messages` 写入历史，并区分「正常步」与「收尾空步」——原来默认传空列表，在新语义下等于收尾步。

变异验证 4/4 命中：改回 inbox 投递、去掉去重、前置而非追加、丢弃循环自带消息。

## 2.2.0 (2026-11-06)

**次版本号升级**：这一版把插件的配置界面从「插件市场详情页的卡片」整体搬到**设置面板左侧导航的独立页面**，是一次用户可见的入口变更，因此走 `2.2.0` 而不是补丁号。同时撤销了 2.1.15 的详情页短简介机制。

> 2.1.16 – 2.1.21 的改动都包含在这一版里；它们只存在于 git 历史，没有单独发布到 npm。

### Changed

**配置入口迁移到「设置 → 子代理默认模型」。** 该页面注册在宿主的 `settings.section` LIST 槽位（0.2.1-rc.5 起提供），与「账号与余额 / 通用设置 / 模型」等内置页面并列。原 `plugins.bundle.config` / `plugins.row.config` 两处注册已移除——同一份配置不应有两个编辑入口。

页面结构（自上而下）：标题 → 一句话总述 → 三条核心用途 → 配置表单 → 诊断信息（折叠）。

三条核心用途各自成条，替代原先挤在一句里的概括：

1. **多模型分配** —— 按轮换或随机策略，为每次子代理指派池中的一条路由。
2. **跨供应商故障转移** —— 连接失败时自动切到另一家供应商的模型，耗尽才放行真实错误。
3. **路由可见可查** —— 当前供应商与模型显示在轨迹和对话里，并写进子代理自己的上下文。

导航图标使用插件自有的 LD 品牌标记（不是通用齿轮），与页面同一个 `inject` 回调注册，配对关系是结构性的。

### Fixed

**`settings.section` 的注册曾经完全失效。** 2.1.16/2.1.17 用一个 `typeof ctx.slots.specOf === "function"` 的能力探测来保护注册，但 `specOf` 只存在于渲染器的内部 hostFace，不在 `ctx.slots` 这个公共服务上——探测恒为 false，整段注册被跳过，界面上看不到任何痕迹也不报错。

现在无条件调用 `slots.inject()`：它本身就是探测（等待 slot 声明，未声明时什么都不做、不抛错）。教训是**探测失败必须往「能用」的方向失败**，而不是「探测不到就关闭功能」。

### Reverted

**撤销 2.1.15 的 100 字详情文档。** `docs/DETAIL.zh.md`、`docs/DETAIL.md`、`locale/*.json` 及其守卫测试全部移除，`package.json#files` 回到 7 项。插件详情页恢复渲染完整 README。

理由：`meta.detail` 依赖「路径正确 + 语言链命中」这类隐式约定，失败时静默回落到 README、界面看不出问题；而它唯一的作用只是缩短显示文本。README 的内容本身是有用的，只是长。

### Changed（承接 2.1.21）

**诊断信息移到页面最后一行（保存按钮下方）。**

2.1.20 把它折叠了，但位置仍在顶部——紧挨着简介，读起来像「关于本插件的一条警告」，而且把用户真正来配置的表单往下推。现在它是表单的最后一个块，位于保存/放弃按钮之后。

页面的阅读顺序因此是：标题 → 一句话总述 → 三条核心用途 → 配置表单 → 诊断信息（折叠）。越往下越是元信息。

### Tests

`180/180`（179 → 180），`skip 0`。新增位置守卫：诊断块必须在保存页脚**之后**，且是表单的最后一个块。变异验证 1/1 命中（把诊断块移回顶部，用例即失败）。

## 2.1.20 (2026-11-06)

### Changed

**设置页顶部改为三条核心用途，诊断信息默认折叠。**

原文案是一句概括（「指定子代理默认使用的模型，配置连接失败时的故障转移，以及路由在轨迹与对话中的可见性」），把三件事压在一行里，读者很难对上下面那些开关各自买到什么。现在拆成三条，每个核心价值一句：

1. **多模型分配** —— 按轮换或随机策略，为每次子代理指派池中的一条路由。
2. **跨供应商故障转移** —— 连接失败时自动切到另一家供应商的模型，耗尽才放行真实错误。
3. **路由可见可查** —— 当前供应商与模型显示在轨迹和对话里，并写进子代理自己的上下文。

同时把 `[diag 2026-11-06.1] mirror=ready · view.ns=32 · …` 那一行收进折叠区（默认收起，点「诊断信息」展开）。它是排查保存问题用的，常驻在界面上会让正常用户以为出了错——尤其这页的职责正是让人放心地改配置。信息一点即达，不再占版面。

### Tests

`179/179`（177 → 179），`skip 0`。新增两条守卫：

- 三条价值各自渲染，且确实是三个独立条目（不是一段连排文字）；
- 诊断信息**首次渲染必须折叠**（`aria-expanded="false"` 且 `[data-bindings-diag]` 不在树里）。

变异验证 2/2 命中：把诊断默认展开、删掉第三条价值，各自触发对应用例失败。

## 2.1.19 (2026-11-06)

### Reverted

**撤销 2.1.15 的「100 字详情文档」，插件详情页恢复渲染完整 README。**

2.1.15 曾给插件页加了一套短简介机制（`docs/DETAIL.zh.md` / `docs/DETAIL.md` + `locale/*.json` 的 `meta.detail`），目的是避免宿主把整篇 README 塞进详情区块。现在这些全部移除：

- 删除 `docs/DETAIL.zh.md`、`docs/DETAIL.md`；
- 删除 `locale/zh.json`、`locale/en.json`；
- `package.json#files` 去掉 `locale` 与两条 `docs/` 路径，回到 7 项；
- 删除 `test/detail-docs.test.mjs`（5 条守卫随之失效，测试 182 → 177）。

宿主的行为随之回到默认：`meta.detail` 一个都找不到 → 回落包根 README → 详情页显示完整说明。

**为什么会想做这件事、又为什么撤掉**：`meta.detail` 的取值要求「id 必须与 section 匹配」这类隐式约定，与新版宿主叠加后容易失效且失败无声（找不到就静默回落，界面上看不出问题）。与其维护一套只为缩短显示文本的机制，不如让 README 直接可见——它的内容是有用的，只是很长。

## 2.1.18 (2026-11-06)

### Fixed

**设置页在 2.1.16 / 2.1.17 里根本没有注册上。**

我把「能力探测」写成了 `typeof ctx.slots.specOf === "function"`，而 `specOf` 只存在于渲染器的**内部 hostFace**（`dsh-client-ui-renderer` 的 `hostFace()`），并不在 `ctx.slots` 这个公共服务上。探测因此恒为 `false`，注册被整段跳过——页面和图标都没进 ledger，界面上看不到任何痕迹，也没有报错。

三条教训：

1. **`slots.inject()` 本身就是探测。** 它等待 slot 声明，未声明时什么都不做、也不抛错。在它外面再套一层探测不仅多余，而且引入了新的失败点：探测错 = 功能永不生效，且悄无声息。
2. **探测失败必须往「能用」的方向失败。** 我写成「探测不到就不注册」，于是任何探测缺陷都会静默关闭功能。正确方向是「拿不准就注册，让宿主决定」。
3. **我上一轮的错误推断**：2.1.16 界面里出现过那一项，我据此认为探测可用。但那一项来自**当时的旧 bundle**（重启前加载的 2.1.15 之前版本），不是新代码。我把「界面有东西」当成了「新代码生效」，这个证据链是断的。

现在的实现：无条件 `slots.inject("settings.section", …)`，页面与图标在同一个回调里注册、disposer 成对返回。宿主没有这个槽位时，回调永不执行，插件其余功能完全不受影响。

### Tests

`182/182`，`skip 0`。三档宿主情形逐一验证（用真实 `slots.inject` 语义模拟）：

| 宿主 | 行为 |
| --- | --- |
| 声明 section + icon | 页面与图标都注册 |
| 只声明 section | 只注册页面 |
| 两样都不声明（0.1.7） | 什么都不注册，`apply()` 不抛错 |

> 夹具这次也修了：它原先**立刻调用** `inject` 回调返回的 disposer，等于注册完马上释放——宿主绝不会这样做（disposer 交给 fiber 在卸载时调用）。同时 `inject` 现在只对本宿主**声明过**的 slot 执行回调，忠实模拟「未声明则等待」。

## 2.1.17 (2026-11-06)

### Fixed

**设置侧边栏的导航图标没有出现，仍显示通用齿轮。**

2.1.16 把配置页搬到 `settings.section` 后，同一次提交也注册了 `settings.section.icon`，但页面上只见到默认齿轮。原因是两处注册用了**两个独立的 `slots.inject()`**：

- 每个 `inject()` 各自等待自己的 slot 声明；
- 渲染器对 `.icon` 的取值是 `renderSlot("settings.section.icon", …, { only: row.id })`，**id 必须与 section 完全一致**才会有 occupant，否则静默回落到 `navIcon()` 的通用齿轮，页面上看不出任何错误。

现在两处注册合并进**同一个 `inject` 回调**，disposer 成对返回、随 fiber 一起释放。配对关系因此是结构性的，而不是靠两处代码碰巧都写对。

同时加固了图标本身：

- 按 owner 传入的 `size` 渲染（此前硬编码 16），`active` 为假时降到 75% 不透明度；
- `inline: true` 的槽位把 cell 包在 `<span>` 里，所以用 `<img>` + `display:block` 精确占位，不会破坏导航行的基线；
- `.icon` 也有自己的声明探测：宿主没有这个槽位时只打 warn，页照常渲染。

### Tests

`182/182`（181 → 182），`skip 0`。新增「导航图标必须与页面同 id」与「按 size 渲染品牌图标」两条守卫；变异验证 2/2 命中（去掉图标注册、把尺寸硬编码回 16）。

> 夹具又一次挡在前面：`settings.section` 与 `settings.section.icon` 现在从**同一个** `inject` 出来，原先按「哪次 inject」区分注册的桩全部失效，必须改成按 `options.name` 选取。这类改动不改就只会测试变红、看不出真实原因。

## 2.1.16 (2026-11-06)

### Changed

**插件设置从「插件页卡片」移动到「设置 → 侧边栏」独立页面。**

原来配置只在插件市场的 `plugins.bundle.config` / `plugins.row.config` 两个 keyed 槽位里，用户要点开插件详情页才能找到。现在改为宿主的 `settings.section` LIST 槽位——就是设置面板左侧导航里「账号与余额 / 通用设置 / 模型 / 内置插件 / OpenCode Go …」那一列，一个注册对应一个页面。

- 新增 `settings.section` 页面（`id: dsh-subagent-default-model`，`order: 30`，排在内置 section 之后）；
- 新增 `settings.section.icon` 导航图标（复用插件自有品牌图标，而不是又一个通用齿轮）；
- **删除了**原 `plugins.bundle.config` / `plugins.row.config` 两处注册。同一个文档不应有两个编辑入口，这也是「移动」而非「新增」的含义；
- 页面直接渲染表单（`SubagentModelRow`），**不套**可折叠卡片外壳：设置页本身就是独立界面，它收到的是 `{ t, close }` 而没有 `view`，套卡片会因 `props.view === "page"` 为假而默认折叠，把所有控件藏到二次展开之后。

### Compatibility

`settings.section` 是 **0.2.1-rc.5** 引入的，而本插件的 peer 下限是 `0.1.7`。因此注册前先做**声明探测**（`ctx.slots.specOf("settings.section")`，即渲染器自己的 `specDynamic`）；未声明时**不注册**并打一条 warn 说明原因。

> 为什么不直接 `slots.inject`：读 `dsh-client-ui-renderer` 的 `inject()` 实现可知，slot 未声明时它只是等待声明出现（`spec === undefined` 时直接 return），注册永不发生、也不报错——在旧宿主上这会表现为「配置入口凭空消失且无人知其所以然」。

### Tests

`181/181`（178 → 181），`skip 0`。新增/改写：

- 页面注册到 `settings.section`，`id`/`order`/`locale` 正确，label 经本地化字典解析；
- **旧宿主（未声明该 slot）上不注册任何东西，并打出说明性 warn**；
- 页面渲染真实表单，且**不含**可折叠卡片的头部按钮；
- 导航图标与页面 **id 必须一致**（不一致会静默回落到通用齿轮）。

变异验证 4/4 命中：①去掉声明探测（无条件注册）→ 旧宿主用例失败；②用折叠卡片替代表单 → 渲染用例失败；③恢复旧的两处插件页注册 → 「no Plugins-page card」用例失败；④图标 id 与页面 id 不一致 → 图标用例失败。

> 夹具也被修了：测试桩原本没有 `specOf`，新探测在测试里恒为假、永远走不到注册分支——测试会全绿但功能从不生效。现在夹具显式声明 `settings.section`（并可通过删除它来模拟旧宿主）。

## 2.1.15 (2026-11-06)

### Changed

**插件详情页改为一段短简介，不再整篇渲染 README。**

DSH 0.2.2 起，插件页在名称、简介、开关下方新增「详细介绍文档」区块。宿主的解析顺序是（`dsh-plugin-detail` 的 `readPackageDocument` / `localeDetail`）：

1. 按界面语言走语言链（`zh-CN` → `zh` → `en`），依次读 `locale/<language>.json`；
2. 取**第一个声明了** `meta.detail` 的值（某个 locale 文件存在但没写 `detail` 不算命中，继续往下走）；
3. 渲染该路径指向的 Markdown；
4. **一个都没找到，就回落到包根目录的 README**。

本项目的 README 有数百行，于是整篇被塞进一个 560px 高的滚动框。现在补上三处：

- 新增 `docs/DETAIL.zh.md`（82 字符）与 `docs/DETAIL.md`（95 字符）；
- 新增 `locale/zh.json`、`locale/en.json`，`meta` 里各有 `title` / `description` / `detail`；
- `package.json` 的 `files` 补入 `locale` 与两条 `docs/` 明确路径。

**`en.json` 必须写**：它是语言链的最终兜底，只写 `zh.json` 的话英文界面（以及所有未单独提供的语言）照样回落 README 全文。

### Tests

`178/178`（173 → 178），`skip 0`。新增 5 条守卫（`test/detail-docs.test.mjs`），分别钉住：

- 每个 `locale/*.json` 都声明了 `meta.detail`，且 `en.json` 存在；
- `meta.detail` 指向的文件**真实存在**且非空（指向不存在的文件不会安静回落，而是显示错误信息加「重试」按钮，比长文更糟）；
- 每份文档 ≤ 100 字符（按字符总数，非字数），且不低于 40 字符；
- 这些文件都在 `package.json#files` 白名单内（漏了只在发布包里缺，恰好是没人跑测试的地方）；
- 路径为包根相对、已规范化、以 `.md` 结尾。

变异验证 4/4 命中：删掉 `en.json` 的 `detail`、把 `detail` 指向不存在的文件、把文案改超长、从 `files` 移除 `locale`，各自触发对应用例失败。

**用宿主自己的代码验证**：把 asar 里 `dsh-plugin-detail` 的 `document.js` / `files.js` 取出来，直接调用 `localFiles` + `readPackageDocument` + `languageChain` 解析本包：

| 界面语言 | 结果 |
| --- | --- |
| `zh-CN` / `zh` | `docs/DETAIL.zh.md`，82 字符 |
| `en-US` | `docs/DETAIL.md`，95 字符 |
| `ja-JP` | 按语言链回落英文，95 字符 |

四种语言都没有 `invalid` 错误。

## 2.1.14 (2026-11-05)

### Fixed

**`agent.model.select()` 被拒时仍记账**（自查发现，2.1.13 的 npm 构建早于该修复）。

原实现先 `pending.set(...)` 再调 `agent.model.select()`。一旦 `select()` 抛出，会记录一次**并未发生**的切换：`count` 被计满、该 step 被标记为「已处理」，于是那个池内候选被白白消耗，同一步也不再尝试它。

改为 `select()` 成功后才记账，并补回归用例（`select` 先拒后成功，断言同一步仍能选到该候选）。

> **2.1.13 与 2.1.14 的关系**：2.1.13 的 npm 包在等待 2FA 授权**之前**就已打包，本修复是在那段等待期间提交的，因此没有进入 2.1.13。npm 上的 2.1.13 内容等于提交 `57891f0`，而修复在 `63956a1`。npm 版本不可覆盖，故发 2.1.14 承载修复。**请使用 2.1.14。** 该缺陷只在宿主拒绝 `select()` 的罕见路径下触发，其余 0.2.2 适配 2.1.13 已具备。

### Docs

`RELEASING.md` 新增两条纪律：按下 `npm publish` 后不再改动任何要发布的文件；发布后必须下载真实 tarball 与 git tag 逐字节比对（「版本号对」不等于「内容对」）。

## 2.1.13 (2026-11-05)

适配宿主 **0.2.2-rc.1**。这次不是行号位移，而是**一条契约收紧了语义**。

### Fixed

**故障转移在 0.2.2 上会抛宿主内部错误。**

0.2.2 把模型路由从「每次请求由 `agent/request` 瀑布决定」改成「**每个 step 在准备阶段固定**」：

- `preStep()` 里 `const selection = this.model.current()` 先捕获，随后一路传递，**重试复用同一份**（类型文档：*captured step selection, retained across retries*）；
- `prepareRequest()` 用它拼出 `seedConfig`，并对瀑布返回的配置新增硬校验——改 provider/model 直接抛 `agent "X": agent/request proposed … after step preparation fixed …`；
- 该瀑布本身被标 **`@deprecated`**：*a replacement may adjust controls but must keep the provider, model, and reasoning effort selection*，并指明唯一替代是 `agent.model.select()`。

本插件的故障转移恰好就是「在 `agent/request` 里把 seed 换成池中下一个模型」，因此在 0.2.2 上**必然抛错**——一次额度耗尽会变成一句难懂的宿主内部错误，比不修更糟。

### Changed

**双路径故障转移，按能力探测自动选择**（`typeof agent.model?.select === "function"`；`agent.model` 在 0.2.2 之前不存在，无需版本比较）：

- **旧宿主（≤0.2.1）**：行为完全不变，失败的那次请求当场换模型重试。
- **新宿主（≥0.2.2）**：
  1. 先 `await next()` 让下游处理。`dsh-llm-retry` 已在 `dsh-base` 组合里默认启用并负责退避；**瞬时失败不该换路**——`select()` 会持久化到下一步，重试成功后仍会留下一次无辜的切换。
  2. 下游不重试才说明这条路真的死了：用 `agent.model.select()` 为**下一个 step / turn** 预选池中下一条健康路由，然后**放行原始错误**（它才说明真实原因：配额、密钥）。
  3. 每个 step 最多选一次；`agent/request` 在新宿主上直接 `return next()`，绝不改写路由。
  4. `select()` 被宿主拒绝时打 warn 并照常放行原始错误，绝不吞掉真实原因。

**必须承认的代价**：0.2.2 上「同一次请求内透明续跑」无法实现——失败的那一步路由已锁定，`select()` 只影响下一步。因此永久性失败（配额耗尽、密钥失效）会结束当前 turn，而不再换供应商续跑；可续跑的 subagent 下次被唤醒时已在健康路由上。这是宿主收回的能力，不是实现取舍，README 中英文两版都已如实写明。

### Compatibility

`ADMITTED_HOST_VERSIONS` 补入 `0.2.2-rc.1`（自检用例先失败后通过，符合预期）。

本轮逐包比对 rc.5 → 0.2.2-rc.1：`desktop-runtime.json` 的共享包从 305 增至 329，几乎所有包都有改动，但**只有 `dsh-agent-loop` 这一处契约收紧**。其余依赖面实测完好：

| 依赖面 | 结论 |
| --- | --- |
| `agent/pre-step` 瀑布 | 完好（payload 新增 `modelSelection`，增量） |
| `agent/request-error` 瀑布 | 完好（payload 新增 `provider` / `retryPolicy`） |
| `agent.inbox.prepend/claim` | 完好（内部重构 `projections` → `readState`，API 未变） |
| `subagents.getProvider` / `startActivation` | 完好 |
| provider 的 `inheritsParentContext` | 完好（fork provider 仍为 `true`，`applyToForkChildren` 门禁依据不变） |
| `session.requestContext()` | 完好（`:1627` → `:1636`） |
| 客户端槽位 / locale / `settings.mutate` | 完好（`chat-subagent-model-notice` 实测 active） |
| `request/header` 的 `reason` 取值 | 完好（`initial` / `resume` / `change` / `series` 未变，对话行仍正常） |

实测（宿主机 0.2.2-rc.1）：`subagent` 子代理拿到池中 `minmax/MiniMax-M3.1-Flash`；`subagent_fork` 子代理按门禁继承父路由 `dsh-opencode-go`，未注入。

### Tests

`173/173`（164 → 173），`skip 0`。`integration.mjs` 16/16、`prove.mjs` 1/1。新增 9 个用例覆盖新宿主路径：

- 下游重试成功时**不得**换路（否则重试成功后仍会留下一次无辜切换）
- 无人重试时选中下一条池内路由，并**放行原始错误**（而非宿主 guard 错误）
- `agent/request` 必须**原样返回**该 step 的路由（这条正是回归本体）
- 同一 step 最多选一次；下一个 step 可再选
- 池耗尽不再选新候选、不再伪造 retry
- `select()` 被拒时打 warn 且不吞原始错误
- `select()` 被拒时**不得**记账：候选不能被白白消耗，同一步仍须能再选它
- AUTH 仍切换，且仍打「密钥可能无效」告警
- 主代理循环仍不受影响

变异验证 5/5 命中：①新宿主仍走旧的 `agent/request` 覆盖路径 → 5 个用例失败；②`agent/request` 不提前 return → 原样返回用例失败；③忽略下游 retry → 不换路用例失败；④去掉「每 step 一次」限制 → 该用例失败；⑤把记账移回 `select()` 之前 → 候选被消耗用例失败。

> 夹具也被修了：原来它只驱动 `agent/request` 并断言返回值变了，模拟的是**旧宿主契约**，所以在会抛错的新宿主上依然全绿。当宿主给契约加硬校验时，夹具必须把校验也加进去，否则它只是在自证清白。

## 2.1.12 (2026-10-30)

### Fixed

**issue #2：「保存」按钮永久灰着**。三条独立缺陷互相叠加，任一条都能单独锁死保存。

1. **保存门禁包含非单调谓词**。`saveDisabled = busy || !dirty || hasIncompleteRoute`：点「添加模型」会在同一次点击里既让 `dirty=true`（启用保存）又让 `hasIncompleteRoute=true`（禁用保存），两个条件互相抵消，按钮永远不亮。并且这个谓词**无法通过 UI 满足**——模型目录为空时新行的 provider 只能是 `""`，Model 下拉又 `disabled: !route.provider`，于是 `!route.provider` 永远成立。

   改为 `busy || !(dirty || draftDiffers)`，与同作者三个插件（`trae` / `workbuddy` / `qoder`）的既有范式一致：**先把校验放在点击之后**，失败时用 `saveErrorState` 说清哪里不对。一个点不动的按钮无法告诉用户哪里错了，这正是缺陷本身。

2. **空行被持久化成裸空串，死锁会跨重启存活**。`serializeDefaultModels` 对「provider 与首行相同且无 effort」的行只写 `route.model`，空行于是落盘为 `""`；`normalizeDefaultModels` 再把 `""` 还原成 `{ provider: <section provider>, model: "" }` —— 一个看上去可填、实际填不完的行。**只要带着空行保存过一次，下次启动就永久灰着**，用户完全不知道是自己那次保存写进去的。

   三处同时修：`save()` 丢弃全空行；`serializeDefaultModels` 自身兜底过滤；裸串优化加 `route.model` 前置条件（`{provider, model:""}` 这种「刚选好 provider 还没选模型」的行保持显式对象，不再退化成空串）；`normalizeDefaultModels` 丢弃空条目，使旧版本写坏的历史文档也不会复活死锁。

3. **空模型目录下 `addRoute()` 造出无法填完的行**。`groupsState` 为空时它写 `provider: ""`，而该值在 UI 上无法改变（provider 列表只有 `""`，model 下拉恒禁用）。改为**拒绝新增**并复用已有的 `row.catalogEmpty` 文案；目录可用时直接选中该 provider 的首个模型，让新行一出现就是合法的。

4. **`dirty` 是纯组件内 state，卡片重挂载即丢**。卡片在离开 Plugins 页时卸载，重挂载时草稿从 scope 重新 seed，于是表单显示着用户刚才的值、`dirty` 却回到 false，保存按钮灰着且无任何解释。改为**派生**：比较草稿与已保存值（路由列表 + 三个开关），让「有没有改动」成为关于数据的事实，而不是一次被记住的交互。

### Tests

164/164（159 → 164），`skip 0`。新增 5 个回归用例，每条缺陷一个方向：

- 目录可用时点「添加模型」→ Save **变为可点**（旧门禁下恒为 disabled）
- 目录为空时点「添加模型」→ **不产生**路由行，并给出目录为空提示
- 全空行经保存链路 → **永不落盘为裸 `""`**
- **半填行**（选了 provider 未选 model）存在时 Save **仍可点** —— 缺陷核心的最小子集
- 未改动的重挂载 **不得**误报为有未保存改动

变异验证（每条都确认相关用例失败后恢复）：①门禁加回 `hasIncompleteRoute` → 半填用例失败；②`serializeDefaultModels` 裸串优化去掉 `route.model` 判空 → 空行落盘用例失败；③`addRoute` 恢复写 `provider: ""` → 目录为空用例失败。

## 2.1.11 (2026-10-30)

> **发布说明**：本节的改动与下一节 2.1.10 的宿主兼容性核查**同批发布**，npm 上直接从 2.1.9 升到 2.1.11，2.1.10 没有单独发布过。保留两个条目是因为「换了宿主版本」和「改了行为」是两件独立的事，事后查证时分开更好读；`npm install` 请直接用 `2.1.11`。

### Added

- **`applyToForkChildren` 开关（默认 `false`）**：控制 `subagent_fork` 子代理是否也使用本插件设定的模型。设置卡片里有对应复选框，双语文案说明代价。

  **为什么默认关闭**：`fork` 通道（`inheritsParentContext === true`）是**用父会话日志的前缀播种**出来的，宿主的 `dsh-base` 刻意不给它模型选择权：

  > Fork omits model selection so provider/model stay equal to the parent and the inherited history remains eligible for KV Cache reuse.

  插件此前对**所有**缺 `agentOptions` 的派发注入路由，包括 fork，于是这段刻意保留的前缀缓存直接失效。实测一个真实 fork 子代理的首个请求：`inputTokens: 144185` / `cacheReadTokens: 186` —— 14.4 万 token 的继承前缀在另一个供应商上被**全量重算**，命中率 0.13%。后续步骤会由新供应商自建缓存，所以损失是一次性的首请求惩罚，但金额很大。

  **判定方式**：注入前查 `ctx.subagents.getProvider(spec.provider)?.inheritsParentContext`。为 `true` 时跳过（当前只有 `fork` 通道这样声明），并在**每个 provider 每个 fiber 只记一次** info 日志 —— 「配置了却没生效」必须可见（2.1.7 的教训），但不能按每次派发刷屏。

  **显式传参优先**：fork 子代理若自带 `agentOptions`，照旧覆盖一切，开关不影响。

  **未知 provider 照旧注入**：`getProvider` 返回 `undefined` 时按「不继承上下文」处理。把「读不到能力」当成「继承」会让所有自定义 provider 静默失去注入，方向反了。

### Changed

- **破坏性变更（行为）**：`subagent_fork` 子代理默认**不再**使用配置的模型，改为继承父路由。这是 2.1.7 起一直存在的行为，本次修正。依赖旧行为的用户请显式设置 `applyToForkChildren: true`。
- 双语文档（`README.md` / `README.en.md` / `plugin/README.md` / `plugin/README.en.md`）中「覆盖 `subagent_fork`」的说法全部改为「覆盖，但默认让位」，并在配置表补 `applyToForkChildren` 一行。

### Tests

新增 6 个用例（153 → 159）：

- fork 子代理默认不注入、且**保持请求对象同一性**（宿主比较 identity，无谓克隆是隐式行为变化）
- 同一份配置下 spawn 仍然注入（证明门禁只针对 fork，没有误伤）
- `applyToForkChildren: true` 时 fork 跟随配置路由
- fork 上**显式** `agentOptions` 优先级不受开关影响
- 未知 provider 仍被注入（能力读取失败不得静默关闭功能）
- `applyToForkChildren` 默认值必须是 `false`（默认值是承重的，不是装饰）

配套修正两个**会误伤新增字段**的旧用例：`settings-install` 里「all seven fields」把断言写死成 7 个键，`settings-write-gate` 的原子保存字段表也没包含新键 —— 前者改成与 `Config` 自身声明键比对（守住「字段不被丢弃」的真实语义，不再钉住数量），后者补上新字段并用**真实宿主写入门**验证它能被接受。

变异验证：①去掉 fork 门禁 → 默认用例失败；②默认值改 `true` → 两个用例失败。恢复后 159/159。

真实 `apply()` 端到端复核（非夹具）：fork → `agentOptions = undefined`，spawn → `{provider:"pool",model:"M1"}`。

## 2.1.10 (2026-10-30)

### 兼容性核查：DSH Desktop 0.2.1-rc.5

当前宿主由 `0.2.1-rc.3` 升到 **`0.2.1-rc.5`**（nightly 渠道，2026-10-30 安装）。**插件运行逻辑零改动**（`plugin/lib/index.js` / `plugin/lib/client.js` 未动一行）——本版只做核查与清单维护。

这次核查比 2.1.8 更彻底：把宿主 `desktop-runtime.json` 列出的**全部 305 个随包**都按 rc.3 / rc.5 各拉一份做逐文件比对（而非只挑几个包看）。

**305 个包里只有 10 个有真实代码改动**，且全部落在插件未触碰的面上：

| 包 | 改动 | 与本插件的关系 |
| --- | --- | --- |
| `dsh-client-ui-chat` | **推理文本展示**：新增 `reasoningText()`，把模型输出里 `<signature>…</signature>` 包裹的签名段剥离后再展示；`ReasoningBodyOwnerProps` 增加 `rawText`，`ReasoningContentInput` 不再继承 owner props（改为显式 `text` + `running`） | 插件只注册**自有 kind** 的 chat 渲染器（`chat-subagent-model-notice`）与本地的 `conversation.chat.node` 槽位，从不渲染 reasoning 行；`isVisibleChatNode()` 的白名单/黑名单规则未变 |
| `dsh-client-ui-conversation` | View 标签页 tooltip 改为**按估算宽度按需出现**（`labelNeedsTooltip`）、移除 `session.moreViewsCurrent` 文案 | 插件用的 `conversation.chat.node` 槽位与 `request/header` 帧语义完全未变 |
| `dsh-client-ui-settings-account` / `-general` / `dsh-client-ui-sidebar` | 版本号字符串（`0.2.1-rc.3` → `0.2.1-rc.5`、构建标记 `rc.5-d4db512`） | 纯版本串 |
| `dsh-llm-deepseek-account` | 一行日志级别 `console.info` → `console.error` | 与插件的故障转移无关 |
| `dsh-mcp-client` | `resources/list` 前先查 `getServerCapabilities()?.resources`，不支持时返回空列表而非报错 | 与本插件无关 |
| `dsh-experimental-client-ui-cot-translation` | 跟随 chat 的 reasoning 改动（仅注释 + 契约描述） | 与本插件无关 |
| `dsh-cordis-client-runner` | 内嵌 Slots 契约的**源码行号引用**（`slots.ts:441` → `:447` 等） | 纯文档字符串 |
| `dsh-client-modules` | 内嵌构建 commit 号 | 纯字符串 |

插件依赖的 `dsh-agent-loop`、`dsh-subagent`、`dsh-tool-subagent`、`dsh-llm`、`dsh-settings`、`dsh-app-boot`、`dsh-agent`、`dsh-agent-preset`、`dsh-experimental-agent-team`、`dsh-tool-subagent-control`、`dsh-session`、`dsh-llm-retry`、`dsh-llm-deepseek`、`dsh-llm-pi-ai`、`dsh-plugin-manager`、`dsh-host-plugin-inventory`：**逐文件比对为零改动**（仅 `package.json` 版本号）。

**从运行中的 `app.asar` 直接读源码复核的契约（行号均为 rc.5 实测）**：

| 检查项 | 结论 |
| --- | --- |
| 插件加载与注入 | ✅ 运行中的宿主已挂载本插件行（`include:dsh-subagent-default-model`），`Config` 投影出全部 7 个 volatile 字段 |
| 4 个事件钩子 | ✅ `agent/pre-step`（`:909`）、`agent/request`（`:1191`）、`agent/request-error`（`:1136`）、`agent/disposed`（`:1663`）全部仍在 |
| `preStep()` → `buildRequest()` 时序 | ✅ 未变（`:902` / `:1214`；`request/context` 仍在 `:1271` 才 append） |
| `inbox.claim()` 先抽干 | ✅ 未变（`preStep` 首行 `:906`，仍在 `agent/pre-step` 瀑布之前） |
| `session.requestContext()` 语义 | ✅ 未变（`dsh-session` `:1627`） |
| 派发入口 | ✅ 仍只有 `startActivation(spec)`（`dsh-subagent` `:3036`），插件的包装点有效 |
| `agentOptions` 组装语义 | ✅ 未变：宿主仅在**显式**选择路由时才带上 `agentOptions`（`dsh-tool-subagent` `:470`），「无显式路由 → 插件注入」这条前提依然成立 |
| `request/header` 帧 | ✅ `initial` / `resume` / `change` / `series` 四种 `reason` 未变（`:1226`–`:1240`） |
| 失败码词表 | ✅ 未变（`RATE_LIMIT` / `QUOTA` / `ACCOUNT_QUOTA` / `SERVER` / `TIMEOUT` / `TRANSPORT` / `EMPTY_RESPONSE` / `INVALID_CREDENTIAL` / `CONTEXT_WINDOW_EXCEEDED` 等） |
| 客户端槽位 | ✅ `conversation.chat.node` 与 `plugins.bundle.config` / `plugins.row.config` 全部存在；本插件的 `chat-subagent-model-notice` 渲染器在运行中**处于 active** |
| `cordis.original` 符号 | ✅ 仍在（插件据此拿到 `ctx.subagents` 背后的原始服务对象） |
| peer 区间覆盖 | ✅ 宿主 `unmetRequirements()` 对 `0.2.1-rc.5` 返回「无未满足要求」 |

**端到端实测**（不是静态推断）：在本机派发一个真实子代理，其 `subagent/descriptor` 固化了 `agentProvider: "dsh-opencode-go"` / `agentModel: "deepseek-v4.1-flash"` / `agentReasoningEffort: "high"` —— 与配置池一致，说明 `startActivation` 注入确实发生；子代理会话日志里也能读到插件写入的 `route-context` 行（`source.kind = plugin:dsh-subagent-default-model`）。

### Fixed

- **「应当通过」的宿主版本清单第四次滞后**：清单停在 `0.2.1-rc.3`，而真实运行的宿主已是 `0.2.1-rc.5`。2.1.8 新增的自检用例「the RUNNING host version must be admitted」**按预期直接失败**（`the running host 0.2.1-rc.5 must be listed in ADMITTED_HOST_VERSIONS`），没有靠人记得补——这次护栏真的起了作用。

  清单补上 `0.2.1-rc.4` **与** `0.2.1-rc.5`：升级路径跨过了 rc.4，而该用例只断言**本机装的那一个**版本；若只补 rc.5，一台仍停在 rc.4 的机器上跑同一份已评审清单就会失败。判据已写进 `DEVELOPMENT.md`：清单描述的是「已评审过的宿主版本集合」，不是「我这台机器上的那一个」。

  - 变异验证：把 `0.2.1-rc.5` 从清单里去掉 → 该用例失败；放回去 → 通过。

### Docs

`DEVELOPMENT.md`：

1. 「宿主升级流程」补两节：**跨多个 rc 升级要把跳过的版本也补进清单**；**逐包比对的正确姿势**（用 `desktop-runtime.json` 的全量包清单做 `diff -rq`，把「真有改动」与「只是版本号变了」分开）。
2. 契约行号表增补 rc.5 一列，并加 `agent/request-error` / `agent/request` 两行。

### Tests

全量：`tests 153 / pass 153 / fail 0 / skip 0`（用例数与 2.1.9 相同，本版未新增用例）。

## 2.1.9 (2026-10-26)

### Changed

- **会话恢复文案「继续使用」改为「当前使用」**：对话视图的上下文注入行在 `reason: "resume"`（会话恢复后发起的请求）时显示的前缀，从「继续使用：`provider/model`」改为「当前使用：`provider/model`」（英文 `Resumed on` → `Currently using`）。

  理由：「继续使用」读起来像一句动作说明（"接着用这个模型"），而这一行和首次请求那一行一样，描述的是**此刻这条请求实际落在哪条路由上**；改成「当前使用」后与时态一致，也不会让人误以为模型是被"续"上去的。同步更新测试断言、simulate 脚本与双语文档示例。

### Fixed

- **客户端构建标记递增**（`DSM_CLIENT_BUILD` → `2026-10-26.1`）：本次改的是 client 半边文案，排查时若页面仍显示旧文案，这个标记能直接区分「页面持有旧 bundle」与「改动没生效」。

## 2.1.8 (2026-10-24)

### 兼容性核查：DSH Desktop 0.2.1-rc.3

当前宿主由 `0.2.1-rc.2` 升到 **`0.2.1-rc.3`**（nightly 渠道，2026-10-23 发布）。逐包比对 rc.2 → rc.3 的发布物，并**从运行中的 `app.asar` 直接读源码**复核插件依赖的每一处契约：**插件运行逻辑零改动**（`plugin/lib/index.js` / `plugin/lib/client.js` 未动一行）。

宿主 95 个随包发布里，**除版本号外只有 4 个包有实际改动**，且全部落在插件未触碰的面上：

| 包 | 改动 | 与本插件的关系 |
| --- | --- | --- |
| `dsh-client-ui-conversation` | 会话 View 标签页的**钉住/收起**（新增槽位 `conversation.session.header.views.actions`）、输入框草稿「追加」语义（`whenDraftExists`）、提交埋点新增 `is_new_session` / `agent_preset` | 纯新增，插件用的 `conversation.chat.node` 槽位与 `request/header` 帧语义未变 |
| `dsh-client-ui-primitives` | `Tooltip` 增加 `placement`、`MenuItem` 增加 `current`、`Menu` 增加 `minWidthFromAnchor`、新增 `IconAppsAdd*` | 纯新增；插件只用到 `Toast` 与 `IconChevronDown*`，全部仍在 |
| `dsh-llm-deepseek-account` / `-api-key` | 模型清单/目录能力下沉到共享的 `dsh-llm-deepseek`（`ModelListingCache`、`refuseListedModel`），配置字段重排 | 与插件的故障转移无关（插件只按宿主失败码分类，不解析模型清单） |

插件依赖的宿主契约**逐项复核结果**（行号为 rc.3 运行实例的实际行号）：

| 检查项 | 结论 |
| --- | --- |
| 插件加载与注入 | ✅ 运行中的宿主已挂载本插件行，`Config` 投影出全部 7 个 volatile 字段 |
| 4 个事件钩子 | ✅ `agent/pre-step`、`agent/request`、`agent/request-error`、`agent/disposed` 全部仍在 |
| `preStep()` → `buildRequest()` 时序 | ✅ 未变（`:902` / `:1214`；`request/context` 仍在 `:1271` 才 append） |
| `inbox.claim()` 先抽干 | ✅ 未变（`preStep` 首行 `:906`；`pre-step` 瀑布 `:909`，默认决策 `:917`） |
| `session.requestContext()` 语义 | ✅ 未变（折叠定义 `:1627`；`isSeeded` 仍是「本会话继承了一段前缀」，`:1416` 依旧要求显式 seed） |
| 派发入口 | ✅ 仍只有 `startActivation(spec)`（`dsh-subagent` `:3036`），插件的包装点有效 |
| `agentOptions` 组装语义 | ✅ 未变：宿主仅在**显式**选择路由时才带上 `agentOptions`（`dsh-tool-subagent` `:470`），因此「无显式路由 → 插件注入」这条前提依然成立 |
| 失败码词表 | ✅ 未变（`RATE_LIMIT` / `QUOTA` / `SERVER` / `TIMEOUT` / `TRANSPORT` / `EMPTY_RESPONSE` / `INVALID_CREDENTIAL` 等） |
| peer 区间覆盖 | ✅ 宿主 `unmetRequirements()` 对 `0.2.1-rc.3` 返回「无未满足要求」 |

> 另记：宿主自带的「子代理模型可选」开关（`ctx.subagentModelSelection`，rc.2 起即存在，默认关闭）与本插件**不冲突**——它一旦启用，派发请求会带上显式 `agentOptions`，插件按既有约定**让位**（显式传参优先）。

### Fixed

- **asar 读取器的载荷基址错了 8 字节**（`plugin/test/peer-range.test.mjs` 的 `readFileFromAsar`）。头部的四个 uint32 本身就是 pickle 的框架，JSON 目录树从第 16 字节开始，而**载荷从 `8 + headerSize` 开始**；原实现用 `16 + headerSize`，于是**每个文件都被读偏 8 字节**：开头 8 字节被上一个文件的尾部顶替，末尾 8 字节被截断。

  这个错误一直没人发现，是因为该读取器唯一的用途是「在文本里搜子串」（`function unmetRequirements(`），读偏的副本照样搜得到；**一旦按 JSON 解析就立刻炸**：`Unexpected token 'e', "e": "@deepseek-ai/dsh", … is not valid JSON`——本次新增的「运行中的宿主版本」用例正是第一个按 JSON 读它的用例，一上来就踩中。

  修正为 `8 + headerSize`，并在注释里写清「为什么是 8 而不是 16」，避免下一个改它的人凭直觉改回去。

- **「应当通过」的宿主版本清单第三次滞后**：清单停在 `0.2.1-rc.2`，而真实运行的宿主已是 `0.2.1-rc.3`。这已是同一类回归的第三次（2.1.5、2.1.6 各一次），所以这次不再靠人记流程——**清单改成由宿主自己核对**。

### Tests

- **新增用例「the RUNNING host version must be admitted by the peer range」**：从本机安装的宿主（`app.asar` 内 `@deepseek-ai/dsh` 的 `package.json`）读出**实际运行版本**，断言 ① peer 区间放行它、② 它被显式列进 `ADMITTED_HOST_VERSIONS`。宿主一升级而清单没跟上 → **测试直接失败**，而不是等到某天被想起来。
  - 无宿主环境时**显式 `t.skip`**（不是静默 `return`）。
  - 变异验证：把 `0.2.1-rc.3` 从清单里去掉 → 该用例失败；放回去 → 通过。
- **「应当通过」清单抽成 `ADMITTED_HOST_VERSIONS` 常量**，semver 护栏与宿主评估器护栏共用同一份来源，杜绝两处清单各自漂移。
- 全量：`tests 153 / pass 153 / fail 0 / skip 0`（此前 152 项）。

### Docs

`DEVELOPMENT.md`：

1. 新增「宿主升级流程」一节：把「读 `app.asar` 核对契约 → 补版本清单 → 跑测试」固化成步骤，并写明**清单滞后三次**这一事实与新的自检用例。
2. 记录 asar 载荷基址 `8 + headerSize` 的坑（第三次踩 asar 相关的坑，注释里留了证据）。

## 2.1.7 (2026-10-18)

### Fixed

- **DSH 0.2.x 上「多模型分配」整体空转**。宿主把派发入口从 `ctx.subagents.start(name, request)` / `startContinuable(spec)` 改成了 **`startActivation(spec)`**，而 `subagent` / `subagent_fork` 工具与 agent-team 的 `spawn_teammate` **都只调 `startActivation`**——旧的两个方法在服务上已无任何调用方。插件仍只包装旧方法，于是 `applyDefaultModel()` 从未执行，子代理静默继承父会话路由：配置 `workbuddy/space-bunny`，实际却跑在父会话的 `deepseek-flash` 上。

  这就是「设置看起来生效、行为却是父路由」的隐蔽失败：面板显示正确、日志无异常、子代理照常工作，只是没走配置的路由。

  修法：`installSubagentWrapper` 同时包装 `startActivation(spec)`，在 `spec.request` 上注入默认模型；`start` / `startContinuable` 继续包装以兼容旧宿主。未注入时**保持原 spec 引用**（不克隆），避免宿主侧的身份比较出现无意义差异。

  > 现场取证方式：子代理会话首事件 `subagent/descriptor` 里固化了 `agentProvider` / `agentModel` / `agentReasoningEffort`，与插件配置对比即可判定注入是否发生——比读设置面板可靠。

### Notes

- **预检错误不触发故障转移**。像 `MISSING_CREDENTIAL`（provider 的路由凭据缺失）这类错误发生在请求发出之前，不在切换名单内，插件会原样放行。名单仍然只包含运行期的连接类与认证类错误码。

### Tests

- 新增 3 个用例：`legacy: false` 的主机（只有 `startActivation`）必须注入、显式 `agentOptions` 不被覆盖且 spec 引用不变、无配置时保持继承。
- 变异验证：把 `startActivation` 的包装赋值去掉 → 2 项失败（注入用例 + 卸载恢复用例）。
- 全量：`tests 152 / pass 152 / fail 0 / skip 0`。

## 2.1.6 (2026-10-17)

### 兼容性核查：DSH Desktop 0.2.1-rc.2

当前宿主由 `0.2.1-rc.1` 升到 **`0.2.1-rc.2`**。逐项对照宿主源码（从 `app.asar` 解出 `dsh-agent-loop` / `dsh-session` / `dsh-subagent` / `dsh-app-boot`）核查，**插件行为无需改动**，但核查暴露了两个**与本插件逻辑无关、却会让护栏形同虚设**的问题，已一并修复。

| 检查项 | 结论 |
| --- | --- |
| 插件加载与注入 | ✅ 派发子代理实测注入正常 |
| 4 个事件钩子 | ✅ `agent/pre-step`、`agent/request`、`agent/request-error`、`agent/disposed` 全部仍在 |
| `preStep()` → `buildRequest()` 时序 | ✅ 未变（定义在 `:902` / `:1214`；`request/context` 仍在 `buildRequest` 内 `:1271` 才 append） |
| `inbox.claim()` 先抽干 | ✅ 未变（`preStep` 首行 `:906`） |
| `session.requestContext()` 语义 | ⚠️ 折叠逻辑未变，但 **`isSeeded` 的含义被放宽** —— 见下 |
| `agent/pre-step` 决策契约 | ✅ 未变：默认分支仍返回 `{kind:"enter", messages}`，`kind:"reject"` 仍短路 |
| 子代理提示词提交方式 | ✅ 仍以 `{kind:"user"}` 入队，`republish` 视为 `firstAttempt` 重新提交，注入行不会被跳过 |
| peer 区间覆盖 | ✅ 宿主 `unmetRequirements()` 对 `0.2.1-rc.2` 返回「无未满足要求」 |

宿主的 `{{provider}}` / `{{model}}` 系统提示词变量依旧读 `agent.options`（派发时值），不含实时路由 —— 本插件注入行的价值不受影响。

### Fixed

- **「直连宿主评估器」用例其实从未真正执行过（第二次）**。2.1.5 修掉了它的「静默 `return` 被记为 pass」，但漏了另一半：它用 `require.resolve("asar")` 读 `app.asar`，而本仓**根本没有 `asar` 依赖**，`MODULE_NOT_FOUND` 被 `catch` 吞掉 → **每台机器都走 `t.skip`**。结果是一个被报告为「已覆盖」、实际上从未断言过任何东西的用例。修法：改为**零依赖手写解析 asar**（16 字节前言 + JSON 目录树 + 载荷偏移），现在该用例在 `macOS` 上真实读取宿主源码并执行宿主的 `unmetRequirements`，测试统计为 `skip 0`。

  > 手写解析时踩到一次真实陷阱：目录树 JSON 的长度是**第 4 个** uint32（未补零），第 3 个含尾部补零，直接喂给 `JSON.parse` 会抛 `Unexpected non-whitespace character after JSON`。

- **「应当通过」的宿主版本清单再次滞后**：清单停在 `0.2.1-rc.1`，而真实运行的宿主已是 `0.2.1-rc.2`。已补入清单（`semver` 护栏 + 宿主评估器护栏两处）。这正是 2.1.5 记录过的同一类回归，说明「宿主升级时必须补一行」需要按流程执行，而不是当次偶然发现。

### Tests

- **新增回归用例**：`isSeeded` 含义放宽后，恢复会话在**本轮尚未结算请求**时必须保持沉默，结算后只报告**本轮**路由、绝不出现上一轮的 provider。变异验证：去掉 `isStaleFold()` 判定 → 2 项失败（新用例 + 原恢复会话用例）。
- **`peer-range.test.mjs` 现在真的会跑**：`tests 149 / pass 149 / fail 0 / skip 0`。变异验证：把 `dsh-llm` 单独改成 `>=0.1.7-rc.1 <0.2.1-0` → 2 项失败（区间护栏 + 宿主评估器护栏）。

### Docs

`DEVELOPMENT.md`：

1. 记录 `isSeeded` 在 0.2.1-rc.2 中**语义放宽**（`fromRestore` 现在要求显式 seed），并说明 `isStaleFold()` 为何在该含义下依然正确。
2. 新增「这个『直连用例』曾经又空转了一次」一节：**「跳过」不是「通过」，也不是「验证过」**；并记录 asar 头部的字段顺序陷阱。
3. 流程时序图的行号更新到 0.2.1-rc.2，并明确标注**行号是快照、不是契约**，每次升级重新 `grep`。

## 2.1.5 (2026-10-17)

### 兼容性核查：DSH Desktop 0.2.1-rc.1

当前宿主为 `0.2.1-rc.1`（此前为 `0.2.0-rc.2`）。逐项核查的结论是**插件仍可正常运行**，但独立评审在复核中发现两个**与版本升级无关的既有缺陷**（恢复会话误报、半知路径渲染），已一并修复，见下节。

| 检查项 | 结论 |
| --- | --- |
| 插件加载与注入 | ✅ 派发子代理实测，注入行内容与实际路由一致（会话 `be5bae6b` / `b7df5721`） |
| 4 个事件钩子 | ✅ `agent/pre-step`、`agent/request`、`agent/request-error`、`agent/disposed` 全部仍在 |
| `preStep()` → `buildRequest()` 时序 | ✅ 未变（0.2.1-rc.1 中 `:956` → `:1075`） |
| `inbox.claim()` 先抽干 | ✅ 未变 |
| `session.requestContext()` 语义 | ⚠️ 未变 —— 但复核发现它在**恢复会话**下返回上一轮的路由，已修 |
| peer 区间覆盖 | ✅ 宿主 `evaluatePluginCompatibility()` 返回「无未满足要求」 |

宿主的 `{{provider}}` / `{{model}}` 系统提示词变量仍读 `agent.options`（派发时值，`dsh-agent-loop` 注册处即 `context.agent?.options.provider`），不含 provider 的实时性 —— 这正是本插件注入行仍有价值的原因。

### Fixed（独立评审发现）

- **恢复（resume）的子代理会被标上「上一轮」的路由**。`Session.fromRestore` 用上一轮的日志做种子，而 `requestContext()` 折叠的是**整段日志** —— 于是新一轮第 1 步、还没发出任何请求时，折叠结果就已经是旧路由。此时注入等于把一个**比派发种子更旧**的值当成现状。修法：仅当会话被恢复（`header.isSeeded`）**且**本轮尚未结算过请求时，不采信折叠值，保持沉默；本轮请求结算后折叠重新可信。
- **半知的路径被渲染成 `model=unknown`**。原先判定是「provider 或 model 有一个非空即采用」，于是 `{provider:"workbuddy", model:""}` 会输出 `model=unknown`，而模型可能把它当事实复述。改为**两半都已知才报告**，与服务端（`agent/request` 侧）的判定口径一致。
- **上一轮补的「直连宿主评估器」用例其实从未执行**。它 `import` 了 `app.asar` 内的路径 —— 普通 Node ESM 无法导入 asar（`ERR_MODULE_NOT_FOUND`，asar 是单个归档文件不是目录），于是走 `return` 分支**被计为 pass**，且是静默的。修法：改为**读取宿主源码文本**，在 `vm` 沙箱里用真实 `semver` 运行宿主的 `unmetRequirements`；找不到宿主时用 `t.skip` **显式跳过**，不再伪装成通过。同时该用例现在会断言「一个只拒绝 `0.2.1-rc.1` 的区间必须被宿主判为不满足」，即它要防的那个回归。

### Tests

- **补上 `0.2.1-rc.1` 到「应当通过」的版本清单**。原先该清单从 `0.2.0-rc.2` 直接跳到稳定的 `0.2.1`，**真实在运行的 `0.2.1-rc.1` 从未被断言过**；一个只拒绝 `0.2.1-rc.1` 的区间回归会让护栏保持全绿。
- **新增直连宿主 `evaluatePluginCompatibility()` 的用例**：不再靠本地模型复述宿主规则，而是直接 `import` 宿主那个函数来断言 `0.2.1-rc.1` / `0.2.0-rc.2` / `0.2.1` / `0.1.7-rc.1` 均被接受。环境无 DSH 时自动跳过，不构成硬依赖。
- 变异验证：把上界改回 `<0.2.0-0` → 2 项失败；只让 `dsh-llm` 单独偏离区间 → 「every declared peer」用例失败。

### Docs

`DEVELOPMENT.md` 补充两条实测结论：

1. **`peerDependenciesMeta` 不参与宿主校验** —— `unmetRequirements()` 只遍历 `peerDependencies`。标了 `optional: true` 的 peer 区间不匹配时**照样挡住整个插件**。
2. **校验必须用宿主的调用方式** —— 用 `semver.satisfies` 时漏掉 `{ includePrerelease: true }`，会把 `0.2.1-rc.1` 误判为不满足，从而得出「peer 区间坏了」的错误结论（本次排查即发生过）。

## 2.1.4 (2026-10-02)

### Fixed

- **P0：注入的路由滞后一步，导致模型上下文里出现互相矛盾的两行**。2.1.2 修掉「每步重复注入」之后，实测发现注入的**内容**仍可能错：真实日志显示，一个子代理实际在 `ds41` 上运行，却收到一行写着 `glm` 的注入，随后又收到一行 `ds41` —— 模型同时看到两行、彼此矛盾。

  **根因**：取值优先级里有「派发时种子」这一档。宿主的循环顺序是 `preStep()` → `buildRequest()`，于是**第一步的 preStep 执行时，`request/context` 帧尚未产生**，插件只能回落到 `agent.options` —— 而那是**派发时的意图值**，一旦路由在派发后被切换（故障转移 / 配置变更 / 父会话选择），它就永远不再更新。第一步注入的这个「猜测值」会排队进 inbox，在**第二步**才被领取，此时真实路由早已不同。

  **修复**：只报告**已知为真**的路由，优先级为
  1. `session.requestContext()` —— 宿主自己对最新 `request/context` 帧的折叠，文档原文即「the latest resolved route metadata」，也是宿主 `nextFailoverIndex` 读同一处的用法；
  2. 本插件在 `agent/request` 瀑布里捕获的**结算后**种子（对该次请求权威）；
  3. **不回落**到 `agent.options`。

  第 3 条是关键取舍：注入行只是**对现实的陈述**，一个立刻被推翻的猜测比不说更糟。因此路由已知前**保持沉默**，下一步（首次请求提交后）再注入。副作用是单步子代理不再收到该行 —— 这是**刻意的**，因为那时确实无从得知真实路由；把它当作「信息缺失」而非「错误信息」更诚实。

- **同步移除死代码 `routeOfAgent()`**：修复后它不再被任何路径调用，留着会误导下一个读者以为 `agent.options` 仍是有效来源。

### Tests

- 新增回归用例 **「路由在下一步之前被切换时，必须报告新路由、绝不陈旧」**：把 `agent.options` 故意留在派发种子（`glm`），而会话折叠推进到 `ds41`，断言**恰好一行**且内容为 `ds41`、且**绝不含 `glm`**。变异验证：把优先级改回「种子优先」，该用例连同另 2 项立即失败。
- 重写首步用例为**「未提交路由时保持沉默」**：断言首步不注入任何猜测行，并在路由已知后的下一注入一次。旧用例断言的是本次刻意反转的行为，故按新契约重写而非删除。
- **夹具修正（本轮缺陷得以漏过的原因）**：`makeAgent()` 原先把 `session.requestContext()` 固化为一个**常量**，而宿主语义是「折叠最新 `request/context` 的可变值」。夹具不模拟路由变化，注入器读到什么都会被当成「正确」。现改为可变状态，并由 `dispatchRequest()` 在瀑布结算后 `commitRoute()`，与宿主一致。

### Note

- 当前版本序列：2.1.2 修「每步重复注入」（1228 步注入 1227 次 → 11 步注入 2 次），2.1.4 修「内容滞后一步」。两者是**独立缺陷**，均已由真实运行验证。

## 2.1.3 (2026-10-02)

### Changed

- **认证类失败（密钥无效）现在也触发跨供应商切换，并附带明确的 warn 日志**。此前 `AUTH` 被刻意排除在切换范围外，理由是「不要把密钥配错误当成换一家就好而掩盖真实问题」。该顾虑本身成立，但它有一个代价被忽略了：当 `models` 列表里各家供应商**密钥各自独立**时，只要其中一家的密钥失效，整个子代理就会直接失败，而**健康的其它供应商完全闲置**——实测中确实遇到了这种情况（任务因一家配额/密钥问题终止，而列表里还有可用路由）。

  现改为：
  - **触发码分两类**：连接类（`RATE_LIMIT`/`QUOTA`/`SERVER`/`TIMEOUT`/`TRANSPORT`/`EMPTY_RESPONSE`）与**认证类**（`AUTH`、`INVALID_CREDENTIAL`，即宿主对 HTTP 401/403 的映射）。
  - **认证类切换时必打一条 warn**，点名「失败的供应商凭据被拒绝、该供应商 API key 可能无效/过期/无权限，故障转移正在切到 X/Y，请核实该密钥，否则问题会持续复现」。
  - 设计意图：**用可观测性替代抑制**。原先靠「不切换」来暴露密钥问题，现在改为「切换 + 日志」，两者兼得——任务能继续，问题也不会被静默掩盖。
  - **不改变**：池耗尽仍放行真实错误（不做无限重试）；每个候选每个 run 最多试一次；非上述类别的错误码（`NO_ADAPTER`、`CONTEXT_WINDOW_EXCEEDED`、`IMAGE_OFFLOAD_REQUIRED` 等）仍不切换——换一家会同样失败，切换只会掩盖真实错误。

  测试：`failover.test.mjs` 的触发码用例重写，断言 AUTH / INVALID_CREDENTIAL **会**切换、AUTH 必须产出含 `API key is likely invalid` 且点名失败供应商的 warn、且三类非路由型错误码仍**不**切换。夹具新增 `warnings` 捕获（否则「日志必须存在」这条契约无法断言）。变异验证：把 AUTH 退回排除状态，该用例立即失败。

### Note

- 本次改动源于一次真实排障：日志显示某供应商返回 `429 soft_rate`（配额打满，供应商自身建议切换模型）后任务终止。注意**该 429 属于连接类、原本就在切换范围内**，因此上述 AUTH 改动与它无因果关系；配额场景另行调查（见下一条）。
- 同期确认了一个易混淆现象：宿主 LLM 层有自己的 `llm/retry` 策略，配额类错误会**先被它重试若干次**，之后才交由 `agent/request-error` 瀑布（即本插件的介入点）。因此插件观察到切换请求的时机晚于错误首次发生。这属于宿主分层行为，不是本插件的重试循环。

## 2.1.2 (2026-10-02)

### Fixed

- **P0：每个 step 都重复注入一次路由行（实测 387 步注入 479 次）**。用 8 个真实子代理实测时，探针报告「同一行反复出现，且 provider 会在轮次之间变来变去」。核对会话日志（`session.v4.jsonl.zstd`）确认：

  | 探针 | step 数 | 注入次数 |
  | --- | --- | --- |
  | d43cab8a | 81 | 80 |
  | 62ef8523 | 78 | 77 |
  | 13952b6f | 24 | 23 |
  | 6fb5b5d4 | 20 | 19 |
  | d9474a33 | 84 | 83 |
  | 31bfeacc | 79 | 78 |
  | ceacf07f | 20 | 19 |

  **根因**：2.1.1 的去重写成「`agent.inbox.nextStep` 里是否已有一条同样的路由行」。但宿主在每个 `preStep()` 的**开头**先调用 `inbox.claim()`，而 `claim()` 会把 `next-step` **整表抽干**（`mutate("next-step", 0, this.nextStep.length, [], false)`）——且这一步发生在 `agent/pre-step` 瀑布**之前**。于是轮到我这个监听器时，待处理列表**必然是空的**，那个判断**结构上恒为 false**，等于没有去重，每步都重新注入。
  **为什么之前的两轮修复都没碰到它**：2.1.0 的问题在「首步读不到缓存」（已修），本问题是「去重依据失效」——两者独立。
  **修复**：去重改为**带外状态**（`injectedRoute` 按 `agent.id` 记录上次注入的文本），不再依赖 inbox 内容。路由未变 ⇒ 不注入；路由变化 ⇒ 先清掉未认领的旧行再写新行。
  **回归护栏**：新增 3 项用例——① 同路由连续 30 步必须只注入 1 次；② 中途切换 provider 时「每条路由各 1 次」而非「每步 1 次」；③ 同路由相邻两步不重复。**测试夹具同步修正**：`makeInbox()` 增加 `claim()` 并让 `dispatchPreStep()` 在瀑布前先抽干 inbox——正是这个夹具缺失让缺陷逃过了 2.1.0/2.1.1 两轮共 142 项测试。变异验证：把去重退回 inbox 方案，这 3 项立即全部失败。

- **测试记录方式修正：改为在「注入发生时」记录，而非事后读 inbox**。事后读 `inbox.nextStep` 只能看到当前这一步的那一条，因此「28 条重复」与「正好 1 条」在断言上长得一模一样——这是缺陷能藏住的第二个原因。现由 `recordInjections()` 在 `prepend` 时记录全部历史。

### Changed

- 上述修正同时解释了实测中观察到的「provider 在轮次间跳变」现象：稳定路由被反复重新注入时，日志里会呈现为路由在变。

## 2.1.1 (2026-10-01)

### Fixed

- **P0：首步不注入，导致 2.1.0 的注入对单步子代理完全不生效**。真实宿主实测发现：重启后派出的探针子代理报告上下文里**没有**那一行。

  根因（逐行核对 `dsh-agent-loop` 后确认）：每轮迭代的顺序是 `preStep()`（`lib/index.js:954`）**先于** `buildRequest()`／`agent/request`（`:1063`）。而 2.1.0 的实现只在 `agent/request` 瀑布里缓存路由、再到 `agent/pre-step` 读取它——于是**首步永远读不到缓存**（此刻第一个请求尚未构建）。单步子代理只有首步，因此注入**恒不触发**；多步子代理从第二步起才生效，这一点掩盖了缺陷（本地测试夹具同时驱动了两条瀑布，但与宿主的真实顺序相反，故未能暴露）。
  **修复**：pre-step 侧改为「**结算后请求路由 ?? agent 自身实时路由**」。`agent.options.provider` / `.model` 正是宿主 `prepareRequest()` 复制到即将发出的请求上的那一对（`const route = { provider: this.options.provider, model: this.options.model }`），因此**首步即权威可得**；`agent/request` 缓存保留，用于让**故障转移切换后**的路由覆盖它（切换只体现在请求级结算值上）。
  **回归护栏**：新增用例特意**不调用 `dispatchRequest`**，直接以首步 pre-step 断言必须注入——变异验证：把来源退回纯缓存方案，该用例立即失败。原「无路由不注入」用例的前提随修复改变（其 agent 本就带 `options`），已拆分为「首步必须注入」与「路由真为空时不写占位行」两项。

### Changed

- **本地夹具的瀑布顺序与宿主不一致，是上述缺陷得以漏过测试的原因**。新用例改为模拟宿主的真实顺序（单个 pre-step、无前置 request），并保留原有用例继续覆盖多步与故障转移场景。

## 2.1.0 (2026-10-01)

### Added

- **子代理现在知道自己跑在哪个供应商/模型上（真实提示词注入，功能三通路二）**。此前功能三只有**界面行**——轨迹视图与对话视图会渲染「当前供应商/模型」，但那只是**画给用户看的**，**不进入模型上下文**，因此子代理**无法回答**「你现在用的什么模型」。本版新增一条**真正的提示词注入**：向子代理**自己的上下文**写入一行，内容形如
  `[dsh-subagent-default-model] You are running as a subagent on workbuddy/deepseek-v4.1-flash (provider=workbuddy, model=deepseek-v4.1-flash). If asked which model or provider you are, answer with this route.`
  实现要点：
  - **取值来源是「结算后的真实路由」**：注入内容取自 `agent/request` 瀑布 **`await next()` 之后**返回的 `{provider, model}`，即**包含本插件自身故障转移改写结果在内**的最终值。这一点是可验证的关键差异——用「插件打算切到哪个模型」当来源会在切换后写出与实际不符的一行，回归用例（把来源替换成硬编码路由）当场失败 3 项。
  - **注入时机是下一步的 `agent/pre-step`**：这是仍能修改「即将执行的那一步」消息列表的接缝（宿主自带的 `dsh-agent-instructions` 用的同一接缝）。`agent/request` 阶段消息已冻结，故采用「请求阶段缓存 → 下一步注入」两步式。
  - **去重与替换**：路由未变则不重复注入；路由变化（故障转移切换 / 配置变更）则**移除旧行再写新行**，长时间运行不会堆积重复行。
  - **仅对子代理生效**：与故障转移同一道 `agent.session.header.origin === "subagent"` 门禁，**主代理上下文永不被触碰**。该门禁在 `agent/request` 与 `agent/pre-step` **两条瀑布上都必须存在**，并新增静态护栏用例钉住（变异验证：仅删 pre-step 侧门禁会因缓存未被写入而「静默不注入」，单靠行为用例抓不到，故补静态断言）。
  - **消息来源合规**：`source.kind` 使用生产者自有标识 `plugin:dsh-subagent-default-model` 并带 `form: "route-context"` 标记。会话格式 v4 通过 `assertV4MessageSources` 硬校验，裸 `{kind:"plugin"}` 包装会导致**整个会话拒绝加载**，故有专项用例断言该形状。
  - **可关闭**：新增配置项 `injectRouteContext`（boolean，**默认 `true`**），设置卡片新增「把当前模型与供应商写进子代理上下文」勾选项及中英文案。默认开启的理由：不开则子代理仍无法回答自身路由，而这正是本功能的目的。
  - **新增依赖声明**：注入需要 `createUserMessage`，故新增 peer `@deepseek-ai/dsh-llm`（`>=0.1.7-rc.1 <0.3.0-0`，与其余 8 个 peer 同区间）。已验证宿主侧（profile 目录）与该包一致解析同一实例。

- **`plugin/test/route-context.test.mjs`：注入行为的 12 项回归用例**。以 `dsh-agent-loop` 的真实 `Inbox` 语义驱动（`prepend(target,message)` / `remove(messageId)` / `nextStep` 为 getter），覆盖：注入到达子代理上下文、报告**结算后**的路由（被后续 listener 改写仍以最终值为准）、主代理不被注入（含多步）、路由变化**替换**而非堆积、路由不变不重复、开关关闭即停止注入、缺省即为开启、`source` 形状合规（生产者自有 + form 标记）、不干扰循环自身消息、未解析出路由时不写占位行、销毁后不再注入。

- **真实宿主对象的一次性集成验证**：以 `@deepseek-ai/cordis` 真实 `Context` + 真实 `createUserMessage` + 真实两条瀑布跑通，打印出子代理实际收到的那一行与 `source`，确认 `role: "user"`、`source.kind` 与 `form` 均符合预期。（该验证同时纠正了一处测试夹具错误：`inbox.nextStep` 在宿主中是 **getter**，早期夹具用普通属性写，导致夹具与真实契约不符。）

### Changed

- **文档口径修正（中/英、README 四处 + 市场描述）**：功能三由「界面行，**不**注入提示词」改为**两条独立通路的准确描述**——通路一（界面行，给用户）与通路二（提示词注入，给子代理），并明确**两者互不替代**。此前的措辞会让读者（以及模型自己）误以为子代理知道自己的模型，与实际行为不符。
- **写明与宿主 `{{model}}` 变量的关系**：DSH 宿主 `system-prompt` 行的 persona 已能把 `{{model}}` 解析进提示词（`You are a coding agent powered by the {{model}} model.`，变量由 `dsh-agent-loop` 按 `context.agent.options` 注册），但**只覆盖 `model`、不含 `provider`**，且取派发时 `options` 的值。本插件注入**额外给出 provider**，并以请求级结算值为准（含故障转移），故两者互补而非重复。该结论已逐行核对宿主源码后写入文档。
- **`settings-install` / `settings-write-gate` 两处契约同步扩充**：字段数由六增至七（`injectRouteContext`），原子保存用例与描述符可见性断言同步更新——这两处是**刻意的契约钉子**，新增字段必须显式改它们，避免字段被静默丢弃。

### Fixed

- **CHANGELOG 2.0.8 条目中的锁文件同步说明**，本版同步 `package-lock.json` 根条目版本至 2.1.0 并纳入新增 peer `@deepseek-ai/dsh-llm`。

## 2.0.8 (2026-09-29)

### Fixed

- **P0：peer 上界 `<0.2.0` 会在 DSH 0.2.0 正式版发布时把整个 bundle 摘掉**。宿主校验 peer **不用默认 semver 选项**：`@deepseek-ai/dsh-app-boot` 执行的是
  `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`。该选项**关闭 prerelease 元组规则**，于是 `<0.2.0` 的实际行为与直觉相反——它**放进** `0.2.0-rc.1`，却**拒绝**正式的 `0.2.0`。后果不是降级运行：`loadProfileDirectory()` 对不兼容 bundle 直接抛错，bundle 落入 `skippedBundles`，启动时 stderr 打印 `skipping profile bundle "dsh-subagent-default-model"`，**插件本体与设置卡片一起消失**。
  修复：8 个 `@deepseek-ai/*` peer 统一改为 **`>=0.1.7-rc.1 <0.3.0-0`**——放行 0.1.7 线及其后的整个 0.2.x 线（prerelease 与正式版都收），并用 `-0` 后缀挡住 `0.3.0-rc.1`（否则裸 `<0.3.0` 会在 `includePrerelease` 下放它进来，把支持面悄悄扩到未经验证的一行）。
  用上游**真实门禁函数** `evaluatePluginCompatibility` 验收：改前 `0.1.7-rc.1/rc.2/0.2.0-rc.1` 通过而 `0.2.0`/`0.2.1` 被拒（8 个 peer 全不满足）；改后 `0.1.7-rc.1 … 0.2.1` 全部通过，`0.3.0-rc.1`/`0.3.0` 被拒。

- **回归护栏本身有缺陷：`peer-range.test.mjs` 以裸 semver 语义断言，因此给的是假安全感**。旧测试手写模拟了 prerelease 元组规则并**恒开**，即**恰好漏掉了宿主真实使用的 `includePrerelease` 选项**，于是它断言「`0.2.0-rc.1` 必须被拒绝」——与宿主实际行为**完全相反**，且在该断言下全绿，掩盖了上面那条 P0。
  修复：护栏改为**调用真实 `semver` 包**（`{ includePrerelease: true }`——宿主同款选项），并显式保留两条反向断言（旧 `<0.2.0` 上界放进 `0.2.0-rc.1`、拒绝 `0.2.0`），任何人重新引入裸 `<0.2.0` 都会立刻变红（已实测：把旧区间写回去，该文件 10 项中 2 项失败）。
  手写回退实现（`semver` 解析不到时的降级路径）同步修正，并新增与真实 semver 的**交叉验证**——该验证当场抓出回退实现自身的两个真缺陷：`^`/`~` 运算符被正则漏掉而恒判 `false`。现回退只实现声明的 `>= > < <= =` 语法（136 项对照零不一致），遇到 `^` / `~` / x-range **抛错而非静默返回 `false`**——"自信地答错"正是旧护栏的病根。
  **关于 `semver` 的定位（一处刻意设计）**：`semver` **不是**本插件的声明依赖，它只经由 npm 的 peer 自动安装链进入依赖树（root devDep `dsh-settings` → `dsh-config-editor` → peer `dsh-app-boot` → dep `semver`）。把 CI 判定挂在未声明的传递依赖上，会在 npm 改变 peer 解析的那天连带弄坏构建，而本仓的既有约定（`dependency-integrity.test.mjs`）是测试必须自洽。因此 `semver` 只作**可选的高保真交叉验证**：在场时用它校验回退实现，缺席时打印一行 `# note:` 跳过，断言本身仍由回退实现承担——而回退实现的可信度来自它自己的语义钉子（`HOST's includePrerelease semantics` 一条，直接钉住两条反向判定，不依赖 `semver`）。两条路径都已实测：有 `semver` 时 10/10 通过；隐藏 `node_modules/semver` 后同样 10/10 通过且打印跳过说明；在**无 semver** 状态下把旧区间写回，仍有 2 项失败。

- **lockfile 与 `package.json` 漂移**：`package-lock.json` 根条目仍停在 `version: 2.0.3`（`package.json` 已 2.0.7），`@deepseek-ai/schemastery` 下限也仍是旧的 `>=3.18.4`（`package.json` 已放宽为 `>=3.18.1`）。已同步根条目的 version / dependencies / devDependencies / peerDependencies / engines，并加校验确认逐字段一致。

### Changed

- **文档补齐宿主版本契约**：根 `README`（中/英）、`plugin/README`（中/英）新增「宿主版本要求」一节，用表格说明三种上界写法在 `0.2.0-rc.1` / `0.2.0` 上的实际判定，并写明写错时宿主是「跳过整个 bundle」而非降级。`DEVELOPMENT.md` 新增「宿主版本契约（改 `peerDependencies` 前必读）」，含「想表达仅 0.1.7 线时应写 `<0.2.0-0` 而非 `<0.2.0`」这一纠正，并把裸 `<0.2.0` 列入「不要做的事」。

### Added

- **`plugin/test/settings-write-gate.test.mjs`：用真实宿主写入门做的端到端保存回归（8 项）**。此前**所有**设置类测试都驱动宿主控制器的**替身**——这正是 2.0.4–2.0.7 那串保存故障能藏住的原因：插件自己的卡片、自己的 scope、自己对写契约的理解三者相互一致，而真实的 `@deepseek-ai/dsh-settings` 门禁并不一致。新测试直接 **import 真实的 `SettingsForms`**，把插件真实的 `Config` 灌进去，覆盖历史上每一处真实故障：
  ① **2.0.4 回归**——命名空间仍出现在真实 `describe()` 目录里（`volatileForm()` 返回 `undefined` 时 `describe()` 会 `return []` 丢弃该条目，正是「宿主不为本插件提供设置存储」那句报错的成因）；
  ② **2.0.5 回归**——六个卡片字段在真实描述符里**全部存在且可见**（`projectForm()` 丢弃解析为 `undefined` 的字段，被丢的字段卡片读不回、验不了，即 `notApplied:ready:writable=true`）；
  ③ 真实门禁**接受卡片的单次原子六字段保存**（含曾让每次保存都失败的 `reasoningEffort`）；
  ④ 保存值经真实 `describe()` **回读一致**；⑤ `unset` 数组下标**真的删除元素**（「删掉的路由又回来」的宿主语义面）；⑥ 旧 revision 被拒且错误类型/机器码为 `SettingsConflictError` / `SETTINGS_CONFLICT`（2.0.5 的「重试一次」正是按这两个标识判定，换个类型就不会重试）；⑦ 携带新 revision 的重试**落盘成功**。
  夹具只替身 Service 解析的协作者（`configEditor` / `profileContext` / loader await），并**严格保留宿主的两段式模型**：`entry.options.config` 存**原始**值、`fiber.config` 存**已解析**值（volatile 字段是 `{ get() }` 引用）——把两者合并会把 `{ get() }` 交给期待纯数据的门禁，被 `cloneJsonShaped` 以「contains a function」拒绝（该失败在本轮实测中确实发生过，已修）。
  有效性已用**变异验证**：抹掉 `volatileField()` 的标记后 8 项中 7 项失败；抹掉 `provider` 的 `.default("")` 后 ② 失败。`dsh-settings` 的 `src/` 在 `dsh-v0.1.7-rc.2` 与 `dsh-v0.2.0-rc.1` 之间**逐字节相同**，故该门禁在两个宿主上行为一致。

### Docs

- **`docs/client-inspect-hang-rootcause.md` 更新影响版本**：补记该文档的结论已对 `0.2.0-rc.1` 复核——`resolveClientQuery()` 的 `if (!resolution.ok) return { accepted: false }`（丢弃页面拒绝）与 `dsh-tool-cordis` 缺少 `timeoutMs` **两处缺陷均未修复**，故「避免 `platform: "client"`」的 workaround 继续有效；文档状态由「0.1.7-rc.2 上定位」改为「截至 0.2.0-rc.1 仍未修复」。

- **修正失效的文档引用与陈旧用例数**：`settings-install.test.mjs` 曾指向仓库中并不存在的 `docs/dsh-0.1.5-rc2-to-0.1.7-rc1-research.md`，已改为描述真实证据（`dsh-settings` 的 `describe()`）；`RELEASING.md` / `DEVELOPMENT.md` 里写死的用例数（92）早已过期，改为「看 `fail 0` 且 `pass` == `tests`」——该数字已漂移四次（92 → 112 → 116 → 120 → 128），写死必然再次过期。

## 2.0.7 (2026-09-26)

### Fixed

- **真机报告：「切换出去之后还是之前的状态」——保存保持随卡片卸载丢失**。2.0.6 的「保存保持」放在组件 ref 里，用户离开 Plugins 页即卸载、保持随之死亡；回来重挂的卡片从**仍滞后的 mirror** 播种，删除的路由又回来了。
  修复：**保持提升到 scope 层**（插件生命周期，不随卡片卸载）。scope 新增 `savedForm()/setSavedForm()/clearSavedForm()`；重挂的卡片**播种优先用保存的表单**（从 held 路由重建完整分节，含 effort 折叠规则），mirror 与保存一致前 re-seed 一律拒绝；收敛轮询改为读 scope 上的 held，**跨卸载存活**，收敛即释放。
  测试基建同步修复一个真缺陷：测试沙箱里 bundle 在 factory 时一次性捕获 `React`，第二次挂载的 hooks 全写进首个 double 的 cells——用 Proxy 转发到当前挂载的 double 后，删除/保存类交互测试才真正驱动了被测组件。

## 2.0.6 (2026-09-26)

### Fixed

- **真机报告：「删掉一个路由，保存，删掉的那个又出现了」**。保存不再报错了（2.0.5 的滞后接受生效），但删除的路由会复活。机制已用沙箱复现钉死：写入**确实落盘**（patch 与草稿一致），但 describe mirror 在保存后仍返回旧文档，**re-seed 效应用旧值覆盖了刚保存的表单**——被删除的路由此复活。沙箱对照证明：宿主行为正常时路由不复活，复活只发生在 mirror 滞后时。
  修复（两条互补）：
  1. **保存后设「保持」**：re-seed 效应从此只接受与刚保存的表单**一致**的 mirror 值；不一致（滞后）时拒绝用它覆盖表单，杜绝复活。
  2. **后台收敛轮询**：滞后接受后有界地持续重读 mirror（20 次 × 500ms），一旦它与保存值一致即释放保持、恢复正常同步；始终不一致则表单保持已保存的真值（patch 即真值），并在 console 留 warn。
  回归测试两个：mirror 永不收敛时删除不复活；mirror 有限次重读后收敛时，全程不复活且最终同步。

## 2.0.5 (2026-09-26)

### Fixed

- **真机实锤的最终根因：写入成功了，是回读校验把它误报成失败**。带着 2.0.5 的取证报错在真机复现，三条铁证拼出完整图景：
  ① `write=atomic` 且无 `:refused=` —— 原子写入**被宿主接受**；
  ② profile patch 的 mtime 正是点击保存的那一秒，内容与草稿**逐字段一致** —— **写入已落盘**；
  ③ 报错里 `rev=2`（revision 已前进）但 `got=` 仍是旧值 —— describe **mirror 在整个重试窗口内一直返回旧文档**。
  即「已接受的写入 ⟹ 必然落盘」（`configEditor.edit()` 只有在 patch 写盘且 Loader 完成调和后才 resolve；任何失败都会抛错并让 `mutate()` 返回 `false` 走 `:refused=` 路径），而严格六字段回读等值校验把 mirror 的滞后当成了保存失败——这正是 `notApplied:ready:writable=true` 的全部真相。
  修复：**已接受的写入 ⟹ 报告保存成功**，表单从草稿重置；回读重试保留（快速收敛时用存量真值校准），最终仍不匹配时取草稿为真值并在 console 留 warn。原有的 revision-change 重播种效应会在 mirror 追上后把显示收敛到宿主实际保存的内容。

- **revision 栅栏拒绝现在会重试一次**（同一次保存的另一条硬化）。用真实宿主代码复现了机制：`configEditor.edit()` 先 `reconcileProfilePatches()`（重建条目 fiber → revision 由 `entry.fiber.uid` 派生而变化）再做 revision 检查，携带旧 revision 的写入会被 `SettingsConflictError` 拒绝、`ConfigFormController.mutate()` 回 `false`。控制器在返回 `false` 前已调 `recover() → mirror.load()` 折入新鲜 revision，因此**紧接着的重试必然携带正确 revision 并落盘**；第二次仍被拒才报错。同时把一次保存从六次独立 `set()` 合并为**一次原子 `mutate(ops)`**（六个 op 一笔事务、一个 revision）。

### Changed

- **失败报告自带完整取证**：`notApplied` 报错附带 `scope 状态 + writable + mirror revision + 写入路径(atomic/sequential) + 逐字段差异(got/exp)`。正是这套取证让最终根因在真机上一次定位（2.0.4 及之前只有一个笼统的 scope 状态）。
- **设置卡常显 `[diag <build>]` 诊断行**（mirror 状态、绑定命名空间、scope 状态、revision、构建标记）。之前它只在 `!writable || status!=="ready"` 时显示——恰好把最需要它的故障窗口藏掉了。构建标记（`DSM_CLIENT_BUILD`）用于确认页面实际运行的 client bundle；宿主在启动时快照 bundle，排查期间每次修改 client.js 必须递增它。

### Testing

- 全量 **112 项通过**（+4）。新增用例都驱动**真实注册卡片 + 真实 `persistDefaultModels`**（从注入的 slot face 捕获，而非桩），对照一个忠实建模 `ConfigFormController` 语义（拒绝先 `recover()` 折入新 revision、接受即折入新值）的控制器：
  ① **栅栏拒绝被重试一次并落盘**；② 慢 reload 被回读重试等过去，不误报；③ **已接受但回读永不收敛的写入报「已保存」而非失败**（真机根因的回归守卫）；④ 真正被拒的写入报错带 rev / write 路径 / `:refused=` 标记，与回读滞后可区分。

## 2.0.4 (2026-09-26)

### Fixed

- **设置卡片保存永久失败（P0）：插件自带的 schemastery 缺 `.volatile()`，整段设置命名空间被宿主静默丢弃**。用户报告的现象是保存时报
  `本机宿主未为此插件提供设置存储（notApplied:unavailable:writable=false），暂时无法保存；请确认插件已在当前 profile 中启用，然后重启 DSH。`——而该插件确实已启用、宿主也确实在服务它，重启与重装都无法改变。
  根因链条（每一环都已用真实宿主代码验证）：
  1. `@deepseek-ai/dsh-settings` 从 Config schema 派生设置面时调用 `volatileForm()`；**没有任何字段带 volatile 标记时它返回 `undefined`，`describe()` 随即 `return []` 丢弃该条目**——插件因此根本不出现在设置命名空间目录里。
  2. 客户端卡片的 scope 从 describe mirror 的这份目录里解析命名空间；目录里没有它，`servedNamespaceNow()` 永远返回 `null`，scope 永不绑定。
  3. 未绑定的 scope 其快照就是字面量 `{ status: "unavailable", value: undefined, writable: false }`，于是保存走完全程后落到
     `notApplied:unavailable:writable=false`——**这正是用户看到的那句话**。
  4. 标记为何没打上：`volatileField()` 只在 `schema.volatile` 是函数时才调用它，而插件 `node_modules` 里实际装的是 **schemastery 3.18.1**，该版本尚无 `volatile()`（3.18.4 才引入）。`package.json` 声明的是 `>=3.18.4`、lockfile 也钉的是 3.18.4，**实际安装树却是 3.18.1**，于是降级分支的恒等 no-op 被当作正常路径执行。
  修复：`volatileField()` 在 `volatile()` 缺失时回退到 `extra("volatile", true)`——3.18.4 的 `volatile()` 本体就是这一句（外加一个重复标记守卫），故该回退在旧构建上语义完全一致、在新构建上仍走原路径。同时把 `@deepseek-ai/schemastery` 依赖下限由 `>=3.18.4` 放宽为 `>=3.18.1`，因为代码已不再依赖 3.18.4 专有方法。
  证据（`SettingsForms.describe()` 与宿主写入门，均为真实宿主代码，对照 git HEAD 的修复前模块）：
  | | 命名空间是否出现在设置目录 | Save（`mutate`）结果 |
  |---|---|---|
  | 修复前 | **0 个（被丢弃）** | `REFUSED -> Plugin entry "dsh-subagent-default-model" has no volatile fields` |
  | 修复后 | 1 个，字段全部可编辑 | `ACCEPTED`，且落盘分节内容正确 |

- **上一条修好后的第二层故障（同一张卡、另一条根因）：`provider` / `model` / `reasoningEffort` 三个字段在「空分节」下被宿主从设置表单里静默剔除**。第一层修复后，保存报错从
  `notApplied:unavailable:writable=false` 变成 **`notApplied:ready:writable=true`**——scope 已 ready 且可写，写入却「没生效」。
  `@deepseek-ai/dsh-settings` 的设置面由 `projectForm()` 逐字段投影，而它会**丢弃任何解析值为 `undefined` 的字段**：

  ```js
  return field === void 0 ? [] : [[key, projectForm(child, field)]];
  ```

  三个字符串字段当初只写了 `z.string()`、**没有 `.default(...)`**，于是空分节下解析为 `undefined`、整条被剔除。后果是卡片读到的 descriptor 里根本没有这三个键：它写进去、回读时该键不存在，于是判定不一致并抛 `notApplied:ready:writable=true`。**一个表单看不见的字段，就是它既写不了也验不了的字段。**
  修复：三者补上 `.default("")`（空串正是本插件各处既有的「未设置 → 继承父会话路由」语义，`defaultModel()` 判的就是 `length > 0`）。
  **作用范围已精确界定**（两种输入都实测过，不夸大）：
  | 分节状态 | 无 `.default("")` | 有 `.default("")` |
  |---|---|---|
  | **空分节**（首次保存、刚装好） | 缺失 **provider, model, reasoningEffort** | 六个齐全 |
  | 已存过值的分节 | 六个齐全（该键已非 `undefined`，`projectForm` 不再剔除） | 六个齐全 |
  也就是说：本缺陷打击的是**首次保存**（以及任何把这三个键清空的路径）；已经存过值以后它不再发作——这正是它难被发现的原因。用户 14:05 那次报错发生在**已有存值**的状态下，因此主要成因见下一条（回读竞态 / 半写入），本缺陷是同一张卡上独立存在的第二个坑。

- **同一次修复：把「一次保存」从六次独立写入合并为一次原子写入，并让回读等待真正落盘**。这一条解释用户 14:05 的报错（该次写入**确实落盘了**：profile patch 的 mtime 与内容都证明六个字段都写进去了）：
  1. **六次独立事务**——卡片原先对六个字段各调一次 `scope.set()`，每笔各自取一次 `expectedRevision`；而 `configEditor.edit()` 会在写入后重建条目 fiber（`dsh-settings` 的 revision 正是由 `entry.fiber.uid` 派生），链中靠后的字段会被 revision 栅栏挡下、`remote.settings.mutate` 回 `ok:false`、`ConfigFormController.mutate()` 返回 **`false`**——旧代码**忽略了这个返回值**，把半写入当成成功。现优先走单次 `mutate(ops)`（服务端把全部 op 收进**一次** `write()`），原子落盘；控制器无原子形态时回退顺序写入，但**在第一个被拒处即中断**。
  2. **回读竞态**——`edit()` 落盘后 Loader 重建 fiber，mirror 要等这次 reload 提交才看得到新文档；旧代码在写 promise 一 resolve 就立刻读快照判定，于是把「已落盘但回读还是旧值」报成 `notApplied:ready:writable=true`。现改为经 scope 的 `refresh()` **强制重读**并在有界次数内重试，再判定。

### Testing

- 全量 **108 项通过**（原 101 项 + 7 项新增守卫）。
- 新增守卫（`plugin/test/settings-install.test.mjs`）：① 无 `volatile()` 的旧构建上 `extra()` 回退必须**真的打上标记**（而非恒等 no-op 直接返回，那正是缺陷形态）；② 有 `volatile()` 时优先走 `volatile()`；③ 两者皆无的字段原样返回，不在模块求值期炸掉；④ **回归守卫**：遍历真实 `Config` 每个字段断言 `meta.volatile === true`；⑤ **每个字段必须声明 `.default(...)`**，并逐个断言那三个空串默认值；⑥ 以空分节解析 schema、解开 volatile 引用后断言**六个键一个不少**（`projectForm` 判的就是这个）。
- 新增守卫（`plugin/test/client-trajectory.test.mjs`）：⑦ scope 必须提供原子写入 `setMany`，且一次保存只产生**一次** `mutate`、op 为宿主要求的 path-addressed 形态；⑧ scope 必须提供 `refresh()` 强制 mirror 重读（否则「已落盘但回读仍是旧值」会被误报）；⑨ 未绑定的 scope 对 `set` 回 `false`、对 `setMany` 回 **`undefined`（绝不谎报成功）**，快照如实报 `unavailable` / `writable: false`。
- **变异验证**（守卫必须能变红）：把 `.default("")` 从 `provider` 去掉 → 2 项测试变红；把 `extra()` 回退改为死代码 → 2 项测试变红；未变异基线 0 失败。模块在每次变异后**逐字节还原**（已断言）。
- 修复前的 `volatile() absence degrades to an identity field` 用例断言的是**缺陷本身**，已按上述替换。

## 2.0.3 (2026-09-26)

### Fixed

- **Windows 全平台受支持（此前存在只在 Windows 上暴露的硬故障）**：`plugin/test/dependency-integrity.test.mjs` 用 `new URL("..", import.meta.url).pathname` 推导插件根目录。Windows 上文件 URL 形如 `file:///C:/...`，其 `pathname` 为 `/C:/Users/...`，经 `path.join` 折成 `\C:\Users\...`——一个不存在的路径，于是 `readFileSync` 在任何断言执行前抛 ENOENT，**整套测试在 Windows 检出上直接死掉**。该缺陷在 macOS/Linux 上不可见（两种写法结果一致），因此只有 Windows 才会暴露。已改为 `fileURLToPath(new URL("..", import.meta.url))`；后者同时也解析 `%20` 等转义，含空格路径（如 `C:\Users\My Project\...`）一并修好。
  新增两条守卫：① 扫描 `lib/`、`scripts/`、`test/` 全部源码，禁止出现 `new URL(...).pathname` / `import.meta.url.pathname`（先剥离注释，避免守卫自身的说明文字自匹配）；② 断言本守卫文件自身确实使用 `fileURLToPath`。已**变异验证**：在 `test/` 放入一个使用 `.pathname` 的文件后该守卫立刻变红。
- **两个开发脚本在 0.1.7 上启动即崩（与平台无关的既有回归）**：`scripts/simulate-retry.mjs` 与 `scripts/verify-mock-failover.mjs` 仍 `import { SettingsProvider } from "@deepseek-ai/dsh-settings"`，而该命名导出在 0.1.7 线已被删除（当前 0.1.7-rc.2 的导出只剩 `SettingsConflictError` / `SettingsForms` / `default` / `redactSecrets`）。两脚本因此抛 `SyntaxError: does not provide an export named 'SettingsProvider'`，一行断言都没跑到。已改用 0.1.7 的设置模型——把配置段**直接**传给 `apply(ctx, config)`（`root.registry.plugin(plugin, config)`），并把配置段由旧的 `{ "subagent-default-model": { … } }` 嵌套形态改为扁平形态。此改动与 2.0.0 起 `test/` 已采用的范式对齐，属测试脚手架未同步的遗漏。
- **`simulate-retry.mjs` 的客户端桩停留在 0.1.6 契约**：修好导入后随即抛 `TypeError: ctx.effect is not a function`——桩里仍在提供已删除的 `settingsScope` 与 `conversationEvents` 服务，缺少 `ctx.effect` 与 `ctx.inject(["configForms"], …)`。已按 `test/client-trajectory.test.mjs` 的现行桩重写（`configForms` 的 `describe`/`get`、`uiConversation.events.register`）。该脚本现已恢复完整链路输出。
- **`verify-mock-failover.mjs` 的成功路径解析错误**：mock 服务器对成功响应默认走 SSE 流式（DSH 默认请求流式），而脚本用 `res.json()` 解析，得到空对象，最后一条断言必然失败。已按 `content-type` 分流：`text/event-stream` 走 `data:` 帧聚合 `delta.content`，`application/json` 走 JSON 解析。

### Changed

- **`npm test` 改为不带 glob 的 `node --test`**（原为 `node --test test/*.test.mjs`）。glob 由 shell 展开：POSIX sh 会展开，Windows 的 cmd/PowerShell 会**原样传入**，于是同一命令在两个平台语义不同。改由 Node 测试运行器自行发现用例后，两平台行为一致（已验证发现结果与显式 glob 完全相同）。
- **`integration.mjs` / `prove.mjs` 改用 `dirname(fileURLToPath(import.meta.url))`**（原为 `import.meta.dirname`）。后者需 Node ≥ 20.11 / 21.2；本次不提升任何运行门槛。
- **CI 增加 `windows-latest` 与 `macos-latest` 矩阵**（原仅 `ubuntu-latest`）。单一 Linux 任务无法捕获平台路径类缺陷——`new URL(...).pathname` 与 `path.join` 在 POSIX 上一致、在 Windows 上分叉，正是本次修掉的故障类别。
- **README（中/英，根目录 + `plugin/`）新增「平台支持」章节**：明确 Windows / macOS / Linux 三平台受支持，给出三平台配置路径对照表，并列明已检查并持续验证的平台面（依赖树跨平台、CRLF 安全、路径解析、测试发现）。根 README 以表格给出结论，`plugin/README` 给出逐条依据。
- **`DEVELOPMENT.md` 新增「平台影响面」检查清单**：此后每次改动都须复盘八个面（路径解析、路径拼接、shell 依赖、测试发现、换行符、依赖树、进程/信号、大小写），并注明 CI 门禁为持续验证手段；同时勘正文档内 macOS 专属写法（`⌘Q` 补 Windows 退出方式、安装路径补 Windows 形态）。

### Testing

- 全量 **92 项通过**（原 90 项 + 2 项新增跨平台守卫）；`integration.mjs` 与 `prove.mjs` 均通过。
- **CRLF 检出验证**：在整仓按 CRLF 重写的副本上跑全套测试，**92/92 通过**——证明按源码文本做断言的用例不依赖行尾（仓库未固定 `core.autocrlf`，Windows 检出即该形态）。
- **脚本恢复验证**：`simulate-retry.mjs` 输出完整五段链路（失败 → 切换 → 帧追加 → 轨迹渲染 → 对话渲染）；`verify-mock-failover.mjs` 对真实 mock 服务器跑通「真实 429 → 插件切换 → 真实 200」全链路。
- **平台守卫变异验证**：向 `test/` 放入使用 `.pathname` 的文件 → 守卫变红并指名该文件；移除后复绿。

## 2.0.2 (2026-09-25)

### Fixed

- **对话流里的「当前/切换/恢复模型」上下文行不可见（P0）：0.1.7 宿主把内置 `context` kind 行从可见对话流里过滤掉了**。`lib/client.js` 的 `chatModelDefinition` 原本写成 `kind: "context"`，复用宿主内置注入行。但 `dsh-client-ui-chat` 的可见性规则 `isVisibleChatNode()` 硬排除 `node.kind === "context"`（注释明写「Exclude system prompts, ordinary Context …」），且分类逻辑对插件注入消息直接归为 `context`。结果：轨迹里能看到那一行，但**对话流主视图里永远不出现**——用户可感的正是「切换/恢复模型提示消失」。
  已把节点 `kind` 改为**自有值** `chat-subagent-model-notice`（`CHAT_MODEL_NODE_KIND`）。该可见性黑名单只列 `system-prompt` / `context` / `permission` 三项，自定义 `kind` 默认可见；`source.kind`（消息来源标识，仍是 `plugin:dsh-subagent-default-model`）与节点 `kind` 是两件事，保持不动。
  注意：光改 `kind` **不够**。宿主按 `entryKey = node.kind` 在 `conversation.chat.node` 这个 **keyed 槽位**运行时分派渲染器；没有占用者的 `kind` 会落到 `ChatNodeSeat` 传入的 `fallback`——一个 `JsonBlock`（标签「unknown surface」+ 节点数据原样 JSON）。也就是说，不配渲染器的话，不可见会变成**对话流里出现一行原始 JSON**，比不可见更糟。
  故同步新增自有渲染器 `SubagentModelNoticeRow`（经 `registerSubagentModelNotice()` 注册到 `conversation.chat.node`，`key: CHAT_MODEL_NODE_KIND`，并声明 `locale:` 以收到字典）：折叠态只显示行头（圆点 + 「上下文注入 · dsh-subagent-default-model」+ summary），点开才渲染 `<pre>` 完整内容；新增 `.dsm-notice-*` 样式与 zh/en 的 `row.noticeLabel`；`trajectory` 侧不受此影响（该黑名单只在 ui-chat）。
  旧注释曾写「复用内置注入行（ContextMessageNodeView）」——其复用目标在 0.1.7 已不存在，已一并勘正。

### Testing

- 新增 3 个契约用例（`plugin/test/client-trajectory.test.mjs`）：① `buildViewNode` 产出的 `kind` 必须是自有值、绝不能是宿主的 `"context"`，且 `source.kind` 保持 `plugin:dsh-subagent-default-model`；② `conversation.chat.node` 槽位恰好注册一个渲染器、`key` 必须等于节点 `kind`、组件必须是函数；③ 渲染器表现——折叠态只显示 summary、不挂载 `<pre>`，点击 toggle 后展开出完整文本且 `aria-expanded` 跟随，并对缺 `content`/`summary` 的节点容错不抛错（此时标签退化为字典 key）。
- 因 `slotRegistrations` 不再只含两张设置卡（又多了聊天渲染器），把原先按位置索引 `slotRegistrations[0]` 的断言改为 `cardRegistrations()` 按槽位名（`plugins.`）过滤，避免断言错认贡献。
- 均**变异验证**过：把 `kind` 改回 `"context"`、或把渲染器注册删掉，上面三条立刻变红，还原即全绿。全量 **90 项通过**。

## 2.0.1 (2026-09-25)

### Fixed

- **设置卡的「保存」按钮永久灰着、点不动（P0）：命名空间在 `apply` 期只探测一次，落空后永不重探**。`lib/client.js` 原本写作 `subagentScope = forms.get(subagentEntryIdOf(forms))` —— 一次性的 `get()`。但 `configForms` 的 describe mirror 是**异步加载**的（`mirror.ensure()`），`apply` 跑的时候 `view` 往往还不存在；此时 `subagentEntryIdOf` 看不到任何命名空间，只能回落到**声明条目 id** `dsh-subagent-default-model`，而桌面宿主实际服务的是 **`include:dsh-subagent-default-model`**。
  绑定错命名空间后，宿主的 `ConfigFormController.derive()` 找不到对应 `view`，把表单停在 `status: 'unavailable'`（**静默，不报错**），而 `derive()` 只在 mirror 变化时重跑——**而作用域早已被捕获，于是永远停在 unavailable**。卡片的 `saveDisabled` 含 `snap.status !== "ready"`，因此保存按钮**永久禁用**；同时因 `value` 为 undefined，卡片还会退化成「尚未指定默认模型」的空态。
  已改为 0.1.7 的官方范式 **`configForms.whileServed([...], (served) => …)`**：命名空间**进入 mirror 时**才注册贡献，并把宿主实际服务的命名空间集合交给回调，据此解析并绑定；命名空间消失时自动卸载贡献。`subagentEntryIdOf(forms, servedNamespaces)` 现优先使用该集合（它正是判定「该注册了」的依据，mirror 可能仍在折叠中），mirror 快照退居其次。
  这是 `remote.session` 那条的**同类第三次**：**「取一次就捕获」在异步就绪的服务上必然出错**。
  诊断与验证（不依赖 Electron）：以宿主 `derive()` 的真实语义构造两类作用域，渲染同一张卡片并触发改动 —— 正确绑定（`ready`）→ `Save disabled = false`（可保存）；错误绑定（`unavailable`）→ `Save disabled = true`（永久禁用）。修复前用一次性 `get()` 恰是后者。

### Testing

- 新增 1 个 **行为级**用例 `cards bind to the namespace the host actually serves when the mirror is late`：mirror 为空时 `apply` 必须**不**绑定任何命名空间、**不**注册卡片；待宿主服务的命名空间出现后，绑定必须落在 `include:<条目 id>` 上并注册两个放置点。
- 改写 `resolves the served settings namespace instead of assuming the bare id`，使其断言 `whileServed` 契约（含 `servedNamespaces.has` 优先与逐次绑定），而不再固定旧的一次性 `get()` 形状。
- 两者均**变异验证**过：把实现改回「`apply` 期一次性探测」后立刻变红，还原即全绿。全量 **86 项通过**。

## 2.0.0 (2026-09-25)

### Breaking

- **宿主最低版本提升至 `@deepseek-ai/dsh >= 0.1.7-rc.1`**（peer 区间收窄为 `>=0.1.7-rc.1 <0.2.0`，全部 8 个 `@deepseek-ai/*` peer 一致）。0.1.7 线删除了本插件此前依赖的三处契约：`@deepseek-ai/dsh-settings` 的 `installSettingsSection` / `settingsNamespace` 命名导出、客户端 `settingsScope` 服务与 `settings.plugin.item` 槽位。依据同族插件 `dsh-ldvh` 的同源调研。

### Changed

- **设置接入迁移到 0.1.7「插件 Config 即设置」模型**：`lib/index.js` 导出 `Config`（字段逐个 `.volatile()`），移除对 `@deepseek-ai/dsh-settings` 的**命名导入**——该导入在 0.1.7 上会导致模块链接期失败、整个宿主插件无法装载，且因 peer 区间「覆盖了该版本」而不会被版本检查拦下（**范围覆盖 ≠ 符号仍存在**）。写入改走 profile patch（经宿主 `configEditor`）。
- **客户端设置面迁移**：硬注入 `settingsScope`（0.1.7 已删除，会让整个客户端插件永不 apply）改为仅硬注入 `slots` / `locale`，`configForms` 改软注入；设置卡从已删除的 `settings.plugin.item` 迁到 `plugins.bundle.config` 与 `plugins.row.config` 双注册。
- **设置卡对齐同族范式**：`view: 'page'` 默认展开、`view: 'summary'` 只渲染一行描述，展开/收起按钮补 `aria-label`。
- **`dsh-client-ui-primitives` 图标族适配**：尺寸数字后缀（`…Outline14`）→ 粗细语义后缀（`…OutlineRegular` / `…Medium`），改为按名探测取第一个可用者并在渲染点兜底——把宿主改名造成的渲染期**硬崩溃**降级为视觉降级。

### Fixed

- **会话整体拒绝加载（P0）：对话流注入行仍用 v3 已废除的消息来源包装 `{ kind: "plugin", plugin: … }`**。会话格式 v4 要求每条落盘消息的 `source.kind` 是**生产者自有**标识（`user` / `tool` / `agent-message` / 插件用 `plugin:<包名>`）；旧的裸 `"plugin"` 包装已在 v4 中废除。厂商迁移器**只在读取** v3 会话时改写（`rewritePluginSource`），**活插件运行时直写**旧形状会绕过迁移、直接撞上 `assertV4MessageSources` 的硬校验并抛
  `format v4 message requires a producer-owned source kind`。
  本插件每次注入模型通知行都带 source，因此**每一轮都触发一次**——真实会话 `session-dbff9280`（cwd `dsh-subagent-default-model`，2026-09-25 16:24）的 `titleInput` 里该报错重复了 **5 次**，整轮运行失败。
  更严重的是失败范围：`assertV4MessageSources` 在**会话被收养（adopt）时扫描全部历史消息槽**，因此**单条坏 source 会让整份会话不可加载**（该会话已无 `session.v4.jsonl.zstd`，仅存一份 projcache 存档，损失不可逆）。
  已把 `lib/client.js` 两处发射点改为自有的 `source: { kind: "plugin:dsh-subagent-default-model", … }`（`form` / `summary` 等附加字段不受影响）。**注意与 `98bf2a7` 的节点 kind 区分**：`source.kind` 是消息来源标识，节点 kind 是渲染分类，二者不可混改。
  回归护栏见 `plugin/test/client-trajectory.test.mjs` 的 `assertProducerOwnedSource`（逐字模拟 `assertV4MessageSources`：拒绝 `{kind:"plugin",plugin:"x"}` / `{kind:""}` / `{}` / `undefined` / `[]`，放行 `{kind:"plugin:dsh-subagent-default-model"}`）。
- **宿主整体装载失败（P0）：依赖树指向已被删除的 `/Applications/DSH Desktop.app`**。`plugin/node_modules/@deepseek-ai/` 下的 `schemastery` / `cordis` / `dsh-settings` 三个条目是**指向旧应用包的符号链接**；应用换成 `DSH NEXT.app` 后这些链接全部悬空，`lib/index.js` 第一行的 `import z from "@deepseek-ai/schemastery"` 直接 `ERR_MODULE_NOT_FOUND`。宿主表现为 `dsh-subagent-default-model (dsh-subagent-default-model): failed to import`，插件**一行都没跑**——而 `npm test` 仍全绿。已删除悬空链接并以 `npm install` 重建为真实目录。判据：`find node_modules -maxdepth 3 -type l ! -exec test -e {} \; -print` 必须为空。
- **devDependency 精确锁定致 `npm install` ERESOLVE**：`@deepseek-ai/dsh-settings` 写死 `0.1.7-rc.1`，而它自身 peer 依赖 `@deepseek-ai/dsh-brand@0.1.7-rc.1`，该包只发布了 `0.1.7-rc.2`，于是干净安装直接失败。这正是本仓 CHANGELOG **1.2.2 已经记过的那条教训**（「此处必须用范围而非精确锁定」）——被 0.1.7 适配时的版本推进重新踩了一次。已改为 `^0.1.7-rc.1`。
- **旧 `settings.yaml` 配置不会随 0.1.7 迁移过来**：0.1.6 及更早，本插件把配置注册为 `~/.dsh/settings.yaml` 的 `subagent-default-model` 段。0.1.7 起该文件在启动时被**一次性导入并改名**为 `settings.yaml.imported`（改名先于首次写入，所以部分导入永不重试），导入按段名**直接当条目 id** 使用，而本插件的条目 id 是 `dsh-subagent-default-model`——于是该段导入失败，宿主日志留 `section subagent-default-model … was not imported into entry subagent-default-model`，`profile/cordis.patch.yml` 里始终没有本插件的 `config:`。**本机实测命中**：旧值仍在 `.imported` 文件中，需手工搬进 profile patch。README / DEVELOPMENT.md 已改为描述 0.1.7 的真实存储位置并写明该陷阱（原文档仍在教用户编辑 `~/.dsh/settings.yaml`）。
- **设置保存必然失败（P0）**：`Config` 未声明 `reasoningEffort`，而设置卡的保存路径每次都写入该键。宿主 `@deepseek-ai/dsh-settings` 的 `write()` 对每个写入路径执行 `Config field "…" is not volatile` 门禁，因此**任何一次保存都被拒绝**——不只是改推理强度，而是整张设置卡存不进去，且界面只显示笼统的「保存失败」。已把 `reasoningEffort` 补为声明字段并标记 volatile；`getSection()` 同步读回该键，否则单模型形态配置的推理强度会被静默忽略。
- **设置卡可能绑定到无人服务的命名空间**：0.1.7 的 `configForms.get()` 对宿主 served-namespace 目录做**精确匹配**，而桌面宿主以 `include:<包名>` 挂载 Loader 条目。绑定错误时 `status: unavailable`、**静默失效不报错**（同 `dsh-ldvh` abb35db、`dsh-connect-workbuddy` 2.0.16 修掉的同一类坑）。现抽为具名 `subagentEntryIdOf(forms)`，按「声明条目 id → `include:<条目 id>` → 包名子串」的顺序匹配，仅在 mirror 未就绪时回落到声明 id。已用真机命名空间 `include:dsh-subagent-default-model` 做端到端绑定验证。
- **回落常量取的是已退役的 0.1.6 段名**：`SUBAGENT_MODEL_SETTINGS_NS` 原为 `"subagent-default-model"`，那是 0.1.6 及更早 `settings.yaml` 独立设置模型里的段名；0.1.7 起命名空间**就是 Loader 条目 id** `"dsh-subagent-default-model"`。mirror 未就绪时按旧名回落会绑定到无人服务的命名空间。已改为条目 id；`lib/index.js` 中被遗留的同名常量（仅声明、从未使用）一并删除——宿主而非插件拥有「条目 id ↔ 命名空间」的映射，插件不该保留第二份。
- **图标回退分支无样式**：`IconChevronDown` 探测全缺失时渲染 `.dsm-plugin-card-caret` 字形，但该类**只有使用点、没有 CSS 规则**。已补规则，并加守卫用例禁止「渲染了却无规则」的类再次出现。
- **设置卡的 Provider / Model 下拉永远为空（P0）：`remote.session` 是异步挂载的服务，插件却在 `apply` 时只取一次**。`lib/client.js` 原写法 `var sessionRemote = ctx.get("remote.session")` 把叶服务**捕获**进变量；而该服务由网关的**异步** `remote.$mount()` 注册（`packages/api/gateway/src/client/index.ts`：`remoteServiceKey(ns)` → `remote.<ns>`，挂载点在 `async $mount` 内）。`apply` 跑的时候网关通常还没挂完 → 捕获到 `undefined` → `loadCatalog` 从此恒返回空数组，**而且因为值是捕获的，之后挂载完成也永远不会重取**。表现就是设置卡能打开、两个下拉却没有任何可选项。
  已改为**每次调用时懒探测**（先 `ctx.get("remote.session")`，再退回 `ctx.get("remote")?.session`），晚到的挂载即可被拾取；网关始终缺失时仍降级为空下拉且不抛错。官方同功能卡片（`ui-settings-subagent`）是把 `'remote','remote.session'` 写进 `inject` 让 Cordis 等待；本插件保持软注入（网关缺失不该扣下整张卡），因此改用重探测达到同样效果。
- **同族坑：`ctx.get()` 不按点号拆分**。Cordis 的 `get(name)` 是整串查表（`this.ctx[symbols.isolate][name]`），`"remote.session"` 之所以成立，是因为网关真的以这个字面量注册了服务（`remote.${namespace}`），不是 `remote` 的嵌套属性访问。所以「带点的服务名」能否解析，只能以**是否有人注册过该整串**为准——按「父对象.子属性」去推断会得到错误结论。
- **Plugins 详情页整块没有配置区（P0）：读取未在 `inject` 声明的服务会抛错，把 `apply` 后半段整段打断**。`lib/client.js` 用 `if (ctx.uiConversation && ctx.uiConversation.events && …)` 这种「守卫写法」读 `ctx.uiConversation`，而它**没有**出现在 `inject` 里。Cordis 对未声明的服务**不返回 `undefined`**，而是抛 `cannot get property "uiConversation" without inject`（Cordis `lib/index.js` 的 service accessor；已用真实 `new Context()` 复现）。因此那个 `&&` 守卫**完全无效**——求值 `ctx.uiConversation` 本身就是抛错点。
  致命之处在于位置：该读取位于 `apply()` **中段**，它一抛，**其后**的 `ctx.inject(["configForms"], …)` 整块——也就是注册设置卡的那段——再也不会执行。于是详情页连配置区外壳都不出现（宿主只在 `ledger.bundles.has(包名)` 时才渲染该区块），且宿主日志只留一行、没有栈。
  已把 `uiConversation` 加进 `inject`（与官方全部 7 个消费者一致：ui-chat / ui-plan / ui-deliverables / ui-open-in-app / ui-settings-account / ui-settings-models / ui-model-selection）。`configForms` 仍走软注入——它本身是可选的，且 `ctx.inject` 正是「等它就绪而不抛错」的 API。
- **同族坑：`ctx.<service>` 的读取必须声明，`ctx.get()` 才是无声明探测**。前者抛错、后者返回 `undefined`。凡「想可选地用一个服务」只能走 `ctx.get` / `ctx.inject`；写成 `if (ctx.foo && …)` 不但拦不住，还会把 `apply` 打断在最坏的位置。
- **「当前供应商/模型」上下文行不再出现（P0）：0.1.7 适配时把 `uiConversation` 从 `inject` 里误删，导致每次 `apply` 都在读它时抛错**。对照本仓 HEAD 可见演进：适配前是 `["slots","locale","settingsScope","remote","remote.session","uiConversation"]`，适配后只剩 `["slots","locale"]` —— `uiConversation` **不在 0.1.7 的删除清单里**（被删的是 `settingsScope`），属误伤。而本轮 §「未声明服务读取会抛错」已证明：读未声明的服务是**抛错**而非返回 undefined，于是 `apply` 在第 610 行中断，其后两个 `events.register` 与设置卡注册全部不执行——用户可感的正是**「切换模型/当前模型的上下文提示消失」**。已把 `uiConversation` 加回 `inject`。
- **同族坑：`ConversationEventRegistry.register` 对重复 `kind` 抛错，必须包进 `ctx.effect`**。我们把两个 conversation 定义**裸调**注册且丢弃 disposer（`conversation Definition "<kind>" is already registered`）。Cordis 在替换 fiber 时会再次执行 `apply`，第二次注册即抛错——修复 `inject` 后它仍会中断 `apply` 后半段（含设置卡）。官方全部消费者（`ui-plan`、`ui-deliverables` …）都写作 `ctx.effect(() => ctx.uiConversation.events.register(def), '…')`，让 Cordis 在重挂前先释放。已按该范式包裹两处。
  注意：**多定义 `match` 同一事件是设计允许的**——`assembler.dispatchInput` 会遍历**所有**定义并逐个 `accept`，不是「先到先得」。因此本插件的 `request/header` 定义与官方 `ui-trajectory` 的同名匹配**不冲突**，可见性问题与匹配竞争无关。
- **客户端半边整体不激活（P0）：`apply` 重复执行时命中宿主 locale 重名抛错**。`lib/client.js` 的 `apply` 在函数最开头无条件调用 `ctx.locale.register("settings.subagentModel", …)`，且**丢弃返回值**。宿主 `@deepseek-ai/dsh-client-locale` 对「命名空间已有该语言」是**抛错**（`locale namespace "…" already has locale "…"`），而 Cordis 在 fiber 被替换时会再次执行 `apply`——于是第二次 apply 在注册设置卡**之前**就抛错。宿主表现为 `web boot: 1 entry did not activate` / `dsh-subagent-default-model: failed`，客户端半边**全部贡献**（设置卡、轨迹行、对话行）都不注册，且宿主日志只留一行，没有栈。
  已按同族 `dsh-ldvh` / `dsh-sub-cli` 的范式把登记包进 `ctx.effect(...)` 并**接住两个 disposer**：Cordis 在重挂前会先释放上一次登记，重入即从干净命名空间开始。
  复现与验证方式（不依赖 Electron）：以真实 `locale` 语义（重名抛错）+ Cordis 语义（effect 在重挂前释放）构造 stub，连跑三次 `apply` —— 修复前 `#1:OK #2:THREW #3:THREW`，修复后 `#1:OK #2:OK #3:OK`。
  **这一条是被「测试全绿」掩盖的第三个 P0**：原测试的 `locale.register` stub 只做字典合并、从不抛错，所以永远测不出只对第一次 apply 成立的登记。

### Notes

- **`npm test` 全绿不能证明宿主能装载**：测试与宿主走的是两条不同的模块解析路径（测试从 `plugin/` 解析，宿主从 profile 经软链解析）。本轮三个 P0 里有**三个**在测试全绿的情况下依然让插件完全不可用。宿主编译期的唯一判据是**真正 import 一次**：`cd ~/.dsh/profiles/<profile> && node --input-type=module -e 'import("<包名>")'`。
- **stub 比被测代码宽松时，测试会给假绿灯**：`locale` 那条 P0 的根因就是 stub 省略了宿主唯一的失败路径（重名抛错）。写 stub 时应**先读宿主实现**再决定放行什么——本次是照 `dsh-client-locale/lib/client.js` 的重名抛错逐字建模后，才复现出来。
- **客户端半边是否真的激活，要按 `failed` / `pending` 区分**：两者都表现为「插件在 Web 上不见了」，但机制相反——`pending (waiting for service: …)` 是硬注入了一个不存在的服务（apply 因为等不到服务而从未运行）；`<id>: failed` 是 apply **跑了但抛错**。查证入口是 `~/Library/Logs/DeepSeek Harness/crash-*-web-boot.log`，它同时给出判据行与 renderer console。
- **改完 `node_modules` 后，已在运行的宿主进程不会重新 import**：它把失败状态留在内存里，`plugin_manager` 反复 enable/disable 都返回同一个 `failed to import`，且不再写新日志。验证修复必须**重启应用**，而不是重试开关。


### Docs

- **安装入口改写**：`dsh plugin --profile desktop add <path>` 在新版桌面壳上会被拒绝（`profile "desktop" is managed exclusively by the Electron application`）。DEVELOPMENT.md 改为走 DSH Desktop 内插件管理 / `plugin_manager` 的 `install_bundle`（target = 插件包绝对路径），并补上三条安装后核对（bundle 列表、软链、`listConfigs` 条目 id）。
- README（中/英，根与包内）配置示例从 `~/.dsh/settings.yaml` 段改为 profile patch 的 `config:` 块，并写明旧文件的一次性导入与段名不匹配陷阱。


### Testing

- `plugin/test/client-trajectory.test.mjs` 新增 5 个契约用例：服务命名空间必须经 `subagentEntryIdOf` 解析且不得裸调 `get(声明id)`、`include:` 前缀命名空间下必须绑定到宿主实际服务的那一个、回落常量必须是 Loader 条目 id 而非遗留段名、`page` 形态默认展开 / `summary` 形态只渲染一行、全部渲染类都必须有 CSS 规则；另加匹配优先级用例（宿主同时服务 `include:<条目id>` 与遗留段名时，精确匹配必须胜出）。
- 新增 `plugin/test/dependency-integrity.test.mjs`（3 项）——把本轮两个 P0 变成测试能拦住的回归：① 依赖软链不得悬空（`lstatSync` 是链接但 `existsSync` 为假即失败）；② 声明的 runtime dependency 必须在 `node_modules` 里存在；③ devDependency 不得是精确预发布锁定（`^\d.*-` 即失败）。两条守卫都用**变异验证**过：重新造一个悬空链接、把 `dsh-settings` 改回 `0.1.7-rc.1`，各自都被对应用例抓住。
- 全量 **85 项通过**（原 63 项 + 设置/图标契约 5 项 + 依赖完整性 3 项 + `apply` 重入契约 3 项 + 模型目录契约 3 项 + 服务声明契约 2 项 + 会话行注册契约 2 项 + 其余 4 项）；`node integration.mjs`（8 项）与 `node prove.mjs`（1 项）同样通过。
- 新增 2 个 **会话行注册契约**用例（`plugin/test/client-trajectory.test.mjs`），针对「上下文提示消失」：① 用一个**重复 `kind` 即抛错**的注册表 stub 模拟宿主语义，断言三次 `apply`（中间执行 fiber teardown）都能把两个定义重新登记上去——修复前第二次即抛 `already registered`；② 静态守卫，要求两处 `ctx.uiConversation.events.register` 都必须写成 `ctx.effect(function () { return ctx.uiConversation.events.register(…) })`。
  同样用**变异验证**过：把两处改回裸调后，上述 2 条立刻变红，改回即全绿。
- 新增 2 个 **服务声明契约**用例（`plugin/test/client-trajectory.test.mjs`），其中一个用**真实 Cordis**（`new Context()` + `root.plugin({ inject })`）跑 `apply`，断言它必须**正常完成**而不是在未声明服务的读取处抛错——这正是「详情页没有配置区」的根因所在。另一个是静态守卫：把客户端源码去掉注释后，凡 `ctx.<service>` 形式的**属性读取**都必须出现在 `inject` 里。
  同样用**变异验证**过：把 `uiConversation` 从 `inject` 拿掉后，上述 3 条（含真实 Cordis 那条）立刻变红，加回即全绿。
- **跨 realm 断言注意**：客户端工厂由 `new Function` 执行，其数组带的是另一个 realm 的 `Array.prototype`，对两个「内容相同但来源不同」的数组用 `assert.deepEqual` 会误报失败（`actual: []` / `expected: []` 却判不等）。相关用例改用 `assert.equal(arr.length, …)` 比较。
- 新增 3 个 **模型目录契约**用例（`plugin/test/client-trajectory.test.mjs`）：① `remote.session` 在 `apply` **之后**才挂载时，`loadCatalog` 必须重探测并取到目录；② 网关**始终缺失**时降级为空数组且不抛错；③ 守卫 `apply` 不得把 `remote.session` 捕获进变量（防止这个 bug 以任何形式复发）。
  同样用**变异验证**过：把 `loadCatalog` 改回「`apply` 时一次性捕获叶服务」的原始写法后，①③ 立刻变红，改回修复版即全绿。
- **跨 realm 断言注意**：客户端工厂由 `new Function` 执行，其数组带的是另一个 realm 的 `Array.prototype`，对两个「内容相同但来源不同」的数组用 `assert.deepEqual` 会误报失败（`actual: []` / `expected: []` 却判不等）。这两条用例改用 `assert.equal(arr.length, 0)` 比较。
- 新增 3 个 **`apply` 重入契约**用例（`plugin/test/client-trajectory.test.mjs`）：① 以真实 `locale` 语义（重名抛错）连跑三次 `apply`，每次先释放上一 fiber 的登记，三次都必须干净登记；② 显式记录边界——宿主若**不**先释放就重挂，仍会抛 `already has locale`（所以登记必须留在 `ctx.effect` 内）；③ 断言 locale 登记确实被 `ctx.effect` 包住（否则 Cordis 无从释放）。
  这 3 项同时用**变异验证**过：把 `lib/client.js` 改回「无条件登记、丢返回值」的原始写法后，①③ 立刻变红，改回修复版即全绿。
- P0 已用**宿主门禁的独立复现**验证：对适配前的 5 字段 `Config` 跑宿主 `isVolatilePath`，`reasoningEffort` 判定为 `not volatile` → 写入抛错；补上该字段后 6 个写入路径全部通过。
- 宿主接缝已逐项在**运行时目录**核对（不是只搜源码）：`agent/request-error`（waterfall）、`agent/request`（waterfall）、`agent/disposed`（emit）三者均存在；已删除的 `agent/session-start` 未被本插件引用；`subagents` 服务的 `start` / `startContinuable` 签名与包装点一致。

## 1.3.0 (2026-09-22)

### Features

- **设置面板预检 `reasoningEffort` 是否被目标模型声明，不匹配时给出红字警告**：当所配 effort 不在目标模型当前声明的 `reasoning.efforts` 内（或该模型**根本没有声明任何 effort**）时，在该路由行内与保存区各显示一条警告，指明具体缺失的档位。选中即时校验，声明补齐后警告自动消失；**保存不被阻止**——供应商目录可能尚未刷新，卡住保存会把用户困在一个暂时性的状态里。
- **警告文案区分「模型未声明任何推理强度」与「未声明指定档位」两种情形**，后者会把档位名插值进文案（`{effort}`）。

### Fixes

- **不再让「effort 不被支持」这类配置错误静默表现为「子代理没有任何上下文」**。此前：所配 effort 不被目标模型接受时，宿主在 `prepareRequest()` 阶段就抛 `UNSUPPORTED_REASONING_EFFORT`，**早于** system prompt 组装与上下文注入，也**早于** `agent/request-error` 瀑布派发。子会话因此只有 11 个事件、`request/header` 与 `system/message` 均为 0——界面上表现为「这个子代理里什么都没有」，父会话只收到一句 `failed before it finished / It left no closing message`；真实错误码只落在会话日志里。实测对照：同一路由在声明补齐后连续 3 次成功（descriptor 逐字一致），确认其成因是**上游供应商目录的能力声明在时间窗口内缺失**，而非本插件注入有误。本插件的确定性缺陷是**从不校验**：`reasoningEffort` 在 schema 层仅校验为字符串，因此界面能选出的值与运行时能接受的值可能在窗口期内不一致。本次在设置面板补上该校验。

### Testing

- `plugin/test/client-trajectory.test.mjs` 新增 13 个用例（9 个纯函数契约 + 4 个面板渲染）：覆盖「声明命中不报」「声明缺该档位报并插值档位名」「模型完全未声明 effort 报」「未配置 effort 不报」「未知 provider/model **不报**」「空 efforts 数组等同未声明」「畸形 catalog 与不完整路由不抛异常」，以及渲染侧断言警告节点确实进入组件树、文案插值已解析（非字面量 `{effort}`）。
- 保守方向**是**被测试保护的：把「未知模型」也判为不支持会同时打挂两个用例（纯函数与渲染各一），已用该变异验证。
- 渲染用例驱动**真实注册的卡片组件**（经 hook 感知的 React 替身展开子组件）而非直接调用纯函数，否则接线丢失不会被发现；已用「让检查返回 null」的变异验证其可捕获性。
- 全部 61 项测试通过（原 48 项 + 新增 13 项）。

## 1.2.3 (2026-09-16)

### Fixes

- **故障转移切换到目标模型时，补上目标条目自己声明的 `reasoningEffort`**：`agent/request` 缝合处原本把继承来的 `reasoningEffort` 丢弃后**不再补值**，于是切换过去的请求仍带着上一条路由的 thinking 模式。对于「thinking 档位必须与 effort 一致」的 provider（pi-ai / anthropic-messages 一类），这会直接返回 `400 invalid thinking type, only be disabled when reasoning effort is none and enabled when reasoning effort is not none`。实测中该错误码为 `INVALID_REQUEST`、**不在**触发列表内，因此**不可重试**：故障转移把池子里所有候选逐个消耗在这个永远不可能成功的请求上，子代理最终失败——**尽管池中配置了健康模型**。现在目标条目声明了 effort 就用它；未声明时保持 `undefined`，由 adapter 解析该模型自身的 `defaultEffort`（或整个省略 reasoning 选项），不再继承目标可能不支持的上游档位。
- **故障转移不再重复选中本次运行已经切换过的池条目**：原 `nextFailoverIndex` 仅按 `count` 计数前进，不记录已尝试项；当无法从 `agent.session.requestContext()` 定位当前路由时（`found < 0`）直接回到 index 0，可能切回刚失败的模型或重复选同一个坏候选，白白消耗配额。现在按 `agent.id` 记录本次运行已切换到的索引集合并跳过它们；仅当全部条目都已尝试（或每次切换都失败）时才回落到普通轮询前进。

### Testing

- `plugin/test/failover.test.mjs` 新增两个回归用例：`applies the target entry's own reasoning effort when switching models`（断言切换产物为 `{ provider: "zzztoken", model: "deepseek-v4-pro", reasoningEffort: "max" }`）与 `does not re-select a pool entry this run already switched to`（三条目池，断言第二次切换落到未尝试过的条目）。前者已用回退验证确认可捕获原缺陷（回退实现即失败），不可静默回退。
- 为已有用例 `drops inherited reasoning effort when switching models` 补充注释，说明其断言仅适用于目标条目**未声明** effort 的情形，避免与新增用例的语义混淆。
- 全部 48 项测试通过（原 46 项 + 新增 2 项）。

## 1.2.2 (2026-09-10)

### Fixes

- **修复 peer 区间不接纳 DSH 0.1.5-rc.1（桌面 2.0.9 捆绑内核）**：原区间 `^0.1.0-rc.6 || ^0.1.1-rc.2 || >=0.1.2-alpha.1 <0.2.0` 在语义化版本预发布规则下**不匹配 `0.1.5-rc.1`**——一个预发布版本只有在同一比较器集合中存在**相同 `major.minor.patch` 元组**且带预发布标识的比较器时才可能被接纳；`>=0.1.2-alpha.1` 的元组是 `0.1.2`，无法为 `0.1.5` 承载预发布。实测在宿主已装 `0.1.5-rc.1`（即 DSH Desktop 2.0.9 的实际运行环境）时，npm 抛 `ERESOLVE overriding peer dependency` 并不满足警告，pnpm/严格模式与依赖审计同样判定不符。新增 `>=0.1.5-alpha.1 <0.2.0` 子句为 0.1.5 线提供同元组承载后，0.1.5-alpha.1 / alpha.2 / rc.1 / rc.2 全部被接纳，同时仍排除 `0.2.x`。
- **devDependencies 基线推进到 0.1.5 线**：`@deepseek-ai/dsh-settings` `0.1.2-rc.1` → `^0.1.5-rc.1`。此处**必须用范围而非精确锁定**：`dsh-settings@0.1.5-rc.1` 自身 peer 依赖 `@deepseek-ai/dsh-brand@^0.1.5-rc.1`，而该包当前只发布了 `0.1.5-rc.2`（`next` 通道），精确锁定 rc.1 会直接 ERESOLVE 装不上。这也印证了内核 0.1.5 线已进入 rc.2 迭代、不宜写死补丁版本。

### Testing

- 新增 `plugin/test/peer-range.test.mjs`：从 `package.json` 读取真实 peer 区间做契约回归，自带预发布感知的 semver 判定（已与官方 `semver` 对 12 个版本逐一比对一致）。断言覆盖：所有 peer 均带 0.1.5 元组承载子句；0.1.0-rc.6 起的全部受支持版本可被接纳（含 `0.1.5-rc.1` 这一回归点）；`0.2.x` 仍被排除；并显式复现原区间拒绝 `0.1.5-rc.1` 的缺陷，使该问题不可静默回退。
- 全部 46 项测试在真实 `0.1.5` 线依赖上通过（含 default-model / failover / settings-install / client-trajectory 集成用例）。

### Compatibility

- 保留对旧宿主的支持：`^0.1.0-rc.6`、`^0.1.1-rc.2`、`>=0.1.2-alpha.1 <0.2.0` 三个原有子句逐字保留，未收窄任何既有可装区间。
- 生成器路径自动选择（`installSettingsSection` 在场则委托、否则走 `settings.installSection` 官方缝）未改动；`0.1.5-rc.1` 捆绑包中两种导出与官方缝均在场，两条路径均可用。

## 1.2.1 (2026-09-06)

### Fixes

- **适配 DSH 0.1.2-alpha.2+ 的 dsh-settings 结构变更**：设置段注册迁移到官方 `settings` 服务缝（`ctx.inject(["settings"], …)` → `settings.installSection`）。`@deepseek-ai/dsh-settings` 自 0.1.2-alpha.2 起移除了独立的 `installSettingsSection` / `settingsNamespace` 导出——纯净 npm cohort 宿主（`@deepseek-ai/dsh` CLI、直跑 `dsh web`、CI）上旧导入会直接模块加载失败；此前仅靠 DSH Desktop 的过渡兼容补丁续命。按模块导出有无自动选择路径：仍有旧导出（0.1.0-rc.6 / 0.1.1-rc.2 / 桌面补丁版）走旧助手，否则走官方缝，声明的 peer 区间 `^0.1.0-rc.6 || ^0.1.1-rc.2 || >=0.1.2-alpha.1 <0.2.0` 全程可装。
- **对话视图跳过 `request/header` 的 `series` reason**：DSH 0.1.2 在后续轮开启新请求系列且配置未变时追加 `reason:"series"` 帧；插件不再为其生成行，避免多轮（continuable/steer）子代理每轮多出一行冗余的「当前供应商/模型」。`initial` / `change` / `resume` 三种提示行为不变。

### Testing

- 新增 `plugin/test/settings-install.test.mjs`：安装路径决策单测（旧助手在场→逐字委托；缺席→官方缝、消费者 ctx 保持 section owner；模块缺失→缝兜底）。
- devDependencies 升级：`@deepseek-ai/dsh-settings` `0.1.0-rc.6` → `0.1.2-rc.1`（纯净版，无旧导出），`@deepseek-ai/cordis` `^4.0.1` → `^4.0.2`——现有 default-model / failover 集成测试现在端到端运行真实官方缝路径。

## 1.2.0 (2026-09-01)

### Features

- **适配 DSH 0.1.2 客户端模型目录接口**：设置卡模型目录从已移除的 `connection.api.llm.models()` 迁移到 `remote.session.modelCatalog()`，继续支持供应商、模型与推理强度下拉选择。
- **设置卡正常路径回归测试**：新增真实 Client bundle 沙箱测试，验证 `settings.plugin.item` 注册、`subagent-default-model` key、Client inject 声明以及 `modelCatalog()` 成功响应解析。

### Fixes

- **恢复插件设置卡显示**：补齐 Client bundle 依赖声明，并将设置卡的运行时服务依赖调整为 `remote.session`，避免旧 API 导致 Plugins 标签页渲染失败。
- **设置注册不再等待 subagents 服务**：Host 设置 namespace 独立注册；`subagents` 服务出现后再安装默认模型包装器，避免服务挂载顺序导致设置卡消失。
- **刷新设置 namespace 目录**：Client 卡片注册后主动刷新 `settingsScope.describe()`，避免社区插件晚注册时被设置页初次读取遗漏。
- **适配 `uiConversation` 服务名**：轨迹和对话模型提示改用 DSH 0.1.2 的 `uiConversation.events` 注册入口。

### Compatibility

- 扩展 `@deepseek-ai/*` peer 范围以覆盖 DSH `0.1.2-alpha.1`，Client peer 均保持 optional，不阻塞独立安装。

## 1.1.1 (2026-08-31)

### Changed

- **模型行文案改为「当前供应商/模型」**: 轨迹视图与对话视图的模型提示行前缀从「子代理模型」改为「当前供应商/模型」（英文同步为 `Current provider/model`），更准确地表达该行展示的是当前请求实际使用的供应商与模型。同步更新测试断言、simulate 脚本与文档示例。

## 1.1.0 (2026-08-31)

### Features

- **轨迹视图显示模型路由**: 子代理每次请求实际用的 provider/model 会显示在**轨迹视图**里——换模型（含 failover 切换）后自动多出一行「子代理模型：`provider/model`」。基于官方 `request/context` 帧（`trajectory-subagent-model` 定义），零宿主改动。
- **对话视图新增模型提示行**: 子代理**对话视图**新增上下文注入行（`chat-subagent-model` 定义，基于官方 `request/header` 帧的 `reason`）：
  - 子代理开始第一句：`子代理模型：provider/model`（写清当前用的供应商与模型）
  - failover 切换成功后：`已切换到：provider/model`（展示现在用的是哪个模型）
  - 会话恢复时：`继续使用：provider/model`
  - 折叠态即可见（`source.summary`），复用 DSH 原生 `ContextInjectionRow`。
- **切换提示文案改为 Provider**: 「连接失败时按队列与策略切换模型」的提示从「需配置 ≥2 个模型」改为「需配置 ≥2 个 Provider」。实测确认：官方重试按 `provider` 记账（`dsh-llm-retry`），同一 Provider 下多模型共享重试配额、第二个模型不重试；**每个模型配独立 Provider 时，各拿满自己的重试次数，全部失败才停**。

### Docs

- 新增 `docs/mock-failover-test.md`：本地 mock 模拟连接失败的完整测试指南（SSE 支持、`MOCK_ALL_FAIL=1` 全失败模式）。
- 新增 `docs/per-model-retry-design.md`：「每个模型独立重试 + 逐个切换 + 全部失败才停」的需求、根因分析（官方重试按 provider 记账）与实现方案；方案 B（每模型一个 provider）已实测通过。

### Testing / Scripts

- 新增 `plugin/test/client-trajectory.test.mjs`：轨迹 + 对话定义的单测（匹配、三种 reason 文案、节点结构、buildViewNode），测试 **36/36 通过**。
- 新增 `plugin/scripts/mock-llm-server.mjs`：本地 OpenAI 兼容 mock，支持 SSE 流式响应与全失败模式。
- 新增 `plugin/scripts/simulate-retry.mjs`：端到端 failover 模拟，输出轨迹/对话视图渲染预览。

## 1.0.0 (2026-08-29)

### Features

- **子代理连接失败自动切换（failover）**: 新增 `failoverEnabled` 复选框（默认勾选），子代理的模型请求遇到限流（RATE_LIMIT）、配额（QUOTA）、服务端/传输错误、空响应时，自动在 `models` 列表内按 `strategy`（轮换/随机）切换模型重试——**仅对 subagent 生效**，主代理循环不受影响。基于官方 `agent/request-error` + `agent/request` 瀑布，与社区的 `dsh-llm-fallback` / `dsh-model-failover` 插件同机制。
- **设置卡片新增复选框**: 设置面板「子代理默认模型」卡片的分配策略下方新增「连接失败时按队列与策略切换模型」复选框，默认勾选，保存后生效。

### Docs

- README 新增「子代理连接失败自动切换」章节，含配置示例与字段说明表。

## 0.3.5 (2026-08-28)

### Added

- **卡片底部「鼓励一下 ★」链接**: 设置卡片底部左侧新增低调灰色小字链接（含五角星），点击在新标签页打开 GitHub 仓库页；零依赖，仅用 CSS + Unicode `★`，不引用任何图标组件
- **文档 `docs/cheer-link.md`**: 独立说明该功能的效果、三步接入法、关键原理与可调参数，供其他插件直接复用

### Changed

- **卡片箭头改为空心宽折线**: 头部箭头从文字三角 `▾` 改为 `@deepseek-ai/dsh-client-ui-primitives` 的 `IconChevronDownOutline14`，与「网页搜索」等内置卡片一致；`.dsm-plugin-card-chevron` 加 `display:inline-flex` 使图标居中

## 0.3.4 (2026-08-26)

### Changed

- **设置卡片 UI 对齐内置插件**: 「子代理默认模型」卡片底部新增「放弃修改」按钮，与「保存」一起放入带顶边框的 footer；按钮样式精确复刻 DSH 内置设置卡片（描边「放弃修改」+ 实心「保存」、`border-radius:8px`、`padding:5px 14px`、禁用 `opacity:.4`）
- **添加模型按钮** 改为与内置一致描边样式
- **分配策略单行**: 「分配策略」标签改用纯文本 + `white-space:nowrap`，与下拉框（`max-width:150px`）同排一行
- **下拉框收窄**: 所有设置下拉与路由输入框 `max-width:220px`（策略行 `150px`），不再撑满整行
- 移除渲染中不再使用的内置 `Button` 引用

### Docs

- 同步 `README.md`、`README.en.md`、`RELEASING.md` 中发布包 `files` 说明（加入 `icons/`）

## 0.3.3 (2026-08-26)

### Features

- **插件卡片图标**: 「子代理默认模型」设置卡片标题前新增 LD（LaoDing）品牌 logo，图标以 data URI 内联，不依赖外部静态资源
- **npm 包图标**: `package.json` 新增 `icon` 字段（128px），`files` 加入 `icons/`，图标随包发布，便于市场与扩展市场识别

### Docs

- **仓库首页重构**: `README.md` 重排为标准开源插件格式，含标题、亮点、工作原理、效果预览、安装、配置、市场收录说明、开发、卸载、许可证
- **发布元数据完善**: `package.json` 补齐 `keywords`、`author`、`repository.directory`、`homepage`、`bugs`、`engines.node`
- 新增 `.github/workflows/ci.yml`（Node 20、`npm ci`、`npm test`、`npm pack --dry-run`）
- 许可证对齐 MIT，版权归属 `LaoDing`

## 0.3.2 (2026-08-24)

### Changed

- **设置面板迁移到「插件配置」**: 设置行从 `settings.general.item`（通用设置）迁移到 `settings.plugin.item`（插件配置），key 为 `subagent-default-model`。新增 `SubagentModelCard` 折叠卡片外壳，默认收起、点击展开，样式与其它可配置插件一致；卡片标题带插件名括号（如「子代理默认模型（dsh-subagent-default-model）」）。
- 文档同步：`README.md`、`plugin/README.md`、`PLUGIN_REQUIREMENTS.md`、`DEVELOPMENT.md` 中的「设置 → 通用设置 → 子代理默认模型」更新为「设置 → 插件配置 → 子代理默认模型」。

## 0.3.1 (2026-08-24)

### Docs

- **README 中英双语双文件**: `README.md` 重写为纯简体中文，新增 `README.en.md` 英文翻译，顶部加语言切换链接；`package.json` 的 `files` 加入 `README.en.md`

## 0.3.0 (2026-08-23)

### Features

- **推理强度选择**: 设置面板每行模型路由新增「推理强度」(Reasoning Strength) 下拉菜单，模型支持时自动加载可选强度（如 `high`/`medium`/`low`），不支持时显示「Default」
- **Host 侧支持**: schema 和 resolve 逻辑透传 `reasoningEffort` 到子代理的 `agentOptions`，覆盖单模型和多模型两种配置模式
- **Web UI 适配**: 设置面板 grid 从 3 列扩展为 4 列，新增中英文 locale 字段

### Fixes

- **序列化兼容**: `normalizeDefaultModels` 修复模型条目缺 `provider` 时继承顶层 provider 的逻辑
- **保存校验**: `serializeDefaultModels` 正确处理 `reasoningEffort` 字段序列化

## 0.2.0 (2026-08-19)

### Features

- 多模型支持：`models` 列表 + `round-robin` / `random` 策略
- 设置热重载：配置变更立即生效，无需重启

## 0.1.1 (2026-08-18)

### Features

- Web 设置面板（插件配置 → 子代理默认模型）
- 保存成功 Toast 通知

## 0.1.0 (2026-08-16)

### Features

- 初始版本：单模型默认注入
- Host 侧 `ctx.subagents` 服务包装（`start` / `startContinuable`）
