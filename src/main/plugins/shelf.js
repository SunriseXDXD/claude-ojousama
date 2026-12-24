'use strict'
// What the 插件 page in the settings shows and does: one card per plugin, installed (host.js) or on offer (catalog.js).
const { T } = require('../i18n')
const { newerThan } = require('./catalog')
const { readManifest } = require('./manifest')

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const words = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')

/** The line, the button and the bar a plugin asks for; whatever makes no sense is left out. */
function cleanPanel(p) {
  if (!isObject(p)) return null
  const b = isObject(p.button) && typeof p.button.id === 'string' && words(p.button.label, 40) ? p.button : null
  return {
    status: words(p.status, 200),
    button: b && { id: b.id, label: words(b.label, 40), disabled: !!b.disabled },
    progress: Number.isFinite(p.progress) ? Math.min(1, Math.max(0, p.progress)) : null,
  }
}

class Shelf {
  /** changed(): state() has something new. */
  constructor({ host, catalog, changed = () => {}, now = Date.now }) {
    Object.assign(this, { host, catalog, changed, now })
    this.offers = [] // the list as last read
    this.shop = { loading: false, error: '', readAt: 0 }
    this.jobs = new Map() // id -> { busy: 0–1 while installing, else null; error; stop: AbortController }
  }

  /** → { plugins: the cards, installed ones first, empty: nothing is on offer yet, loading, error, readAt } */
  state() {
    const offers = new Map(this.offers.map((o) => [o.id, o]))
    const job = (id) => {
      const { busy = null, error = '' } = this.jobs.get(id) || {}
      return { busy, error }
    }
    const installed = this.host.view().map(({ manifest, panel, error, ...p }) => {
      const offer = p.linked ? null : offers.get(p.id)
      offers.delete(p.id)
      const { busy, error: failed } = job(p.id)
      return {
        ...p,
        installed: true,
        settings: manifest ? manifest.settings : [],
        panel: p.status === 'running' ? cleanPanel(panel) : null,
        busy,
        error: failed || error,
        update: offer && offer.here && newerThan(offer.version, p.version || '0.0.0') ? offer.version : '',
        fits: !offer || offer.fits,
        here: true,
        does: [],
      }
    })
    const rest = [...offers.values()].map((o) => ({ ...o, installed: false, linked: false, enabled: false, status: 'stopped', settings: [], values: {}, panel: null, log: '', update: '', ...job(o.id) }))
    return { plugins: [...installed, ...rest], empty: !!this.shop.readAt && !this.offers.length, ...this.shop }
  }

  /** The page was opened, or 检查更新 pressed. The catalog itself goes online at most every ten minutes. */
  async refresh() {
    if (this.shop.loading) return
    this.shop = { ...this.shop, loading: true, error: '' }
    this.changed()
    try {
      this.offers = await this.catalog.list()
      this.shop.readAt = this.catalog.readAt || this.now()
    } catch (e) {
      this.shop.error = e.message
    }
    this.shop.loading = false
    this.changed()
  }

  /** Installs or updates. A plugin that is new here is switched on: the user just said yes to what it does. */
  async install(id) {
    if (this.jobs.get(id) && this.jobs.get(id).busy != null) return
    const isNew = !this.host.view().some((p) => p.id === id)
    const job = { busy: 0, error: '', stop: new AbortController() }
    this.jobs.set(id, job)
    this.changed()
    const onProgress = (v) => {
      job.busy = v
      this.changed()
    }
    const r = await this.catalog.install(id, { onProgress, signal: job.stop.signal })
    if (r.ok && isNew) await this.host.enable(id)
    job.busy = null
    job.error = r.ok || r.cancelled ? '' : r.error
    this.changed()
  }

  cancel(id) {
    const job = this.jobs.get(id)
    if (job && job.busy != null) job.stop.abort()
  }

  /** What it stored for itself stays, in case it comes back. A plugin run from its own folder is only let go of. */
  async remove(id) {
    this.jobs.delete(id)
    if (this.host.conf(id).linked) return this.host.unlink(id)
    await this.host.disable(id)
    try {
      await this.catalog.remove(id)
      await this.host.forget(id)
    } catch (e) {
      console.error('[plugins] remove', id, e)
      this.jobs.set(id, { busy: null, error: T(`删不掉它的文件夹（${e.code || e.message}），先停掉了`, `Its folder can't be deleted (${e.code || e.message}). It is switched off`) })
    }
    this.changed()
  }

  async enable(id, on) {
    this.jobs.delete(id) // an old complaint
    const done = on ? this.host.enable(id) : this.host.disable(id)
    this.changed()
    await done
  }

  /** The button on its card was pressed. false = that button isn't there (any more). */
  button(id, button) {
    const p = this.host.view().find((x) => x.id === id)
    const panel = p && p.status === 'running' && cleanPanel(p.panel)
    if (!panel || !panel.button || panel.button.id !== button || panel.button.disabled) return false
    this.host.press(id, button)
    return true
  }

  /** Run a plugin from the folder it is being written in. → { ok: true, id } | { ok: false, error } */
  async link(dir) {
    const { ok, manifest, error } = readManifest(dir, { platform: this.host.platform })
    if (!ok) return { ok, error }
    this.jobs.delete(manifest.id)
    await this.host.link(manifest.id, dir)
    return { ok, id: manifest.id }
  }
}

module.exports = { Shelf }
