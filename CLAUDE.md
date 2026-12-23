# Claude Ojousama — notes for Claude Code

Electron desktop pet (pixel-art AI companion). The user (repo owner, GitHub `SunriseXDXD/claude-ojousama`, fork of
`Silasvanceneo/claude-ojousama`) speaks Chinese; replies to them in Chinese unless they write in English.
This file summarises a long claude.ai session (Nov–Dec 2026) that built most of the current features.

## Run, test, ship

- `npm start` — run from source (dev). `npm run install-app` — build + install to `~/Applications` (macOS) and launch.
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
- `persona.js` — shared RULES_ZH/EN + action protocol + current character. Rules are JS template literals: escape
  backticks (``\`\`\`\``) when editing. Use `P.me()`, `P.name()`, `P.voice()`, `P.sign()` in strings, never hard-coded 本小姐.
- `store.js` — settings + data (`chat` = current core's conversation, `chats` = other cores' conversations by backend
  id, `artifacts`). Unknown backend resets to claude.
- `transfer.js` — moving to another computer (panel → 成长 → 导出/导入记忆). `mergeData(local, incoming)` is pure and
  idempotent (max, not sum); reads an export file or a raw `pet-data.json`. New store keys are not carried over unless
  added there. Never let paths, `permission`, `rules` or model settings through; artifact ids are validated (file names).
- `blackboard.js` + `renderer/board.*` — only when needed: code, LaTeX math, tables, very long replies (>420 zh /
  1100 en chars or >14 lines), red/green diffs, artifacts; ordinary prose stays in the bubble. Math is drawn by KaTeX
  vendored in `src/renderer/vendor/katex` (0.16.47, woff2 fonts only); `markdown.js` renders it only where `katex` is loaded.
- `artifacts.js` — artifact blocks in replies: ````` ````artifact html|svg|markdown|code:LANG Title `````. Saved to
  `userData/artifacts/<id>.html` (+ list in store, max 60). Same title in the same conversation = new version (replaces).
  Pages run in `sandbox="allow-scripts allow-popups"` iframes; injected script routes web links to the browser and
  exposes `ojousama.say(text)` (bubble line, rate-limited, deduped) and `ojousama.ask(text)` (chat message, only with
  user activation). She decides herself when to make one (games like chess, tools, charts, keepable docs).
- `renderer/markdown.js` — shared Markdown subset (UMD) for the board and artifact pages.
- i18n: `T(zh, en)` everywhere; static panel/board HTML strings need an entry in `renderer/i18n.js` (the i18n test checks
  page coverage). Language follows the system (Chinese → zh, else en).

## Behaviour decisions the user asked for (keep them)

- Right-click twice = "look at what I'm doing"; double left-click = control panel. Drag holds her by the top; she drops
  onto the nearest window edge and rides along when that window moves.
- Looks (screen glances) are added to chat context. Held emotions persist until the user interacts.
- US stock watch (3×/trading day + manual), long-term risers that dropped sharply, compared with 1m / 6m / 1y.
- Each AI core keeps its own chat history; switching cancels a running reply (`state.chatEpoch` guard).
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
