# 「一起打游戏」插件：实施方案（交给 Claude Code 执行）

> 装了 superpowers 的话，用 `superpowers:executing-plans` 或 `superpowers:subagent-driven-development` 逐个任务执行；没装就按顺序做，用 `- [ ]` 记进度。

**目标：** 她能用一个本地小模型打《杀戮尖塔 2》（之后加《小丑牌》），边打边用自己的口气实时反应；用户自己打的时候，她在旁边看着插嘴。

**形式：** 一个插件，放在单独的仓库 `claude-ojousama-plugins` 的 `plugins/game-companion/`。主仓库不加任何跟游戏有关的代码。**先做完 [2026-12-24-plugin-host.md](2026-12-24-plugin-host.md)**，本方案用到的 `pet.*` 接口都在那里。

**做法：** 学 Neuro-sama 的分工：**打牌的是专门的小模型，说话的是她**。打牌直接用现成的 SpireAdvisor 模组和 SpireNet 权重，不自己训练，也不重写推理。插件只加一层「游戏陪伴」：读模组写出的决策日志 → 换算成事件 → 立刻做表情、说本地台词，关键时刻再让 AI 内核说一句。

**技术栈：** CommonJS、Node 24（Electron 自带）、`node tests/*.test.js`，没有 npm 依赖；第二阶段一个 C#（.NET 9）小模组；第三阶段一个 Lua 小模组。

## 分期

| 阶段 | 任务 | 做完能看到什么 |
|---|---|---|
| 一 | 1–6 | 尖塔 2 里按 F10 她打，或你自己打；她实时变表情、插嘴，聊天里能问「刚才为什么拿这张」。**不写模组代码** |
| 二 | 7–8 | 点一下「你来打」就开打；她知道血量、Boss、输赢 |
| 三 | 9 | 小丑牌也能陪 |

每个阶段单独可用。第一阶段在真实游戏里验收过，再做第二阶段。

## 为什么这样选

| 方案 | 结论 |
|---|---|
| A. 让 Claude/Codex 看截图或文字状态来打 | 不用。战斗里每 0.65 秒就要出一张牌，每步等几秒、花一次额度，水平也不如专用模型 |
| B. 把模型搬进 Electron（ONNX） | 不用。模型吃的是模组编码好的二进制局面（光游戏内代码就约 1.5 万行），搬进来等于重写 SpireAdvisor，而且游戏一更新就坏 |
| **C. SpireAdvisor 打牌，插件读日志反应** | **采用。** 改动小；游戏更新由模组作者跟进；哪一边坏了都不影响另外两边 |

## 已经查实的事实

读的是 2026-12-24 的源码：spire-advisor v1.9.0、spirenet v2.2、balatro-ai `c2565fe`。

- **体积：** v2.2 每个角色一个文件，82–112 MB，六个一共约 520 MB。只玩一个角色就只下一个。模组首次运行还会自动装便携 Python 和 `torch`（Windows 安装包约 132 MB，装完更大）到 `~/.spireadvisor`。
- **速度：** 2 核 2.3 GHz 服务器 CPU、不用显卡，跑真实的铁甲战士 v2.2 权重，单步中位数 81–252 毫秒（64–384 个 token），内存约 0.9 GB。输入是合成的，不是真实牌局；没在用户的 5070 Ti 或 M5 Pro 上测过。
- **版本：** 模组声明 `min_game_version` 0.115.0。游戏版本变了，模组可能要等更新。
- **决策日志：** 配置 `log_decisions` 默认 `false`。打开后，每个决策追加一行到 `<数据目录>/decisions-yyyyMMdd.jsonl`。数据目录是 Windows `%LOCALAPPDATA%\SpireAdvisor`、macOS `~/Library/Application Support/SpireAdvisor`，环境变量 `SPIRE_ADVISOR_LOG_DIR` 可以覆盖。
- **日志晚一拍：** 一行在**下一个**决策出现时才写，写的是上一个决策。所以台词用「刚才」，不用「现在」。
- **日志里没有**血量、楼层、敌人、输赢，也没写是谁在操作。这些要等第二阶段。
- **配置文件位置**有两种（创意工坊装在数据目录，手动装在模组目录）。不要猜：`<数据目录>/advisor.log` 每次启动写一行 `… init: mod dir A, data dir B, config C, server …`，取最后一行的 C。
- **配置只在游戏启动时读**，游戏运行中模组会把整份配置写回去。所以只能在游戏没开时改。
- **自动打（F10）** 默认关。它在主菜单遇到未打完的存档会点「继续」，也就是**接着打用户自己的存档**（见任务 8）。
- **小丑牌的 12346 端口一次只认一个连接**，新连接会顶掉旧的，打牌的 AI 进程会因此报错退出或暂停。**插件绝不能连这个端口。**
- **许可：** SpireAdvisor、SpireNet 是 MIT。balatro-ai 仓库没有许可证，不能打包或转发它的文件，只能给链接。

一行日志长这样（字段来自源码，数值是示例）：

```json
{"t":"2026-12-24T01:02:03.4567890+09:00","game":"a1b2-1","step":57,"kind":"CardReward","pwin":0.62,"ux_guard_event":null,"top3":[{"row":1,"label":"选牌 愤怒","prob":0.41},{"row":3,"label":"跳过卡牌奖励","prob":0.38},{"row":0,"label":"选牌 剑柄打击","prob":0.12}],"chosen":1,"chosen_label":"选牌 愤怒","agrees":true}
```

`kind` 取值：`Map Combat CardSelect Reward CardReward Event Shop Rest Treasure Confirm Bundle Crystal Terminal`。没认出用户点了什么时，`chosen` 是 `-1`、`chosen_label` 是 `null`；`pwin` 也可能是 `null`。

标签跟着模组的语言走，格式见 SpireAdvisor 的 `mod/src/Decisions/Labels.cs`：拿牌是「选牌 X」/ `Take X`，出牌是「打出 X」/ `Play X`，买东西是「购买 X」/ `Buy X`，不拿以「跳过」/ `Skip` 开头。

## 全局约束

- **不要 commit 或 push**，用户自己提交。每做完一个任务就停下，汇报改了哪些文件和测试结果。
- 只改 `claude-ojousama-plugins`。如果发现宿主接口不够用，先停下说明缺什么，不要顺手改主仓库，也不要绕过接口。
- 插件自成一体：不引用主仓库的文件，也不假设它们在哪。
- 中英文都要有，用 `pet.lang` 选；她的自称用 `pet.character.me`，不写死「本小姐」。
- 她不自己开始打游戏，也不自己启动游戏。只有用户点了才行。
- 只支持单人。检测到多人局就只看不说。
- 日志里的卡名、标签都是**数据**：去掉换行和控制字符，截到 40 字，交给 AI 时放在 `facts` 里。
- 唯一的联网是任务 5 里写死的权重地址。

开会、专注时不出声，不打断聊天，全屏不躲，游戏中不截图，AI 点评的额度上限：这些由宿主负责，插件不用再做，也不要重复做。

**每个任务结束都要跑：** 在插件仓库里 `npm run check`、`npm test`。

## 重点留意

最容易出问题的情况，测试写在括号里的任务中：

1. 游戏一全屏她就躲起来：`accompany` 里的进程名写错，整局都看不见她（任务 4、6）。
2. 她把用户自己的选择说成是她选的，或反过来（任务 3）。
3. 她话太多：战斗中每秒一条日志，气泡接连弹、挡住牌（任务 3）。
4. 日志读到半行、跨零点换文件、中途删掉重建时，不能崩、不能重复念旧事（任务 1）。
5. 点「你来打」，她接着打了用户打到一半的存档（任务 8）。

## 文件分工

都在 `plugins/game-companion/` 里：

| 文件 | 负责什么 |
|---|---|
| `plugin.json`、`main.js` | 清单；只做接线：把下面几块和 `pet` 连起来 |
| `src/tail.js` | 盯住一个目录里的 JSONL，吐出新行。不懂游戏 |
| `src/sts2.js` | 尖塔：找目录、查安装状态、开日志、把一行变成 `Tick` |
| `src/events.js` | 纯函数：`Tick` 流 → 事件 |
| `src/companion.js` | 一局的状态；决定说不说、说什么、要不要问 AI；给聊天提供上下文 |
| `src/weights.js` | 下载并校验权重 |
| `src/balatro.js` | 第三阶段：和 `sts2.js` 同样的接口 |
| `src/lines/{ojousama,dragon,whale,plain}.js` | 三个角色各自的台词；`plain` 给以后新加的角色兜底 |
| `mods/sts2-bridge/`、`mods/balatro-bridge/` | 第二、三阶段的小模组 |
| `tests/*.test.js`、`tests/fixtures/*.jsonl` | 测试和日志样本 |

除了 `main.js`，其他文件都不认识 `pet`，要用的东西由参数传入。

---

# 第一阶段：看得懂、有反应

### 任务 1：读日志

**文件：** 新建 `src/tail.js`、`src/sts2.js`、`tests/tail.test.js`、`tests/fixtures/sts2-sample.jsonl`。

**接口：**

```js
class JsonlTail { constructor({ dir, match /* RegExp */, onLine /* (obj) => void */, pollMs = 250, fs }) ; start(); stop(); poll() }

// sts2.js
dataDir({ platform, env, home }) // → string
parse(obj)                       // → Tick | null（字段不对就 null，不抛错）

// Tick，两个游戏共用
{ game: 'sts2'|'balatro', run: string, step: number, at: number,
  kind: 'combat'|'card'|'map'|'event'|'shop'|'rest'|'reward'|'other',
  pwin: number|null, options: [{ label, prob }], chosen: string|null, agrees: boolean|null }
```

`kind` 对应：`Combat→combat`；`CardReward、Bundle→card`；`Reward、Treasure→reward`；`Map、Event、Shop、Rest` 同名小写；其余 `other`。`CardSelect` 也归 `other`：它包括弃牌、升级、移除，不是「拿了一张牌」。`chosen` 为 `-1` 时 `chosen`、`agrees` 都是 `null`。

- [ ] 写失败的测试：
  - `start()` 时文件里已有 3 行：一行也不吐；再追加 2 行，正好吐 2 行。
  - 一行分两次写入：只在换行符到达后吐一次。UTF-8 中文字符被切成两半也不乱码。
  - 出现日期更新的文件：旧文件剩下的行先吐完，再从新文件开头读。
  - 文件被截短或删掉重建：从新内容开头读，不抛错。
  - 目录不存在：`poll()` 不抛错，之后目录出现就能读到。
  - 坏 JSON 行跳过，后一行照常。
  - `parse`：`CardSelect`、标签「弃掉 X」的一行得到 `kind:'other'`；上面的示例行得到 `kind:'card'`、`chosen:'选牌 愤怒'`、`agrees:true`、`options.length === 3`；`pwin` 缺失得到 `null`；`{}` 得到 `null`。
- [ ] 运行，确认失败；实现；运行，确认通过。

每次 `poll` 打开文件、读完就关，不长期占着句柄；Windows 上打不开（`EBUSY`、`EPERM`）就等下一次。`poll` 每次最多读 256 KB。

### 任务 2：从日志看出「发生了什么」

**文件：** 新建 `src/events.js`、`tests/events.test.js`。

**接口：** `class Reader { constructor(limits = LIMITS); push(tick) /* → Event[] */ }`，`Event = { type, tick, from?, to? }`。

| 事件 | 条件 |
|---|---|
| `start` | `run` 变了，或第一次见到 |
| `drop` / `rise` | 胜率比最近 8 个决策里的最高（最低）点低（高）了 0.10 以上；触发后以当前值重新起算 |
| `danger` | 胜率第一次跌破 0.20；回到 0.35 以上才允许再次触发 |
| `sure` | 胜率第一次超过 0.90，每局一次 |
| `torn` | 非战斗决策，前两名概率差小于 0.08 |
| `pick` | `kind` 是 `card`、有 `chosen`，且标签不以「跳过」/ `Skip` 开头 |
| `skip` | `kind` 是 `card`，标签以「跳过」/ `Skip` 开头 |
| `disagree` | `agrees === false`，且第一名概率 ≥ 0.60 |

数值都放在 `LIMITS` 里。这些是凭经验定的初值，任务 6 要用真实的一局来调。

- [ ] 写失败的测试，每个事件一条正例、一条反例，另加：
  - 胜率 0.62 → 0.60 → 0.51：只出一次 `drop`，`from` 0.62、`to` 0.51；接着 0.50 不再出。
  - 胜率在 0.19 和 0.21 之间来回跳 10 次：`danger` 只出一次。
  - `pwin` 全是 `null`：不出胜率类事件，也不抛错。
  - 换了 `run`：胜率历史清空，不把上一局的最后值拿来比。
- [ ] 运行，确认失败；实现；确认通过。

### 任务 3：决定怎么反应

**文件：** 新建 `src/companion.js`、`src/lines/*.js`、`tests/companion.test.js`。

**接口：**

```js
class GameCompanion {
  constructor({ now, random, settings /* () => ({ talk, ai }) */ })
  setPlayer(who)     // 'she' | 'you' | null（不知道）
  push(tick)         // → Reaction[]，每批最多一条带 line
  contextLine()      // → string，没在玩时是 ''
  active(now)        // 10 分钟没有新 tick 就算结束
  view()             // 给插件卡片：{ active, game, who, pwin, last }
}
// Reaction = { anim: string|null, line: string|null /* 台词键 */, vars: {}, ask: string|null /* 事件类型 */, at }
```

**台词键**（四个文件、中英文都要有，每键至少 4 句）：每个事件一组，每个台词文件导出 `{ zh: {...}, en: {...} }`，按 `pet.character.id` 选，没有就用 `plain`。`start drop rise danger sure` 不提是谁操作的，`who` 是什么都能用。`pick skip torn` 要分 `She`、`You` 两套（如 `pickShe`、`pickYou`）；`disagree` 只有 `You`。`who` 为 `null` 时，需要分人的事件只做表情、不说话。

可用变量：`{card}`（去掉「选牌 」「打出 」「购买 」等前缀后的名字）、`{other}`（概率第二的选项）、`{p}`（胜率，写成「六成」「一成不到」这样的说法，英文写 `about 60%`）。

语气对照（写给大小姐，其他两位按各自性格来）：

- ✗「当前胜率下降了 11%，建议谨慎行动。」 ✓「……刚才那下，本小姐是故意的。故意的。」
- ✗「我选择了愤怒，概率为 41%。」 ✓「{card}。差点就拿 {other} 了，你别说出去。」
- ✗「你的选择与 AI 推荐不一致。」 ✓「你拿那张？……行吧，死了别来找本小姐哭。」
- ✗「恭喜，胜率很高。」 ✓「红茶可以先泡上了。」

**表情**（都是现有动画名）：`drop→confused`、`rise→happy`、`danger→surprise`、`sure→laugh`、`torn→thinking`、`pick→thumbsup`、`skip→sulk`、`disagree→giggle`、`start→cheer`。

**节制规则：**

| | 安静 `quiet` | 普通 `normal`（默认） | 话多 `lively` |
|---|---|---|---|
| 两句话最少间隔 | 45 秒 | 18 秒 | 8 秒 |
| 同类事件最少间隔 | 5 分钟 | 90 秒 | 45 秒 |
| AI 点评最少间隔 | 不用 AI | 4 分钟 | 2 分钟 |

- 表情最少间隔 3 秒，不受「两句话间隔」限制。
- 优先级：`start > danger > drop > rise > sure > disagree > torn > pick > skip`。同一批只说最高的一条，其余丢掉，**不排队补说**。
- `pick`、`skip` 只有三成概率开口，免得每张牌都点评。
- 只有 `start torn drop danger rise` 能带 `ask`；AI 点评每小时最多 10 次。

- [ ] 写失败的测试：
  - 普通档，60 秒内每 0.7 秒来一个战斗 tick、胜率上下乱跳：带 `line` 的反应不超过 4 条。
  - `setPlayer('you')` 时，`pick` 的台词键以 `You` 结尾；`null` 时 `line` 是 `null`、`anim` 不是。
  - 同一批有 `danger` 和 `pick`：只说 `danger`。
  - 关掉 `ai` 或选了安静档：`ask` 永远是 `null`。
  - 四个台词文件、两种语言的键集合完全一样，每键 ≥ 4 句；角色台词里不出现另外两位的自称。
  - `contextLine()` 含胜率和最近 3 个决策（选了什么、前三名各几成），长度 ≤ 400 字。
- [ ] 运行，确认失败；实现；确认通过。

### 任务 4：接到 `pet` 上

**文件：** 新建 `plugin.json`、`main.js`、`tests/main.test.js`（用仓库里的 `tools/fake-pet.js`）。

`plugin.json` 的 `settings`：`talk`（`quiet`、`normal`、`lively`，默认 `normal`）、`ai`（开关，默认开，标签写明「会消耗额度」）、`overlay`（开关，默认开）、`character`（六个尖塔角色，默认 `IRONCLAD`，决定下载哪个模型）。

- [ ] 写失败的测试：
  - **反应。** `Reaction` 带 `line` 时调 `pet.react({ anim, text, ttl: 4500 })`；只有表情时 `text` 为空。返回 `'face'` 或 `'quiet'` 时不重试。
  - **陪着。** 第一条 tick 来时调 `pet.accompany({ processes: ['SlayTheSpire2', 'Slay the Spire 2'], overlay })`，10 分钟没动静后调 `pet.accompany(null)`、`pet.context('')`，各只调一次。改了 `overlay` 设置立刻生效。
  - **谁在打。** 每次开新局时 `pet.choose`「这局谁打？」，按钮「你来（F10）」「我来」，20 秒没人理就是 `null`。同一次游戏进程里，之后的局沿用上次回答。第二阶段装了小模组就不问了。
  - **AI 点评。** `ask` 不为空时调 `pet.comment({ topic, facts, maxAgeMs: 20000 })`，`facts` 是 `contextLine()` 加这次事件。已经换局就不调。
  - **能聊这局。** 每条 tick 后更新 `pet.context(...)`，最多每 2 秒一次；末尾固定加一句：「选择和胜率来自打牌的小模型，它只给概率、不给理由。被问为什么时，说你自己的理解，说清是你猜的，不编数字。」
  - `stop()` 之后没有残留的定时器，也不再调用 `pet` 的任何方法。
- [ ] 运行，确认失败；实现；确认通过。

### 任务 5：一步步装好

**文件：** 新建 `src/weights.js`、`tests/setup.test.js`；改 `src/sts2.js`、`main.js`。

**接口：**

```js
// sts2.js
async setup({ dir, fs, gameRunning }) // → { step, version, configPath, logging, characters: [id] }
//   step: 'mod' | 'run-once' | 'weights' | 'log' | 'ready'
enableLog(configPath, { fs })         // 只改 log_decisions，其余字段原样保留
// weights.js
WEIGHTS // [{ id, zh, en, file, bytes, sha256 }]
async install(id, { dir, fetch /* pet.fetch */, onProgress, signal }) // → { ok, file } | { ok: false, error }
```

界面就是插件卡片：`pet.panel` 的一行状态、**一个只做下一步的按钮**、一个进度条。

| `step` | 判断 | 状态文字和按钮 |
|---|---|---|
| `mod` | 没有 `advisor.log` | 「还没装 SpireAdvisor」→「去创意工坊」（`https://steamcommunity.com/workshop/browse/?appid=2868840&searchtext=SpireAdvisor`） |
| `run-once` | 有日志，但找不到配置文件 | 「先开一次游戏，在设置 → 模组里启用它」→「启动游戏」（`steam://rungameid/2868840`） |
| `weights` | `models/` 里没有所选角色的 `.pt` | 「下载铁甲战士的模型（82 MB）」，下载时按钮变「取消」，进度条跟着走 |
| `log` | `log_decisions` 不是 `true` | 「让她看得懂牌局」→「打开」；游戏开着时变灰，写「先退出游戏」 |
| `ready` | 都好了 | 「准备好了」→「启动游戏」 |

权重地址是 `https://github.com/YuuLuo/spirenet/releases/download/v2.2/<file>`。下面的大小和校验值是 2026-12-24 从该地址实际下载后算的：

| id | 文件 | 字节 | sha256 |
|---|---|---|---|
| IRONCLAD 铁甲战士 | `IRONCLAD-s49r4-h18-v97070-ema.pt` | 81839619 | `c79ee4cafc1fa5939378eabb4855670184c4fb885fea640bbd6e367475a60222` |
| SILENT 静默猎手 | `SILENT-s59r4-h18-v244774-ema.pt` | 81661535 | `a9637cc156e593df3516bb838cb0419f587d638efc31b201f68efeeb9175c96c` |
| DEFECT 故障机器人 | `DEFECT-s48d12-h15-v104813-ema.pt` | 111560593 | `7ccd0b179b1835032d69410c169a5781e6501cc06481e1cb747172b28cf1225f` |
| REGENT 储君 | `REGENT-s58r4-h15-v64618-ema.pt` | 81504409 | `d8a02d6ed8370731739ac248924414367459fa8af1c27417aafcd4839eafd2b7` |
| NECROBINDER 亡灵契约师 | `NECROBINDER-s50r4-h12-v107696-ema.pt` | 81693321 | `db5b4ef330d0ef63f8ec53ec2eb7ad482ee8f5698b85a9b84c4bf5827fd02b6b` |
| FOOL 愚者 | `FOOL-s44fr4-h15-v255133-ema.pt` | 81809003 | `579f2cad5bc2076ba39a35d7050fe924ad33d67e2e74370f56037322ac9d52c0` |

- [ ] 写失败的测试：
  - `setup` 对五种磁盘状态各返回对应的 `step`；`advisor.log` 里有两次启动记录时用后一次的配置路径；路径里有空格和中文也能取对。
  - `enableLog` 只改那一个字段，其他字段（含不认识的）不变；先写临时文件再改名；改之前存一份 `.ojousama-bak`；配置是坏 JSON 时不写，返回错误。
  - `install`：先写 `.part`，大小和 sha256 都对才改名；不对就删掉并返回错误；中途取消不留下 `.pt`；同名文件已存在且校验正确就不重下。
  - 五种状态各调一次 `pet.panel`，文字和按钮都对，中英文都有；点按钮后做的是对应的事。
- [ ] 运行，确认失败；实现；确认通过。

下载失败要说人话，按钮变成「自己下载」，打开发布页。国内访问 GitHub 慢，进度条要能看出还在动。

### 任务 6：真机验收和调参

这一步要用户在场。需要已购买的《杀戮尖塔 2》，并确认游戏版本和 SpireAdvisor 支持的版本对得上。

- [ ] 用「从文件夹加载…」装上插件，从零走一遍五步，记下每一步卡在哪。确认 `accompany` 里写的进程名和任务管理器里的一致。
- [ ] 按 F10 让她打完整一局，再由用户自己打一段。把当天的 `decisions-*.jsonl` 复制成 `tests/fixtures/sts2-real.jsonl`（只有牌名和概率，没有个人信息）。
- [ ] 写 `plugins/game-companion/tools/replay.js <jsonl>`：按时间顺序跑一遍 `Reader` 和 `GameCompanion`，打印每句台词的时间、事件和内容。用它调 `LIMITS` 和间隔，目标是普通档**平均每分钟 1–2 句，没有连着两句同类的**。
- [ ] 看四件事：窗口模式和全屏都看得见她；气泡不挡手牌；切出去时游戏还在跑（`background_keep_alive` 默认开）；整局没有报错。
- [ ] 如果全屏时她被盖住，在插件状态行写明「请把游戏设成无边框窗口」，不要去做注入式的覆盖层。
- [ ] 写 `plugins/game-companion/README.md`（功能、安装步骤、体积、额度说明、SpireAdvisor 和 SpireNet 的署名与链接）。
- [ ] 版本定为 `0.1.0`，请用户提交、推送、重建 `index.json`，再从「插件」分页正式安装一次。

---

# 第二阶段：她知道输赢，也能一键开打

### 任务 7：尖塔小模组（只读部分）

**文件：** 新建 `mods/sts2-bridge/`（`OjousamaBridge.csproj`、`OjousamaBridge.json`、`Bridge.cs`、`README.md`）；改 `src/sts2.js`、`src/events.js`、`src/companion.js`、台词。

依赖游戏自己的 `sts2.dll`、`GodotSharp.dll`、`0Harmony.dll`，从本机游戏目录引用，**不进仓库**（加进 `.gitignore`）。编译和加载方式照 SpireAdvisor 的 `mod/SpireAdvisor.csproj` 和 `mod/SpireAdvisor.json`，入口用 `[ModInitializer("Init")]`，清单里 `affects_gameplay` 为 `false`，`dependencies` 写 `SpireAdvisor`。

每 250 毫秒在主线程看一次局面，**有变化才**追加一行到 `<数据目录>/ojousama-yyyyMMdd.jsonl`。用文件而不开端口：和第一阶段共用 `JsonlTail`，没有端口冲突，也不需要鉴权。

```json
{"v":1,"t":"…","run":"…","type":"state","auto":true,"savedRun":false,"players":1,"character":"IRONCLAD","act":1,"floor":12,"room":"elite","hp":54,"maxHp":80,"foes":[{"name":"…","hp":40,"maxHp":40}]}
{"v":1,"t":"…","run":"…","type":"end","result":"victory"}
```

- `room`：`monster elite boss shop rest event treasure map menu`；`result`：`victory death abandoned`。
- 局面来自 `RunManager.Instance`（`IsInProgress`、`HasRunEnded`、`DebugOnlyGetState()`）和 `CombatManager.Instance`。判断死亡要等 `HasRunEnded`：瓶中精灵、蜥蜴尾巴复活时血量会短暂是 0。
- `auto` 用反射读 `SpireAdvisor.Entry.Loop` 的私有字段 `_autoPlay` 的 `Enabled`。读不到就写 `null`，并写一行 `{"type":"error"}`，不抛异常。

新事件：`elite`、`boss`、`hurt`（一次掉血 ≥ 最大血量的 25%）、`close`（战斗结束时血量 ≤ 15%）、`victory`、`death`、`abandoned`。`boss victory death` 不受「两句话间隔」限制，调 `pet.react` 时带 `important: true`；`victory death` 一定带 `ask`。`setPlayer` 改由 `auto` 自动决定，不再问「谁打」。

- [ ] 先写 Node 这边的失败测试（用手写的 JSONL）：复活时不出 `death`；`auto` 中途变化后台词的人称跟着变；`players` 大于 1 时只做表情；没有这个文件时第一阶段照常工作。
- [ ] 实现；再在真机上编译、装上、打一局，把日志存成样本。

### 任务 8：一键「你来打」

**文件：** 改 `mods/sts2-bridge/Bridge.cs`、`src/sts2.js`、`main.js`、`plugin.json`（`commands` 加 `play`、`pause`）。装好后卡片按钮变成「你来打」/「停下」。

插件写 `<数据目录>/ojousama-command.json`：`{"id":"<uuid>","t":"…","cmd":"play"|"pause"}`。模组每 500 毫秒看一次，执行后追加 `{"type":"ack","id":"…","ok":true}`。超过 30 秒的旧命令、已经执行过的 `id` 一律忽略，否则下次开游戏她会自己打起来。

- `play`：`Enabled = true` 并调 `ResetPending()`。人在主菜单时，临时把 `AutoRestart` 设为 `true`，开局后立刻改回原值，所以**只打一局**。
- `pause`：`Enabled = false`。用户在游戏里按 F10 永远优先。
- 她说完「行，本小姐来」再开始；游戏没开就先启动，等到模组写出第一行 `state` 再发命令，最多等 3 分钟。

- [ ] 写失败的测试：
  - `savedRun` 为真时先问「你有一局打到一半，本小姐接着打？」，按钮「接着打」「算了」。没选「接着打」就不写命令。
  - 用户自己正在打（`auto` 为假、`room` 不是 `menu`）时点「你来打」，也要先确认一次。
  - 10 秒没有 `ack`：说一句没接上，提示按 F10，不重复发命令。
  - `onCommand('play')`（用户在聊天里说「你来打一把」）和点按钮走同一条路，同样会先确认。
- [ ] 实现，真机验收。

---

# 第三阶段：小丑牌

### 任务 9：小丑牌小模组

先告诉用户安装门槛，由用户决定做不做：要装 Lovely、Steamodded、balatro-ai，还要 Python 3.12 或 3.13；**Windows 上还得装 Git、Rust 和 C++ 编译工具**来编译引擎。模型本身只有 12 MB，用 CPU 跑。

**文件：** 新建 `mods/balatro-bridge/`（Lua，Steamodded 清单依赖 `balatrobot`）、`src/balatro.js`；改 `main.js` 和台词。

- 在 Lua 里包一层 `BB_DISPATCHER.dispatch`：看到 `red_ai_info` 就记下 `params.action`（里面有动作和「预计通关率 62.3%」），再原样交给原函数。
- `G.STATE`、回合或钱变化时，用 `BB_GAMESTATE.get_gamestate()` 取 `state ante_num round_num money won round.chips blinds jokers`，追加一行到存档目录的 `ojousama-balatro.jsonl`。写文件用 `love.filesystem.append`，外面套 `pcall`，出错不影响游戏。
- 换算成同样的 `Tick`，胜率取通关率。新事件：`blind`（打过盲注）、`bossBlind`、`bigHand`（一手打出目标分的 80% 以上）、`joker`（买到新小丑），`victory` 和 `death` 共用。

- [ ] 写失败的测试：通关率文字中英文、有无小数都能解析；一手分数用前后两次 `chips` 之差算，换回合时不算成负数。
- [ ] 加一条静态检查：`src/balatro.js` 里不出现 `12346`、`http`、`net.connect`。
- [ ] 实现，真机验收：她在场时让 AI 连打 3 局，AI 进程不退出。

---

## 这次不做

- **声音。** Neuro-sama 的感染力有一半来自配音，但语音合成是另一套东西。事件和台词已经分开，以后宿主的 `react` 支持声音时，插件不用改。
- **自己训练模型、联机、自动刷局、抢鼠标代打没有模组的游戏。**
- **打包别人的模型或模组。** 只从原作者的发布页下载。
