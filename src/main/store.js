'use strict'
// Tiny JSON-file store with debounced atomic writes. One file per app, plus pet-data.bak.json (an earlier good
// version). A damaged file is kept as pet-data.corrupt-<time>.json and the backup is used instead.
const fs = require('fs')
const path = require('path')
const { T } = require('./i18n')

const DEFAULTS = {
  settings: {
    backend: 'claude', // AI core, and with it her character: claude (Claude 大小姐) | codex (ChatGPT 龙娘) | dsh (DeepSeek 鲸鱼娘)
    codexExe: '', // '' -> look for `codex` on PATH and in the usual install folders
    codexModel: '', // '' -> Codex's default model
    codexEffort: '', // '' -> default; minimal | low | medium | high | xhigh
    dshExe: '', // '' -> `dsh` on PATH, else the DeepSeek Harness app
    dshModel: '', // '' -> DeepSeek Harness's default; or "provider/model"
    claudeExe: '', // '' -> look for `claude` on PATH and in the usual install folders
    claudeModel: '', // '' -> Claude Code's default; an alias (sonnet / opus / haiku) or a full model name
    claudeEffort: '', // '' -> default; low | medium | high | xhigh | max
    claudeGlanceModel: '', // screen looks and background jobs; '' = same as chat
    claudeGlanceEffort: '',
    scale: 1.5,
    permission: 'read-only', // read-only | workspace-write | danger-full-access
    cwd: '',
    hotkey: 'CommandOrControl+Alt+Q',
    gravity: true,
    wander: true,
    proactive: true,
    mischief: 2, // 0 off .. 3 very naughty
    waterMinutes: 60,
    llmRemarkMinutes: 90, // 0 disables LLM-generated proactive remarks
    quietStart: '23:30',
    quietEnd: '08:00',
    userName: '',
    autoStart: false,
    nagMinutes: 5, // come back about an ignored alert after N minutes (0 = never)
    watchFolders: null, // null -> the Downloads folder
    // Rules for things she does on her own: auto | ask | off
    onboarded: false, // the first-run questions are answered; until then she starts nothing by herself
    rules: { fileMove: 'ask', tidy: 'ask', open: 'auto', goals: 'auto', note: 'auto', screen: 'auto', research: 'auto', agenda: 'auto' },
    // Autonomy: quiet | normal | active
    autonomy: 'active',
    screenBlock: null, // null -> senses.DEFAULT_BLOCK
    distractions: null, // null -> senses.DEFAULT_DISTRACT
    quietInMeetings: true,
    hideOnFullscreen: true,
    showOverFullscreen: false, // stay visible above fullscreen games/videos (overrides hideOnFullscreen)
    clipboardWatch: true,
    chatScreen: false, // the box under the text box: what you say to her goes with a picture of the window you are using
    chatClipboard: false, // and what you copied
    focusGuard: true,
    climbWindows: true,
    idleActions: true,
    summaryTime: '18:30', // '' disables the daily summary
    weatherCity: '', // '' = no weather (nothing is fetched)
    agendaPerDay: 6, // background jobs she may start on her own per day (0 = none)
    morningBrief: true,
    workspacePulse: true, // read-only look at recently changed projects in the work folder while away
    updateCheck: true, // look for new GitHub releases (never downloads by itself)
    glass: true, // the panel's glass bends the scene behind it; off = plain frosted panes
    boardAuto: true, // math, code, tables, very long replies and changed files go on the blackboard; the bubble keeps the first sentence
    boardHideSeconds: 120, // put the blackboard away after this long without attention (0 = never)
    stockAuto: true, // US stock watch: scan three times per trading day
    stockTimes: ['10:00', '13:00', '16:15'], // New York time (after the open, midday, after the close)
    stockDefaultPool: true, // ~125 large US companies, plus stockWatch
    stockWatch: [], // the user's own US tickers
    stockDropPct: 10, // below the 1-month high by this much (or 0.7x in 5 trading days) = a rapid drop
    stockColors: T('red-up', 'green-up'), // red-up (红涨绿跌, the Chinese convention) | green-up (the US one)
    plugins: {}, // id -> { enabled, values: its settings, linked: a folder to run it from while it is being made }
  },
  update: { checkedAt: 0, latest: null, error: '', notifiedVersion: '', skipVersion: '', laterUntil: 0 },
  pet: { x: null, y: null, affection: 0, mood: 0, lastGreetDay: '', lastNightNag: '', lastNoteDay: '', lastSummaryDay: '', screenPauseUntil: 0, lastRainDay: '', lastGiftAt: 0, panelSize: null },
  growth: { xp: 0, level: 1, notes: [], diary: [], insights: [], learned: [], lastReflectAt: 0, reflectCursor: 0, reflectDay: '', reflectsToday: 0, lastBriefDay: '', lastPulseDay: '', lastTipDay: '', agendaDay: '', agendaRuns: 0 },
  stats: {}, // help kind -> { offered, accepted, declined, ignored }
  inbox: [], // suggestions waiting to be shown once
  chat: { sessionId: null, messages: [] }, // the current AI core's conversation
  chatArchive: [], // finished conversations, newest first (at most 30): { id, backend, title, endedAt, sessionId, messages }
  artifacts: [], // pages, pictures, documents and code files she made (newest first; pages in userData/artifacts)
  chats: {}, // the other AI cores' conversations, by backend id, while they wait to be switched back to
  note: { pinned: true },
  watch: { seen: {}, pending: {} },
  tidyLog: { at: 0, moves: [], dirs: [] },
  todos: [],
  reminders: [],
  tasks: [],
  alerts: [], // things waiting for the user's acknowledgement (re-shown when ignored)
  goals: [],
  memories: [],
  activity: [],
}

const DEFAULT_RULES = DEFAULTS.settings.rules
/** Settings of the old Codex / DeepSeek Harness bridges that no longer mean anything. */
const OBSOLETE_SETTINGS = ['codexGlanceModel', 'codexGlanceEffort', 'provider', 'model', 'reasoningEffort', 'sourceProfile', 'dshWebUrl', 'loadAgentsMd', 'loadSkills', 'glanceModel', 'glanceEffort']
const BACKEND_IDS = ['claude', 'codex', 'dsh']

const BACKUP_AGE_MS = 10 * 60000

/** Wait without giving up the thread: only for a file that is locked for a moment at startup or on quit. */
function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
  } catch {}
}
function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

class Store {
  constructor(dir, { fs: io = fs, retryMs = [1000, 5000, 30000] } = {}) {
    this.fs = io
    this.retryMs = retryMs
    this.file = path.join(dir, 'pet-data.json')
    this.backup = path.join(dir, 'pet-data.bak.json')
    /** null, or what happened to a damaged data file: { corrupt: path of the kept file, from: 'backup' | 'none' } */
    this.recovered = null
    /** Called once per run of failed writes. */
    this.onError = () => {}
    this.failures = 0
    this.mainGood = false // the file on disk is known to be whole: only then may it replace the backup
    this.keepFirst = false // a damaged or unreadable file that has not been copied aside yet
    io.mkdirSync(dir, { recursive: true })
    const data = this.load()
    this.data = {}
    for (const [k, v] of Object.entries(DEFAULTS)) {
      if (Array.isArray(v)) this.data[k] = Array.isArray(data[k]) ? data[k] : []
      else this.data[k] = { ...v, ...(data[k] || {}) }
    }
    // Settings of the old bridges that mean nothing now go; an unknown AI core falls back to Claude Code.
    for (const key of OBSOLETE_SETTINGS) delete this.data.settings[key]
    if (!BACKEND_IDS.includes(this.data.settings.backend)) this.data.settings.backend = 'claude'
    // Someone who already used her before the first-run questions existed is not asked them.
    if (Object.keys(data).length && !('onboarded' in (data.settings || {}))) this.data.settings.onboarded = true
    // Nested defaults: keep rules added in newer versions.
    this.data.settings.rules = { ...DEFAULT_RULES, ...(this.data.settings.rules || {}) }
    this.timer = null
  }

  /** The data on disk; from the backup when the main file is damaged or can't be read. */
  load() {
    let main = this.read(this.file)
    for (let i = 0; main.locked && i < 3; i++) {
      sleepSync(100)
      main = this.read(this.file)
    }
    if (main.data || main.missing) {
      this.mainGood = !!main.data
      return main.data || {}
    }
    const backup = this.read(this.backup)
    this.recovered = { corrupt: this.corruptName(), from: backup.data ? 'backup' : 'none' }
    this.keepFirst = true
    this.keepCorrupt()
    return backup.data || {}
  }

  read(file) {
    let text
    try {
      text = this.fs.readFileSync(file, 'utf8')
    } catch (e) {
      return e.code === 'ENOENT' ? { missing: true } : { locked: true }
    }
    try {
      const data = JSON.parse(text)
      if (data && typeof data === 'object' && !Array.isArray(data)) return { data }
    } catch {}
    return {}
  }

  corruptName() {
    const base = path.join(path.dirname(this.file), `pet-data.corrupt-${stamp()}`)
    for (let i = 0; ; i++) {
      const to = `${base}${i ? '-' + i : ''}.json`
      if (!this.fs.existsSync(to)) return to
    }
  }

  /** Copy the damaged file aside. Until that has worked it is never written over. */
  keepCorrupt() {
    try {
      this.fs.copyFileSync(this.file, this.recovered.corrupt)
      this.keepFirst = false
    } catch (e) {
      console.warn('[store] could not keep the damaged file yet:', e.message)
    }
    return !this.keepFirst
  }

  get(key) {
    return this.data[key]
  }

  set(key, value) {
    this.data[key] = value
    this.save()
  }

  patch(key, partial) {
    this.data[key] = { ...this.data[key], ...partial }
    this.save()
    return this.data[key]
  }

  save() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 300)
  }

  /** Write now. Never throws: false means it did not reach the disk and will be tried again. */
  flush() {
    clearTimeout(this.timer)
    try {
      if (this.keepFirst && !this.keepCorrupt()) throw Object.assign(new Error('the damaged data file is still locked'), { code: 'EBUSY' })
      this.write(this.file + '.tmp', JSON.stringify(this.data, null, 2))
      this.refreshBackup()
      this.fs.renameSync(this.file + '.tmp', this.file)
      this.mainGood = true
      this.failures = 0
      return true
    } catch (e) {
      const wait = this.retryMs[Math.min(this.failures, this.retryMs.length - 1)]
      if (!this.failures++) {
        console.error('[store] write failed:', e.message)
        try {
          this.onError(e)
        } catch {}
      }
      clearTimeout(this.timer) // onError may have saved something
      this.timer = setTimeout(() => this.flush(), wait)
      if (this.timer.unref) this.timer.unref() // a disk that stays full must not keep the process alive
      return false
    }
  }

  /** The last write before quitting: there is no later retry, so wait out a short lock here. */
  close() {
    for (let i = 0; i < 5; i++) {
      if (this.flush()) return true
      sleepSync(100)
    }
    return false
  }

  /** On the disk, not just in the system's cache, before it takes the place of the old file. */
  write(file, text) {
    const fd = this.fs.openSync(file, 'w')
    try {
      this.fs.writeFileSync(fd, text, 'utf8')
      this.fs.fsyncSync(fd)
    } finally {
      this.fs.closeSync(fd)
    }
  }

  /** Keep the version that is about to be replaced, at most every ten minutes. Failing here doesn't stop the save. */
  refreshBackup() {
    if (!this.mainGood) return
    try {
      const age = this.fs.existsSync(this.backup) ? Date.now() - this.fs.statSync(this.backup).mtimeMs : Infinity
      if (Math.abs(age) <= BACKUP_AGE_MS) return
      const tmp = this.backup + '.tmp'
      this.fs.copyFileSync(this.file, tmp)
      this.fs.utimesSync(tmp, new Date(), new Date()) // a copy keeps the old time on Windows
      this.fs.renameSync(tmp, this.backup)
    } catch (e) {
      console.warn('[store] backup failed', e.message)
    }
  }
}

module.exports = { Store, DEFAULTS, DEFAULT_RULES, OBSOLETE_SETTINGS }
