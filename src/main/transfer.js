'use strict'
// Moving her to another computer: export what she knows about you to one file, and merge such a file (or
// a raw pet-data.json) into what is already here. Merging never deletes anything, counts are not added up
// (importing the same file twice changes nothing), and settings that belong to one computer or decide what
// she may do (paths, permissions, rules) stay out, whatever the file says.
const fs = require('fs')
const path = require('path')
const { T } = require('./i18n')
const { DEFAULTS } = require('./store')
const { KINDS: HELP_KINDS, MAX_MEMORIES, MEM_KINDS, cleanLearned, levelFor, similarity } = require('./growth')
const { KINDS: ARTIFACT_KINDS, MAX_KEPT } = require('./artifacts')
const { DEFAULT_BLOCK } = require('./senses')
const { normalizeEvery } = require('./goals')

const APP = 'claude-ojousama'
const FORMAT = 1
const DAY = 864e5
/** Personal preferences that mean the same on every computer. Taken over only where this one still has the default. */
const PORTABLE = ['userName', 'mischief', 'autonomy', 'proactive', 'waterMinutes', 'llmRemarkMinutes', 'quietStart', 'quietEnd', 'nagMinutes', 'summaryTime', 'weatherCity', 'agendaPerDay', 'morningBrief', 'boardAuto', 'boardHideSeconds', 'stockAuto', 'stockDefaultPool', 'stockDropPct', 'stockColors']
/** Lists that are joined. */
const LISTS = { stockWatch: [], screenBlock: DEFAULT_BLOCK }
const CORES = ['claude', 'codex', 'dsh']
const ROLES = ['user', 'assistant', 'error']
const PARTS = ['memories', 'growth', 'stats', 'todos', 'reminders', 'goals', 'artifacts', 'activity']
// Artifact ids become file names.
const ARTIFACT_ID = /^af[a-z0-9]{1,40}$/

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const str = (v, max = 1e6) => (typeof v === 'string' ? v.slice(0, max) : '')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const nextId = (prefix, items) => prefix + (items.reduce((n, x) => Math.max(n, Number(String(x.id).slice(1)) || 0), 0) + 1)

// ---------------------------------------------------------------- export / read

function exportData(data, { platform = process.platform, now = Date.now() } = {}) {
  const settings = {}
  for (const k of [...PORTABLE, ...Object.keys(LISTS)]) if (data.settings[k] != null) settings[k] = data.settings[k]
  const out = { settings: { ...settings, backend: data.settings.backend }, pet: { affection: num(data.pet.affection) }, chat: data.chat, chats: data.chats }
  for (const k of PARTS) out[k] = data[k]
  return { app: APP, format: FORMAT, exportedAt: now, platform, data: out }
}

/** The data in an export file or a raw pet-data.json; throws with a message for the user. */
function parseImport(text) {
  let file
  try {
    file = JSON.parse(String(text).replace(/^\ufeff/, ''))
  } catch {
    throw new Error(T('这不是记忆文件，或者文件不完整', "This isn't a memory file, or it is incomplete"))
  }
  if (obj(file).app === APP) {
    if (!(file.format <= FORMAT)) throw new Error(T('这个文件是更新的版本导出的，请先更新这台电脑上的桌宠', 'This file comes from a newer version. Update the pet on this computer first'))
    return obj(file.data)
  }
  const raw = obj(file)
  if (raw.settings && (raw.memories || raw.chat)) return raw
  throw new Error(T('这不是桌宠的记忆文件', "This isn't one of her memory files"))
}

/** Copy the data file next to itself before an import; returns the copy's path. */
function backupFile(file, now = Date.now()) {
  const stamp = new Date(now).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
  for (let i = 0; ; i++) {
    const to = path.join(path.dirname(file), `pet-data.backup-${stamp}${i ? '-' + i : ''}.json`)
    try {
      fs.copyFileSync(file, to, fs.constants.COPYFILE_EXCL)
      return to
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
  }
}

// ---------------------------------------------------------------- merge

function mergeSettings(local, incoming) {
  const out = {}
  for (const k of PORTABLE) {
    const d = DEFAULTS.settings[k]
    if (typeof incoming[k] === typeof d && same(local[k], d) && !same(incoming[k], d)) out[k] = incoming[k]
  }
  for (const [k, base] of Object.entries(LISTS)) {
    if (!Array.isArray(incoming[k])) continue
    const own = Array.isArray(local[k]) ? local[k] : base
    const all = [...new Set([...own, ...incoming[k].filter((x) => typeof x === 'string' && x.trim())])]
    if (all.length > own.length) out[k] = all
  }
  return out
}

function mergeMemories(local, incoming) {
  const out = local.map((m) => ({ ...m }))
  let added = 0
  for (const x of list(incoming)) {
    const own = x.source === 'user'
    // What a model wrote is checked again: it is shown to every later chat.
    const text = own ? str(x.text, 200).trim() : cleanLearned(str(x.text), 300)
    if (!text) continue
    const m = { id: '', text, ts: num(x.ts), kind: MEM_KINDS.has(x.kind) ? x.kind : 'fact', weight: Math.max(1, Math.min(5, num(x.weight, 3))), source: own ? 'user' : str(x.source, 20) || 'chat', hits: num(x.hits) }
    const twin = out.find((y) => y.text === text || similarity(y.text, text) >= 0.75)
    if (!twin) {
      out.push({ ...m, id: nextId('m', out) })
      added++
      continue
    }
    const twinOwn = twin.source === 'user'
    if (own === twinOwn ? m.ts > twin.ts : own) twin.text = text
    if (own) twin.source = 'user'
    twin.weight = Math.max(twin.weight, m.weight)
    twin.hits = Math.max(twin.hits || 0, m.hits)
    twin.ts = Math.max(twin.ts, m.ts)
  }
  // The same rule as when she learns something new: the least important, oldest learned ones go first.
  const drop = out
    .filter((m) => m.source !== 'user')
    .sort((a, b) => a.weight - b.weight || a.ts - b.ts)
    .slice(0, Math.max(0, out.length - MAX_MEMORIES))
  return { memories: out.filter((m) => !drop.includes(m)), added }
}

function mergeGrowth(local, incoming) {
  const xp = Math.max(num(local.xp), num(incoming.xp))
  const clean = (v) => (Array.isArray(v) ? v : []).map((s) => cleanLearned(str(s), 300)).filter(Boolean)
  const notes = num(incoming.lastReflectAt) > num(local.lastReflectAt) ? [...clean(incoming.notes), ...local.notes] : [...local.notes, ...clean(incoming.notes)]
  const diary = new Map(local.diary.map((d) => [d.date, d]))
  for (const d of list(incoming.diary)) {
    const text = str(d.text, 1000)
    if (!/^\d{4}-\d\d-\d\d$/.test(d.date) || !text) continue
    const mine = diary.get(d.date)
    if (!mine) diary.set(d.date, { date: d.date, text })
    else if (!mine.text.includes(text)) diary.set(d.date, { ...mine, text: text.includes(mine.text) ? text : `${mine.text} ／ ${text}` })
  }
  const join = (a, b, key) => {
    const seen = new Set(a.map((x) => x[key]))
    const more = list(b).filter((x) => str(x[key]) && !seen.has(x[key])).map((x) => ({ ts: num(x.ts), [key]: str(x[key], 300) }))
    return [...a, ...more].sort((x, y) => x.ts - y.ts)
  }
  return {
    ...local,
    xp,
    level: levelFor(xp),
    notes: [...new Set(notes)].slice(0, 8),
    diary: [...diary.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-30),
    insights: join(local.insights, incoming.insights, 'text').slice(-20),
    learned: join(local.learned, incoming.learned, 'topic').slice(-30),
  }
}

function mergeStats(local, incoming) {
  const out = { ...local }
  for (const kind of Object.keys(HELP_KINDS)) {
    if (!incoming[kind] || typeof incoming[kind] !== 'object') continue
    const a = obj(local[kind])
    out[kind] = {}
    for (const k of ['offered', 'accepted', 'declined', 'ignored']) out[kind][k] = Math.max(num(a[k]), num(incoming[kind][k]))
  }
  return out
}

function mergeChat(local, incoming) {
  const key = (m) => `${m.ts}|${m.role}|${m.text}`
  const mine = local.messages || []
  const seen = new Set(mine.map(key))
  const more = []
  for (const m of list(incoming.messages)) {
    if (!ROLES.includes(m.role) || typeof m.text !== 'string' || !num(m.ts) || seen.has(key(m))) continue
    const ids = (Array.isArray(m.artifacts) ? m.artifacts : []).filter((id) => ARTIFACT_ID.test(id))
    more.push({ role: m.role, text: m.text, ts: m.ts, ...(m.typed ? { typed: true } : {}), ...(ids.length ? { artifacts: ids } : {}) })
  }
  const messages = [...mine, ...more].sort((a, b) => a.ts - b.ts).slice(-300)
  // A session lives in the other computer's CLI: only this computer's own can be resumed here.
  return { chat: { sessionId: local.sessionId || null, messages }, added: messages.filter((m) => more.includes(m)).length }
}

/** All conversations by AI core, whichever one is active. */
function conversations(data) {
  const out = {}
  for (const id of CORES) if (obj(data.chats)[id]) out[id] = obj(data.chats[id])
  const active = CORES.includes(obj(data.settings).backend) ? data.settings.backend : 'claude'
  out[active] = obj(data.chat)
  return out
}

/** Numbered items (t1, g1…): the ids of two computers collide, the creation time tells them apart. */
function mergeNumbered(prefix, local, incoming, take, update = (x) => x) {
  const out = local.map((x) => ({ ...x }))
  let added = 0
  for (const x of list(incoming)) {
    const at = out.findIndex((y) => y.createdAt === x.createdAt)
    if (!num(x.createdAt)) continue
    if (at >= 0) {
      out[at] = update(out[at], x)
      continue
    }
    const item = take(x)
    if (!item) continue
    out.push({ ...item, id: nextId(prefix, out) })
    added++
  }
  return { items: out, added }
}

function mergeReminders(local, incoming, now) {
  const out = [...local]
  for (const r of list(incoming)) {
    const id = str(r.id, 60)
    const daily = r.repeat === 'daily'
    if (!id || !str(r.text) || !num(r.at) || r.fired || (!daily && r.at <= now) || out.some((x) => x.id === id)) continue
    const at = r.at > now ? r.at : r.at + (Math.floor((now - r.at) / DAY) + 1) * DAY
    out.push({ id, text: str(r.text, 200), at, repeat: daily ? 'daily' : null, fired: false, createdAt: num(r.createdAt, now) })
  }
  return out
}

function mergeArtifacts(local, incoming) {
  const byId = new Map(local.map((a) => [a.id, a]))
  const changed = []
  let added = 0
  for (const a of list(incoming)) {
    if (!ARTIFACT_ID.test(a.id) || !ARTIFACT_KINDS.includes(a.kind) || !str(a.content) || !str(a.title)) continue
    const mine = byId.get(a.id)
    if (mine && mine.ts >= num(a.ts)) continue
    if (mine) changed.push(a.id)
    else added++
    byId.set(a.id, { id: a.id, kind: a.kind, lang: str(a.lang, 40), title: str(a.title, 200), content: a.content, ts: num(a.ts), version: num(a.version, 1), by: str(a.by, 40), backend: CORES.includes(a.backend) ? a.backend : '', session: str(a.session, 200) })
  }
  const all = [...byId.values()].sort((a, b) => b.ts - a.ts)
  return { artifacts: all.slice(0, MAX_KEPT), added, stale: [...changed, ...all.slice(MAX_KEPT).map((a) => a.id)] }
}

/**
 * Merge imported data into this computer's. Pure: returns `patch` (whole new values by store key, except
 * `settings`, which holds only the changed ones) and a `summary` of what is new.
 */
function mergeData(local, incoming, { now = Date.now() } = {}) {
  const memories = mergeMemories(local.memories, incoming.memories)
  const todos = mergeNumbered(
    't',
    local.todos,
    incoming.todos,
    (t) => str(t.text) && { text: str(t.text, 200), done: !!t.done, due: num(t.due) || null, createdAt: t.createdAt },
    (mine, t) => (t.done && !mine.done ? { ...mine, done: true } : mine)
  )
  // Paused: otherwise both computers would work on the same goal, and overdue ones would start at once.
  const goals = mergeNumbered(
    'g',
    local.goals,
    incoming.goals,
    (g) =>
      str(g.title) && {
        title: str(g.title, 60),
        detail: str(g.detail, 1000),
        every: normalizeEvery(g.every),
        at: /^\d{1,2}:\d{2}$/.test(g.at) ? g.at : '09:00',
        status: g.status === 'done' ? 'done' : 'paused',
        createdAt: g.createdAt,
        nextAt: num(g.nextAt, now),
        sessionId: null,
        log: list(g.log).map((x) => ({ ts: num(x.ts), text: str(x.text, 2000) })).slice(-30),
        question: null,
        answer: null,
        unread: false,
        running: false,
      }
  )
  const artifacts = mergeArtifacts(local.artifacts, incoming.artifacts)

  const mine = conversations(local)
  const theirs = conversations(incoming)
  const chats = {}
  let messages = 0
  for (const id of CORES) {
    if (!mine[id] && !theirs[id]) continue
    const r = mergeChat(obj(mine[id]), obj(theirs[id]))
    messages += r.added
    chats[id] = r.chat
  }
  const active = local.settings.backend
  const chat = chats[active]
  delete chats[active]
  for (const id of Object.keys(chats)) if (!chats[id].messages.length && !chats[id].sessionId) delete chats[id]

  const acts = new Set(local.activity.map((a) => `${a.ts}|${a.text}`))
  const activity = [...local.activity, ...list(incoming.activity).filter((a) => num(a.ts) && str(a.text) && !acts.has(`${a.ts}|${a.text}`)).map((a) => ({ ts: a.ts, kind: str(a.kind, 20), icon: str(a.icon, 8) || '•', text: str(a.text, 200), ...(ARTIFACT_ID.test(a.artifact) ? { artifact: a.artifact } : {}) }))]

  return {
    patch: {
      settings: mergeSettings(local.settings, obj(incoming.settings)),
      memories: memories.memories,
      growth: mergeGrowth(local.growth, obj(incoming.growth)),
      stats: mergeStats(local.stats, obj(incoming.stats)),
      pet: { ...local.pet, affection: Math.max(num(local.pet.affection), Math.min(999, num(obj(incoming.pet).affection))) },
      chat,
      chats,
      todos: todos.items,
      reminders: mergeReminders(local.reminders, incoming.reminders, now),
      goals: goals.items,
      artifacts: artifacts.artifacts,
      activity: activity.sort((a, b) => b.ts - a.ts).slice(0, 200),
    },
    summary: { memories: memories.added, messages, todos: todos.added, goals: goals.added, artifacts: artifacts.added, stalePages: artifacts.stale },
  }
}

module.exports = { exportData, parseImport, mergeData, backupFile }
