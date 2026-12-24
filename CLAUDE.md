# Claude Ojousama — notes for Claude Code

Electron desktop pet (pixel-art AI companion). The user (repo owner, GitHub `SunriseXDXD/claude-ojousama`, fork of
`Silasvanceneo/claude-ojousama`) speaks Chinese; replies to them in Chinese unless they write in English.
This file summarises a long claude.ai session (Nov–Dec 2026) that built most of the current features.

## Run, test, ship

- `npm start` — run from source (dev). `npm run install-app` — build + install to `~/Applications` (macOS) and launch.
- `node docs/review/repro/smoke.js` — starts the real app with isolated data and a mock CLI and checks nine behaviours.
- `npm test` — node test files chained in package.json (add new test files there). `npm run check` — syntax check of
  `src/main`, `src/main/characters`, `src/renderer`.
- `tests/main.test.js` needs Electron's binary for the current OS, and `tests/updater.test.js` a release asset for its
  arch. Both pass on x64 Linux after `npm ci`; they fail where `node_modules` came from another OS or on arm64 Linux
  (e.g. a VM that mounts the Mac's folder) — not a code problem.
- macOS: run `npm run setup-signing` once. It creates a stable local code-signing identity so Screen Recording
  permission survives rebuilds (ad-hoc signatures change every build). `install-app` resets TCC when the signature changes.
- Updates: a source install checks the checkout's upstream branch (`git fetch`, e.g. origin/main) against the commit
  it was built from (`build-info.json`, written by `tools/build-app.js`, git-ignored, packaged). "更新并重启" runs
  `git pull --ff-only` → `npm install` (only if package.json/lock changed) → `npm run install-app -- --no-launch` → relaunch.
  On Windows the installer stops the running app, so `install.ps1 -Launch` is started detached and she quits (`handoff`).
  Code: `src/main/source-update.js`; release downloads still use `src/main/updater.js` (GitHub Releases).
- Nothing is committed by the assistant; the user commits and pushes themselves.

## Architecture (src/main)

- `main.js` — app wiring, IPC, chat turns (`chatTurn`, `chat(text,{display})` queue), bubbles (`say`), blackboard
  routing (`toBoard`), snapshot sent to the panel, update flow, artifacts IPC.
- AI cores: `agents.js` registry → `claude.js` (Claude Code `claude -p` stream-json), `codex.js` (`codex app-server`
  JSON-RPC, approvalPolicy never), `dsh.js` (DeepSeek Harness `dsh --profile headless --json` + YAML patch; needs real
  Node ≥24.9, never Electron's node). Session ids are prefixed `claude:` / `codex:` / `dsh:` so a core never resumes
  another's session.
- Characters: `characters/ojousama.js` (Claude 大小姐, tsundere, 本小姐, signs notes 小克), `dragon.js` (ChatGPT 龙娘,
  gentle white dragon), `whale.js` (DeepSeek 鲸鱼娘, 本鱼 / 鱼片, hates "大肥鱼"). Each has identity zh/en, line banks
  with identical keys, name/me/sign/voice, sprites dir. Switching core switches character, sprites, tray icon, avatar.
- `persona.js` — how she chats (TALK), how she explains things (TEACH), RULES_ZH/EN, action protocol + current character. Rules are JS template literals: escape
  backticks (``\`\`\`\``) when editing. Use `P.me()`, `P.name()`, `P.voice()`, `P.sign()` in strings, never hard-coded 本小姐.
- Her way of talking: TALK/TEACH rules plus each character's own ✗/✓ examples (`talk`, `teach` in `characters/*.js`; the
  examples matter more than the rules). What she says on her own (looks, `remarkPrompt`) gets `contextBlock({ casual: true })`
  (no to-dos/goals unless due within 2 h), her latest lines (`state.saidLately`) and passes `P.humanize()`, which cuts
  "你正在看…" announcing and "看够了就去复习" chores and leaves '' (= say nothing) when nothing else is in the line.
  `P.pick` goes through a line bank before repeating; `P.line(key, vars)` fills a bank line's `{blanks}`. Lines that show
  character belong in the banks, not in main.js.
- `bond.js` — affection → five steps with a name; the step's `how` goes into the prompt, the hearts into the panel.
- `store.js` — settings + data (`chat` = current core's conversation, `chats` = other cores' conversations by backend
  id, `artifacts`). Unknown backend resets to claude.
  Writes are atomic and never throw (`flush()` returns false and retries; `close()` on quit). `pet-data.bak.json` is an
  earlier good version; a damaged file is kept as `pet-data.corrupt-*.json` and `store.recovered` says what happened.
- `etiquette.js` — the one place that decides what she may start on her own (`may('look'|'talk'|'prank'|'job'|'focus-guard')`
  in main.js / the controller): first run, 主动模式, quiet hours, focus, meetings. Ask it in every new self-started
  feature. Things the user set up (reminders, due to-dos, goals, stock watch) or clicked don't ask.
- `when.js` — `parseWhen`: the times people and models write (zh/en). `runActions` returns what failed and
  `failureText` makes her say so; never swallow a failed action.
- First run: `renderer/welcome.*` + `firstMeeting` / `finishOnboarding` / `testAgent`; until `settings.onboarded` no model call
  and no screenshot. Data from before it existed counts as onboarded.
- Bubbles: `sayLive` streams into one bubble, `say` takes it over; also mirrored to the panel (`chat:live`). The mouse on a
  bubble stops its countdown (`holdBubble`, main process owns the clock). The input box folds away on blur and keeps the
  draft (`state.inputDraft`); Esc throws it away.
- Chat: messages sent while she is busy are stored at once with `queued`; 停止 stops only the current answer; role `note` =
  app remarks, never sent to the model. 新对话 moves the old one to `chatArchive` (30, per core, not transferred).
- `sights.js` — the two boxes under the text box (`chatScreen` / `chatClipboard`, off by default, not transferred). While
  ticked, every message the user types (`job.typed` only) takes a picture of the window they use (`windowForChat`: her own
  panel is in front then, so the last used one) and the clipboard at the moment it is sent. `describe` puts them into the
  context as data and skips what the session already has (`state.shown`); `labels` = what the user sees under the box and in
  回想 (`message.with`). 看屏幕 set to 关闭, a pause and the never-look list win over the box; `senses.isSecret` and the
  password managers' formats keep passwords out. Electron 44's clipboard is async and has no `readImage`.
- `plugins/` — plugins (设置 → 插件). `host.js` runs each enabled one in its own `utilityProcess` (`runner.js` builds its `pet`),
  restarts it after a crash (1 / 5 / 30 s, then gives up), kills one that hangs, and runs a developer's folder in place
  (`conf.linked`, restarted when its .js / .json change). `catalog.js` reads `index.json` of the plugin repository (only when the
  page is opened, at most every 10 min) and swaps in a folder only after every file matched its size and SHA-256; `shelf.js` = the
  cards for `renderer/plugin-view.js`; `manifest.js` checks plugin.json. Every rule about speaking, rate limits, full screen and AI
  quota is enforced by the app (`pluginBridge` in main.js, `may('plugin')`), never left to a plugin. The interface is documented in
  the plugin repository's `docs/api.md`: changing it means changing both. Data in `userData/plugins`, choices in `settings.plugins`
  (not transferred). Nothing installed = no process, no network, no folder. No plugin is ever named in this repository.
- `transfer.js` — moving to another computer (panel → 羁绊 → 她记得的 → 导出/导入记忆). `mergeData(local, incoming)` is pure and
  idempotent (max, not sum); reads an export file or a raw `pet-data.json`. New store keys are not carried over unless
  added there. Never let paths, `permission`, `rules` or model settings through; artifact ids are validated (file names).
- `blackboard.js` + `renderer/board.*` — only when needed: code, LaTeX math, tables, very long replies (>420 zh /
  1100 en chars or >14 lines), red/green diffs, artifacts; ordinary prose stays in the bubble. Math is drawn by KaTeX
  vendored in `src/renderer/vendor/katex` (0.16.47, woff2 fonts only); `markdown.js` renders it only where `katex` is loaded.
- `artifacts.js` — artifact blocks in replies: ````` ````artifact html|svg|markdown|code:LANG Title `````. Saved to
  `userData/artifacts/<id>.html` (+ list in store, max 60). Same title in the same conversation = new version (replaces).
  Pages start with a CSP that blocks the network (`HEAD`) and run in `sandbox="allow-scripts allow-popups"` iframes; injected script routes web links to the browser and
  exposes `ojousama.say(text)` (bubble line, rate-limited, deduped) and `ojousama.ask(text)` (chat message, only with
  user activation). She decides herself when to make one (games like chess, tools, charts, keepable docs).
- The panel is a visual-novel scene (`renderer/panel.*`) in high-resolution art; only the desktop pet is pixel art.
  `scene.js`: blurred background picture per character and time of day, drifting petals / motes / bubbles, the whole painting
  on right click. `portrait.js`: her, one WebGL2 pass that bends a standing picture (breathing, head, hair), fades between
  poses and lays patches over it (closed eyes, mouths); a plain 2D canvas when there is no real GPU. Motion must stay
  a closed formula of time or damped by `ease`: springs integrated per frame blow up on slow machines. `stage.js`: `POSES`
  (animation → pose pictures, best first), `placeFor` (her face stays above the text box), faces for lines and the
  letter-by-letter text box. `glass.js` gives every `.glass`
  element an SVG displacement map of its size used in `backdrop-filter`. `sendPet` mirrors say / say-update / say-ttl / hush /
  anim to it on the `stage` channel; bubble buttons become choices. A long answer opens on the panel's 黑板 page when the
  panel is in front (`readInPanel`, decided once per answer), otherwise on the blackboard window.
  Pages: `PAGES` in panel.js (5 menu entries; `openPanel('todos')` etc. still work, `chat` = the scene). Colours are CSS
  variables: `data-char` × `data-tone` (light by day, dark from 17:00). The stock chart keeps its own light card.
  No pixel font in the panel: `Panel Serif` = `vendor/noto-serif-sc` (Noto Serif SC, OFL, cut down to GB2312 + what `src` uses)
  for her lines, names, titles and the menu; everything else is the system sans.
- `assets/portraits/<id>/`: `manifest.json` (`frame` size, `cx`/`chin`/`neck` of her face, `rest`/`teach` pose lists, `poses`:
  `img` + optional patches `closed`/`rest`/`half`/`open` as [x, y, w, h on patches.webp, x, y in the frame], `shut` = eyes stay
  closed), pose pictures, `scene-<dawn|day|dusk|night>.webp`, `cg-*.webp`. A new pose = a picture of the same frame + a line in
  the manifest + its name in `POSES`. The main process hands the bytes over (`panel:portrait`); WebGL refuses file:// images.
  Expressions, blinking and mouths are always cut from drawn pictures, never drawn by code (the user found that stiff).
  `dragon` = busts from lmy414/ai-chan-sheets (`设定图/` only; its `参考原图/` is not licensed) joined to the front view's body;
  `whale` = JAdpp/dsh-whale-galgame; `ojousama` = opsCar/claude-daxiaojie-assets. All CC BY-NC-SA 4.0: keep CREDITS.md, LICENSE
  and the line in 设置 → 基本, non-commercial only.
- `renderer/markdown.js` — shared Markdown subset (UMD) for the board, the panel's chat and artifact pages.
- i18n: `T(zh, en)` everywhere; static panel/board HTML strings need an entry in `renderer/i18n.js` (the i18n test checks
  page coverage). Language follows the system (Chinese → zh, else en).

## Behaviour decisions the user asked for (keep them)

- Right-click twice = "look at what I'm doing"; double left-click = control panel. Drag holds her by the top; she drops
  onto the nearest window edge and rides along when that window moves.
- Looks (screen glances) are added to chat context. Held emotions persist until the user interacts.
- US stock watch (3×/trading day + manual), long-term risers that dropped sharply, compared with 1m / 6m / 1y.
- Each AI core keeps its own chat history; switching cancels a running reply (`state.chatEpoch` guard).
- A failed answer (403, no network…) goes by itself after 9 s: from the bubble, the text box (back to her last real line)
  and the conversation (`sayFailed` / `sweepErrors`; old ones go at start). What the user said stays. Lines of `kind`
  'passing' / 'failed' are never what the panel goes back to.
- The choices always stand above the text box (`--talk-top`); without room (`Stage.choicesFit`) they go inside it.
- The panel shows high-resolution art and no pixel font (the user found pixels too coarse there); the desktop pet stays pixel art.
- The panel stays simple: her, one text box, one menu. New features go into an existing page, not a new menu entry.
- She talks like a person, not a narrator or a to-do reminder, and explains like a patient teacher (see TALK / TEACH).
- Under the input there are two checkboxes, 看屏幕 and 看剪贴板: while ticked, chat takes both into account.
- Playing games is a plugin, not part of this repo: plugins live in a separate repo (`claude-ojousama-plugin`). Plans:
  `docs/plans/2026-12-24-plugin-host.md` first, then `docs/plans/2026-12-24-game-companion.md`.
- README puts installation first; sprite customisation is documented under 🎨 自定义她的形象.

## Sprites pipeline (tools/)

- Claude's strips: `assets/sprites` (47 animations, 4 frames, manifest.json). Dragon/whale: `assets/characters/<id>/sprites`
  + `head.png`/`tray.png` (cut from the wave frame). A character missing an animation falls back to Claude's strip.
  `assets/characters/<id>/sprites` also overrides a character's default look (works for `ojousama`).
- Making art: `tools/make_gpt_pack.py [--char id]` builds a zip (refs, pose sheets, prompts, `CODEX_PROMPT.txt`) for
  ChatGPT web or Codex built-in image generation; `tools/gen_character_sprites.py` uses the OpenAI API. Look
  (refs + description) is saved in `assets/characters/<id>/look.json` (git-ignored from packaging).
- Processing: `python3 tools/process_sprites.py --char <id> --from <folder>` (names like `whale_07_sit.png`). Steps: key out
  magenta, cut 4 frames (snap to empty columns), `split_frames` gives pieces a cut sliced off back to their own frame,
  scale to Claude's desk height (outliers >20% rescaled to Claude's size), palette, `stabilize` (align frames by
  head/torso/legs median overlap; `MOVES_SIDEWAYS` = tumble, dance, dangle, magic, umbrella are not shifted; thin
  edge slivers dropped), anchors (rope/sink/boards), icons.
- Fixing finished strips: `--stabilize <dirs>`; `--recut <dir> <old-strips-dir> names…` rebuilds from older strips
  (Claude's originals are in git commit `67ab523`: `git archive 67ab523 assets/sprites | tar -x -C /tmp/orig`).
- Lessons: never delete a piece at a frame edge without checking whose it is — sliced hair belongs to the neighbour
  frame and deleting it leaves a flat-cut lock (that was the "头发被切掉了" bug). Effects cut by the edge (stars,
  sparkles, dust) are legitimate. Raw source sheets: `assets/characters/*/raw` (git-ignored); Claude's raws are not
  available. `output/` (Codex drop folder) is git-ignored.

## Known limitations / open items

- Real sign-in flows for Codex/DeepSeek Harness and the DeepSeek Harness.app bundled CLI path were only tested against
  mocks. Artifact decision quality depends on the model following the prompt.
- `tumble` frames of some characters are slightly clipped at the right edge in the source art (would need redrawing).
- 6 moderate npm audit warnings (minimatch via electron-builder) are build-time only; don't `npm audit fix --force`
  (it downgrades electron-builder).
