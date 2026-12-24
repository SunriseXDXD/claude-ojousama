'use strict'
// Starts, watches and stops plugins, each in its own process, so that one that crashes or hangs is only its own problem.
// A process of its own is not a sandbox: a plugin is ordinary Node code (that's why they come from one place only).
const { EventEmitter } = require('events')
const fs = require('fs')
const path = require('path')
const { T, lang } = require('../i18n')
const { ID, readManifest, settingFits, settingValues } = require('./manifest')

const RUNNER = path.join(__dirname, 'runner.js')
const TIMES = {
  start: 10000, // start() has this long
  stop: 3000, // and stop() this long, then the process is killed
  restart: [1000, 5000, 30000], // waits before trying again after the 1st, 2nd and 3rd crash
  window: 10 * 60000, // that many crashes within this time and she gives up on it
  settle: 300, // a plugin run from its own folder starts again this long after the last change there
}
const LOG_BYTES = 200 * 1024
const LOG_LINE = 4000

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

/** Plugins don't get the keys and tokens that happen to be in the app's environment. */
function safeEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !/KEY|TOKEN|SECRET|PASSWORD/i.test(k)))
}

/**
 * Events: 'change' (id) when view() has something new, 'log' (id, text), 'gone' (id) when its process has ended.
 * `spawn(runner, args, { env })` returns a process with postMessage, kill, pid, 'message' and 'exit' (args[0] is the
 * plugin's id; stdout / stderr, if there, go to its log). `state` reads and writes settings.plugins:
 * { [id]: { enabled, values, linked: a folder to run it from while it is being made } }.
 */
class PluginHost extends EventEmitter {
  constructor({ root, spawn, bridge, state, character = () => null, platform = process.platform, now = Date.now, times = TIMES }) {
    super()
    Object.assign(this, { root, spawn, bridge, state, character, platform, now, times })
    this.plugins = new Map() // id -> what is going on with it (see entry)
  }

  // ---------------------------------------------------------------- what there is

  conf(id) {
    const all = this.state.get()
    return (isObject(all) && Object.hasOwn(all, id) && isObject(all[id]) && all[id]) || {}
  }

  setConf(id, partial) {
    const all = this.state.get()
    this.state.set({ ...(isObject(all) ? all : {}), [id]: { ...this.conf(id), ...partial } })
  }

  /** Every plugin that is installed or known from the settings. */
  ids() {
    const all = this.state.get()
    let folders = []
    try {
      folders = fs.readdirSync(this.root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    } catch {} // nothing was ever installed
    return [...new Set([...folders, ...(isObject(all) ? Object.keys(all) : [])])].filter((id) => ID.test(id)).sort()
  }

  dir(id) {
    return this.conf(id).linked || path.join(this.root, id)
  }

  /** Its own folder to write in: outside the plugin's code, which an update replaces. */
  dataDir(id) {
    return path.join(this.root, '.data', id)
  }

  logFile(id) {
    return path.join(this.root, '.data', id + '.log')
  }

  read(id) {
    const r = readManifest(this.dir(id), { platform: this.platform })
    if (r.ok && r.manifest.id !== id) return { ok: false, error: T('这个插件的文件夹名和它的 id 对不上', "This plugin's folder and its id don't match") }
    return r
  }

  view() {
    return this.ids().map((id) => {
      const { ok, manifest, error } = this.read(id)
      const p = this.entry(id)
      return {
        id,
        name: ok ? T(manifest.name.zh, manifest.name.en) : id,
        description: ok ? T(manifest.description.zh, manifest.description.en) : '',
        linked: !!this.conf(id).linked,
        log: p.log || fs.existsSync(this.logFile(id)) ? this.logFile(id) : '',
        version: ok ? manifest.version : '',
        enabled: !!this.conf(id).enabled,
        status: p.status,
        error: p.error || error || '',
        manifest: manifest || null,
        values: ok ? settingValues(manifest, this.conf(id).values) : {},
        panel: p.panel,
      }
    })
  }

  // ---------------------------------------------------------------- start and stop

  entry(id) {
    let p = this.plugins.get(id)
    if (!p) this.plugins.set(id, (p = { id, wanted: false, status: 'stopped', error: '', panel: null, crashes: [], child: null, log: '' }))
    return p
  }

  set(p, status, error = '') {
    p.status = status
    p.error = error
    this.emit('change', p.id)
  }

  async startAll() {
    this.closed = false
    await Promise.all(this.ids().filter((id) => this.conf(id).enabled).map((id) => this.start(this.entry(id))))
  }

  /** For quitting: nothing starts again after this. */
  async stopAll() {
    this.closed = true
    await Promise.all([...this.plugins.values()].map((p) => this.stop(p)))
  }

  /** Resolves once it runs, or once it is clear that it doesn't (see view()). */
  async enable(id) {
    this.setConf(id, { enabled: true })
    const p = this.entry(id)
    p.crashes = []
    await this.start(p)
  }

  async disable(id) {
    this.setConf(id, { enabled: false })
    await this.stop(this.entry(id))
  }

  /** Run fn while the plugin is stopped and can't start; afterwards it is on again if it is switched on. */
  async replace(id, fn) {
    const p = this.entry(id)
    while (p.held) await p.held
    let release
    p.held = new Promise((resolve) => (release = resolve))
    try {
      await this.stop(p)
      return await fn()
    } finally {
      p.held = null
      release()
      if (this.conf(id).enabled) {
        p.crashes = []
        await this.start(p)
      } else {
        this.unwatch(p)
        this.emit('change', id)
      }
    }
  }

  /** It is not installed any more: its switch and settings go. */
  async forget(id) {
    await this.stop(this.entry(id))
    const { [id]: _gone, ...rest } = this.state.get() || {}
    this.state.set(rest)
    this.plugins.delete(id)
    this.emit('change', id)
  }

  /** Run it from the folder it is being written in, in place of an installed one, and again whenever its code changes. */
  async link(id, dir) {
    await this.replace(id, () => this.setConf(id, { linked: dir, enabled: true }))
  }

  /** Back to the installed one, if there is one. */
  async unlink(id) {
    if (!fs.existsSync(path.join(this.root, id))) return this.forget(id)
    await this.replace(id, () => this.setConf(id, { linked: undefined }))
  }

  watch(p) {
    const dir = this.conf(p.id).linked
    if (p.watched === dir) return
    this.unwatch(p)
    if (!dir) return
    try {
      p.watcher = fs.watch(dir, { recursive: true }, (_what, file) => {
        if (!/\.(js|json)$/.test(file || '') || /(^|[\\/])node_modules[\\/]/.test(file)) return
        clearTimeout(p.changed)
        p.changed = setTimeout(() => this.replace(p.id, () => {}).catch((e) => this.log(p, e.stack)), this.times.settle)
      })
      p.watcher.on('error', () => this.unwatch(p)) // the folder is gone
      p.watched = dir
    } catch (e) {
      this.log(p, `changes in ${dir} are not noticed: ${e.message}`)
    }
  }

  unwatch(p) {
    clearTimeout(p.changed)
    if (p.watcher) p.watcher.close()
    p.watcher = p.watched = null
  }

  /** The user chose a value on the plugin's card. false = there is no such setting or value. */
  setValue(id, key, value) {
    const { ok, manifest } = this.read(id)
    const setting = ok && manifest.settings.find((s) => s.key === key)
    if (!setting || !settingFits(setting, value)) return false
    this.setConf(id, { values: { ...settingValues(manifest, this.conf(id).values), [key]: value } })
    const p = this.entry(id)
    if (p.child) this.post(p, 'settings', settingValues(manifest, this.conf(id).values))
    this.emit('change', id)
    return true
  }

  async start(p) {
    p.wanted = true
    while (p.stopping || p.held) await (p.stopping || p.held)
    if (!p.wanted || this.closed) return
    if (p.child) return p.ready
    clearTimeout(p.retry)
    this.watch(p)
    const { ok, manifest, error } = this.read(p.id)
    if (!ok) return this.set(p, 'failed', error)
    let child
    try {
      fs.mkdirSync(this.dataDir(p.id), { recursive: true })
      child = this.spawn(RUNNER, [p.id], { env: safeEnv() })
    } catch (e) {
      this.log(p, `could not start: ${e.stack}`)
      return this.set(p, 'failed', T('这个插件启动不了', "This plugin can't be started"))
    }
    p.child = child
    p.ready = new Promise((resolve) => (p.settle = resolve))
    p.deadline = setTimeout(() => {
      p.hung = true
      this.log(p, `start() did not finish within ${this.times.start / 1000} s`)
      this.kill(child)
    }, this.times.start)
    child.on('message', (m) => p.child === child && this.receive(p, m))
    child.on('error', (e) => this.log(p, `process error: ${(e && e.stack) || e}`))
    child.on('exit', (code) => p.child === child && this.exited(p, code))
    for (const out of [child.stdout, child.stderr]) if (out) out.on('data', (d) => this.log(p, String(d).trimEnd()))
    this.post(p, 'init', {
      dir: this.dir(p.id),
      main: manifest.main,
      lang: lang(),
      character: this.character(),
      dataDir: this.dataDir(p.id),
      settings: settingValues(manifest, this.conf(p.id).values),
    })
    return p.ready
  }

  async stop(p) {
    p.wanted = false
    clearTimeout(p.retry)
    if (!p.held) this.unwatch(p)
    if (p.child && !p.stopping) {
      const { child } = p
      clearTimeout(p.deadline)
      p.stopping = new Promise((resolve) => (p.gone = resolve))
      p.deadline = setTimeout(() => this.kill(child), this.times.stop)
      this.post(p, 'stop')
    }
    if (p.stopping) await p.stopping
    else if (p.status !== 'stopped' || p.error) this.set(p, 'stopped')
    this.flushLog(p)
  }

  /** For good: a plugin may ignore a polite signal. */
  kill(child) {
    try {
      if (child.pid) process.kill(child.pid, 'SIGKILL')
    } catch {}
    child.kill()
  }

  exited(p, code) {
    clearTimeout(p.deadline)
    const { stopping, hung, gone, settle } = p
    p.child = p.stopping = p.panel = null
    p.hung = false
    if (stopping) this.set(p, 'stopped')
    else if (hung) this.set(p, 'failed', T('这个插件启动后一直没有反应，先停掉了', 'This plugin never finished starting, so it was stopped'))
    else this.crashed(p, code)
    settle()
    if (gone) gone()
    p.gone = null
    this.emit('gone', p.id)
  }

  crashed(p, code) {
    this.log(p, `the process ended by itself (${code})`)
    const { restart, window } = this.times
    const now = this.now()
    p.crashes = [...p.crashes.filter((t) => now - t < window), now]
    const wait = restart[p.crashes.length - 1]
    if (wait == null) return this.set(p, 'failed', T('这个插件接连崩溃了好几次，先停掉了', 'This plugin kept crashing, so it was stopped'))
    p.retry = setTimeout(() => this.start(p), wait)
    this.set(p, 'stopped', T('这个插件刚才崩溃了，等一下会自己重开', 'This plugin just crashed and will start again in a moment'))
  }

  // ---------------------------------------------------------------- messages

  post(p, event, ...args) {
    this.send(p.child, { event, args })
  }

  send(child, message) {
    try {
      child.postMessage(message)
    } catch {} // it is on its way out: 'exit' follows
  }

  receive(p, m) {
    if (!isObject(m)) return
    const args = Array.isArray(m.args) ? m.args : []
    if (m.call) return this.answer(p, m.id, String(m.call), args)
    if (m.event === 'log') return this.log(p, String(args[0]))
    if (m.event === 'started' && !p.stopping && !p.hung) {
      clearTimeout(p.deadline)
      this.set(p, 'running')
      p.settle()
    }
    if (m.event === 'panel') {
      p.panel = isObject(args[0]) ? args[0] : null
      this.emit('change', p.id)
    }
  }

  async answer(p, id, name, args) {
    const { child } = p
    let reply
    try {
      if (!Object.hasOwn(this.bridge, name)) throw new Error(`pet.${name} is not available`)
      reply = { id, ok: true, value: await this.bridge[name](p.id, ...args) }
    } catch (e) {
      reply = { id, ok: false, error: String((e && e.message) || e) }
    }
    if (p.child === child) this.send(child, reply)
  }

  /** Another girl moved in: tell the plugins that run. */
  characterChanged() {
    for (const p of this.plugins.values()) if (p.child) this.post(p, 'character', this.character())
  }

  /** The button on its card was pressed. */
  press(id, button) {
    const p = this.plugins.get(id)
    if (p && p.child) this.post(p, 'panel', button)
  }

  /** The user told her to do something this plugin offers. false = it can't be passed on. */
  command(id, command) {
    const p = this.plugins.get(id)
    const { ok, manifest } = this.read(id)
    if (!p || p.status !== 'running' || !ok || !manifest.commands.some((c) => c.id === command)) return false
    this.post(p, 'command', command)
    return true
  }

  // ---------------------------------------------------------------- logs

  log(p, text) {
    text = text.slice(0, LOG_LINE)
    this.emit('log', p.id, text)
    p.log = (p.log + `${new Date().toISOString()} ${text}\n`).slice(-LOG_BYTES)
    if (!p.logTimer) p.logTimer = setTimeout(() => this.flushLog(p), 500)
  }

  /** Append; past twice the limit the file is cut back to its last LOG_BYTES. */
  flushLog(p) {
    clearTimeout(p.logTimer)
    p.logTimer = null
    if (!p.log) return
    const file = this.logFile(p.id)
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.appendFileSync(file, p.log)
      if (fs.statSync(file).size > 2 * LOG_BYTES) fs.writeFileSync(file, fs.readFileSync(file).subarray(-LOG_BYTES))
    } catch (e) {
      console.warn('[plugins] log not written:', e.message)
    }
    p.log = ''
  }
}

module.exports = { PluginHost, TIMES }
