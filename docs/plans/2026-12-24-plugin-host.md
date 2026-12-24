# 插件系统：实施方案（交给 Claude Code 执行）

> 装了 superpowers 的话，用 `superpowers:executing-plans` 或 `superpowers:subagent-driven-development` 逐个任务执行；没装就按顺序做，用 `- [ ]` 记进度。

**目标：** 她能装插件。插件放在另一个仓库 `claude-ojousama-plugin`，第一个插件是「一起打游戏」（方案见 [2026-12-24-game-companion.md](2026-12-24-game-companion.md)）。

**做法：** 主仓库只加一层很薄的「插件宿主」：每个插件跑在自己的进程里，通过一小组固定接口让她说话、做表情、给聊天提供上下文。什么时候能开口、多久说一句、全屏躲不躲，都由宿主说了算，插件绕不过去。主仓库里不出现任何一个游戏的名字。

**技术栈：** Electron 44 的 `utilityProcess`、CommonJS、`node tests/*.test.js`。不加新的 npm 依赖。

**先做这份，再做打游戏那份。** 这份做完时，用一个只有几行的示例插件验收，不依赖任何游戏。

## 两个仓库怎么分

| | `claude-ojousama`（主仓库，本方案） | `claude-ojousama-plugin`（新仓库） |
|---|---|---|
| 放什么 | 插件宿主、设置页里的「插件」分页、接口的实现 | 各个插件的代码、台词、测试、游戏模组，`index.json` 目录，接口文档 |
| 谁知道游戏 | 不知道 | 知道 |
| 更新 | 跟着主程序走 | 每个插件有自己的版本号，单独更新 |

新仓库建在主仓库旁边：`D:\Coding\claude-ojousama-plugin`。用户已在 GitHub 建好并拉到本地（目前只有 LICENSE）；地址定为 `SunriseXDXD/claude-ojousama-plugin`，写在 `src/main/plugins/catalog.js` 的常量 `REPO` 里。

## 为什么这样选

| 方案 | 结论 |
|---|---|
| 主进程里直接 `require` 插件 | 不用。插件一个死循环或异常就把她整个拖垮 |
| 沙箱网页（像作品那样） | 不用。读不了游戏日志、起不了下载 |
| **每个插件一个 `utilityProcess`** | **采用。** 2026-12-24 在 Electron 44.11.6（Linux）上试过：68 毫秒启动；插件抛异常只有它自己退出，主程序照常 |

**它不是安全沙箱。** 插件是普通 Node 代码，能读写文件、能联网。所以只从 `REPO` 装，装之前写明它要做什么，并校验每个文件。

## 全局约束

- **不要 commit 或 push**，两个仓库都是，用户自己提交。每做完一个任务就停下，汇报改了哪些文件和测试结果。
- 工作区里有大量未提交的改动，是用户的成果，不要还原或覆盖。
- 遵守根目录 `CLAUDE.md`，尤其是「Behaviour decisions the user asked for」。
- 文案用 `T(zh, en)`；静态 HTML 的中文要在 `src/renderer/i18n.js` 加英文；自称用 `P.me()`。
- 主界面不加新菜单项。入口是「设置」里的一个新分页「插件」。
- 新测试进 `package.json` 的 `test` 链，`src/main/plugins` 加进 `check` 的目录列表；新 IPC 进 `preload.js` 白名单；新设置进 `store.js` 的 `DEFAULTS.settings`，不进 `transfer.js`。
- 没装插件时，启动时间、内存、行为都和现在一样：不起进程、不联网。

**每个任务结束都要跑：** `npm run check`、`npm test`、`node docs/review/repro/smoke.js`。

## 重点留意

1. 插件崩溃或卡死：她照常工作，插件重启几次还不行就停用（任务 1）。
2. 插件话太多，或在开会、专注时开口（任务 2）。
3. 正在回答用户时，插件的台词把回答顶掉（任务 2）。
4. 下载到一半断网，或文件被改过：不能装上半个插件，旧版本要还能用（任务 3）。
5. 插件要的接口版本比主程序新：说清楚「先更新她」，不要直接报错（任务 1）。

---

## 插件接口 v1

一个插件是一个文件夹，最少两个文件。

**`plugin.json`**

```json
{
  "id": "game-companion",
  "version": "0.1.0",
  "api": 1,
  "main": "main.js",
  "name": { "zh": "一起打游戏", "en": "Play together" },
  "description": { "zh": "……", "en": "……" },
  "does": { "zh": ["读杀戮尖塔 2 模组写的决策日志", "从 GitHub 下载你选的模型"], "en": ["…"] },
  "platforms": ["win32", "darwin"],
  "links": ["steam://rungameid/2868840", "https://steamcommunity.com/", "https://github.com/YuuLuo/"],
  "settings": [
    { "key": "talk", "type": "select", "default": "normal", "label": { "zh": "话多话少", "en": "How chatty" }, "options": [{ "value": "quiet", "label": { "zh": "安静", "en": "Quiet" } }] },
    { "key": "overlay", "type": "toggle", "default": true, "label": { "zh": "全屏时也留在画面上", "en": "Stay visible in full screen" } }
  ],
  "commands": [{ "id": "play", "zh": "让她来打一局", "en": "Have her play a run" }]
}
```

`id` 必须匹配 `/^[a-z][a-z0-9-]{1,40}$/`；`main` 是包内相对路径；`settings` 只有 `toggle`、`select` 两种。`does` 会在安装前给用户看。

**`main.js`** 导出 `{ async start(pet), async stop() }`。`pet` 是：

| 成员 | 作用 | 宿主强制的规则 |
|---|---|---|
| `lang`、`character`、`dataDir` | `'zh'\|'en'`；`{ id, name, me }`；插件自己的可写目录 | 换角色时触发 `onCharacter(fn)` |
| `react({ anim, text, ttl, important })` → `'said' \| 'face' \| 'quiet'` | 做表情、说一句 | 见任务 2。说不了就返回 `'face'`（只做了表情）或 `'quiet'`，**不排队补说** |
| `choose({ text, buttons, ttl })` → `id \| null` | 问一句，给按钮 | 最多 3 个按钮；她正忙时直接返回 `null` |
| `comment({ topic, facts, maxAgeMs })` → `string \| null` | 让 AI 内核用她的口气说一句，**并由宿主直接说出来** | `tools:'none'`；每个插件至少隔 2 分钟，每小时最多 10 次；过期就丢掉 |
| `context(text)` | 用户聊天时附上的背景，`''` 清空 | 截到 600 字，标明是数据 |
| `accompany({ processes, overlay } \| null)` | 声明「正在陪用户用这个程序」 | 见任务 2 的全屏和省额度 |
| `running(processes)` → `boolean` | 这些进程有没有窗口开着 | |
| `open(url)` | 打开链接 | 必须以 `links` 里的某一项开头 |
| `settings`、`onSettings(fn)` | 用户在插件页里选的值 | |
| `panel({ status, button, progress })`、`onPanel(fn)` | 插件页上的一行状态、一个按钮、一个进度条 | `button: { id, label, disabled }`，只有一个 |
| `onCommand(fn)` | 用户在聊天里让她做事，如「你来打一把」 | 只有用户亲自说的才会触发 |
| `fetch(url, init)` | 联网，用的是 Electron 的 `net.fetch`，跟着系统代理走 | |
| `log(...)` | 写到插件自己的日志 | 保留最后 200 KB |

接口文档的正本放在新仓库 `docs/api.md`；主仓库 `README.md` 只链接过去。

## 文件分工（主仓库）

| 文件 | 负责什么 |
|---|---|
| `src/main/plugins/manifest.js` | 纯函数：检查 `plugin.json`、版本、平台、路径 |
| `src/main/plugins/host.js` | 起停进程、收发消息、崩溃重启；实现上表的规则 |
| `src/main/plugins/runner.js` | 跑在插件进程里：造 `pet` 对象，加载插件 |
| `src/main/plugins/catalog.js` | 读目录、下载、校验、安装、更新、删除 |
| `tests/plugins.test.js`、`tests/fixtures/plugins/*` | 测试和示例插件 |

---

### 任务 1：起得来，崩不坏

**文件：** 新建 `src/main/plugins/{manifest,host,runner}.js`、`tests/plugins.test.js`、`tests/fixtures/plugins/{hello,crash,hang}/`；改 `package.json`、`src/main/main.js`、`src/main/store.js`。

**接口：**

```js
// manifest.js
API = 1
readManifest(dir, { fs, platform }) // → { ok: true, manifest } | { ok: false, error /* 给用户看的一句话 */ }

// host.js
class PluginHost extends EventEmitter {
  constructor({ root /* userData/plugins */, spawn /* (runner, args, { env }) => 有 postMessage/kill/'message'/'exit' 的进程 */, bridge /* 任务 2 */, state /* 读写 settings.plugins */ })
  async startAll(); async stopAll(); async enable(id); async disable(id)
  view() // → [{ id, name, version, enabled, status: 'running'|'stopped'|'failed', error, manifest, values, panel }]
}
```

设置：`DEFAULTS.settings.plugins = {}`，形如 `{ [id]: { enabled, values, linked /* 开发用的文件夹，可空 */ } }`。

消息：`{ id, call, args }` / `{ id, ok, value | error }`，事件是 `{ event, args }`。`spawn` 由 `main.js` 传入 `utilityProcess.fork`，测试里传 `child_process.fork` 的薄包装；`runner.js` 用 `process.parentPort || process` 收发。

- [x] 写失败的测试：
  - `hello` 插件：`start` 后收到它的 `log('hi')`；`stopAll` 后进程退出，`stop()` 被调用过；3 秒不退就强杀。
  - `crash`：10 分钟内第 1、2、3 次崩溃分别隔 1、5、30 秒重启，第 4 次变成 `failed`，不再重启；其他插件不受影响。
  - `hang`（`start` 不返回）：10 秒后算失败并杀掉。
  - 插件进程的环境变量里没有名字含 `KEY`、`TOKEN`、`SECRET`、`PASSWORD` 的项。
  - `api: 2`：错误是「这个插件需要更新版本的她，先更新主程序」；平台不符、`id` 不合法、`main` 里有 `..`、JSON 损坏，各有一句能看懂的错误。
  - `settings.plugins` 是空的时，`spawn` 一次也不调用。
- [x] 运行，确认失败；实现；运行，确认通过。`before-quit` 时调 `stopAll()`。

### 任务 2：规矩由宿主定

**文件：** 改 `src/main/main.js`、`brain.js`、`etiquette.js`、`persona.js`；测试加进 `tests/plugins.test.js`、`tests/main.test.js`、`tests/etiquette.test.js`、`tests/persona.test.js`。

**接口：** `main.js` 提供 `bridge = { react, choose, comment, context, accompany, running, open }`，每个函数第一个参数都是插件 `id`。`Brain` 的控制器多一个 `accompanying()`，返回 `{ processes, overlay } | null`。

- [x] **能不能开口。** `etiquette.js` 的 `NEEDS` 加 `plugin: ['onboarded', 'meeting', 'focus']`，`CHECKS` 加 `meeting: (c) => !c.meeting`；`may()` 传入 `meeting: !!(brain && brain.quiet)`。开会、番茄钟专注时不出声；安静时段照常，因为是用户自己开着的插件。测试：安静时段 `plugin` 为真、`talk` 为假；开会时 `plugin` 为假。
- [x] **不打断。** `state.chatRun`、`state.askOpen`、`state.inputOpen`、`state.dragging` 任一为真，只做表情。说话用 `say(text, { ttl, board: false, kind: 'passing' })`，`ttl` 限在 2–8 秒，`text` 截到 80 字，先过 `P.humanize`；不进聊天记录，不计入 `brain.noteSpoke()`。测试：正在回答时插件说话，回答的气泡不被替换，返回 `'face'`。
- [x] **不刷屏。** 每个插件两句话至少隔 6 秒，两个表情至少隔 3 秒。这是底线，插件自己可以更克制。带 `important` 的不受 6 秒限制（给输赢这种时刻用），但 10 分钟内最多 3 次，多出来的按普通的算。测试：1 秒内调 10 次 `react`，只说 1 句；再来一次 `important`，能说；第 4 次 `important` 不能。
- [x] **全屏不躲。** `brain.handleFullscreen`：`accompanying()` 的 `overlay` 为真，且前台进程在它的 `processes` 里时，`want` 为假。`applyFullscreenLayer` 的 `over` 也算上它，只在开始和结束时各调一次（macOS 上切换会闪一下）。测试：陪着的程序全屏时 `setHidden(true)` 不被调用；这时切到全屏视频，照旧躲起来。
- [x] **省额度。** 前台是陪着的程序时，跳过 `errorScan`、`switchLook`、`periodicLook`、`idleAction`。测试：这期间 `autoLook` 一次也不调用；切到别的窗口就恢复。用户自己勾了对话框下面的「看屏幕」不受影响。
- [x] **AI 点评。** `comment` 仿照 `remark()`：单独的会话 `pet.pluginSessions[id]`，满 8 次换新；提示词 `P.pluginPrompt({ topic, facts, said })`，要求 30 字以内、只说一句、不念数字、不给建议清单，`facts` 标明是数据。`remarkRun` 或 `chatRun` 正在跑就返回 `null`。回来时超过 `maxAgeMs`（默认 20 秒）就丢掉。失败只写日志，不弹气泡。测试：过期的点评不出现；失败时聊天和气泡都没有错误文字；一小时内第 11 次直接返回 `null`、不起进程。
- [x] **能聊。** `P.contextBlock` 加 `plugins`，每个插件一行「正在一起：……」。测试：没有内容时没有这一行；内容里的 `</pet-context>` 被处理掉（用 `src/main/sights.js` 里 `quote` 的写法，提出来共用）。
- [x] **聊天里叫得动。** 已启用插件的 `commands` 写进动作说明：`{"action":"plugin","id":"…","command":"…"}`。只有用户亲自发的消息的回复能触发，不进 `SAFE_BG_ACTIONS`。测试：后台任务和主动搭话的回复里带这个动作时被忽略；没启用插件时提示词里没有这一段。

### 任务 3：装、更新、删

**文件：** 新建 `src/main/plugins/catalog.js`；测试加进 `tests/plugins.test.js`。

**接口：**

```js
REPO = 'SunriseXDXD/claude-ojousama-plugin'
class Catalog {
  constructor({ root, fetch, fs })
  async list()                                  // → [{ id, name, description, does, version, api, platforms, bytes, installed, newer }]
  async install(id, { onProgress, signal })     // → { ok: true, version } | { ok: false, error }
  async remove(id, { keepData = true })
}
```

`index.json` 在新仓库的 `main` 分支，由它的 `tools/build-index.js` 生成：

```json
{ "v": 1, "plugins": [{ "id": "game-companion", "version": "0.1.0", "ref": "<40 位 commit>", "path": "plugins/game-companion", "files": [{ "path": "main.js", "bytes": 1234, "sha256": "…" }], "…": "plugin.json 里的展示字段" }] }
```

文件从 `https://raw.githubusercontent.com/<REPO>/<ref>/<path>/<文件>` 一个个下载。这样不用解压库，也不会装到一半新一半旧。

- [ ] 写失败的测试：
  - 正常安装：先下到 `<root>/.tmp-<id>-<随机>`，全部校验通过才改名成 `<root>/<id>`。
  - 任一文件大小或 sha256 不对、断网、取消：临时目录删掉，原来的版本还在、还能启动。
  - `files` 里有 `../x`、绝对路径、反斜杠、超过 200 个文件或合计超过 20 MB：拒绝。
  - 更新：停掉旧进程 → 换文件 → 按原来的开关状态启动；用户的设置值保留。
  - `remove`：默认保留插件的 `dataDir`。
  - `list` 只在打开「插件」分页或点「检查更新」时联网，10 分钟内不重复；不自动更新。
  - 仓库还没建好（404）：显示「插件仓库还没有内容」，不当成错误。
- [ ] 运行，确认失败；实现；确认通过。

### 任务 4：设置里的「插件」分页

**文件：** 改 `src/renderer/panel.html`、`panel.js`、`panel.css`、`i18n.js`、`src/main/preload.js`、`main.js`；测试加进 `tests/panel.test.js`。

`PAGES.settings.tabs` 加 `plugins: T('插件', 'Plugins')`。IPC：`plugins:list`、`plugins:install`、`plugins:remove`、`plugins:enable`、`plugins:set`、`plugins:button`、`plugins:link`。

每个插件一张卡：名字、一句说明、开关、状态行；展开后是它的设置（按 `settings` 画出来）、它的按钮和进度条、「更新到 x.y」「删除」。没装的列在下面，按钮写「安装」。

- 点「安装」先弹一次确认，列出 `does` 的每一条，加一句：「插件是会在你电脑上运行的程序，只装你信得过的。」
- 「从文件夹加载…」放在最下面，给开发插件用：直接从那个文件夹运行，不复制；文件夹里的 `.js`、`.json` 变了就重启它。
- 某个插件出错时，卡片上写人话和「看日志」，不弹气泡。

- [ ] 写失败的测试：两种设置控件都能画、能存；`api` 太新的插件按钮是「先更新她」；中英文都有。
- [ ] 实现，截图看宽窗口和 720 像素窄窗口、昼夜两种玻璃。

### 任务 5：新仓库的骨架

**文件：** 新建 `D:\Coding\claude-ojousama-plugin`（这个文件夹不在主仓库里；不要在里面 commit）：

```
README.md            装法、有哪些插件、怎么写一个
LICENSE              MIT
CLAUDE.md            仓库约定：每个插件自成一体，不引用主仓库的文件；改了插件就改版本号并重建 index.json
package.json         scripts: test、check、index；没有依赖
index.json           由 tools/build-index.js 生成
docs/api.md          接口 v1 的正本
tools/build-index.js 扫 plugins/*，算大小和 sha256；ref 用当前 HEAD
tools/fake-pet.js    测试用的假 pet：记录每次调用，能推进时间
plugins/hello/       示例：打开就打个招呼，做一个表情，一个开关设置
```

- [ ] `build-index.js` 的测试：同样的内容生成同样的结果；工作区有未提交的插件改动时报错退出（否则 `ref` 指向的文件和校验值对不上）；`tests/`、`node_modules`、源码型的 `mods/**/*.cs` 不进 `files`。
- [ ] 用「从文件夹加载…」装上 `hello`，看她打招呼、开关生效、关掉后进程消失。
- [ ] 告诉用户：在 GitHub 新建 `claude-ojousama-plugin`，提交、推送，跑一次 `npm run index` 再提交，之后「插件」分页里就能看到并安装。
- [ ] 更新主仓库的 `README.md`（一小节「插件」）和 `CLAUDE.md`（架构、规则由宿主强制、主仓库不写具体插件）。

## 这次不做

插件商店、第三方仓库、自动更新、插件自带界面或自己的窗口、插件之间互相调用。
