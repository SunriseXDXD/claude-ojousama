'use strict'
// The plugins that can be installed: reads the list in the plugin repository, and installs, updates and removes them.
// Files are fetched one by one from one commit, checked against the list (size and SHA-256), and only a complete,
// checked folder takes the place of the old one.
const { createHash, randomBytes } = require('crypto')
const nodeFs = require('fs')
const path = require('path')
const { T } = require('../i18n')
const { API, ID, VERSION, insidePath, isText, readManifest } = require('./manifest')

/** The only place plugins come from: they are ordinary programs, so this is a matter of trust. */
const REPO = 'SunriseXDXD/claude-ojousama-plugin'
const RAW = `https://raw.githubusercontent.com/${REPO}/`
const LIST_MS = 10 * 60000 // the list is asked for at most this often
const FILE_MS = 60000 // for one file
const MAX_FILES = 200
const MAX_BYTES = 20 * 1024 * 1024
const INDEX_BYTES = 2 * 1024 * 1024

/** An error whose message is for the user. */
class Told extends Error {}
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

function newerThan(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  const i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && x[i] > y[i]
}

/** An entry of the list that can be shown. What is needed to install it is checked by `filesOf`. */
function isEntry(e) {
  return isObject(e) && typeof e.id === 'string' && ID.test(e.id) && typeof e.version === 'string' && VERSION.test(e.version) && Number.isInteger(e.api) && isText(e.name) && isText(e.description) && Array.isArray(e.files)
}

/** The files to fetch, or null when the entry asks for something it must not. */
function filesOf(e) {
  if (typeof e.ref !== 'string' || !/^[0-9a-f]{40}$/.test(e.ref) || !insidePath(e.path) || e.files.length > MAX_FILES) return null
  const ok = e.files.every((f) => isObject(f) && insidePath(f.path) && Number.isInteger(f.bytes) && f.bytes >= 0 && typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/.test(f.sha256))
  // Windows and macOS don't tell "a.js" from "A.js".
  if (!ok || new Set(e.files.map((f) => f.path.toLowerCase())).size !== e.files.length) return null
  return e.files.reduce((n, f) => n + f.bytes, 0) <= MAX_BYTES ? e.files : null
}

/** The body, given up as soon as it is longer than it may be. */
async function readBody(res, max) {
  const parts = []
  let size = 0
  for await (const part of res.body || []) {
    size += part.length
    if (size > max) throw new Told(T('下载到的文件和目录里写的对不上，没有安装', "A downloaded file doesn't match the list, so nothing was installed"))
    parts.push(part)
  }
  return Buffer.concat(parts)
}

class Catalog {
  /** hold(id, fn): run fn while the plugin is stopped (PluginHost.replace). */
  constructor({ root, fetch, fs = nodeFs, platform = process.platform, now = Date.now, hold = (_id, fn) => fn() }) {
    Object.assign(this, { root, fetch, fs, platform, now, hold })
    this.entries = null // the list as last read
    this.readAt = 0
    this.busy = new Map() // id -> the install under way
  }

  // ---------------------------------------------------------------- the list

  async get(url, max, signal) {
    const limit = AbortSignal.timeout(FILE_MS)
    let res
    try {
      res = await this.fetch(url, { cache: 'no-store', signal: signal ? AbortSignal.any([signal, limit]) : limit })
      if (res.status === 404) return null
      if (res.ok) return await readBody(res, max)
    } catch (e) {
      if (e instanceof Told || (signal && signal.aborted)) throw e
      console.warn('[plugins]', url, e.message)
      throw new Told(T('连不上插件仓库（GitHub），检查一下网络再试', "Can't reach the plugin repository (GitHub). Check the network and try again"))
    }
    throw new Told(T(`插件仓库（GitHub）没给文件（${res.status}），过一会儿再试`, `The plugin repository (GitHub) answered ${res.status}. Try again later`))
  }

  async read(signal) {
    if (this.entries && this.now() - this.readAt < LIST_MS) return this.entries
    const body = await this.get(RAW + 'main/index.json', INDEX_BYTES, signal)
    if (!body) return [] // nothing published yet; looked up again next time
    let index
    try {
      index = JSON.parse(body.toString('utf8'))
    } catch {}
    if (!isObject(index) || !Array.isArray(index.plugins)) throw new Told(T('插件仓库的目录坏了，读不懂', "The plugin repository's list is damaged"))
    if (index.v !== 1) throw new Told(T('插件仓库换了新格式，先更新主程序', 'The plugin repository uses a newer format. Update the app first'))
    this.readAt = this.now()
    return (this.entries = index.plugins.filter(isEntry))
  }

  installed(id) {
    const r = readManifest(path.join(this.root, id), { fs: this.fs, platform: this.platform })
    return r.ok ? r.manifest.version : null
  }

  /** Throws an error with a message for the user when the list can't be had; [] while there is nothing in it. */
  async list() {
    return (await this.read()).map((e) => {
      const installed = this.installed(e.id)
      const does = isObject(e.does) ? T(e.does.zh, e.does.en) : null
      return {
        id: e.id,
        name: T(e.name.zh, e.name.en),
        description: T(e.description.zh, e.description.en),
        does: Array.isArray(does) ? does.map(String) : [],
        version: e.version,
        api: e.api,
        fits: e.api <= API,
        platforms: Array.isArray(e.platforms) ? e.platforms : null,
        here: !Array.isArray(e.platforms) || e.platforms.includes(this.platform),
        bytes: e.files.reduce((n, f) => n + (Number(f && f.bytes) || 0), 0),
        installed,
        newer: !!installed && newerThan(e.version, installed),
      }
    })
  }

  // ---------------------------------------------------------------- install, update, remove

  /** Installs or updates. onProgress gets 0–1. → { ok: true, version } | { ok: false, error, cancelled? } */
  install(id, options = {}) {
    if (!this.busy.has(id)) this.busy.set(id, this.fetchAndSwap(id, options).finally(() => this.busy.delete(id)))
    return this.busy.get(id)
  }

  async fetchAndSwap(id, { onProgress = () => {}, signal } = {}) {
    let tmp = null
    try {
      const entry = (await this.read(signal)).find((e) => e.id === id)
      if (!entry) throw new Told(T('插件仓库里没有这个插件', "This plugin isn't in the plugin repository"))
      if (entry.api > API) throw new Told(T('这个插件需要更新版本的她，先更新主程序', 'This plugin needs a newer version of her. Update the app first'))
      const files = filesOf(entry)
      if (!files) throw new Told(T('插件仓库的目录里，这个插件的文件写得不对，没有安装', "The plugin repository's list has a mistake in this plugin's files, so nothing was installed"))
      const dir = path.join(this.root, `.tmp-${id}-${randomBytes(4).toString('hex')}`)
      this.fs.mkdirSync(dir, { recursive: true })
      tmp = dir
      const total = files.reduce((n, f) => n + f.bytes, 0) || 1
      let done = 0
      for (const f of files) {
        if (signal) signal.throwIfAborted()
        const url = `${RAW}${entry.ref}/${[...entry.path.split('/'), ...f.path.split('/')].map(encodeURIComponent).join('/')}`
        const body = await this.get(url, f.bytes, signal)
        if (!body) throw new Told(T('插件仓库里少了这个插件的文件，没有安装', "One of this plugin's files is missing from the repository, so nothing was installed"))
        if (body.length !== f.bytes || createHash('sha256').update(body).digest('hex') !== f.sha256) throw new Told(T('下载到的文件和目录里写的对不上，没有安装', "A downloaded file doesn't match the list, so nothing was installed"))
        const to = path.join(tmp, f.path)
        this.fs.mkdirSync(path.dirname(to), { recursive: true })
        this.fs.writeFileSync(to, body)
        done += f.bytes
        onProgress(done / total)
      }
      if (signal) signal.throwIfAborted()
      const { ok, manifest, error } = readManifest(tmp, { fs: this.fs, platform: this.platform })
      if (!ok) throw new Told(error)
      if (manifest.id !== id || manifest.version !== entry.version) throw new Told(T('下载到的插件和目录里写的不是同一个版本，没有安装', "The downloaded plugin isn't the version in the list, so nothing was installed"))
      await this.hold(id, () => this.swap(id, tmp))
      return { ok: true, version: manifest.version }
    } catch (e) {
      if (signal && signal.aborted) return { ok: false, cancelled: true, error: T('已取消', 'Cancelled') }
      if (!(e instanceof Told)) console.error('[plugins] install', id, e)
      return { ok: false, error: e instanceof Told ? e.message : T(`写不进插件文件夹（${e.code || e.message}），没有安装`, `Can't write to the plugin folder (${e.code || e.message}), so nothing was installed`) }
    } finally {
      if (tmp) this.erase(tmp)
    }
  }

  /** The new folder takes the old one's place; the old one comes back if that fails. */
  async swap(id, tmp) {
    const to = path.join(this.root, id)
    const old = path.join(this.root, `.old-${id}-${randomBytes(4).toString('hex')}`)
    const had = this.fs.existsSync(to)
    if (had) await this.rename(to, old)
    try {
      await this.rename(tmp, to)
    } catch (e) {
      if (had) await this.rename(old, to)
      throw e
    }
    if (had) this.erase(old)
  }

  /** Windows keeps a folder locked for a moment after the program in it has ended, or while it is being scanned. */
  async rename(from, to) {
    for (let i = 0; ; i++) {
      try {
        return this.fs.renameSync(from, to)
      } catch (e) {
        if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e
      }
      await new Promise((r) => setTimeout(r, 100))
    }
  }

  erase(p) {
    try {
      this.fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
    } catch (e) {
      console.warn('[plugins] could not delete', p, e.message) // recover() tries again at the next start
    }
  }

  /** Before anything starts: an update cut off by a crash or a power cut gets its old version back. */
  recover() {
    let names = []
    try {
      names = this.fs.readdirSync(this.root)
    } catch {} // nothing was ever installed
    for (const name of names) {
      const [, kind, id] = name.match(/^\.(tmp|old)-(.+)-[^-]+$/) || []
      if (!kind) continue
      const from = path.join(this.root, name)
      const to = path.join(this.root, id)
      if (kind === 'old' && !this.fs.existsSync(to)) {
        try {
          this.fs.renameSync(from, to)
          continue
        } catch (e) {
          console.warn('[plugins] could not bring back', id, e.message)
          continue // still the only copy
        }
      }
      this.erase(from)
    }
  }

  async remove(id, { keepData = true } = {}) {
    if (!ID.test(id)) throw new Error('not a plugin id: ' + id)
    await this.busy.get(id) // an install under way comes first
    await this.hold(id, async () => {
      const to = path.join(this.root, id)
      if (!this.fs.existsSync(to)) return
      const gone = path.join(this.root, `.tmp-${id}-${randomBytes(4).toString('hex')}`)
      await this.rename(to, gone) // all of it or nothing
      this.erase(gone)
    })
    if (keepData) return
    this.erase(path.join(this.root, '.data', id))
    this.erase(path.join(this.root, '.data', id + '.log'))
  }
}

module.exports = { Catalog, REPO, newerThan }
