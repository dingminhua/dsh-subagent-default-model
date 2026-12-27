# 本地开发工作流（DSH Desktop + desktop profile）

> 📦 发布流程见 [`RELEASING.md`](RELEASING.md)。

## 一句话原则

**用 `dsh plugin add` 以 `link:` 方式装入 desktop profile，改代码即时生效（重启 DSH Desktop 生效），不复制文件、不重装依赖树。**

## 当前环境

- **运行实例**：DSH Desktop 应用（端口 3081 pocket / 43120 主界面），加载 `~/.dsh/profiles/desktop` profile
- **安装方式**：`dsh plugin --profile desktop add` 走 pnpm `link:` 本地链接——node_modules 里是源码目录的软链，改源码后无需重新安装
- **历史遗留**：旧的 `dev-web.sh` + `web` profile（端口 3080）工作流已废弃并删除，请勿重新引入

## 正确流程

1. **安装（首次/重装）**

   直接用 `dsh plugin` 命令在**新版桌面壳上已不可用**——它会拒绝：

   ```text
   error: profile "desktop" is managed exclusively by the Electron application
   ```

   正确入口是 **DSH Desktop 内的插件管理**（设置 → 插件 → 安装本地包，或让 AI 会话走 `plugin_manager` 工具的 `install_bundle`），target 传**插件包的绝对路径**：

   ```text
   /Users/dmh2002/DshProject/dsh-subagent-default-model/plugin   # macOS / Linux
   C:\Users\<你>\DshProject\dsh-subagent-default-model\plugin     # Windows
   ```

   安装结果等价于把该路径以 `link:` 写进 `~/.dsh/profiles/desktop/package.json` 的 `dependencies`，并 reconcile `dsh.profile.bundles` 列表。以 `link:` 安装不会重装依赖树，**不触发模块双胞胎**。

   安装后核对（宿主实时读回）：

   - `dsh.profile.bundles` 含 `dsh-subagent-default-model`
   - `node_modules/dsh-subagent-default-model` 是指向源码 `plugin/` 的软链
   - `listConfigs name=dsh-subagent-default-model` 返回条目 `id: include:dsh-subagent-default-model`

2. **改代码后**
   ```bash
   # 源码在 plugin/ 下，node_modules 里是 link 软链，直接生效
   # 但 bundle patch 与 host/client 半边在启动时加载，需要整进程重启：
   # 退出 DSH Desktop → 重新打开
   #   macOS：⌘Q     Windows：Alt+F4 或从托盘/任务栏退出
   ```
   `plugin/lib/index.js`（host 半边）改动需重启；`plugin/lib/client.js`（client 半边）在页面刷新后即可重载。

3. **改了 `package.json` 依赖时**
   - 在 desktop profile 里重新 `add` 即可（`link:` 重新解析）
   - 旧文档的 `fix-module-twins.sh` 已不存在，`link:` 安装也不会制造双胞胎，无需处理

## 平台影响面（每次改动都要过的检查）

**Windows 是一等目标平台，不是事后补丁对象。** DSH 桌面壳在 Windows 上分发，任何改动都要先回答「这在 Windows 上是什么行为」，再回答「在 macOS 上是什么行为」。以下清单在每次改动后被复查（CI 的 `windows-latest` 任务覆盖其中可自动化的部分，其余靠评审）：

| 面 | 规则 | 为什么 |
| --- | --- | --- |
| **路径解析** | 一律用 `fileURLToPath(new URL(...))`，禁用 `new URL(...).pathname` | `pathname` 在 Windows 得到 `/C:/...`，`path.join` 会折成不存在的 `\C:\...`；且不解析 `%20` 等转义。该形态在 macOS/Linux 上两者一致，**只在 Windows 暴露** |
| **路径拼接** | 一律 `node:path` 的 `join`/`resolve`/`dirname`，禁止手拼 `/` 或 `\` | 分隔符不同；手拼在 Windows 上会得到混合分隔符并可能失效 |
| **shell 依赖** | 脚本不要依赖 shell 展开（glob、`&&` 之外的语法、`$VAR` 以外的东西） | `test/*.test.mjs` 在 POSIX sh 下展开，在 cmd/PowerShell 下原样传入 |
| **测试发现** | `npm test` 用 `node --test`（不带 glob），由 Node 自行发现 | 与上一条同因；这是当前已采用的形态 |
| **换行符** | 解析源码/文本的断言只做子串匹配，不要基于 `\n` 切行 | Windows 检出可能得到 CRLF（仓库未固定 `core.autocrlf`） |
| **依赖树** | 新增依赖前确认跨平台（含可选原生构建是否在 lockfile 里覆盖 win32） | 本仓在 macOS 上开发，`npm install` 会把平台专属文件固化进 lockfile |
| **进程/信号** | 不假设 POSIX 信号与可执行权限（`chmod`、`SIGTERM`、`/bin/sh`） | Windows 无对应语义 |
| **大小写** | 导入路径与实际文件名大小写一致 | Windows 文件系统不区分大小写，macOS 默认也不区分，**只有 Linux 会失败**——反向同理 |

**CI 门禁**：`.github/workflows/ci.yml` 在 `ubuntu-latest`、`windows-latest`、`macos-latest` 上跑同一套测试。新增脚本或测试时不要绕过 `npm test`，否则该改动在 Windows 上不受验证。

## 宿主版本契约（改 `peerDependencies` 前必读）

DSH 校验 peer 时**不用默认 semver 选项**。`@deepseek-ai/dsh-app-boot` 对每个 `@deepseek-ai/dsh` / `dsh-*` peer 执行：

```js
semver.satisfies(runtimeVersion, range, { includePrerelease: true })
```

`includePrerelease: true` 会**关闭 prerelease 元组规则**，于是上界附近的判定变得反直觉：

| 上界写法 | `0.2.0-rc.1` | `0.2.0`（正式版） | 结论 |
| --- | --- | --- | --- |
| `<0.2.0` | ✅ 放进 | ❌ **拒绝** | 最坏：预发布能装，正式版一发布整个 bundle 被摘 |
| `<0.3.0-0` | ✅ | ✅ | 旧上界：挡住 `0.3.0-rc.1`，宿主升到 0.3.0 后整包被跳过 |
| `<0.4.0` | ✅ | ✅ | 但放进 `0.4.0-rc.1`，超出已验证范围 |
| `<0.4.0-0` | ✅ | ✅ | 旧上界：挡住 `0.4.0-rc.1`，宿主升到 0.4 后整包被跳过 |
| `<0.5.0` | ✅ | ✅ | 但放进 `0.5.0-rc.1`，超出已验证范围 |
| **`<0.5.0-0`** | ✅ | ✅ | 当前采用：0.2.x / 0.3.x / 0.4.x 全放行，`0.5.0-rc.1` 也挡住 |

规则：

- **上界必须带 `-0`**，否则会静默放进下一行的 prerelease。
- **不要为了「只支持 0.1.7」而写 `<0.2.0`**——它挡不住 `0.2.0-rc.1`，却挡住正式的 `0.2.0`。
- 上界写错时宿主**不降级**：`loadProfileDirectory()` 抛错 → 该 bundle 进 `skippedBundles` → stderr 输出 `skipping profile bundle "dsh-subagent-default-model"`，插件本体与设置卡片一起消失。
- `plugin/test/peer-range.test.mjs` 是护栏，**必须与 `package.json` 同步改**；它调用宿主同款的 `semver.satisfies(..., { includePrerelease: true })`，并用手写回退实现做交叉验证（不支持的 `^` / `~` 语法会抛错而非静默返回 `false`）。
- **「应当通过」的版本清单必须对预发布显式列举**：`includePrerelease: true` 让区间放行整条 `0.2.x`，但清单若只写 `0.2.0-rc.2` 与稳定的 `0.2.1`，那么 **真实运行中的 `0.2.1-rc.1` 从未被断言过**。DSH Desktop 0.2.1-rc.1 正是这样的运行时。清单里已补 `0.2.1-rc.1`。**每换一次宿主版本就补一行**——`0.2.1-rc.2`、`0.2.1-rc.3`、`0.2.1-rc.4`、`0.2.1-rc.5` 都是这样补的，规则与代价完全相同。
  - **这条规则已经靠人执行失效过四次**（2.1.5、2.1.6、2.1.8、2.1.10）。清单现已抽成 `ADMITTED_HOST_VERSIONS` 常量，并新增用例「the RUNNING host version must be admitted by the peer range」：它从本机安装的宿主里读出**实际运行版本**并断言它在清单里。**宿主升级而清单没跟上 → 测试直接失败**，不再依赖记性。
  - 该用例只钉住**本机装的那一个**版本。因此一次跨多个 rc 的升级（rc.3 → rc.5）必须**把跳过的 rc.4 一并补上**：否则换到另一台还停在 rc.4 的机器上，同一份已评审的清单会失败。
- 想诚实表达「仅 0.1.7 线」时，正确写法是 `>=0.1.7-rc.1 <0.2.0-0`（同时挡住 `0.2.0-rc.1` 与 `0.2.0`），而不是 `<0.2.0`。

### `peerDependenciesMeta: { optional: true }` 不参与宿主校验

`dsh-app-boot` 的 `unmetRequirements()` **只遍历 `peerDependencies`**，完全忽略 `peerDependenciesMeta`：

```js
for (const [name, range] of Object.entries(dependencies)) {   // ← 只有 peerDependencies
  if (name !== "@deepseek-ai/dsh" && !name.startsWith("@deepseek-ai/dsh-")) continue;
  if (!satisfies(runtimeVersion, range)) unmet[name] = range;
}
```

**含义**：哪怕标了 `optional: true`，client peer 的区间一旦不匹配，**照样挡住整个插件**（bundle 进 `skippedBundles`，设置卡片一起消失）。`optional` 只影响包管理器「是否需要安装」，不影响宿主的版本判定。

因此：

- 想「尽力而为、缺了就降级」的依赖，**不要**放进 `peerDependencies` —— 放进去就等于声明「版本必须匹配」。
- `dsh.client.inject` 已经表达「我需要这些 client 模块」，那才是虚模块（`dsh-client-ui-slots` / `ui-primitives`）的正确声明位置。
- 本插件保留了 client peers（区间覆盖 0.2.x 全线，当前无害），但**新增 client peer 前先想清楚：它真的必须与宿主同版本吗？**

### 校验必须用宿主的调用方式，不是「看起来对」的调用

排查 0.2.1-rc.1 时曾据此得出**错误结论**：用 `semver.satisfies('0.2.1-rc.1', range)`（**漏了** `includePrerelease`）判断得到 `false`，于是误判「peer 区间不匹配、从 npm 安装会被拒」。补上该选项后为 `true`，宿主真实的 `evaluatePluginCompatibility()` 也返回「无未满足要求」。

而同一轮还发现了一个**真实**缺口：版本清单漏了 `0.2.1-rc.1`。

> 判据：**宿主语义要用宿主的调用方式去问**。拿不准就 `import` 宿主真实的那个函数来断言 —— `peer-range.test.mjs` 已加入 `evaluatePluginCompatibility` 直连用例（环境无 DSH 时自动跳过，不成为硬依赖）。

#### 这个「直连用例」曾经又空转了一次（0.2.1-rc.2 排查）

上面那条用例最初用一个**未安装的 npm 包**去读 `app.asar`：

```js
createRequire(import.meta.url).resolve("asar")   // ❌ 本仓没有 asar 依赖
```

`require.resolve` 的 `MODULE_NOT_FOUND` 被外层 `catch` 吞掉，于是**每台机器、每次运行都走 `t.skip`**。这已经修过一轮「静默 `return` 被记为 pass」的陷阱，却漏了同一件事的另一半：**报告为 skip、但从没真正跑过，同样等于没有护栏**——只是它比 pass 更显眼。

现在改为**纯 Node 手写读取 asar**（零依赖）：16 字节前言 + JSON 目录树 + 载荷偏移。

```text
uint32le 4 | uint32le headerSize | uint32le paddedJsonSize | uint32le jsonLength
```

**第四个字段（未补零的 JSON 长度）才是要 `JSON.parse` 的那个**，第三个字段包含尾部补零，直接解析会抛 `Unexpected non-whitespace character after JSON`。这个错在修复过程中真实发生过一次，别凭直觉改回去。

#### 载荷基址是 `8 + headerSize`，不是 `16 + headerSize`（0.2.1-rc.3 排查）

这四个 uint32 **本身就是头部 pickle 的框架**：JSON 目录树从第 16 字节开始，而**载荷**从 `8 + headerSize` 开始。原实现按 `16 + headerSize` 取字节，于是**每个文件都被读偏 8 字节**——开头 8 字节被上一个文件的尾部顶替，末尾 8 字节被截断。

这个错长期没被发现，是因为该读取器唯一的用途是**在文本里搜子串**（`function unmetRequirements(`），读偏的副本照样搜得到。**一旦按 JSON 解析就立刻炸**：

```text
Unexpected token 'e', "e": "@deepseek-ai/dsh", … is not valid JSON
```

0.2.1-rc.3 排查新增的「运行中的宿主版本」用例是第一个**按 JSON 读**它的用例，一上来就踩中（文件真正的开头是 `{`）。判据：**同一个读取器，换一种用法（搜子串 → 解析结构）就可能暴露旧的偏移错误**；修复后仍应验证两类用法都成立。

> 判据：**「跳过」不是「通过」，也不是「验证过」。** 每次看测试结果都要确认那个本该执行的用例出现在 `✔` 而不是 `﹣` 里；它一旦变成 `﹣`，就意味着宿主契约当前**无人在看**。

## 宿主升级流程（每次换宿主版本都走一遍）

「应当通过」的宿主版本清单**已经滞后过六次**（2.1.5、2.1.6、2.1.8、2.1.10、rc.3、rc.5 各一次），每次都是「宿主先升级、清单靠人记得补」。所以现在清单**由宿主自己核对**：

第六次（0.2.2-rc.5）与前几次的不同之处：**连续两次（rc.3、rc.5）都不是靠人发现的**。护栏按设计直接失败（`the running host 0.2.2-rc.5 must be listed in ADMITTED_HOST_VERSIONS`），`node --test` 当场给出红字。这正是加那道自检的目的——但它只覆盖「清单漏了版本号」，**不覆盖契约变化**，所以下面第 2、3 步一步都不能省。

```bash
# 1. 看宿主当前版本（安装包内 @deepseek-ai/dsh 的 package.json）
#    最省事的一条（asar 内不能 ls/cat，但能 node 读）：
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" -e \
  'console.log(require(process.env.DSH_INSTALL_DIR + "/package.json").version)'
# 或直接看 app.asar 内该文件的 version / Info.plist 的 CFBundleShortVersionString

# 2. 补进 ADMITTED_HOST_VERSIONS（plugin/test/peer-range.test.mjs）
#    —— 漏了的话，「the RUNNING host version must be admitted」用例会直接失败
#    —— 跨多个 rc 升级时把跳过的版本也补上（见下）
#    —— 顺手把该文件里「当前运行的宿主是哪个」的注释一并更正

# 3. 逐项核对插件依赖的宿主契约（行号要重新 grep，别抄上一版）
grep -n 'preStep\|buildRequest\|inbox.claim\|request/context' app.asar 内 dsh-agent-loop/lib/index.js

# 4. 逐包比对发布物，把「契约变了」与「只是版本号变了」分开（见后面的专节）
#    —— 升级指南 docs/upgrade-guide/ 先读一遍，但它不全：0.2.2-rc.2 至今无目录，
#       rc.3 起才补上（只覆盖拒答码与搜索默认值，都不影响本插件）

# 5. 码集对齐 —— 从 2.2.6 起这一步自动跑，不再靠人记得比
npm --prefix plugin test 2>&1 | grep "failover-codes"
#    —— test/failover-codes.test.mjs 解析宿主自己的 LLM_FAILURE_CODES 词表，
#       要求每个码要么在切换集里、要么写进 DELIBERATELY_ABSENT（带理由）
#    —— 宿主加了新码而这边没跟上时，这条用例直接红

# 6. 跑全套测试，确认 fail 0 且 skipped 0
npm --prefix plugin test
```

> 第 6 步看 **`skipped` 也要是 0**。「运行中的宿主」那条用例在找不到安装包时会 `t.skip` 并注册成 skip——skip 不是 pass，它意味着宿主契约当前无人在看。

第 3 步要核对的清单（`0.2.2-rc.5` 实测行号）：

> 表头的 `0.2.1-rc.N` 一律写全称。早先只写 `rc.3` / `rc.5`，与 `0.2.2-rc.3` 撞名，核对时极易看错列。

| 契约 | 0.2.1-rc.3 | 0.2.1-rc.5 | 0.2.2-rc.1 | 0.2.2-rc.2 | 0.2.2-rc.3 | 0.2.2-rc.5 |
| --- | --- | --- | --- | --- | --- | --- |
| `preStep()` / `inbox.claim()` | `:902` / `:906` | `:902` / `:906`（未变） | `:666` / `:670`（**整体上移，且语义变了**） | `:679` / `:683` | `:679` / `:683`（未变） | `:679` / `:683`（未变） |
| `agent/pre-step` 瀑布 | `:909` | `:909`（未变） | `:685` | `:698` | `:698`（未变） | `:698`（未变） |
| `buildRequest()` 定义 | `:1214` | `:1214`（未变） | `:1018` | `:1031` | `:1031`（未变） | `:1031`（未变） |
| `request/context` append | `:1271` | `:1271`（未变） | `:1075` | `:1088` | `:1088`（未变） | `:1088`（未变） |
| `session.requestContext()` | `:1627` | `dsh-session` `:1627`（未变） | `dsh-session` `:1636` | `dsh-session` `:1708` | `dsh-session` `:1708`（未变） | `dsh-session` `:1708`（未变） |
| `subagents.startActivation()` | `:3036` | `dsh-subagent` `:3036`（未变） | `dsh-subagent` `:3051` | `dsh-subagent` `:3018`（**且 spec 被扁平化**） | `dsh-subagent` `:3018`（未变，仍扁平） | `dsh-subagent` `:3018`（未变，仍扁平） |
| `agent/request-error` / `agent/request` | `:1136` / `:1191` | `:1136` / `:1191`（未变） | `:929` / `:994`（`agent/request` **已废弃**） | `:942` / `:1007`（仍未移除，仍派发） | `:942` / `:1007`（未变） | `:942` / `:1007`（未变） |

> 行号是**核对时的快照**，不是契约：它在 0.2.1-rc.1 → rc.2 之间整体下移过，rc.2 → rc.3 → rc.5 之间没有再动，0.2.2-rc.1 → rc.2 之间又整体上移了十几行，**`0.2.2-rc.2` → `rc.3` → `rc.5` 两整列都没动**。每次升级都重新 `grep` 一遍，别照抄上一版。

2.2.3 / 2.2.4 之后插件还额外依赖下面这些，同样要一起核对（`0.2.2-rc.5` 实测；rc.3 与 rc.5 位置相同）：

| 契约 | 位置 |
| --- | --- |
| `agent.model.select()`（故障转移落点） | `dsh-agent/lib/types/model-selection.js:88` |
| `agent.followup()`（切换后自动续跑） | `dsh-agent-loop/lib/index.js:579` |
| `session.deriveMessages()`（注入行跨重启去重） | `dsh-session/lib/index.js:1753` |
| `agent/disposed`（每个子代理的状态清理） | `dsh-agent-loop/lib/index.js:1448` |
| `request/header` 的 `reason`（`initial` / `resume` / `change` / `series`） | `dsh-agent-loop/lib/index.js:1045` / `:1051` / `:1056` |
| 失败码词表（`QUOTA` / `CONTENT_REFUSED` / `CONTEXT_WINDOW_EXCEEDED` / `EMPTY_RESPONSE` / `RATE_LIMIT` / `INVALID_CREDENTIAL` / `STREAM_CLOSED` / `MALFORMED_RESPONSE`） | `dsh-llm/lib/index.js:129` / `:134` / `:135` / `:141` / `:167` / `:147` / `:172` / `:158` |
| `Symbol.for("cordis.original")`（拿到未代理的服务本体） | `cordis/lib/index.js:39`（定义处，非消费点） |

> 失败码与 `cordis.original` 一行 `grep` 找不到不代表契约没了：它们的定义与消费分居两个包。按位置查，别按「关键词零命中」下结论。

> **码集对齐从 2.2.6 起由 `test/failover-codes.test.mjs` 自动看守**，上面第 5 步就是它。这里记录它守的是什么、以及当初是怎么发现的。
>
> `retryChoice` 标记与本插件的切换集**不是同一件事**，但两者的差距就是缺口：`0.2.2-rc.5` 上宿主标了 `retryChoice` 的 8 个码里，`STREAM_CLOSED` 与 `MALFORMED_RESPONSE` 不在插件的切换集里，而两个适配器**确实会抛** `STREAM_CLOSED`（流在 `message_stop` 前断掉：`dsh-llm-deepseek:2096`、`dsh-llm-pi-ai:1688`）。`ACCOUNT_QUOTA` 更隐蔽：它连 `retryChoice` 都没有，但 `dsh-llm-deepseek-account:87` 会把账号额度耗尽的 `QUOTA` 改写成它。
>
> **判据：码集要对「宿主真的会抛什么」负责，不是对「常量表里写了什么」负责。** 也不能只 grep `new LlmError("…", "CODE")` —— 接近一半的码是**动态赋值**的（`HTTP_${status}`、账号适配器的 `QUOTA` 改写），静态 grep 会给出一个干净但错误的答案。护栏因此读的是宿主的 `LLM_FAILURE_CODES` **词表**（完整、含未使用的码），再逐码跑一遍真实监听器确认行为。

### `startActivation(spec)` 的形状是契约的一部分（0.2.2-rc.2 的教训）

**升级时只 `grep` 行号是不够的**：这次 `startActivation` 还在，行号也找到了，但**传进去的对象换了形状**。

```ts
// <= 0.2.2-rc.1 —— 嵌套
interface SubagentActivationSpec {
  provider: string; label: string; childId?: SessionId;
  request: Omit<SubagentStartRequest, 'label' | 'signal'>;  // prompt / parent / agentOptions 在这里
  signal: AbortSignal; delivery: 'parent' | 'caller';
}

// >= 0.2.2-rc.2 —— 扁平（直接 extends SubagentStartRequest）
interface SubagentActivationSpec extends Omit<SubagentStartRequest, 'label' | 'signal'> {
  provider: string; label: string; name?: string; childId?: SessionId;
  signal: AbortSignal; delivery: 'parent' | 'caller';
  // prompt / parent / agentOptions / outputSchema / maxDepth 都在顶层
}
```

**失败模式尤其阴险**：插件读 `spec.request` 拿到 `undefined`，`applyDefaultModelFor` 首行就 `return request` 原样放行——**不抛错、不打日志、测试全绿**，子代理安静地退回继承父路由。而路由可见性那一行仍然正确渲染（它读的是会话自己的 `request/context`），于是界面上「当前供应商/模型」照常显示，只是显示的永远是父路由。

实机判据：派发描述符里 `agentProvider` 等于**父会话**的 provider，而配置池里根本没有这一条。

**修法**：能力探测式读形状（`activationRequestOf`），探测键是 `prompt` 而不是 `request`——`prompt` 在 `SubagentStartRequest` 里必填，顶层有它就是扁平；回写时按原形状还原（扁平则注入后的对象本身就是 spec）。

**这条变更没有升级指南**：`docs/upgrade-guide/` 里没有 `v0.2.2-rc.2` 目录。只能靠逐包 `npm pack` + `diff` 发布物发现，因此**发布物比对是必做项，不是可选优化**。

**夹具必须造真实形状**：旧夹具只造嵌套 spec（`{ request: {...} }`），所以它在 rc.2 上全绿却毫无覆盖。现在 `createHarness(..., { flatSpec: true })` 造扁平形状，5 条用例钉住注入 / 显式优先 / 空配置 / fork 两侧门禁。变异验证：把读法改回 `spec.request`，或回写时不还原扁平形状，都会让其中 2 条失败。

### 跨多个 rc 升级：把跳过的版本也补进清单

「the RUNNING host version」用例只断言**本机装的那一个**版本。因此 rc.3 → rc.5 这种**跳过 rc.4 的升级**，如果只补 `0.2.1-rc.5`，同一份已评审的清单换到一台还停在 `0.2.1-rc.4` 的机器上就会失败——而 rc.4 与 rc.5 的契约早就被同一轮核查覆盖了。

判据：**清单描述的是「本插件已评审过的宿主版本集合」，不是「我这台机器上的那一个」。** 升级路径上跨过的每个版本都要显式列出。

### 事件说删就删：`agent/request-error` → `agent/request-finish`（0.4.0 的教训）

DSH 0.4.0-rc.1 上插件整包被 `incompatible-version` 拒绝（9 条 peer 上界还是 `<0.4.0-0`），放宽后**三项能力里只有两项恢复**：故障转移的监听器挂在 `agent/request-error` 上，而这个事件从 **0.4.0-alpha.1 起被整个删除**——0.4.0 的 `dsh-agent-loop` 里它出现 0 次，改为每次请求结束（**成功也派发**）派发 `agent/request-finish`。

迁移要点（升级指南 `docs/upgrade-guide/v0.3.0-rc.4/agent-request-finish-event/`）：

- 负载换了形状：失败原因从 `payload.failure` 移到 **`payload.reason.failure`**，provider 从 `payload.provider` 移到 **`payload.config.provider`**；`reason.kind` 为 `"error"` 或 `"aborted"` 才是失败，`"stop"` 是成功。
- **成功请求也派发**，所以监听器必须先判 `reason.kind` 再决定是否重试；不判就会把成功请求无限重发。
- 旧宿主（≤ 0.3.x）仍只派发 `agent/request-error`，两种事件在宿主里不会同时出现。插件**同时注册两个监听器**、归一成同一形状交给同一个 `handleFailure()`，并用同一份 `pending` 记账，因此一份代码同时服务 0.3.x 与 0.4.x。
- 本地 `node --test` 跑的是 `plugin/node_modules` 里的旧 devDependencies（0.1.7-rc.2），**模拟的是旧事件**，所以 0.4.0 上的断裂在单测里完全看不见。教训：**「测试全绿」不等于「在新宿主上可用」**，升级后要在真实宿主上核对监听器有没有被调用的机会；`failover.test.mjs` 现已同时覆盖两种事件形状（`dispatchRequestError` 与 `dispatchRequestFinish`）。

### 逐包比对的正确姿势（0.2.1-rc.3 → rc.5、0.2.2-rc.2 → rc.3 实操）

宿主的 `desktop-runtime.json` 列出了本次发布包含的**全部 305 个包**及其精确版本。把 rc.N 与 rc.N+1 的同名包都 `npm pack` 下来做 `diff -rq`，就能把「哪些包真有改动」和「哪些只是版本号变了」分开：

```bash
# 逐包拉取两个版本并比对（跳过 package.json 与 README，只看真实代码）
diff -rq rc-old/pkg rc-new/pkg | grep -v -E 'package\.json differ|README'
```

0.2.1-rc.3 → rc.5 的结果：**305 个包里只有 10 个有真实代码改动**，且全部落在插件未触碰的面上（见 `plugin/CHANGELOG.md` 2.1.10 节）。插件依赖的 `dsh-agent-loop`、`dsh-subagent`、`dsh-tool-subagent`、`dsh-llm`、`dsh-settings`、`dsh-app-boot` 等**逐个文件比对为零改动**。

0.2.2-rc.2 → rc.3 的结果：**只有 11 个包有真实代码改动**，插件依赖面（`core` / `subagent` / `llm` / `settings` / `session` / `boot` 共 57 个文件）**全部只是 `package.json` 版本号**。改动的 11 个包里最贴边的是 `dsh-client-ui-sidebar`（新增 `sidebar.session.action` HOC 槽）与 `dsh-client-ui-workspace`（picker 改 Factory）——本插件都不碰，它只用 `settings.section` / `settings.section.icon` 与 `trajectory` 视图定义。

0.2.2-rc.3 → rc.5 的结果：**10 个包有真实代码改动**（`dsh-web` / `dsh-tool-web` / `dsh-web-search-deepseek` / `dsh-web-deepseek-api` / `dsh-client-ui-settings-web-search` / `dsh-bundle-base` / `dsh-llm` / `dsh-llm-deepseek` / `dsh-experimental-liveshare` / `dsh-tool-cordis`），仍然是网页搜索 + 一个新失败码。`dsh-agent-loop`、`dsh-agent`、`dsh-session`、`dsh-subagent`、`dsh-tool-subagent`、`dsh-settings`、`dsh-app-boot`、`cordis` **八个包全程零改动**。

> 判据：**「版本号变了」不等于「契约变了」，但只有逐文件比对才能把这句话变成结论。** 别用「应该只是版本号」代替比对。
>
> 另一条同源判据（0.2.2-rc.3 核查时踩到）：**关键词零命中不等于契约没了**。`RATE_LIMIT` 这类失败码在 `dsh-agent-loop` 里一行都搜不到，因为它们定义在 `dsh-llm`；`cordis.original` 定义在 `cordis` 包，消费方才在插件里。搜之前先想清楚这个符号**属于哪个包**。
>
> 第三条（0.2.2-rc.5 核查时踩到）：**「包零改动」不等于「行为零变化」**。rc.3 → rc.5 里 `dsh-llm-deepseek-account` 一个字节没动，但它抛的 `ACCOUNT_QUOTA` 从来不在插件的切换集里——这个缺口不是本轮升级造成的，是它一直都在，靠逐包 diff 永远看不出来。**逐包比对找的是「变了什么」，插件自己的码集要对「宿主会抛什么」负责，两件事分开查。**

### 路由在 step 内是固定的：`agent/request` 不能再改 provider/model（0.2.2 的教训）

这是**语义**变更，`diff -rq` 只能告诉你 `dsh-agent-loop` 改了 12 个文件，看不出「哪条契约收紧了」。必须读代码或类型文档。

**变更**：0.2.2 把模型路由从「每次请求由 `agent/request` 瀑布决定」改成「**每个 step 在准备阶段固定**」。

```js
// preStep()：在调用瀑布之前就捕获，之后一路传递，重试也用同一份
const selection = this.model.current();
...
return { ...decision, assembly, selection, toolSet };

// prepareRequest(turn, step, selection, signal)：seed 由这份 selection 拼出
const seedConfig = deepFreeze(structuredClone({ ...controls, ...selection }));
const proposedConfig = await this.dispatch.waterfall("agent/request", ...);
// 新增的硬校验：改了就抛
if (proposedConfig.provider !== selection.provider || proposedConfig.model !== selection.model) throw ...
```

类型文档写得很直白（`dsh-agent/lib/types/runtime-types.d.ts`）：

> `payload.modelSelection` — **captured step selection, retained across retries**
>
> `agent/request` — a replacement may adjust controls but **must keep the provider, model, and reasoning effort selection**. … **@deprecated** … Use `agent.model.select()` before step preparation for model and reasoning choices. **Other per-request control overrides have no replacement API.**

**对插件的影响**：故障转移原本就是「在 `agent/request` 里把 seed 换成池中下一个模型」。在 0.2.2 上这段代码不是「失效」，而是**必然抛错**，把一次额度耗尽变成一句 `agent "X": agent/request proposed … after step preparation fixed …` —— 比原错误更难排查。

**修法**：能力探测 + 双路径，一个构建同时服务新旧宿主。

```js
// agent.model 在 0.2.2 之前不存在，因此这是能力探测而非版本比较
function fixesStepRoute(agent) {
	return typeof agent?.model?.select === "function";
}
```

- **旧宿主**：保持原逻辑（改写 seed 换模型重试）。
- **新宿主**：
  1. 先 `await next()` 让下游（`dsh-llm-retry`）处理。它有回退，**瞬时失败不该换路**——`select()` 会持久化到下一步，重试成功后再换路就是一次无辜的切换。
  2. 下游不重试才说明这条路真的死了：`agent.model.select(next)` 为**下一个 step / turn** 预选健康路由，然后**放行原始错误**（它才说明真实原因）。
  3. 每个 step 最多选一次；`agent/request` 直接 `return next()`，绝不改写。

**必须承认的代价**：0.2.2 上「同一次请求内透明续跑」无法实现——路由在失败的那一步已锁定，`select()` 只影响下一步。所以永久性失败（配额、密钥）会结束当前 turn。这是宿主能力收回，不是实现偷懒；README 与 CHANGELOG 都如实写了。

**测试夹具的教训**：原夹具只驱动 `ctx.waterfall("agent/request", seed)` 并断言返回值变了——它模拟的是**旧宿主的契约**，因此在新宿主上仍然全绿，却完全没覆盖真实的抛错路径。夹具现在有两种 agent：`makeAgent`（无 `agent.model`，旧宿主）与 `makeStepRouteAgent`（有 `agent.model.select`，新宿主）。**当宿主给契约加硬校验时，夹具必须把校验也加进去，否则它只是在自证清白。**

### 派发通道的能力不同，不能一把注入（fork / KV cache 的教训）

插件包装的是 `startActivation(spec)`，而 `spec.provider` 指向的**派发后端能力不同**。宿主的 `SubagentProvider` 上有两个能力字段，意义并不是一回事：

| 字段 | 含义 |
| --- | --- |
| `capabilities.agentOptions` | 这个后端**能不能**接受子代理自带的路由 |
| `inheritsParentContext` | 这个后端的子代理**是不是用父会话日志播种**出来的 |

`fork` 两者都是 `true`，`spawn` 是 `false` / `true`。**只看第一个会做错事**：fork 能接受 `agentOptions`，但它的子代理带着父会话的完整前缀，换路由就让这段前缀的缓存失效。宿主 `dsh-base` 在 fork 工具处写明这是刻意为之：

> Fork omits model selection so provider/model stay equal to the parent and the inherited history remains eligible for KV Cache reuse.

实测代价（一个真实 fork 子代理的首个请求）：`inputTokens: 144185` / `cacheReadTokens: 186`。

**判据：注入前先问后端「你继承父上下文吗」，而不是「你能接受路由吗」。** 现实现：

```js
const entry = ctx.subagents.getProvider(spec.provider);
if (entry?.inheritsParentContext === true && section.applyToForkChildren !== true) return request;
```

**两个反向陷阱都要避开**：

- `getProvider` 返回 `undefined`（自定义 provider）时**必须照旧注入**。把「读不到能力」当成「继承上下文」，会让所有未知后端静默失去功能 —— 这正是 2.1.7 那种「看起来生效、实际没走」的失败。
- 跳过必须**留日志**，否则「配置了却没生效」无从发现；但要**每 provider 每 fiber 只记一次**，否则每次派发都刷一行。

## 不要做的事

- ❌ 重新创建 `dev-web.sh` 或 `web` profile（3080 旧工作流已废弃）
- ❌ 手动把 `plugin/lib` 复制进 node_modules（`link:` 已保证实时同步）
- ❌ 手动在 `~/.dsh/profiles/desktop` 里跑 `pnpm install` 重装整个依赖树
- ❌ 把 peer 上界写成裸 `<0.2.0`（见上一节：挡不住预发布、却挡住正式版）

## 设置命名空间白名单（当前版本已不需要）

旧文档提到需要把 `subagent-default-model` 加入 `WEB_SETTINGS_NAMESPACES` 白名单。较新 DSH 版本（已验证 0.2.1-rc.1）的 `dsh-host-apiproxy` 已移除该白名单机制，`settings.describe` 直接返回全部已注册 namespace，**无需任何 patch**。

## 测试

```bash
npm --prefix plugin test    # 全套单元测试（含跨平台守卫）+ peer 区间护栏；判定看 fail 0
node integration.mjs        # 派发与生命周期集成测试
node prove.mjs              # Cordis traceable-proxy 回归测试
```

> 用例数刻意不写死（已从 92 → 112 → 116 → 120 漂移多次）。判定标准是
> `node --test` 汇总里的 **`fail 0`**，以及 **`pass` 等于 `tests`**。

辅助脚本（本地验证用）：

```bash
npm --prefix plugin run mock       # 启动 mock LLM 服务器（默认 127.0.0.1:8799）
npm --prefix plugin run simulate   # failover 端到端模拟，写入 preview-trajectory-model.html
node plugin/scripts/verify-mock-failover.mjs   # 需先起 mock：真实 429 → 切换 → 真实 200
```

三个平台上的等价执行由 CI 保证；本地在 Windows 上开发时，上述命令在 PowerShell / cmd 中同样可用（不依赖 shell 展开）。

## 测试夹具必须忠于宿主语义（四个真实教训）

**这一节是本仓最贵的一课。** 2.1.1–2.1.4 期间连续三个 P0 缺陷**全都通过全部测试**、却只有**真实运行**才暴露，根因是同一个：**夹具比宿主「宽松」**。夹具是代码，它读起来像在验证真实行为，但它验证的其实是「我理解的宿主」。

规则：**夹具只能在「无法真实构造」的地方替身服务；凡是有明确语义的宿主行为（事件顺序、API 的可变性、生命周期），必须逐条照抄，并注明出处。**

### 案例一：`inbox.claim()` 抽干 inbox，去重判断恒为 false

**缺陷**：每个 step 都重复注入一次路由行。真实会话实测 **1228 步注入 1227 次**（累计 368,052 字符 ≈ 12 万 token）。

**夹具的错**：`makeInbox()` 只实现了 `prepend` / `remove`，**没有 `claim()`**。于是上一步的消息一直躺在 `nextStep` 里，让「inbox 里是否已有同样一行」这个去重判断**看起来有效**。

**宿主的真相**（`dsh-agent-loop`）：`preStep()` 的**第一件事**就是 `inbox.claim()`，而它会**整表抽干**：

```js
claim(target, turn) {
  const claimed = this.mutate("next-step", 0, this.nextStep.length, [], false);
  //                                         ^^^ 全删
```

且这一步发生在 `agent/pre-step` 瀑布**之前** —— 轮到我方监听器时，待处理列表**必然是空的**，去重判断**结构上恒为 false**。

**修法**：去重改为**带外状态**（按 `agent.id` 记录上次注入的文本），不再依赖 inbox 内容；夹具补上 `claim()`，并让 `dispatchPreStep()` 在瀑布前先调用它。

### 案例二：`requestContext()` 是「折叠最新帧」，不是常量

**缺陷**：注入的路由**滞后一步**，模型上下文里出现**互相矛盾的两行**（一行 `glm`、一行 `ds41`）。

**夹具的错**：`makeAgent()` 把 `session.requestContext()` 固化成**常量**：

```js
requestContext: () => ({ provider: "deepseek-official", model: "deepseek-v4-pro" })  // ❌
```

常量意味着**夹具里根本没有路由变化**，注入器读到什么都「对」。

**宿主的真相**（`dsh-session`）：它**折叠**最新一条 `request/context` 事件，文档原文即 *"the latest resolved route metadata"*：

```js
requestContext() {
  if (this.contextFoldSeq < this.log.length) {
    for (const event of this.log.slice(this.contextFoldSeq))
      if (event.type === "request/context") this.contextFold = deepFreeze({ ...event.data })
```

**修法**：夹具改为**可变状态** + `commitRoute()`，由 `dispatchRequest()` 在瀑布结算后提交，与宿主一致。

### 案例三：瀑布顺序就是语义 —— `preStep` 先于 `buildRequest`

**缺陷**：首步读不到路由，回落 `agent.options`（**派发时的意图值**）写成一行猜测，而真实路由当场就变了。

**夹具的错**：驱动顺序是「先 `agent/request`，再 `agent/pre-step`」—— **与宿主相反**。夹具因此永远看不到「请求尚未构建」这个状态。

**宿主的真相**（`dsh-agent-loop`）：每轮迭代是

```text
preStep()       ← 0.2.1-rc.5: :902   （:906 抽干 inbox，:909 调用本插件的注入点）
buildRequest()  ← 0.2.1-rc.5: :1214  （:1075 调用点；:1271 才 append request/context）
```

所以**第一步的 pre-step 执行时，`request/context` 帧尚不存在**。

> 行号是**核对时的快照**，不是契约：它在 0.2.1-rc.1 → rc.2 之间已经整体下移过（`preStep` 定义 `:902`，`buildRequest` 定义 `:1214`），在 **0.2.1-rc.2 → rc.3 之间没有再动**（同一批行号逐个复核过）。每次升级都重新 `grep` 一遍，别照抄上一版。

**修法**：注入只报告**已知为真**的路由，优先级为 ① `session.requestContext()` → ② `agent/request` 瀑布结算后的种子 → ③ **不回落** `agent.options`。第 ③ 条是取舍：**注入行只是对现实的陈述，立刻被推翻的猜测比不说更糟**，故路由已知前保持沉默。

### 案例四：`requestContext()` 在**恢复的会话**上返回上一轮的路由

**缺陷**：子代理被 resume 时，第 1 步（本轮尚未发出任何请求）就被标上**上一轮**的 provider/model。这比被它替换掉的 `agent.options` 种子**更旧** —— 后者至少是本轮的派发意图。

**夹具的错**：`makeAgent()` 造的是**全新会话**，`requestContext()` 初始为 `undefined`。真实宿主恢复会话时（`Session.fromRestore`）把**上一轮的日志当作种子**，而 `requestContext()` 折叠整段日志：

```js
// dsh-session
contextFoldSeq = 0;                       // 从头开始折叠整段 log
requestContext() {
  for (const event of this.log.slice(this.contextFoldSeq))
    if (event.type === "request/context") this.contextFold = deepFreeze({ ...event.data });
```

于是「折叠出旧值」这个状态在夹具里**根本不存在**。实测确认：恢复会话在未发请求前就返回 `{"provider":"glm","model":"old-model"}`。

**修法**：只在**本会话确实被恢复**（`session.header.isSeeded === true`）**且本轮尚未结算过请求**时，不采信折叠值；本轮请求结算后折叠重新可信。夹具增加 `seededFrom` 选项建模恢复会话。

**0.2.1-rc.2 复核**：`isSeeded` 的**含义被放宽了**。宿主的内存内「独占」构造路径（`Session.inner`，`isSeeded: true`）也会置位，而 `Session.fromRestore` 现在**要求** `isSeeded` 必须带显式 seed：

```js
if (this.header.isSeeded && seed === void 0) throw new Error("seeded session requires an explicit constructor seed");
```

所以这个标志不再是「上一轮发过请求」，而是「**本会话继承了一段前缀**」（含显式为空的前缀）。`isStaleFold()` 只看这个标志、不假设上一轮一定请求过——正是这个写法让它在含义放宽后**依然正确**：标志为真就保守地视折叠值为历史。`route-context.test.mjs` 里新增了对应的回归用例，防止有人把标志改严（要求上一轮必须有 `request/context`）或改松。

### 案例五：夹具在 slot 里「无条件放行」，掩盖了恒为 false 的探测

**缺陷**：2.1.16/2.1.17 的 `settings.section` 注册**整段从未执行**。代码里用 `typeof ctx.slots.specOf === "function"` 做能力探测，而 `specOf` 只存在于渲染器的内部 hostFace，**不在 `ctx.slots` 这个公共服务上**。探测恒为 false，注册被跳过，界面上什么都没有、也不报错。

**夹具的错**（两重）：

1. 夹具的 `ctx.slots` **没有 `specOf`**，于是新代码在测试里同样走不到注册分支——测试全绿，但功能从不生效。**夹具缺方法时，被测代码的降级路径就被当成了正常运行。**
2. 夹具的 `inject(name, callback)` **无条件调用回调**，而真实 `slots.inject()` 只在该 slot **已声明**时才调用；未声明时只是等待。

修夹具时还发现第三个问题：夹具**立刻调用** `inject` 回调返回的 disposer，等于「注册完马上释放」——宿主绝不会这样做，disposer 是交给 fiber 在卸载时调用的。

**宿主真相**（`dsh-client-ui-renderer`）：

```js
inject(key, callback) {
  const reconcile = () => {
    const spec = this._core.specDynamic(key);
    if (spec === void 0) return;          // 未声明 → 什么都不做
    const disposeEffect = ctx.effect(callback, ...);
    ...
  };
}
```

**结论（比夹具本身更重要）**：`slots.inject()` **本身就是探测**。在外面再套一层探测不仅多余，还引入新失败点。现在的实现是无条件 `inject`，让宿主决定。

> 这条教训的普遍形式：**探测失败必须往「能用」的方向失败**。写成「探测不到就不注册」，任何探测缺陷都会静默关闭功能；写成「拿不准就注册，让宿主决定」，最坏情况只是宿主忽略一次注册。

### 案例七：往 inbox 里塞消息，永远慢一步（与案例一同一根源的另一面）

**缺陷**：注入给子代理的路由行晚一步到达，两步以内结束的子代理完全看不到。

案例一记的是「`claim()` 会把 inbox 抽干，所以用『队列里还有没有副本』去重恒为 false」。这次的教训是同一行的**另一面**：`claim()` 在 waterfall **之前**运行，所以在 `agent/pre-step` 里 `inbox.prepend("next-step", …)` 的消息，只能被**下一次** `preStep()` 认领。

```js
// preStep()
const claimed = this.inbox.claim(target, position.turn);   // 先抽干 ← 此刻之前的 prepend 已被取走
const decision = await this.dispatch.waterfall("agent/pre-step", { messages: claimed, ... });
```

**正确通道是 `decision.messages`**：它就是本步要发送的列表，而且 `step()` 会把它逐条 append 成 `user/message`，所以「当下可见」与「持久进历史」一次完成：

```js
for (const message of decision.messages) this.session.append("user/message", message, { surfaceOp: "append" });
```

**但这仍不能让它出现在第 1 步**：路由要等本步的请求发出后才有（`request/context`），`preStep` 在它之前。任何「第 1 步就报路由」的实现都只能拿派发时种子去猜，而那正是本项目修过的错标 bug。

> 判据：**注入类需求先问「宿主在哪一刻读取我写入的东西」**，而不是「我在哪一刻写最方便」。写入时机早于读取时机 = 静默晚一步；晚于 = 永远不生效。这两个方向都只能靠读宿主源码确认，读不出来就该写一个探针用例。

### 案例六：把「界面上有东西」当成「新代码生效」

不是夹具问题，但同样花了时间。

2.1.16 之后我在界面里看到过那一项，据此断定探测可用。**但那一项来自重启前加载的旧 bundle**，不是新代码。宿主在启动时快照 client bundle，而页面可能仍持有旧的——所以我看到的可能是上一次构建的产物。

**判据**：判断「新代码是否生效」必须看**只有新代码才有的东西**：

- 构建标记（本仓的 `[diag]` 行里带 `DSM_CLIENT_BUILD`，每次改 `client.js` 都要递增它，正是为此）；
- 或者直接查运行态（`cordis_inspect_query` 看 slot occupants 里有没有你的 id）；
- 而不是「界面上看起来对」。

### 复盘：为什么这些都没被测试拦住

| 案例 | 夹具缺了什么 | 宿主中的对应语义 |
| --- | --- | --- |
| 一 | 没有 `claim()` | `preStep` 开头抽干 inbox |
| 二 | `requestContext` 是常量 | 折叠最新 `request/context` 的可变值 |
| 三 | 瀑布顺序与宿主相反 | `preStep` 先于 `buildRequest` |
| 四 | 只造全新会话 | `Session.fromRestore` 带着上一轮日志回来 |
| 五 | 缺 `specOf`；`inject` 无条件回调 | `inject` 等声明；未声明时不执行 |
| 五 | 立刻调用返回的 disposer | disposer 由 fiber 在卸载时调用 |

前五者是同一个错误的五种形态：**夹具在「宿主会拒绝 / 会变化 / 会有序 / 会带着历史回来 / 会等待声明」的地方一律放行**。

> 案例四尤其值得记住：它是在**修复完成、测试全绿、已经发布**之后，由独立评审根据「宿主会不会带着历史回来」这一问才发现的。前三个案例的修法把「取值的来源」换成了折叠值，但没有问**这个折叠值属于哪一轮**。

### 因此，每个注入/拦截类用例都应回答三个问题

1. **顺序**：宿主在哪一刻调到我？我之前之后各发生了什么？（去读宿主源码行号，别凭印象）
2. **可变性**：我依赖的那个值，宿主中是**常量还是会被改写**？改写者是谁？
3. **边界**：宿主会不会**先清空 / 先消费**我要读的东西？

> 判据：**「若把宿主换成夹具，行为会不同吗？」** 若会，夹具就不合格。
> 三个案例的修正方式都遵循同一条：**不再让代码依赖「夹具恰好保留了什么」，而是让夹具如实复现宿主会做什么。**

## 验证清单（修改后）

1. 重启 DSH Desktop
2. 打开 **设置**（侧边栏底部），左侧导航应出现「子代理默认模型」一项（带 LD 图标，排在 Agent 预设之后）
3. 点开该页，确认自上而下是：一句话总述 → 三条核心用途 → 配置表单 → 折叠的诊断信息
4. 保存后确认 `~/.dsh/profiles/desktop/cordis.patch.yml` 里 `id: dsh-subagent-default-model` 条目的 `config:` 更新
5. 创建一个不带显式 `agentOptions` 的子代理，确认其路由到配置的默认模型

> 第 2 步若看不到该页，**不要靠肉眼反复重启猜**：直接查运行态里 slot 到底有没有你的 id——
> ```text
> cordis_inspect_query  platform=client provider=Slots method=listSubTree  input={"root":"settings.section"}
> ```
> 返回的 `selected.occupants` 就是真答案。没有你的 id = 注册没发生；有但界面没显示 = 渲染层问题。这两者的修法完全不同。

> **宿主只在启动时加载插件一次。** 改动 `lib/` 后必须重启 DSH 才生效 —— 改文件不等于改正在运行的程序。
> 排查时先核对**进程启动时间 vs 文件修改时间**，否则会把「旧代码的行为」误判为新缺陷（本仓实际发生过两次）。

## 历史遗留：旧 settings.yaml 不会被导入

0.1.6 及更早，本插件把配置注册为 `~/.dsh/settings.yaml` 的 `subagent-default-model` 段。0.1.7 起设置模型整体重建，该文件在启动时被**一次性导入并改名**为 `settings.yaml.imported`，此后不再回读。

导入按段名直接当条目 id 用（只有 `ui-developer-tools`/`ui-onboarding`/`shell` 三个历史段有重映射表），而本插件的条目 id 是 `dsh-subagent-default-model`，因此 `subagent-default-model` 段**导入失败**，宿主日志留一条：

```text
[settings-forms] settings: section subagent-default-model of …/settings.yaml.imported was not imported into entry subagent-default-model
```

旧值只留在 `.imported` 文件里，需要手工搬进 profile patch 的 `config:` 块（本仓实际发生过一次，见 CHANGELOG）。
