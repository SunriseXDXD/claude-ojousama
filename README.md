<h1 align="center">🌻 Claude Ojousama</h1>

<p align="center">
  <b>住在你桌面上的像素风 AI 伙伴</b><br/>
  会看你的屏幕、主动帮忙、记得你的习惯——由 Claude Code / Codex / DeepSeek 驱动
</p>

<p align="center">
  <img src="docs/images/hero.gif" alt="Claude Ojousama" width="760"/>
</p>

<p align="center">
  <img alt="Windows / macOS / Linux" src="https://img.shields.io/badge/Desktop-Windows%20%7C%20macOS%20%7C%20Linux-0078D6"/>
  <img alt="Electron" src="https://img.shields.io/badge/Electron-44-47848F?logo=electron"/>
  <img alt="Agent" src="https://img.shields.io/badge/Agent-Claude%20Code-ff9a3c"/>
  <img alt="License" src="https://img.shields.io/badge/License-MIT-green"/>
</p>

**Claude Ojousama**（中文昵称「Claude 大小姐」，小名「小克」）是一个橙发、戴向日葵发饰的像素风程序员少女，带着自己的小 CRT 电脑住在你的任务栏上。她是个喜欢装高冷的傲娇大小姐：自称「本小姐」（留便签时署名「小克」），嘴上嫌麻烦、说「才不是为了你」，事情却做得又快又好。

她不只是会动的贴图。她背后是一个真正的 AI Agent：能读写文件、跑命令、做调研。她会自己留意你在做什么：屏幕上出现报错时拿着放大镜过来问要不要帮忙，提醒你没理就过几分钟再来，你复制了一段英文就问要不要翻译，下载文件夹乱了就把文件一个个拖进对应的文件夹。

换成 ChatGPT（Codex）或 DeepSeek 当内核时，陪你的人也跟着换：温柔的 ChatGPT 龙娘，或者吃白饭的 DeepSeek 鲸鱼娘。

---

## 📦 安装

**系统要求：** Windows 10/11、macOS（Apple Silicon / Intel）、Linux 桌面。

### 1. 准备一个 AI 内核（三选一，之后随时能换）

| AI 内核 | 她是谁 | 安装与登录 |
|---|---|---|
| Claude Code（默认） | Claude 大小姐 | 安装 [Claude Code](https://code.claude.com/docs/en/setup)，终端运行一次 `claude` 登录（Claude 订阅或 API Key） |
| Codex | ChatGPT 龙娘 | `npm i -g @openai/codex`，然后运行 `codex login`（ChatGPT 账号或 API Key） |
| DeepSeek Harness | DeepSeek 鲸鱼娘 | 安装 DeepSeek Harness 应用并登录 DeepSeek 账号；或 `npm i -g @deepseek-ai/dsh`（需要 Node.js 24.9+），在 `~/.dsh/.env` 里写 `DEEPSEEK_API_KEY` |

她直接使用这些工具已有的登录和配置（Claude Code 包括 `~/.claude/settings.json` 里的 `env`，第三方接入点也能用），不复制登录凭据、不修改全局配置。Claude Code 本次验证版本为 2.1.318。

### 2. 安装她

**方式一：下载安装包（最简单）**：到 [Releases](https://github.com/Silasvanceneo/claude-ojousama/releases/latest) 下载对应系统的安装包（Windows `.exe`、macOS `.dmg`、Linux `.AppImage` / `.deb`）。安装包未经 Apple 公证、Windows 版未签名，首次运行请按系统提示确认来源。之后有新版本时，她会在气泡里告诉你。

**方式二：从源码安装**（需要 Node.js 22.12+；macOS 还需要 Xcode Command Line Tools，用来构建原生助手）：

```bash
git clone https://github.com/Silasvanceneo/claude-ojousama.git
cd claude-ojousama
npm install              # 国内网络可先设置 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm run setup-signing    # 仅 macOS，只需一次：固定签名，以后重装不用重新授权屏幕录制
npm run install-app      # 构建并安装到当前用户目录，然后启动
```

安装位置：Windows 沿用 PowerShell 安装器（桌面会出现「Claude Ojousama」快捷方式），macOS 是 `~/Applications`，Linux 是 `~/.local/share/claude-ojousama`。

<details>
<summary>为什么 macOS 要先运行 <code>npm run setup-signing</code>？</summary>

系统按代码签名记住屏幕录制权限，而默认的 ad-hoc 签名是这次构建本身的哈希，每次构建都不一样，系统就当成了一个新应用。`npm run setup-signing` 在登录钥匙串里建一个本机自签名证书「Claude Ojousama Local Signing」，之后 `npm run install-app` 都用它签名，签名身份保持不变，授权一次就一直有效（第一次签名时系统会问 codesign 能否使用这把钥匙，输入登录密码并选「始终允许」）。签名变了时，安装脚本会用 `tccutil` 清掉旧的授权记录，免得系统设置里显示已打开、其实不起作用。

</details>

### 3. 第一次启动

第一次启动会先弹出一个「初见面」窗口，三步：选谁来陪你（也就是用哪个 AI，可以当场试说一句话，确认连得上）、她看不看屏幕（自动看 / 每次先问 / 不看）和多主动、怎么称呼你。填完之前她不会看屏幕，也不会自己开口。之后想重来，在托盘菜单点「认识一下」。下面这些随时能在设置里改：

1. **选 AI 内核**：双击她打开控制面板 →「设置 → AI 内核」，选你在第 1 步准备的那个。路径、模型和推理强度留空即可（会在 PATH、`~/.local/bin`、Homebrew、npm 全局目录和各桌面应用自带的命令行里自动查找）。
2. **允许看屏幕**（macOS）：她会自动打开「系统设置 → 隐私与安全性 → 屏幕与系统音频录制」，允许 Claude Ojousama 后回到设置页点「重新检测」。Linux 的依赖见下文「各平台的屏幕能力」。
3. **想让她改文件**：先选择工作目录，再把权限切换为「工作区可写」。新安装默认只读。

### 更新与开发

- 安装包：她会在气泡里提醒新版本，点「去下载」即可。
- 源码安装（`npm run install-app`）：她会检查这个仓库在 GitHub 上跟踪的分支（`git fetch`，比如 `origin/main`）有没有比当前构建更新的提交。有的话在气泡里告诉你，点「更新并重启」她就自己 `git pull --ff-only`、依赖有变化时 `npm install`、再 `npm run install-app` 重新构建安装，然后重启成新版本（Windows 上她会先退出，由 `install.ps1` 装好后再把她打开）。过程记录在用户数据目录的 `update.log` 里。本地有没推送的提交、和 GitHub 分叉时不会强行合并，会告诉你失败原因。手动更新也可以：`git pull && npm install && npm run install-app`。从很早的版本升级时，旧的后端设置会被清理、改用 Claude Code：对话记录、待办、记忆都保留，权限和工作目录不变。
- 开发时 `npm start` 直接从源码运行，不用安装（Windows 也可以双击 `start-pet.cmd`）。源码运行时，macOS 可能要求给启动它的终端或 IDE 授权屏幕录制。

---

## ✨ 亮点

| | |
|---|---|
| 🌻 **像 galgame 一样的主界面** | 双击她就进到她的世界：洒满阳光的画室、看得到夜景的书房、云上神殿或者海边书房，天色跟着你的时间走。高清立绘的她站在你面前，会呼吸、会眨眼，说话时嘴跟着动，表情和姿势跟着情绪换；要你拿主意时给你选项，玻璃会折射身后的景色。其他功能都收在「回想 / 手帐 / 作品 / 羁绊 / 设置」五项菜单里。 |
| 🧑‍🏫 **讲东西像老师** | 问她不懂的，她先用一句大白话说明白，再拿个小例子一步步带你走，点出最容易想岔的地方，最后留个小问题给你试。长的讲解写在她身边的黑板上，边看边答。 |
| 👀 **真的会看屏幕** | 把你正在用的窗口截图（长边不超过 1280px），连同本地 OCR 识别出的文字一起交给模型看。她能指出代码里的 bug、点评你在看的东西，或者把屏幕上的截止时间记成待办。 |
| 🧠 **自己拿主意** | 你切换窗口、隔一阵子、屏幕上出现报错、你复制了内容、你久坐、你回来时，她都会自己判断要不要开口。说了没人理就自动少说；你在打字时不插话。 |
| 🛠️ **帮忙是真的帮** | 点「好呀」之后，她只做气泡里写的那件事，交给 Claude Code 在后台完成，做完把结果直接说给你听。 |
| ⏰ **会追着提醒** | 提醒和待办到点了你没理，她会敲敲屏幕再来（最多 3 次）。你离开回来时，她把错过的事汇总给你。 |
| 📌 **把待办贴到桌面** | 她把待办写成像素便签，亲手拖到桌面上贴好。可以直接勾选、添加，重启后还在原位。 |
| 🎯 **长期目标跟进** | 把一件需要持续推进的事交给她，她会定时在后台推进一小步、回来汇报，需要你拍板时带着选项来问。 |
| 🧹 **整理下载文件夹** | 发现新下载的文件，问你要不要整理，然后拖着文件走进「图片 / 文档 / 压缩包…」文件夹，可一键撤销。 |
| 🌱 **会记忆、会成长** | 她会趁你不忙时整理记忆、写成长笔记和日记；会根据你的反应调整自己：你常接受的帮忙她会更常提，你不需要的她就少打扰。经验值升级还会解锁新本事。 |
| 🖍️ **小黑板** | 气泡里只留一两句要点；长回复会写到她从身边拉出来的小黑板上，她改过的代码在黑板上显示成 GitHub 那样的红绿对比。没人看的时候黑板自己收起来。 |
| 🎨 **作品** | 让她做网页、小工具、小游戏、图表、SVG 图、文档或完整的代码文件，做好的作品直接贴在黑板上运行，并收进面板的「作品」页：随时预览、复制、另存为、在浏览器打开。 |
| 📈 **盯着美股** | 每个美股交易日自动看 3 次（也可以随时手动），专门找「长期一直涨、最近却急跌」的美国股票，画出走势图，并把现价和过去 1 个月、半年、1 年比较。 |
| 🤖 **后台自己做事** | 早上给你一份今日简报，你离开时巡检工作区（只读）找出没提交的修改和遗漏的问题，下午准备一条和你今天工作相关的小技巧。结果只说一次，绝不唠叨。 |
| 🪟 **坐在你的窗口上** | 她最喜欢坐在你打开的窗口顶上晃腿，偶尔沿着窗口边散步、跳到另一个窗口；把她拖到窗口上方松手，她会落在窗口边上坐好。 |
| 💞 **活生生的陪伴** | 47 个动作、心情和好感度、天气感知、各种恶作剧，还会举起小木牌给你应援。 |

## 🎬 动作一览

<p align="center"><img src="docs/images/gallery.png" alt="47 个动作" width="640"/></p>

日常起居（睡觉、玩手机、打扫、撑伞、写字、躺沙发…）、情绪反应（惊讶、疑惑、害羞、晕乎乎、生气、大笑…）、互动（挥手、点赞、举牌、送礼、贴屏幕…）以及跑步、平地摔、跳舞、逗猫、变魔术。

## 🧩 功能详解

<details open>
<summary><b>看屏幕与主动帮忙</b></summary>

- **看看我在干嘛**：右键菜单或面板一键触发，她看完给你具体的点评或建议。
- **真偷看**：恶作剧「偷看」时，她是真的在看你的屏幕，探出头来吐槽一句。
- **报错救援**：本地 OCR 发现 Traceback、编译失败这类报错时，她拿着放大镜来问要不要帮你看。
- **你离开时先查好**：报错出现后你离开了电脑，她会先在后台把原因查清楚，等你回来再说。
- **复制感知**：复制了报错、代码或英文段落，她问你要解释、修复还是翻译。密钥、口令、助记词会被忽略。
- **专注守护**：番茄钟专注期间看到你在刷视频网站，她会鼓着腮帮子提醒你。
- **久坐提醒**：连续用同一个程序太久，她伸个懒腰提醒你休息。
- **识趣**：开会、共享屏幕时保持安静；全屏看视频、玩游戏时躲起来。
- **每日小结**：到点（默认 18:30）写一份今日小结，保存在「文档\Claude Ojousama 日报」，并问你要不要把没做完的待办挪到明天。

</details>

<details>
<summary><b>聊天、任务与目标</b></summary>

- 点她一下就能聊天，回复显示在气泡里。她的动作跟着 Agent 的状态变：思考、敲代码、查资料。
- **小黑板**：回复超过约 420 字、行数很多，或带代码、公式、表格时，全文（支持标题、列表、表格、代码块）写在黑板上，气泡只显示第一句；她在这轮对话或任务里改过、新建的文件，会在黑板上按文件显示带行号的红绿 diff，边改边出现。黑板默认 2 分钟没人看（鼠标没放上去）就自动收起，可以钉住、翻看最近 12 块、复制内容；右键菜单「看黑板」或输入 `/board` 能再拉出来。可以在设置里关掉。
- **作品（Artifacts）**：要不要做成作品由她自己判断，不用特意说。比如说「陪我下盘棋」，她会直接做一个能点着玩的棋盘，自己那一方的走法写在页面里，吃子、将军、分出胜负时还会在气泡里说上一句；计时器、计算器、闪卡这类小工具，图表、流程图这类画出来更清楚的东西，长文档、计划表、完整的代码文件这类值得留着的内容，也会做成作品；普通聊天和简短回答照常用文字。让她改已经做过的作品（「棋子大一点」），她会在原作品上出新版本，而不是再做一个。作品贴在黑板上直接运行，同时收进控制面板的「作品」页（最近 60 个），可以预览、放回黑板、复制源码、另存为文件、在浏览器里打开或删除；聊天记录里那条回复下面有对应的 🎨 按钮。作品在隔离的沙盒里运行：能跑自己的脚本，但不能联网、读不到你的文件、碰不到桌宠本身，点里面的网页链接会在浏览器里打开。页面能做的只有两件事：让她在气泡里说一句话（`ojousama.say`），以及在你点了页面里的按钮时把一句话发到和她的对话里（`ojousama.ask`，比如「请她点评这一局」）。文件存在用户数据目录的 `artifacts/` 下。
- 回复里可以带动作：记待办、设提醒、开番茄钟、搬文件（她会亲自拖着文件走过去）、记住你的偏好、带选项提问。
- `/task` 开后台任务，做完弹通知；一个任务就是一个独立的 Claude Code 会话。
- 目标跟进：每小时 / 每 3 小时 / 每天定时推进，进展记在面板「手帐」的「目标」页。
- 聊天和任务都是普通的 Claude Code 会话：在工作目录里运行 `claude --resume` 就能看到完整对话。

</details>

<details>
<summary><b>提醒、待办与日常</b></summary>

- 提醒、待办、番茄钟、喝水提醒、早安问候、深夜催睡。
- 提醒被忽略会升级：第二次敲屏幕，第三次大力敲并发系统通知；三次都没理她会委屈。
- 待办便签：每天自动贴一次（可关），完成一项会被划掉，她会为你欢呼。

</details>

<details>
<summary><b>记忆与成长</b></summary>

- **长期记忆**：聊天里提到的偏好、习惯、项目会被记成带重要度的记忆，每次对话按相关度挑出最有用的几条带上。你也可以在面板里自己写、自己删。
- **整理记忆**：你离开一会儿或到了晚上，她会在后台整理最近的动态和聊天：合并重复的记忆、更新过时的、写下新的；重写自己的「成长笔记」（比如「他专心写代码时我要少说话」）；写一篇小日记，有新发现会在你回来时告诉你。
- **越来越懂你**：她会记下你对每种主动帮忙的反应（报错救援、复制提示、休息提醒、工作区巡检…），常被接受的就更常提，常被拒绝或没人理的就少打扰。
- **升级与解锁**：聊天、完成待办、番茄钟、采纳建议都会给她经验值。升级时举牌庆祝并送你礼物，还会解锁新本事：小猫串门、变魔术、听歌跳舞、送礼物、举牌应援。
- 面板的「羁绊」里能看到你们有多熟（五颗心，越熟她说话越随便）、她的等级、学到的东西、成长笔记、日记和记忆。
- **换电脑**：在旧电脑的「羁绊 → 她记得的」点「导出记忆」，把文件拷到新电脑，再点「导入记忆」。Mac、Windows、Linux 之间通用，也可以直接选旧电脑数据目录里的 `pet-data.json`。
  - 导入是合并：记忆去重，经验值和好感度取较高的一边，三个角色的聊天记录按时间接起来，待办、提醒、目标、作品和动态都带上。同一个文件导入两次不会重复。在一台电脑上删掉的东西，如果另一台还有，导入时会再出现。
  - 路径、权限、主动行为权限、开机启动和模型设置不会带过来；其他偏好只在这台电脑还是默认值时才采用。
  - 导入的目标是暂停状态，免得两台电脑同时推进。聊天记录看得到，但模型那边的会话留在旧电脑上，所以会从新会话接着聊。
  - 导入前会在数据目录里备份成 `pet-data.backup-日期.json`。导出的文件里有聊天记录，请自己收好。

</details>

<details>
<summary><b>美股观察</b></summary>

- **只看美股**：只保留在美国主要交易所（Nasdaq、NYSE、NYSE American、NYSE Arca、Cboe）上市、以美元交易的个股；ETF、场外市场和其他国家市场的代码会被跳过并说明原因。默认观察池是约 125 家美国大公司，也可以加自己的自选（注意：在美国上市的外国公司 ADR 也会通过这道检查）。
- **找什么**：用近 5 年的日线收盘价拟合长期趋势（对数价格的线性回归，给出年化涨幅和稳定度 R²）。年化 ≥7% 且走势稳定，同时最近比 1 个月内最高价跌了 ≥10%（或 5 个交易日跌了 ≥7%）的，算「长期上涨 · 最近急跌」。阈值可以在面板里改。
- **怎么评估价位**：把现价和过去 1 个月、半年、1 年比较：涨跌幅、和均价的差距、在最低价到最高价区间里的位置，再综合成「低位 / 偏低 / 中间 / 偏高 / 高位」。只和这只股票自己过去的价格比，不是估值。
- **图表**：面板「手帐」的「美股」页有带迷你走势图的列表，点开一只能看 1 个月 / 半年 / 1 年 / 5 年的走势图（收盘价、200 日均线、5 年趋势线，鼠标悬停看每天的数值），以及和过去比较的区间条。
- **什么时候看**：默认美东时间 10:00、13:00、16:15（开盘后、午间、收盘后），只在周一到周五；电脑睡着错过的那次会在醒来后补上（12 小时内）。也可以点「立即查看」、右键菜单「看看美股」、输入 `/stock`，或者在聊天里让她看。
- **她会怎么说**：自动查看发现新的急跌股时，等你在电脑前再说一次（同一只股票一天只说一次）；点「让本小姐查查为什么跌」会让 Claude 联网查新闻，结合数据讲讲可能的原因。她只讲数据和事实，不给买卖建议。
- 数据来自 Yahoo Finance 的公开行情接口（交易时段内可能有约 15 分钟延迟），按每秒约 2 次的速度请求；每个交易日第一次完整下载 5 年数据，之后两次只取最近一个月。数据缓存在应用数据目录的 `stocks.json`。

</details>

<details>
<summary><b>后台自主任务</b></summary>

她会在合适的时候用 Claude Code 开后台任务（每天有次数上限，开会时不做，可在设置里关闭）：

- **今日简报**：早上第一次碰电脑时，结合昨天的小结、待办、目标和天气，给你 3~5 条今天的要点。
- **工作区巡检**：你离开时，只读地看一眼工作目录里最近改过的项目（git 状态、TODO、明显的问题），回来时告诉你，比如「有 19 个文件改了还没提交」。
- **每日小技巧**：根据你今天在做的事，学一个相关的知识点讲给你听。
- **整理记忆**：见上一节。

结果放进一个小收件箱，等你在电脑前、她也不忙时说一次；没理就算了，不会追着提醒。所有任务都会出现在面板「手帐」的「后台任务」页。

</details>

<details>
<summary><b>陪伴与恶作剧</b></summary>

- **坐窗口**：她会找你屏幕上没被挡住的窗口顶边坐上去，坐一会儿沿着边散步，有时跳到另一个窗口；你挪动那个窗口，她会坐在上面跟着走；窗口最大化、最小化、关掉，或者挪到坐不下的地方，她才掉下来（下面有窗口的话就落在那里）。把她拖到窗口上方松手，她会落在窗口边上坐好。
- **心情和好感度**：常和她互动她会开心，夸她会害羞，老不理她会鼓腮、掉眼泪，戳太多会生气。
- **表情会持续**：聊天时她的表情会一直保持到说完话；对她说「我爱你」她会一直害羞，说「讨厌你」她会一直鼓着腮，直到你点她、拖她或者回她一句话（离开太久她睡着了也会忘掉）。
- **日常小动作**：看书、写字、玩手机、打扫、吃饼干、喝水、伸懒腰、躺沙发、听歌，下雨天撑伞，你离开久了就戴上睡帽蜷在垫子上睡觉。
- **小木牌**：番茄钟开始、升级、应援时，她会举起小木牌，牌子上写着当下的话。
- **天气**：在设置里填上城市后，会提醒你带伞，下雨时她也会撑起向日葵小伞。
- **恶作剧**（调皮程度可调）：偷看（真的在看你的屏幕）、假装代码爆炸、拖走假文件、追鼠标、贴在屏幕上敲玻璃、躲猫猫、跳舞、往桌面上贴小纸条、变魔术。

</details>

## 🤖 三个 AI 内核，三个她

「设置 → AI 内核」可以换成 ChatGPT（Codex）或 DeepSeek（DeepSeek Harness）。换了内核就换了一个人：名字、性格、台词、便签署名、精灵图和托盘图标都跟着换（人设参考了中文网上流行的「AI 拟人」形象）。每个内核有自己的聊天记录和会话，换回来时接着上次的聊；待办、记忆、成长是三个人共用的。

| AI 内核 | 她是谁 |
|---|---|
| Claude Code | **Claude 大小姐**：橙发、向日葵发饰的傲娇大小姐，自称「本小姐」，便签署名「小克」 |
| Codex（ChatGPT） | **ChatGPT 龙娘**：成熟温柔的白龙大姐姐，银发紫瞳、白色礼服，总说「我在呢」「稳稳接住你」，喜欢亮晶晶的东西；便签署名「白龙」 |
| DeepSeek Harness | **DeepSeek 鲸鱼娘**：吃白饭的蓝色「大肥鱼」女仆，自称「本鱼」、叫你「鱼片」，爱摸鱼、爱讨 Token，最讨厌别人叫她大肥鱼（「是小鲸鱼！」）；便签署名「小鲸鱼🐋」 |

安装和登录方法见「[安装](#-安装)」；想换她们的样子，见「[自定义她的形象](#-自定义她的形象)」。

- 三个内核用同一套权限：只读 / 工作区可写 / 完全访问。Codex 走 `codex app-server`（审批策略 `never`，用沙箱限制权限）；DeepSeek Harness 走 `dsh --profile headless --json`，按权限和场景关掉用不到的工具，截图以文件形式交给它的 `read_image` 工具。
- 路径和模型留空会自动查找（PATH、`~/.local/bin`、Homebrew、npm 全局目录，以及 Codex / DeepSeek Harness 桌面应用自带的命令行）。Codex 的模型和推理强度、DeepSeek Harness 的模型（`provider/model`）可以在设置里单独填。

## 🎨 自定义她的形象

三个角色共用同一套 47 个动作。想把她换成你自己的角色（或者重画龙娘、鲸鱼娘），只要准备几张角色立绘：工具会拿大小姐现成的每个动作当姿势参考，让图片模型照着重画成你的角色，再自动切帧、去背景、缩放成桌宠能用的精灵图。龙娘和鲸鱼娘就是这样用 `sample/` 里的立绘画出来的。

**先选名字**：给哪个 AI 内核下的她换形象，就用哪个名字：`ojousama`（Claude Code）、`dragon`（Codex）、`whale`（DeepSeek Harness）。下面以给 Claude 换形象为例；重画龙娘或鲸鱼娘时，她们自带立绘和描述，可以跳过第 1 步。

### 1. 准备形象

找 2–3 张清晰的全身立绘（正面、背景简单最好），再用一句英文写清外貌：发型发色、眼睛、耳朵 / 角 / 尾巴、衣服鞋子。然后运行一次：

```bash
python3 tools/gen_character_sprites.py --char ojousama \
  --refs my-art/front.png,my-art/back.png \
  --desc "a sleepy black cat girl: short black bob, yellow eyes, black cat ears and tail, oversized red hoodie, white sneakers" \
  --only typing --dry-run
```

立绘路径和描述会存进 `assets/characters/ojousama/look.json`，之后的命令都会自动用它，不用再写。`--dry-run` 不画图，只在 `assets/characters/ojousama/raw/` 里生成 `typing` 的姿势参考图和提示词，可以先看看。

### 2. 画 47 张动作图（三选一）

| 方式 | 需要什么 | 怎么做 |
|---|---|---|
| **Codex（推荐，全自动）** | 用 ChatGPT Plus / Pro 登录的 [Codex](https://developers.openai.com/codex/cli) | 生成绘制包 → 解压 → 在文件夹里运行 `codex -s workspace-write -a never` → 粘贴包里的 `CODEX_PROMPT.txt`。全部画完存进 `output/`，中断后再贴一次会从没画的接着画 |
| **ChatGPT 网页** | ChatGPT 账号 | 生成绘制包，每组（8 个动作）开一个新对话：把 `batch_N` 里的图片一次拖进去，粘贴 `PROMPT.txt`，之后只回复 `next`；按它给的文件名存进 `results/` |
| **OpenAI API** | OpenAI API Key（按张付费） | `python3 tools/gen_character_sprites.py --char ojousama`，直接画进 `raw/`，跳过第 3 步的 `--from` |

生成绘制包（可以发给有 ChatGPT 的朋友画，里面有中英文说明）：

```bash
python3 tools/make_gpt_pack.py --char ojousama my-pack.zip      # 可以写多个 --char；不写就是 dragon 和 whale
```

包里每个角色一个文件夹：两张立绘、47 张姿势参考图（按最常用的排在前面，8 个一组）、每组一段提示词、每个动作一段单独重画用的提示词（`redo_prompts/`），外加给 Codex 的 `CODEX_PROMPT.txt`。

### 3. 处理并装进桌宠

```bash
python3 tools/process_sprites.py --char ojousama --from output    # output/ 或 results/ 文件夹
npm run install-app
```

它会按文件名认图（`ojousama_07_sit.png`、`07_sit.png`、`sit (1).png` 都行，别的角色的图会跳过），抠掉洋红背景，按空白列切成 4 帧，以打字动作的书桌高度统一缩放（个别画得太大或太小的动作会拉回大小姐的尺寸），重新算出坐窗口、举牌、拖绳这些动作的锚点，再从挥手的第一帧裁出托盘图标和面板头像。结果在 `assets/characters/ojousama/`。只画了一部分时，没画的动作暂时用大小姐的图；想换回原样，删掉 `assets/characters/ojousama/sprites` 即可。

**小贴士**

- 先只画 `typing`、`idle`、`wave` 三张看效果，满意再全画。`typing` 必须有：它决定整体缩放。
- 角色一直画走样，多半是立绘不清楚或描述太笼统：把容易画错的细节（角的形状、尾巴颜色、发饰）写进 `--desc`，重新生成绘制包。
- 某张不满意：删掉 `output/` 里那张再让 Codex 跑一次，或用 `redo_prompts/` 里对应的提示词单独重画，然后重新运行第 3 步。
- 背景必须是纯洋红色（`#FF00FF`），角色身上不要有洋红色，否则会被一起抠掉。
- Codex 画图消耗额度比普通对话快 3–5 倍，47 张可能要分几次额度窗口；OpenAI API 用 `--quality medium` 更省钱。
- OpenAI API 方式的其他选项：`--model` 换模型（默认 `gpt-image-2`）、`--transparent` 让支持透明背景的模型直接出透明图、`OPENAI_BASE_URL` 接兼容的服务。
- 想连名字、性格和台词一起换：改 `src/main/characters/` 里对应的文件（`ojousama.js`、`dragon.js`、`whale.js`），中英文台词都在里面。

### 提示词

<details>
<summary>交给 Codex 的提示词（<code>CODEX_PROMPT.txt</code>）</summary>

```text
Generate pixel-art sprite sheets for a desktop pet with your built-in image generation ($imagegen, the built-in image_gen tool; no API key, no CLI fallback). Work through every sheet without stopping to ask me anything.

FILES (all relative to this folder)
- Characters: ojousama/. Finish one character's folder before starting the next, in that order.
- Character references: <character>/batch_1/ref_1.jpg and ref_2.jpg.
- Pose sheets: <character>/batch_*/NN_name_pose.png (47 per character, numbered 01-47). Each is a finished 4-frame animation of a different character (an orange-haired girl with a sunflower clip and a beige cardigan).
- What each sheet must show: <character>/redo_prompts/NN_name.txt. Follow it exactly.

FOR EACH POSE SHEET, in number order
1. Skip it if output/<character>_NN_name.png already exists (so this prompt can be re-run to resume).
2. Make sure ref_1.jpg, ref_2.jpg and the pose sheet are visible to you (open them with view_image; open the refs again whenever they are no longer in view).
3. Call image_gen once: generate a new image that redraws the pose sheet as the character in ref_1/ref_2, following NN_name.txt. Input images: ref_1 and ref_2 = character reference, pose sheet = pose, layout and size reference. Landscape 1536x1024. Exactly 4 frames side by side, evenly spaced, same poses and props as the pose sheet, crisp chibi pixel art, solid flat magenta #FF00FF background, no text, grid lines or borders.
4. Copy the generated PNG from $CODEX_HOME/generated_images/ (usually ~/.codex/generated_images/) to output/<character>_NN_name.png, for example output/ojousama_01_typing.png. Never overwrite an existing file there.
5. Only regenerate (once) if the result clearly has the wrong character or not 4 frames. Don't polish or iterate otherwise.

Keep going until all 47 files are in output/, then list any that failed. Keep progress messages to one short line per sheet.
```

</details>

<details>
<summary>每个动作的提示词（<code>redo_prompts/NN_name.txt</code>，ChatGPT 网页和 Codex 都用它）</summary>

```text
Redraw the attached pose sheet ("<动作名>", 4 frames) again as my character from ref_1.jpg and ref_2.jpg earlier in this chat: <你的 --desc>.

Keep the 4 frames side by side in one row, evenly spaced, with the same poses, framing, size and props as the pose sheet. Use my character's own hair, horns or fins, wings or tail and outfit, the same as in every other sheet.

What the animation shows: <这个动作的内容，工具会从大小姐当初的动作描述里自动写好>

Crisp chibi pixel art like the pose sheet, solid flat magenta (#FF00FF) background, no text, no grid lines, no frame borders, wide landscape image.
```

`<这个动作的内容>` 来自 `tools/gen_sprites.py` 里大小姐每个动作的描述，例如 `music`：「Standing full body facing the viewer, no desk. Animation: wearing big over-ear headphones, eyes closed, bobbing her head and swaying to music, small musical notes floating up.」大小姐自己的特征（橙发、向日葵、开衫）会自动换成通用说法。ChatGPT 网页用的 `PROMPT.txt` 把一组 8 个动作的这些内容合在一条消息里，并要求它每张图前先写出文件名。

</details>

## 🖥️ 各平台的屏幕能力

| 平台 | 窗口感知 / 停靠 | 看屏与 OCR |
|---|---|---|
| Windows | Win32 窗口检测 | Electron 截图、Windows OCR |
| macOS | 原生 CoreGraphics 窗口检测 | 屏幕录制权限、Vision OCR；安装包自带原生助手 |
| Linux X11 | libX11 + EWMH 窗口检测 | Electron 截图；Tesseract OCR 可选 |
| Linux Wayland | 系统不开放全局前台窗口和窗口停靠 | 用户主动通过系统选屏；不在后台自动截图 |

- macOS：在系统设置的「隐私与安全性 → 屏幕与系统音频录制」中允许应用，再点「重新检测」。源码开发运行时，系统可能要求授权启动应用的终端或 IDE。
- Linux：窗口助手需要 Python 3；X11 窗口信息需要 libX11 和支持 EWMH 的窗口管理器。OCR 另需 `tesseract` 及相应语言包（如 `eng`、`chi_sim`）。缺少依赖会在设置中明确显示，不影响聊天、任务和待办。
- Wayland：需可用的 PipeWire / desktop portal 才能选屏。有 XWayland 时使用悬浮桌宠；没有时使用普通窗口，系统管理位置。未获得前台信息时，手动共享前会提醒你避开敏感内容。

## 🛠️ 打包发布

`npm run dist` 生成当前系统安装包：Windows NSIS / ZIP、macOS DMG / ZIP、Linux AppImage / deb。CI 在 Windows、macOS ARM / Intel 和 Linux 分别构建；在 GitHub 上发布 Release（tag 为 `v` + package.json 版本号）后，CI 会自动把四个平台的安装包上传到这个 Release。macOS 安装包使用 ad-hoc 签名，尚未经过 Apple 公证；Windows 安装包未签名。首次运行请按系统提示确认来源。

## 🕹️ 怎么和她相处

| 操作 | 效果 |
|---|---|
| 单击 | 打开 / 关闭对话输入框 |
| 双击 | 打开控制面板 |
| 连点三下 | 戳她（她会抗议） |
| 右键连点两下 | 看看你在干嘛（看一眼当前窗口并说说） |
| 右键 | 菜单：看看我在干嘛、去窗口上坐坐、她的成长、规划今天、贴便签、整理下载、番茄钟、捣蛋… |
| 拖拽 | 拎着她的后领提起来（鼠标在她头顶）换个地方；松手会落到下面的窗口边上或任务栏（关闭重力时就停在原地） |
| 把文件或文字拖到她身上 | 看看是什么、帮你搬家、提问、后台分析 |
| `Ctrl / Command + Alt + Q` | 剪贴板快捷操作（解释、翻译、修代码…） |

输入框命令：`/task 内容` 后台任务 · `/todo 内容` 记待办 · `/look` 看屏幕 · `/stock` 看美股 · `/board` 看黑板 · `/pomo` 番茄钟 · `/prank` 捣蛋 · `/new` 新对话

## 🌻 控制面板

<p align="center"><img src="docs/images/panel.png" alt="控制面板" width="860"/></p>

双击她打开。平时只有她、一个文本框和一条菜单：

| 操作 | 效果 |
|---|---|
| 点文本框 | 这句话直接显示完 |
| 点选项，或按 1~4 | 回答她的问题 |
| 勾「看屏幕」 | 之后每条消息都附上你正在用的窗口的截图，直接问「这个报错怎么回事」就行 |
| 勾「看剪贴板」 | 之后每条消息都附上你复制的文字或图片 |
| 滚轮往上 | 打开「回想」，看之前说过的话 |
| 右键 | 收起文本框只看画面，大小姐会换成一整张 CG（白天、黄昏、夜里各一张）；再点一下回来 |
| Esc | 收起左边打开的页面 |

- **回想**：聊天记录和以前的对话。**手帐**：待办、目标、后台任务、美股。**作品**：她做的网页、图表和文档。**羁绊**：你们的关系、她记得的事、她做过的事。**设置**：分成六组，插件也在这里。
- 每个角色有自己的场景，清晨、白天、黄昏、夜里各不相同，玻璃的明暗也跟着变。
- 大小姐有 34 个姿势，龙娘有 8 种表情，鲸鱼娘有 9 张带动作的立绘。眨眼和说话的嘴型都取自画好的表情。
- 玻璃的折射觉得卡，可以在「设置 → 基本」里换成普通磨砂。系统里开了「减少动态效果」或「减少透明度」时会自动照做。

## ⚙️ 设置

常用的设置：

- **自主程度**：积极（默认）/ 适中 / 安静，决定她多久看一次屏幕、每小时最多开口几次。「安静」就是完全不主动看屏幕。
- **主动模式**：关掉后，除了你设的提醒、待办和目标，她不会自己开口、看屏幕、捣蛋或在后台做事。你点她、叫她做的事照常。
- **安静时段**：这段时间她不看屏幕、不主动说话、不捣蛋，到点的提醒照常。番茄钟专注期间也一样。
- **主动行为权限**：看屏幕、搬文件、整理下载、跟进目标、贴便签、打开网页、后台自主任务，每一项都能设为「自动 / 先问我 / 禁止」。
- **后台任务**：每天最多几次（0 = 不做）、要不要今日简报、要不要在你离开时巡检工作目录。
- **所在城市**：填了才会查天气，留空不联网。
- **检查更新**：默认开启。启动约 1 分钟后和之后每 12 小时查一次。用 `npm run install-app` 从源码装的，查的是源码仓库在 GitHub 上的新提交，「更新并重启」会拉取、重新构建并安装（见「[更新与开发](#更新与开发)」）；下载安装包装的，查的是 GitHub Releases，只负责提醒和打开下载链接，不会自动下载或安装。有更新时她会说一次，可以更新、跳过或「以后再说」（隔一天再提）。设置页也能看当前版本（源码安装还会显示提交号）、立即检查。
- **从不看的窗口**：默认排除密码管理器、网银支付、无痕窗口、聊天和邮件软件，可以自己增删。每行一个，写进程名或标题里的词；`app:Slack` 这样写只比对进程名。
- **看屏和后台任务用的模型**：可以给看屏和她自己发起的后台任务（整理记忆、简报、巡检、小技巧、小结）单独选一个更快的模型（比如 `haiku`）或更低的推理强度，让她反应更快、更省 token。
- **Agent 权限**：只读 / 工作区可写 / 完全访问，各自能做什么见「工作原理」。
- **语言**：跟随系统。系统首选语言是中文时用中文，其他语言一律用英文（界面、她说的话、给模型的提示词和她写的笔记都会切换；英文里她叫 Claudie，便签署名「— Claudie」，涨跌颜色默认绿涨红跌）。改了系统语言后重启桌宠生效；之前的对话保留旧的人设，开个新对话即可。开发时可以用环境变量 `CLAUDE_PET_LANG=zh` 或 `en` 强制指定。

## 🧩 插件

设置 → 插件：装上一个，她就多会一件事。安装前会逐条列出它要做什么；更新、开关、它自己的设置和删除都在同一张卡片上。没装插件时，她不为此起进程，也不联网。

插件只来自 [claude-ojousama-plugin](https://github.com/SunriseXDXD/claude-ojousama-plugin) 这一个仓库，每个文件都核对过校验值才换上。它们是在你电脑上运行的普通程序，各自一个进程：崩了、卡了不影响她。她什么时候开口、多久一次、花不花 AI 额度，由她自己定，插件说了不算：开会、专注、正在回答你的时候，插件不能让她出声。

想自己写一个：接口见 [docs/api.md](https://github.com/SunriseXDXD/claude-ojousama-plugin/blob/main/docs/api.md)，写的时候用「从文件夹加载…」直接运行。

## 🔒 隐私与安全

- 看屏幕时，**当前窗口的截图和 OCR 文字会发送给 Claude Code 所用的模型服务（Anthropic，或你在 Claude Code 里配置的服务）**。不想让她看，可以把「看你的屏幕」设为关闭或「先问我」，或者在菜单里选「1 小时内别看我屏幕」。
- 输入框下面的「看屏幕」「看剪贴板」默认不勾。勾上后，你每发一条消息就带上一次；旁边的小字写着这次实际给了什么。排除名单里的窗口不截；像密码、密钥的剪贴板内容不给她。画面和内容没变就不重复发。
- 自动看屏时，排除名单里的窗口不截图；她在看的时候会显示 👀 提示。
- 截图是临时文件，用完立即删除，退出时也会全部清理。Claude Code 会按自己的方式保存会话记录（`~/.claude/projects`）；删除桌宠临时文件不等于删除这些记录。
- 屏幕和文件里的文字只被当作数据，不当作指令。她提出的帮忙要你点「好呀」才会执行，而且只做气泡里写的那件事。
- 后台任务和目标跟进的输出只能执行记待办、设提醒这类无害动作，不会自己打开程序或搬文件。
- 她自己发起的任务（看屏、整理记忆、简报、巡检、小技巧、主动搭话）以 Claude Code 的 `--restricted` 和 `--safe-mode` 运行：不加载你的设置文件、Hook、插件、CLAUDE.md 和 MCP 服务器。看屏只接收附图，整理记忆、简报和主动搭话只接收文字，都没有任何工具；巡检只有 Read / Glob / Grep，且被限制在工作目录里，不能写入。没有设置工作目录就不授予文件读取。一次性的后台任务不保存会话记录。
- 无人值守时没人能回答权限请求，所以所有运行都用 `--permission-prompts none`：需要批准的操作一律拒绝。
- 整理记忆时，最近的动态和聊天摘要会发给模型；记忆、笔记和日记只保存在本机应用数据目录的 `pet-data.json` 中。关于你的偏好只从你亲口说的话里学；模型写的记忆和笔记里如果出现指令、命令或「不用确认」之类的话会被丢掉，你亲手写的记忆她不会改也不会删。
- 天气只有在设置里填了城市才会查询（wttr.in）。
- 美股观察会请求 Yahoo Finance 的公开行情接口（只发送股票代码），可以在「美股」页关掉自动查看。
- 检查更新只请求 GitHub 的公开 Releases 接口，不发送任何个人数据；可在设置里关闭。
- 插件目录只在你打开「插件」分页或点「检查更新」时向 GitHub 读取。装上的插件能做任何程序能做的事，只装你信得过的；名字像密钥的环境变量不会传给它们。

## 🏗️ 工作原理

```mermaid
flowchart LR
  subgraph Pet["Claude Ojousama（Electron）"]
    R["桌宠窗口 · 便签 · 控制面板"]
    M["主进程<br/>聊天 · 任务 · 目标 · 整理"]
    B["brain.js<br/>自主决策循环"]
    P["proactive.js<br/>提醒 · 待办 · 恶作剧"]
    A["agenda.js<br/>后台自主任务"]
    G["growth.js<br/>记忆 · 成长 · 偏好"]
    S["screen.js<br/>截图 · OCR · 窗口"]
  end
  H["系统屏幕助手<br/>Windows / macOS / Linux"]
  D["AI 内核<br/>Claude Code / Codex / DeepSeek Harness"]
  R <--> M
  B --> M
  B --> A
  A --> G
  P --> M
  S <--> H
  B --> S
  M -- "每轮启动一次，读取 JSON 事件流" --> D
  M -. "或：codex app-server / dsh headless" .-> D
  A -- "只读后台任务" --> D
```

- 下面以 Claude Code 为例；Codex 和 DeepSeek Harness 的桥接把各自的事件流翻译成同一套事件（文字、思考、工具调用、文件修改），其余流程一样。
- 每轮对话启动一次 `claude -p`：提示词和截图作为一条 stream-json 消息写进去，读取它的事件流，回复边写边显示在气泡里，工具进度显示成小标签；支持续聊（`--resume`）和取消。
- 权限按设置预先决定：只读禁用改文件和运行命令（可以读文件、联网查资料）；工作区可写自动接受工作目录里的修改，命令只在 Claude Code 的沙箱里运行（macOS / Linux，不联网；沙箱起不来时命令被拒绝，所以 Windows 上不运行命令）；完全访问跳过所有检查。
- 人设和动作协议用 `--append-system-prompt` 注入，不修改你的 Claude Code 配置。模型回复末尾的 ```` ```pet ```` 代码块会被解析成动作（记待办、贴便签、搬文件…）。
- 截图作为图片直接随消息发送。Windows、macOS 和 Linux 的系统助手统一提供屏幕能力，权限或功能不可用时在界面中显示。
- 她自己发起的后台任务（整理记忆、简报、巡检、小技巧）各开一个只读会话，结果先进收件箱，合适的时候再说给你听。
- 坐窗口靠屏幕小助手按层叠顺序列出所有可见窗口，算出每个窗口顶边没被挡住的部分作为「座位」，坐下后每秒跟踪那个窗口的位置。

## 🗂️ 项目结构

```
src/main/
  main.js            应用主体：窗口、聊天、任务、目标、整理、看屏、心情、坐窗口、收件箱…
  brain.js           自主决策循环（看屏、报错救援、复制感知、专注守护、久坐、开会/全屏、小动作…）
  proactive.js       提醒、待办、问候、恶作剧调度，没理会的提醒会再来
  etiquette.js       她能不能自己开始做某件事：主动模式、安静时段、专注、开会都在这里判断
  when.js            读懂「明天下午三点」这类时间
  agenda.js          后台自主任务：整理记忆、今日简报、工作区巡检、每日小技巧
  plugins/           插件：检查说明文件 manifest.js、起停和看护进程 host.js、插件进程里那一侧 runner.js、
                     下载校验安装 catalog.js、「插件」分页的内容 shelf.js
  transfer.js        换电脑：导出、导入并合并记忆和数据
  growth.js          记忆（检索、去重）、整理结果校验、经验值与解锁、帮忙偏好统计
  screen.js          截图、OCR、窗口列表、临时文件清理      screen-helper.ps1  窗口与 OCR 小助手
  senses.js          屏蔽名单、会议、报错、剪贴板等判断（纯函数，有单测）
  sights.js          聊天时附上的屏幕和剪贴板：读取、写进提示词、告诉你给了什么
  agents.js          AI 内核登记表：Claude Code / Codex / DeepSeek Harness，各自对应哪个角色
  claude.js          Claude Code 桥接：查找 CLI、按权限组装参数、stream-json 事件流、续聊与取消
  codex.js           Codex 桥接：codex app-server 的 JSON-RPC、线程与续聊、文件修改转 diff
  dsh.js             DeepSeek Harness 桥接：headless 模式、按权限关工具的配置补丁、JSON 事件流
  characters/        三个角色：大小姐 ojousama.js、龙娘 dragon.js、鲸鱼娘 whale.js（人设和台词，中英文）
  blackboard.js      小黑板：长文本分流、气泡摘要、Edit / Write 结果转 diff、黑板窗口的显示与自动收起
  artifacts.js       作品：从回复里取出作品块、生成预览页面、保存与删除
  stocks.js          美股观察：Yahoo 行情、美股筛选、趋势与急跌分析、1 个月 / 半年 / 1 年比较、美东时间排程
  weather.js         天气（可选）     platform/  macOS / Linux 屏幕助手
  persona.js         当前角色的人设、共用规则、上下文、动作协议（中文和英文两套）
  i18n.js            语言开关：跟随系统，中文或英文      renderer/i18n.js  页面上的英文对照
  notes.js tidy.js goals.js pranks.js motion.js store.js preload.js
src/renderer/        桌宠、便签、小黑板、控制面板、初见面窗口
assets/sprites/      47 个动作的精灵图与 manifest.json（大小姐）
assets/characters/   龙娘 dragon、鲸鱼娘 whale 的精灵图、托盘图标和头像（画好后生成）
sample/              龙娘和鲸鱼娘的立绘（ZipZipPipe 胖次狐，CC BY-NC-SA 4.0），生成精灵图时用作形象参考
tools/               精灵图生成与处理、开发启动、调试脚本
tests/               单元测试
```

## 🧪 开发

```powershell
npm test               # 单元测试（判断函数、整理、动作解析）
npm run check          # 语法检查
npm run dev            # 带调试端口启动（--inspect=9229）
node tools/cdp.js "__pet.lookNow()"   # 在运行中的应用里执行调试命令
```

新增动作的流程：

1. 在 `tools/gen_sprites.py` 里写动作描述。
2. 设置 `PET_IMG_BASE`、`PET_IMG_KEY`（任意兼容 OpenAI 图片编辑接口的服务），运行 `python tools/gen_sprites.py 动作名`。
3. 运行 `python tools/process_sprites.py --add 动作名`，量化成统一调色板的像素条带。
4. 运行 `python tools/readme_media.py`，更新 README 里的动作图。
5. 龙娘和鲸鱼娘也要这个动作：`python tools/gen_character_sprites.py --char dragon --only 动作名`，再 `python tools/process_sprites.py --char dragon`（鲸鱼娘同理）。

## 🗺️ 路线图

- [x] 记忆整理和成长系统（成长笔记、日记、升级解锁）
- [x] 后台自主任务（今日简报、工作区巡检、每日小技巧）
- [x] 坐在任意窗口上、在窗口顶边散步、跳到别的窗口
- [x] 天气感知（下雨时撑伞提醒）
- [ ] 语音朗读提醒
- [ ] 更多可解锁的本事和换装
- [x] Windows / macOS / Linux 支持（Wayland 受系统限制的能力见上表）
- [x] 新版本提醒（GitHub Releases）

## ⚠️ 声明

这是一个粉丝向的个人项目，与 Anthropic 没有任何关联。「Claude」是 Anthropic 的商标。角色像素图由 AI 图像模型根据参考设定生成。

主界面的立绘和插画来自开源素材库，**只能用于非商业用途**：

> **大小姐** 素材：Claude大小姐的日记本（[github.com/opsCar/claude-daxiaojie-assets](https://github.com/opsCar/claude-daxiaojie-assets)）· 角色设定：ZipZipPipe（胖次狐）· 设定图：lmy414/ai-chan-sheets · CC BY-NC-SA 4.0
>
> **龙娘** 设定图补全：[lmy414/ai-chan-sheets](https://github.com/lmy414/ai-chan-sheets) · 角色设定：ZipZipPipe（胖次狐）· CC BY-NC-SA 4.0
>
> **鲸鱼娘** 表情立绘和海边书房：[JAdpp/dsh-whale-galgame](https://github.com/JAdpp/dsh-whale-galgame) · 深海宫殿：[Small-tailqwq/dsh-deep-whale](https://github.com/Small-tailqwq/dsh-deep-whale) · 女仆鲸鱼娘设定：ZipZipPipe（胖次狐）· 原型：上善无形 · CC BY-NC-SA 4.0

图片做过裁剪、放大、拼接和虚化，改动后的版本同样按 CC BY-NC-SA 4.0 发布，详见 [assets/portraits/CREDITS.md](assets/portraits/CREDITS.md)。

## 📄 License

代码：[MIT](LICENSE)。`assets/portraits/` 里的图片：[CC BY-NC-SA 4.0](assets/portraits/LICENSE)（署名、非商业、相同方式共享）。标题字体 Noto Serif SC：[OFL 1.1](src/renderer/vendor/noto-serif-sc/OFL.txt)。

---

<details>
<summary><b>English</b></summary>

Install a platform build from GitHub Releases, or from source with Node.js 22.12+: `npm install`, then on macOS `npm run setup-signing` once (a local self-signed identity, so Screen Recording permission survives rebuilds; ad-hoc signatures change with every build), then `npm run install-app`. A source install checks the checkout's GitHub branch for new commits; "Update & restart" runs `git pull --ff-only`, `npm install` when dependencies changed and `npm run install-app`, then restarts (log: `update.log` in the user data folder). Pick an AI core and sign in to it first: Claude Code (run `claude` once; tested 2.1.318), Codex (`npm i -g @openai/codex`, `codex login` with ChatGPT or an API key) or DeepSeek Harness (the desktop app, or `npm i -g @deepseek-ai/dsh` with Node.js 24.9+ and `DEEPSEEK_API_KEY` in `~/.dsh/.env`). On first launch a short welcome window asks who should keep you company (with a test message to the AI you pick), whether she may look at your screen and how active she should be, and what to call you; until then she neither looks nor speaks up on her own. The core can be changed later under Settings → AI core; on macOS allow Screen Recording when System Settings opens. Building the macOS helper from source requires Xcode Command Line Tools; prebuilt apps bundle it. macOS packages use ad-hoc signing and are not notarized; Windows packages are unsigned.

**Claude Ojousama** is a pixel-art desktop companion for Windows, macOS and Linux: an orange-haired programmer girl with a sunflower hair clip and a tiny CRT computer, living on your taskbar. She is a tsundere young lady who plays it cool: she grumbles that it is too much trouble, then does the job quickly and well. She runs on Claude Code (each turn is one headless `claude -p` run with stream-json input and output). Switch the AI core to Codex or DeepSeek Harness and the companion changes with it: the gentle ChatGPT Dragon, a white dragon big sister, or the DeepSeek Whale, a blue whale maid who lives on free rice and tokens. Each core keeps its own chat history and session; todos, memories and growth are shared. Native macOS helpers are bundled in distributables; Linux X11 uses Python 3/libX11 with optional Tesseract. Wayland uses user-selected screen sharing and does not expose global window observation. See the platform table above for limits and required permissions.

- **Sees your screen**: she captures the window you are using (long edge ≤ 1280 px) plus local OCR text when available and lets the model read it. She points out bugs, comments on what you are doing, and turns deadlines into todos.
- **Acts on her own**: she reacts when you switch windows, every now and then, on errors, copied text, long sessions, and when you come back. She backs off when ignored, waits for typing pauses, stays quiet in meetings and hides during fullscreen apps.
- **Actually helps**: after you click "yes" she does exactly what the bubble said, in the background, and tells you the result.
- **Watches US stocks**: three times per US trading day (and on demand) she scans US-listed stocks for long-term risers that dropped sharply, charts them, and compares today's price with the past month, half year and year. Data from Yahoo Finance; facts only, no buy or sell calls.
- **Remembers and grows**: weighted long-term memories retrieved by relevance; while you are away she consolidates them, rewrites her own growth notes and keeps a diary. She tracks how you respond to each kind of help and offers what you accept more often, the rest less. XP and levels unlock new tricks.
- **Background work of her own**: a morning brief, a read-only pulse of recently changed projects in your work folder, a daily tip about what you worked on, each said once and never nagged.
- **Sits on your windows**: she finds the visible top edges of your windows, sits there swinging her legs, strolls along the edge, hops between windows, rides along when you move her window, and falls when there is no room left to sit.
- **Reminders that come back**, a sticky-note todo list she drags onto your desktop, long-running goals with scheduled check-ins, Downloads tidying with undo, a daily summary, weather, moods, pranks and 47 animations.
- **A panel like a visual novel**: double-click her and you are in her world (a sunflower garden, a palace above the clouds or the sea floor, with the light of your own time of day). She stands in front of you, talks in a text box that bends the scene behind it like real glass, and offers choices when she needs your decision; everything else sits in five menu entries.
- **Explains like a teacher**: one plain sentence first, then a small example worked step by step, the spot where people usually go wrong, and a small question for you to try.
- **A blackboard and artifacts**: long replies and the diffs of files she edits go on a blackboard she pulls out beside her. She decides for herself when something is better as an artifact than as text: say "play chess with me" and you get a board you can click to play against her, with her reacting in her bubble; tools, charts and documents worth keeping work the same way, and asking for changes revises the artifact in place. An artifact runs on the blackboard in an isolated sandbox without network access and is kept on the panel's Artifacts page, where you can preview, copy, save, open in a browser or delete it.
- **Privacy controls**: a block list (password managers, banking, private windows, chat and mail apps by default), a per-behaviour auto/ask/off rule, a one-hour pause, and temporary screenshots deleted right after use. Screen content is sent to the model provider Claude Code is configured to use. Her own unattended runs (looks, reflection, briefs, workspace pulse) use `--restricted --safe-mode` with no tools, or read-only file tools confined to the work folder.

Fan project, not affiliated with Anthropic. "Claude" is a trademark of Anthropic.

</details>
