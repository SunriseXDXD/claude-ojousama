'use strict'
// Reads and checks a plugin's plugin.json. Everything here comes from outside: a plugin either gets a complete,
// checked manifest or one sentence the user can read.
const nodeFs = require('fs')
const path = require('path')
const { T } = require('../i18n')

/** The plugin interface this version of her speaks. */
const API = 1
const ID = /^[a-z][a-z0-9-]{1,40}$/
const VERSION = /^\d+\.\d+\.\d+$/
const KEY = /^[a-zA-Z][\w-]{0,40}$/
// A link is allowed by its beginning, so that must include the whole host: "https://a.com" would let in "https://a.com.evil.net".
const LINK = /^(?!file:)[a-z][a-z0-9+.-]*:\/\/[^/\s]+\/\S*$/i

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const isText = (v) => isObject(v) && typeof v.zh === 'string' && typeof v.en === 'string'
const listOf = (v, ok) => Array.isArray(v) && v.every(ok)
const unique = (list) => new Set(list).size === list.length

/** A path inside the plugin's folder, written with forward slashes, that means the same on every system. */
function insidePath(p) {
  return typeof p === 'string' && !/[\\:*?"<>|\0-\x1f]/.test(p) && p.split('/').every((part) => part && !/[. ]$/.test(part)) // that covers "." and ".."
}

function isSetting(s) {
  if (!isObject(s) || !KEY.test(s.key) || !isText(s.label)) return false
  if (s.type === 'toggle') return typeof s.default === 'boolean'
  return s.type === 'select' && listOf(s.options, (o) => isObject(o) && typeof o.value === 'string' && isText(o.label)) && s.options.some((o) => o.value === s.default)
}

/** → { ok: true, manifest } | { ok: false, error: one sentence for the user } */
function readManifest(dir, { fs = nodeFs, platform = process.platform } = {}) {
  const no = (error) => ({ ok: false, error })
  const wrong = (field) => no(T(`这个插件的说明文件 plugin.json 里，${field} 写得不对`, `This plugin's plugin.json has a mistake in "${field}"`))
  let raw
  try {
    raw = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8').replace(/^\uFEFF/, ''))
  } catch (e) {
    return no(e.code ? T('找不到或打不开这个插件的说明文件 plugin.json', "This plugin's plugin.json is missing or can't be opened") : T('这个插件的说明文件 plugin.json 坏了，读不懂', "This plugin's plugin.json is damaged"))
  }
  if (!isObject(raw)) return no(T('这个插件的说明文件 plugin.json 坏了，读不懂', "This plugin's plugin.json is damaged"))
  // Before everything else: a newer interface may well write the other fields differently.
  if (!Number.isInteger(raw.api) || raw.api < 1) return wrong('api')
  if (raw.api > API) return no(T('这个插件需要更新版本的她，先更新主程序', 'This plugin needs a newer version of her. Update the app first'))
  const { id, version, api, main, name, description, does = { zh: [], en: [] }, platforms = null, links = [], settings = [], commands = [] } = raw
  if (typeof id !== 'string' || !ID.test(id)) return wrong('id')
  if (typeof version !== 'string' || !VERSION.test(version)) return wrong('version')
  if (!isText(name)) return wrong('name')
  if (!isText(description)) return wrong('description')
  if (!isObject(does) || !['zh', 'en'].every((l) => listOf(does[l], (s) => typeof s === 'string'))) return wrong('does')
  if (platforms && !listOf(platforms, (p) => typeof p === 'string')) return wrong('platforms')
  if (platforms && !platforms.includes(platform)) return no(T('这个插件不支持这个系统', "This plugin doesn't run on this system"))
  if (!listOf(links, (l) => typeof l === 'string' && LINK.test(l))) return wrong('links')
  if (!listOf(settings, isSetting) || !unique(settings.map((s) => s.key))) return wrong('settings')
  if (!listOf(commands, (c) => isObject(c) && KEY.test(c.id) && isText(c)) || !unique(commands.map((c) => c.id))) return wrong('commands')
  if (!insidePath(main) || !fs.existsSync(path.join(dir, main))) return wrong('main')
  return { ok: true, manifest: { id, version, api, main, name, description, does, platforms, links, settings, commands } }
}

const settingFits = (s, v) => (s.type === 'toggle' ? typeof v === 'boolean' : s.options.some((o) => o.value === v))

/** The plugin's settings as they count: what the user chose where that still fits, the default otherwise. */
function settingValues(manifest, chosen) {
  const own = isObject(chosen) ? chosen : {}
  return Object.fromEntries(manifest.settings.map((s) => {
    const v = Object.hasOwn(own, s.key) ? own[s.key] : undefined
    return [s.key, settingFits(s, v) ? v : s.default]
  }))
}

module.exports = { API, ID, VERSION, insidePath, isText, readManifest, settingFits, settingValues }
