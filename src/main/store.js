'use strict'
// Tiny JSON-file store with debounced atomic writes. One file per app.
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
    rules: { fileMove: 'ask', tidy: 'ask', open: 'auto', goals: 'auto', note: 'auto', screen: 'auto', research: 'auto', agenda: 'auto' },
    // Autonomy: quiet | normal | active
    autonomy: 'active',
    screenBlock: null, // null -> senses.DEFAULT_BLOCK
    distractions: null, // null -> senses.DEFAULT_DISTRACT
    quietInMeetings: true,
    hideOnFullscreen: true,
    showOverFullscreen: false, // stay visible above fullscreen games/videos (overrides hideOnFullscreen)
    clipboardWatch: true,
    focusGuard: true,
    climbWindows: true,
    idleActions: true,
    summaryTime: '18:30', // '' disables the daily summary
    weatherCity: '', // '' = no weather (nothing is fetched)
    agendaPerDay: 6, // background jobs she may start on her own per day (0 = none)
    morningBrief: true,
    workspacePulse: true, // read-only look at recently changed projects in the work folder while away
    updateCheck: true, // look for new GitHub releases (never downloads by itself)
    boardAuto: true, // math, code, tables, very long replies and changed files go on the blackboard; the bubble keeps the first sentence
    boardHideSeconds: 120, // put the blackboard away after this long without attention (0 = never)
    stockAuto: true, // US stock watch: scan three times per trading day
    stockTimes: ['10:00', '13:00', '16:15'], // New York time (after the open, midday, after the close)
    stockDefaultPool: true, // ~125 large US companies, plus stockWatch
    stockWatch: [], // the user's own US tickers
    stockDropPct: 10, // below the 1-month high by this much (or 0.7x in 5 trading days) = a rapid drop
    stockColors: T('red-up', 'green-up'), // red-up (红涨绿跌, the Chinese convention) | green-up (the US one)
  },
  update: { checkedAt: 0, latest: null, error: '', notifiedVersion: '', skipVersion: '', laterUntil: 0 },
  pet: { x: null, y: null, affection: 0, mood: 0, lastGreetDay: '', lastNightNag: '', lastNoteDay: '', lastSummaryDay: '', screenPauseUntil: 0, lastRainDay: '', lastGiftAt: 0 },
  growth: { xp: 0, level: 1, notes: [], diary: [], insights: [], learned: [], lastReflectAt: 0, reflectCursor: 0, reflectDay: '', reflectsToday: 0, lastBriefDay: '', lastPulseDay: '', lastTipDay: '', agendaDay: '', agendaRuns: 0 },
  stats: {}, // help kind -> { offered, accepted, declined, ignored }
  inbox: [], // suggestions waiting to be shown once
  chat: { sessionId: null, messages: [] }, // the current AI core's conversation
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

class Store {
  constructor(dir) {
    this.file = path.join(dir, 'pet-data.json')
    fs.mkdirSync(dir, { recursive: true })
    let data = {}
    try {
      data = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    } catch {}
    this.data = {}
    for (const [k, v] of Object.entries(DEFAULTS)) {
      if (Array.isArray(v)) this.data[k] = Array.isArray(data[k]) ? data[k] : []
      else this.data[k] = { ...v, ...(data[k] || {}) }
    }
    // Settings of the old bridges that mean nothing now go; an unknown AI core falls back to Claude Code.
    for (const key of OBSOLETE_SETTINGS) delete this.data.settings[key]
    if (!BACKEND_IDS.includes(this.data.settings.backend)) this.data.settings.backend = 'claude'
    // Nested defaults: keep rules added in newer versions.
    this.data.settings.rules = { ...DEFAULT_RULES, ...(this.data.settings.rules || {}) }
    this.timer = null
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

  flush() {
    clearTimeout(this.timer)
    const tmp = this.file + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8')
    fs.renameSync(tmp, this.file)
  }
}

module.exports = { Store, DEFAULTS, DEFAULT_RULES, OBSOLETE_SETTINGS }
