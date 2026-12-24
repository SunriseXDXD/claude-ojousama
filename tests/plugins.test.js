'use strict'
// The plugin host with real plugin processes (child_process.fork stands in for Electron's utilityProcess).
const assert = require('assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { fork } = require('child_process')
const { createHash } = require('crypto')
const { setLang } = require('../src/main/i18n')
const { API, readManifest } = require('../src/main/plugins/manifest')
const { PluginHost, TIMES } = require('../src/main/plugins/host')
const { Catalog, REPO } = require('../src/main/plugins/catalog')
const { Shelf } = require('../src/main/plugins/shelf')

setLang('zh')
const FIXTURES = path.join(__dirname, 'fixtures', 'plugins')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ojousama-plugins-'))
const hosts = []
let dirs = 0

const alive = (pid) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}
async function until(fn, what, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 10))) if (fn()) return
  assert.fail('waited too long for: ' + what)
}

/** A plugin folder made on the spot. */
function write(root, id, code, manifest = {}) {
  const dir = path.join(root, id)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'plugin.json'), typeof manifest === 'string' ? manifest : JSON.stringify({ id, version: '1.0.0', api: 1, main: 'main.js', name: { zh: id, en: id }, description: { zh: '', en: '' }, ...manifest }))
  fs.writeFileSync(path.join(dir, 'main.js'), code || 'module.exports = { async start() {}, async stop() {} }')
  return dir
}

/** A host over a new plugins folder; `names` are copied from the fixtures and switched on. */
function setup(names = [], { times, ...options } = {}) {
  const root = path.join(temp, 'p' + dirs++)
  const settings = {}
  for (const id of names) {
    fs.cpSync(path.join(FIXTURES, id), path.join(root, id), { recursive: true })
    settings[id] = { enabled: true, values: {} }
  }
  const box = { plugins: settings }
  const children = []
  const logs = []
  const host = new PluginHost({
    root,
    bridge: {},
    state: { get: () => box.plugins, set: (v) => (box.plugins = v) },
    character: () => ({ id: 'whale', name: '鲸鱼娘', me: '本鱼' }),
    spawn: (runner, args, { env }) => {
      const child = fork(runner, args, { env, stdio: 'pipe' })
      child.postMessage = (m) => child.send(m)
      children.push({ id: args[0], at: Date.now(), child })
      return child
    },
    times: { ...TIMES, ...times },
    ...options,
  })
  host.on('log', (id, text) => logs.push(`${id}: ${text}`))
  hosts.push(host)
  return { root, host, box, children, logs, view: (id) => host.view().find((p) => p.id === id) }
}

const sha = (s) => createHash('sha256').update(s).digest('hex')
/** The plugin repository, in memory: `publish(id, version, files)` puts a version there; `urls` is what was asked for. */
function shop() {
  const ref = 'a'.repeat(40)
  const base = `https://raw.githubusercontent.com/${REPO}/`
  const files = new Map()
  const index = { v: 1, plugins: [] }
  const box = { urls: [], index, files, fail: null }
  box.publish = (id, version, code = 'module.exports = { async start(pet) { pet.log("v' + version + '") }, async stop() {} }', more = {}) => {
    const manifest = { id, version, api: 1, main: 'main.js', name: { zh: '商店里的', en: 'From the shop' }, description: { zh: '说明', en: 'About' }, does: { zh: ['打招呼'], en: ['Says hello'] }, settings: [{ key: 'loud', type: 'toggle', default: true, label: { zh: '大声', en: 'Loud' } }], ...more }
    const all = { 'plugin.json': JSON.stringify(manifest), 'main.js': code, 'lib/a b.js': '// ' + version }
    for (const [name, text] of Object.entries(all)) files.set(`${base}${ref}/plugins/${id}/${name.split('/').map(encodeURIComponent).join('/')}`, text)
    const { main: _m, settings: _s, ...shown } = manifest
    const entry = { ...shown, ref, path: 'plugins/' + id, files: Object.entries(all).map(([p, text]) => ({ path: p, bytes: Buffer.byteLength(text), sha256: sha(text) })) }
    index.plugins = [...index.plugins.filter((p) => p.id !== id), entry]
    return entry
  }
  box.fetch = async (url, { signal } = {}) => {
    box.urls.push(url)
    if (signal && signal.aborted) throw signal.reason
    if (box.fail) return box.fail(url)
    if (url === base + 'main/index.json') return new Response(typeof box.index === 'string' ? box.index : JSON.stringify(box.index), { status: box.index ? 200 : 404 })
    return files.has(url) ? new Response(files.get(url)) : new Response('', { status: 404 })
  }
  return box
}
/** A host with a catalog over the same folder. */
function setupShop(names) {
  const t = setup(names)
  const s = shop()
  let clock = 1e6
  const catalog = new Catalog({ root: t.root, fetch: s.fetch, now: () => clock, hold: (id, fn) => t.host.replace(id, fn) })
  const shelf = new Shelf({ host: t.host, catalog, now: () => clock })
  const card = (id) => shelf.state().plugins.find((p) => p.id === id)
  return { ...t, ...s, shop: s, catalog, shelf, card, later: (ms) => (clock += ms) }
}
const leftovers = (root) => (fs.existsSync(root) ? fs.readdirSync(root).filter((n) => /^\.(tmp|old)-/.test(n)) : [])

const tests = {
  async 'a plugin starts, logs, and is asked to stop'() {
    const t = setup(['hello'])
    await t.host.startAll()
    assert.equal(t.view('hello').status, 'running')
    await until(() => t.logs.includes('hello: hi'), 'its log line')
    const { child } = t.children[0]
    await t.host.stopAll()
    assert.equal(alive(child.pid), false)
    assert.equal(t.view('hello').status, 'stopped')
    assert.equal(fs.readFileSync(path.join(t.root, '.data', 'hello', 'stopped'), 'utf8'), 'yes', 'stop() ran')
    assert.match(fs.readFileSync(t.host.logFile('hello'), 'utf8'), /hi\n/, 'and the log is on disk')
  },

  async 'a plugin that does not stop is killed'() {
    assert.equal(TIMES.stop, 3000)
    const t = setup([], { times: { stop: 150 } })
    write(t.root, 'stubborn', 'module.exports = { async start() {}, stop: () => { for (;;); } }')
    await t.host.enable('stubborn')
    await t.host.stopAll()
    assert.equal(alive(t.children[0].child.pid), false)
  },

  async 'a crashing plugin gets three more tries, then stays off; the others go on'() {
    assert.deepEqual([TIMES.restart, TIMES.window], [[1000, 5000, 30000], 600000])
    const t = setup(['crash', 'hello'], { times: { restart: [100, 300, 600] } })
    await t.host.startAll()
    await until(() => t.view('crash').status === 'failed', 'giving up')
    const starts = t.children.filter((c) => c.id === 'crash')
    assert.equal(starts.length, 4)
    const gaps = starts.slice(1).map((c, i) => c.at - starts[i].at)
    assert.ok(gaps[0] >= 100 && gaps[1] >= 300 && gaps[2] >= 600, `longer each time: ${gaps}`)
    await new Promise((r) => setTimeout(r, 700))
    assert.equal(t.children.filter((c) => c.id === 'crash').length, 4, 'and no fifth')
    assert.match(t.view('crash').error, /崩溃/)
    assert.match(fs.readFileSync(t.host.logFile('crash'), 'utf8'), /boom from the crash example/, 'the reason is in its log')
    assert.equal(t.view('hello').status, 'running')
    assert.equal(t.children.filter((c) => c.id === 'hello').length, 1)
  },

  async 'crashes far apart do not add up'() {
    let clock = 0
    const t = setup(['crash'], { times: { restart: [5, 5, 5] }, now: () => (clock += 600001) })
    await t.host.startAll()
    await until(() => t.children.length >= 6, 'more than three restarts')
    assert.notEqual(t.view('crash').status, 'failed')
  },

  async 'switching a crashed plugin off cancels its restart; on again starts afresh'() {
    const t = setup(['crash'], { times: { restart: [150, 150, 150] } })
    await t.host.startAll()
    await until(() => /崩溃/.test(t.view('crash').error), 'the crash')
    await t.host.disable('crash')
    await new Promise((r) => setTimeout(r, 300))
    assert.equal(t.children.length, 1)
    assert.deepEqual([t.box.plugins.crash.enabled, t.view('crash').error], [false, ''])
    await t.host.enable('crash')
    assert.deepEqual([t.box.plugins.crash.enabled, t.children.length], [true, 2])
  },

  async 'a start that never returns fails and is killed'() {
    assert.equal(TIMES.start, 10000)
    const t = setup(['hang'], { times: { start: 400, restart: [10, 10, 10] } })
    await t.host.startAll()
    assert.equal(t.view('hang').status, 'failed')
    assert.match(t.view('hang').error, /没有反应/)
    await until(() => !alive(t.children[0].child.pid), 'the kill')
    await new Promise((r) => setTimeout(r, 100))
    assert.equal(t.children.length, 1, 'not tried again by itself')
    await t.host.stopAll()
    assert.match(fs.readFileSync(t.host.logFile('hang'), 'utf8'), /start\(\) did not finish/)
  },

  async 'off and on again in one go leaves one process'() {
    const t = setup(['hello'])
    await t.host.startAll()
    await Promise.all([t.host.disable('hello'), t.host.enable('hello')])
    assert.equal(t.view('hello').status, 'running')
    assert.deepEqual(t.children.map((c) => alive(c.child.pid)), [false, true])
  },

  async 'no secrets in its environment'() {
    const bad = { ANTHROPIC_API_KEY: '1', GITHUB_TOKEN: '1', my_secret_thing: '1', DB_PASSWORD: '1', PLUGIN_TEST_PLAIN: '1' }
    Object.assign(process.env, bad)
    const t = setup(['hello'])
    await t.host.startAll()
    for (const k of Object.keys(bad)) delete process.env[k]
    await until(() => t.logs.some((l) => l.startsWith('hello: env ')), 'the names')
    const names = JSON.parse(t.logs.find((l) => l.startsWith('hello: env ')).slice('hello: env '.length))
    assert.ok(names.includes('PLUGIN_TEST_PLAIN'))
    assert.deepEqual(names.filter((n) => /KEY|TOKEN|SECRET|PASSWORD/i.test(n)), [])
  },

  async 'what a plugin is told, and what the panel sees'() {
    let who = { id: 'whale', name: '鲸鱼娘', me: '本鱼' }
    const t = setup(['hello'], { character: () => who })
    t.box.plugins.hello.values = { talk: 'quiet', loud: 'not a boolean', other: 1 }
    await t.host.startAll()
    await until(() => t.logs.some((l) => l.startsWith('hello: pet ')) && t.view('hello').panel, 'its messages')
    assert.deepEqual(JSON.parse(t.logs.find((l) => l.startsWith('hello: pet ')).slice('hello: pet '.length)), { lang: 'zh', character: who, settings: { loud: true, talk: 'quiet' } })
    who = { id: 'dragon', name: '龙娘', me: '我' }
    t.host.characterChanged()
    await until(() => t.logs.includes('hello: character dragon dragon'), 'the new character')
    const v = t.view('hello')
    assert.deepEqual([v.name, v.version, v.enabled, v.error, v.values, v.panel.status], ['示例 hello', '0.1.0', true, '', { loud: true, talk: 'quiet' }, 'ready'])
    await t.host.disable('hello')
    assert.equal(t.view('hello').panel, null, 'nothing left over from the stopped process')
  },

  async 'calls reach the bridge under the plugin\'s own id, and only the bridge'() {
    const calls = []
    const t = setup([], { bridge: { react: async (...a) => (calls.push(a), 'said'), open: async () => { throw new Error('not in links') } } })
    write(t.root, 'caller', `module.exports = { async start(pet) {
      pet.open('https://ignored.example/') // nobody waits for this one: its failure must not take the plugin down
      pet.log(await pet.react({ text: 'x' }))
      pet.log(await pet.open('https://x.example/').catch((e) => 'open: ' + e.message))
      pet.log(await pet.comment({}).catch(() => 'no comment'))
    }, async stop() {} }`)
    await t.host.enable('caller')
    await until(() => t.logs.length >= 3, 'three answers')
    assert.deepEqual(t.logs, ['caller: said', 'caller: open: not in links', 'caller: no comment'])
    assert.deepEqual(calls, [['caller', { text: 'x' }]])
    assert.equal(t.view('caller').status, 'running')
  },

  async 'a command reaches the plugin; the app hears when a plugin is gone'() {
    const t = setup([])
    const gone = []
    t.host.on('gone', (id) => gone.push(id))
    write(t.root, 'player', `module.exports = { async start(pet) { pet.onCommand((c) => (pet.log('told to ' + c), c === 'die' && process.exit(1))) }, async stop() {} }`, { commands: [{ id: 'play', zh: '打一局', en: 'Play' }, { id: 'die', zh: '退出', en: 'Exit' }] })
    assert.equal(t.host.command('player', 'play'), false, 'not running')
    await t.host.enable('player')
    assert.equal(t.host.command('player', 'dance'), false, 'no such command')
    assert.equal(t.host.command('player', 'play'), true)
    await until(() => t.logs.includes('player: told to play'), 'the command')
    assert.deepEqual(gone, [])
    t.host.command('player', 'die')
    await until(() => gone.length === 1, 'the crash to be told')
    await t.host.disable('player')
    await t.host.enable('player')
    await t.host.disable('player')
    assert.deepEqual(gone, ['player', 'player'])
  },

  async 'the log keeps the end, not everything'() {
    const t = setup([])
    write(t.root, 'chatty', `module.exports = { async start(pet) { for (let i = 0; i < 9000; i++) pet.log('line ' + i + ' ' + 'x'.repeat(100)) }, async stop() {} }`)
    await t.host.enable('chatty')
    await until(() => t.logs.length === 9000, 'all lines')
    await t.host.stopAll()
    const text = fs.readFileSync(t.host.logFile('chatty'), 'utf8')
    assert.ok(text.length >= 200 * 1024 && text.length <= 400 * 1024, `${text.length} bytes`)
    assert.match(text, /line 8999 x+\n$/)
  },

  async 'a plugin can run from a folder elsewhere (for making one)'() {
    const t = setup([])
    t.box.plugins = { hello: { enabled: true, values: {}, linked: path.join(FIXTURES, 'hello') } }
    await t.host.startAll()
    assert.equal(t.view('hello').status, 'running')
  },

  async 'nothing installed: no process, no folder'() {
    for (const plugins of [{}, undefined, null, []]) {
      const t = setup([])
      t.box.plugins = plugins
      await t.host.startAll()
      t.host.characterChanged()
      assert.deepEqual([t.children.length, t.host.view(), fs.existsSync(t.root)], [0, [], false])
      await t.host.stopAll()
    }
  },

  async 'installed but switched off: listed, not started'() {
    const t = setup(['hello'])
    t.box.plugins = {}
    await t.host.startAll()
    assert.equal(t.children.length, 0)
    assert.deepEqual([t.view('hello').status, t.view('hello').enabled], ['stopped', false])
  },

  async 'a plugin that cannot run says why and starts no process'() {
    const t = setup([])
    write(t.root, 'too-new', '', { api: API + 1 })
    write(t.root, 'other-name', '', { id: 'someone-else' })
    t.box.plugins = { 'too-new': { enabled: true }, 'other-name': { enabled: true }, gone: { enabled: true }, '../evil': { enabled: true } }
    await t.host.startAll()
    assert.equal(t.children.length, 0)
    assert.deepEqual([t.view('too-new').status, t.view('too-new').error], ['failed', '这个插件需要更新版本的她，先更新主程序'])
    assert.equal(t.view('other-name').status, 'failed')
    assert.equal(t.view('gone').status, 'failed')
    assert.equal(t.view('../evil'), undefined, 'not even looked at')
  },

  async 'installing: everything is checked before it takes its place'() {
    const t = setupShop([])
    t.publish('shopper', '1.0.0')
    const [item] = await t.catalog.list()
    assert.deepEqual([item.id, item.name, item.description, item.does, item.version, item.api, item.installed, item.newer], ['shopper', '商店里的', '说明', ['打招呼'], '1.0.0', 1, null, false])
    assert.equal(item.bytes, t.index.plugins[0].files.reduce((n, f) => n + f.bytes, 0))
    const progress = []
    assert.deepEqual(await t.catalog.install('shopper', { onProgress: (v) => progress.push(v) }), { ok: true, version: '1.0.0' })
    assert.equal(progress.at(-1), 1)
    assert.ok(progress.every((v, i) => v >= (progress[i - 1] || 0)))
    assert.equal(fs.readFileSync(path.join(t.root, 'shopper', 'lib', 'a b.js'), 'utf8'), '// 1.0.0')
    assert.deepEqual(leftovers(t.root), [])
    await t.host.enable('shopper')
    await until(() => t.logs.includes('shopper: v1.0.0'), 'the installed plugin to run')
    assert.deepEqual([(await t.catalog.list())[0].installed, (await t.catalog.list())[0].newer], ['1.0.0', false])
  },

  async 'a bad download leaves the old version as it was'() {
    const t = setupShop([])
    t.publish('shopper', '1.0.0')
    await t.catalog.install('shopper')
    await t.host.enable('shopper')
    const good = t.publish('shopper', '1.1.0')
    const main = [...t.files.keys()].find((u) => u.endsWith('/main.js'))
    const text = t.files.get(main)
    const fresh = () => t.later(11 * 60000)
    const bad = {
      'same size, other content': () => t.files.set(main, text.replace('log', 'lug')),
      'too short': () => t.files.set(main, text.slice(1)),
      'far too long': () => t.files.set(main, text + 'x'.repeat(5e6)),
      missing: () => t.files.delete(main),
      'network gone': () => (t.shop.fail = (url) => (url.endsWith('index.json') ? new Response(JSON.stringify(t.index)) : Promise.reject(new TypeError('fetch failed')))),
      'version not the one promised': () => (good.version = '1.2.0'),
    }
    for (const [what, spoil] of Object.entries(bad)) {
      fresh()
      spoil()
      const r = await t.catalog.install('shopper')
      assert.deepEqual([r.ok, typeof r.error], [false, 'string'], what)
      assert.ok(r.error.length > 4 && !/undefined|TypeError/.test(r.error), r.error)
      assert.deepEqual(leftovers(t.root), [], what)
      assert.match(fs.readFileSync(path.join(t.root, 'shopper', 'plugin.json'), 'utf8'), /1\.0\.0/, what)
      assert.equal(t.view('shopper').status, 'running', what)
      t.files.set(main, text)
      t.shop.fail = null
      good.version = '1.1.0'
    }
    // cancelled half way
    fresh()
    const stop = new AbortController()
    const r = await t.catalog.install('shopper', { signal: stop.signal, onProgress: () => stop.abort() })
    assert.deepEqual([r.ok, r.cancelled, leftovers(t.root)], [false, true, []])
    assert.equal(t.children.length, 1, 'the running one was never touched')
    await t.host.disable('shopper')
    await t.host.enable('shopper')
    assert.equal(t.view('shopper').status, 'running')
  },

  async 'an update keeps the switch and the settings'() {
    const t = setupShop([])
    t.publish('shopper', '1.9.0')
    await t.catalog.install('shopper')
    await t.host.enable('shopper')
    t.host.setValue('shopper', 'loud', false)
    t.publish('shopper', '1.10.0')
    t.later(11 * 60000)
    assert.deepEqual([(await t.catalog.list())[0].installed, (await t.catalog.list())[0].newer], ['1.9.0', true], '1.10 is newer than 1.9')
    assert.equal((await t.catalog.install('shopper')).ok, true)
    await until(() => t.logs.includes('shopper: v1.10.0'), 'the new version to run')
    assert.deepEqual([t.children.length, alive(t.children[0].child.pid), t.view('shopper').values], [2, false, { loud: false }])
    await t.host.disable('shopper')
    t.publish('shopper', '1.11.0')
    t.later(11 * 60000)
    assert.equal((await t.catalog.install('shopper')).ok, true)
    assert.deepEqual([t.view('shopper').version, t.view('shopper').status, t.children.length], ['1.11.0', 'stopped', 2], 'switched off stays off')
  },

  async 'an index that asks for too much is refused'() {
    const t = setupShop([])
    const good = JSON.stringify(t.publish('shopper', '1.0.0'))
    const file = (p, bytes = 1) => ({ path: p, bytes, sha256: '0'.repeat(64) })
    const bad = {
      up: (e) => e.files.push(file('../x')),
      'up, further in': (e) => e.files.push(file('a/../../x')),
      absolute: (e) => e.files.push(file('/etc/x')),
      drive: (e) => e.files.push(file('C:/x')),
      backslash: (e) => e.files.push(file('a\\b')),
      'dots and a space': (e) => e.files.push(file('.. /x')),
      'the same file twice': (e) => e.files.push(file('MAIN.js')),
      'too many': (e) => e.files.push(...Array.from({ length: 200 }, (_, i) => file('f' + i))),
      'too big': (e) => e.files.push(file('big', 20 * 1024 * 1024)),
      'a negative size': (e) => e.files.push(file('neg', -1)),
      'no hash': (e) => delete e.files[0].sha256,
      'a branch for a commit': (e) => (e.ref = 'main'),
      'its folder': (e) => (e.path = '../other'),
      id: (e) => (e.id = '../shopper'),
    }
    for (const [what, spoil] of Object.entries(bad)) {
      const entry = JSON.parse(good)
      spoil(entry)
      t.index.plugins = [entry]
      t.later(11 * 60000)
      t.shop.urls.length = 0
      assert.equal((await t.catalog.install(entry.id)).ok, false, what)
      assert.deepEqual(t.shop.urls.filter((u) => !u.endsWith('index.json')), [], what + ': nothing is downloaded')
      assert.equal(fs.existsSync(path.join(t.root, 'shopper')), false, what)
    }
  },

  async 'removing keeps its data unless told otherwise'() {
    const t = setupShop(['hello'])
    const data = path.join(t.root, '.data', 'hello')
    await t.host.startAll()
    await t.catalog.remove('hello')
    assert.deepEqual([fs.existsSync(path.join(t.root, 'hello')), fs.existsSync(data), alive(t.children[0].child.pid)], [false, true, false])
    await t.catalog.remove('hello', { keepData: false })
    assert.deepEqual([fs.existsSync(data), fs.existsSync(t.host.logFile('hello'))], [false, false])
    await assert.rejects(t.catalog.remove('../p0'), 'only by id')
  },

  async 'the list: asked for at most every ten minutes, empty while there is nothing there'() {
    const t = setupShop([])
    t.shop.index = null
    assert.deepEqual(await t.catalog.list(), [], 'no repository or no index yet is not an error')
    t.shop.index = t.index
    t.publish('shopper', '1.0.0')
    assert.equal((await t.catalog.list()).length, 1, 'and is looked up again next time')
    const n = t.shop.urls.length
    await t.catalog.list()
    t.later(9 * 60000)
    await t.catalog.list()
    assert.equal(t.shop.urls.length, n)
    t.later(2 * 60000)
    t.index.plugins.push({ id: 'Broken' }, null)
    assert.equal((await t.catalog.list()).length, 1, 'entries that make no sense are left out')
    assert.equal(t.shop.urls.length, n + 1)
    t.later(11 * 60000)
    t.shop.index = '{"v": 1'
    await assert.rejects(t.catalog.list(), /读不懂/)
    t.shop.index = { v: 2, plugins: [] }
    await assert.rejects(t.catalog.list(), /先更新主程序/)
    t.shop.fail = () => Promise.reject(new TypeError('fetch failed'))
    await assert.rejects(t.catalog.list(), /连不上/)
  },

  async 'an update that was cut off by a crash is put right at the next start'() {
    const t = setupShop(['hello'])
    fs.renameSync(path.join(t.root, 'hello'), path.join(t.root, '.old-hello-x1'))
    fs.mkdirSync(path.join(t.root, '.tmp-hello-x1'))
    t.catalog.recover()
    assert.deepEqual([leftovers(t.root), t.view('hello').version], [[], '0.1.0'])
    fs.mkdirSync(path.join(t.root, '.old-hello-x2'))
    t.catalog.recover()
    assert.deepEqual([leftovers(t.root), t.view('hello').version], [[], '0.1.0'], 'a finished one only leaves rubbish')
    setupShop([]).catalog.recover() // no folder at all
  },

  async 'the shelf: what the settings page shows, from the shop to installed, updated and gone'() {
    const t = setupShop([])
    assert.deepEqual([t.shelf.state().plugins, t.shop.urls], [[], []], 'nothing is asked for until the page is opened')
    t.shop.index = null
    await t.shelf.refresh()
    assert.equal(t.shelf.state().empty, true, 'looked, and there is nothing yet')
    t.shop.index = t.index
    t.publish('shopper', '1.0.0')
    t.publish('future', '1.0.0', undefined, { api: API + 1 })
    t.publish('elsewhere', '1.0.0', undefined, { platforms: ['beos'] })
    await t.shelf.refresh()
    assert.deepEqual([t.card('shopper').installed, t.card('shopper').does, t.card('shopper').fits, t.card('shopper').here], [false, ['打招呼'], true, true])
    assert.equal(t.shelf.state().empty, false)
    assert.deepEqual([t.card('future').fits, t.card('elsewhere').here], [false, false])
    const going = t.shelf.install('shopper')
    assert.equal(typeof t.card('shopper').busy, 'number')
    await going
    assert.deepEqual([t.card('shopper').installed, t.card('shopper').enabled, t.card('shopper').status, t.card('shopper').busy, t.card('shopper').update], [true, true, 'running', null, ''], 'installing it switches it on')
    assert.deepEqual([t.card('shopper').settings.map((s) => s.key), t.card('shopper').values], [['loud'], { loud: true }])
    // an update that doesn't work out says so on the card
    t.publish('shopper', '1.1.0')
    t.later(11 * 60000)
    await t.shelf.refresh()
    assert.equal(t.card('shopper').update, '1.1.0')
    t.shop.fail = () => Promise.reject(new TypeError('fetch failed'))
    await t.shelf.install('shopper')
    assert.match(t.card('shopper').error, /连不上/)
    assert.equal(t.card('shopper').status, 'running')
    t.shop.fail = null
    await t.host.disable('shopper')
    await t.shelf.install('shopper')
    assert.deepEqual([t.card('shopper').error, t.card('shopper').version, t.card('shopper').update, t.card('shopper').enabled], ['', '1.1.0', '', false], 'an update leaves the switch alone')
    await t.shelf.remove('shopper')
    assert.deepEqual([t.card('shopper').installed, t.box.plugins], [false, {}])
    // cancelled: no complaint
    const again = t.shelf.install('shopper')
    t.shelf.cancel('shopper')
    await again
    assert.deepEqual([t.card('shopper').installed, t.card('shopper').error, t.card('shopper').busy], [false, '', null])
    // the shop can't be reached: what is installed stays usable
    t.later(11 * 60000)
    t.shop.fail = () => Promise.reject(new TypeError('fetch failed'))
    await t.shelf.refresh()
    assert.match(t.shelf.state().error, /连不上/)
    assert.equal(t.shelf.state().loading, false)
  },

  async 'the shelf passes on only a panel it understands'() {
    const t = setupShop([])
    write(t.root, 'panels', `let pet; module.exports = { async start(p) { pet = p; pet.onPanel((id) => pet.log('pressed ' + id)); pet.onSettings((s) => {
      pet.log('chosen ' + JSON.stringify([s, pet.settings]))
      pet.panel(s.look === 'odd' ? { status: { a: 1 }, button: 'x', progress: 'half' } : { status: '好'.repeat(500), button: { id: 'go', label: 'Go', disabled: s.look === 'off' }, progress: 7 }) }) }, async stop() {} }`, {
      settings: [{ key: 'look', type: 'select', default: 'none', label: { zh: '看', en: 'Look' }, options: ['none', 'odd', 'fine', 'off'].map((value) => ({ value, label: { zh: value, en: value } })) }] })
    await t.host.enable('panels')
    assert.equal(t.card('panels').panel, null)
    assert.equal(t.host.setValue('panels', 'look', 'odd'), true)
    await until(() => t.card('panels').panel, 'the panel')
    assert.deepEqual(t.card('panels').panel, { status: '', button: null, progress: null })
    t.host.setValue('panels', 'look', 'fine')
    await until(() => t.card('panels').panel.button, 'the button')
    assert.deepEqual([t.card('panels').panel.status.length, t.card('panels').panel.button, t.card('panels').panel.progress], [200, { id: 'go', label: 'Go', disabled: false }, 1])
    assert.deepEqual([t.shelf.button('panels', 'other'), t.shelf.button('panels', 'go')], [false, true])
    await until(() => t.logs.includes('panels: pressed go'), 'the press to arrive')
    t.host.setValue('panels', 'look', 'off')
    await until(() => t.card('panels').panel.button.disabled, 'the disabled button')
    assert.equal(t.shelf.button('panels', 'go'), false)
    assert.ok(t.logs.includes('panels: chosen [{"look":"fine"},{"look":"fine"}]'))
    assert.deepEqual([t.host.setValue('panels', 'look', 'nonsense'), t.host.setValue('panels', 'nothing', true), t.box.plugins.panels.values], [false, false, { look: 'off' }])
  },

  async 'a plugin run from the folder it is written in'() {
    const t = setupShop(['hello'])
    await t.host.startAll()
    const home = path.join(temp, 'work' + dirs++)
    const code = (word) => `module.exports = { async start(pet) { pet.log('${word}') }, async stop() {} }`
    const dir = write(home, 'my-folder', code('one'), { id: 'hello', version: '9.0.0' })
    assert.deepEqual(await t.shelf.link(dir), { ok: true, id: 'hello' })
    assert.deepEqual([t.card('hello').linked, t.card('hello').version, t.card('hello').status], [true, '9.0.0', 'running'], 'instead of the installed one')
    assert.equal(alive(t.children[0].child.pid), false)
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'not code')
    fs.writeFileSync(path.join(dir, 'main.js'), 'syntax error here')
    await until(() => t.children.length > 2, 'the changed file to restart it')
    fs.writeFileSync(path.join(dir, 'main.js'), code('two'))
    await until(() => t.logs.includes('hello: two'), 'the repaired one to run')
    await t.host.disable('hello')
    const n = t.children.length
    fs.writeFileSync(path.join(dir, 'main.js'), code('three'))
    await new Promise((r) => setTimeout(r, 700))
    assert.equal(t.children.length, n, 'switched off stays off')
    await t.host.enable('hello')
    assert.ok(t.host.entry('hello').watcher)
    await t.host.replace('hello', () => t.host.disable('hello'))
    assert.equal(t.host.entry('hello').watcher, null, 'switched off while it was being restarted')
    await t.host.enable('hello')
    await t.shelf.remove('hello')
    assert.ok(fs.existsSync(path.join(dir, 'main.js')), 'the folder itself is never deleted')
    assert.deepEqual([t.card('hello').linked, t.card('hello').version, t.card('hello').status], [false, '0.1.0', 'running'], 'back to the installed one')
    // one that is nowhere else is simply gone from the list
    const only = write(home, 'only', code('only'))
    await t.shelf.link(only)
    await t.shelf.remove('only')
    assert.deepEqual([t.card('only'), fs.existsSync(only)], [undefined, true])
    const r = await t.shelf.link(home)
    assert.deepEqual([r.ok, /plugin\.json/.test(r.error)], [false, true])
  },

  async 'manifests'() {
    const root = path.join(temp, 'manifests')
    let n = 0
    const read = (manifest, platform = 'win32') => readManifest(write(root, 'm' + n++, '', manifest), { platform })
    const base = { id: 'good' }
    const ok = read({ ...base, platforms: ['win32'], links: ['steam://rungameid/2868840', 'https://github.com/YuuLuo/'] })
    assert.equal(ok.ok, true, ok.error)
    assert.equal(ok.manifest.id, 'good')
    const errors = {
      'newer interface': [{ ...base, api: 2 }, /^这个插件需要更新版本的她，先更新主程序$/],
      'no interface': [{ ...base, api: undefined }, /api/],
      platform: [{ ...base, platforms: ['darwin'] }, /不支持这个系统/],
      id: [{ id: 'Bad_Id' }, /id/],
      'main outside': [{ ...base, main: '../main.js' }, /main/],
      'main outside, further in': [{ ...base, main: 'a/../../main.js' }, /main/],
      'main absolute': [{ ...base, main: 'C:/x.js' }, /main/],
      'main backslash': [{ ...base, main: 'a\\b.js' }, /main/],
      'main missing': [{ ...base, main: 'nope.js' }, /main/],
      version: [{ ...base, version: 'new' }, /version/],
      name: [{ ...base, name: 'plain' }, /name/],
      'broken JSON': ['{"id": ', /plugin\.json/],
      'not an object': ['[]', /plugin\.json/],
      'a setting of another kind': [{ ...base, settings: [{ key: 'a', type: 'text', default: '', label: { zh: 'a', en: 'a' } }] }, /settings/],
      'a default that is no option': [{ ...base, settings: [{ key: 'a', type: 'select', default: 'z', label: { zh: 'a', en: 'a' }, options: [{ value: 'b', label: { zh: 'b', en: 'b' } }] }] }, /settings/],
      'a link that would let in any host': [{ ...base, links: ['https://steamcommunity.com'] }, /links/],
      'a link to files': [{ ...base, links: ['file:///C:/'] }, /links/],
      command: [{ ...base, commands: [{ id: 'play', zh: '打' }] }, /commands/],
    }
    for (const [what, [manifest, want]] of Object.entries(errors)) {
      const r = read(manifest)
      assert.equal(r.ok, false, what)
      assert.match(r.error, want, what)
    }
    assert.match(readManifest(path.join(root, 'nowhere')).error, /plugin\.json/)
    setLang('en')
    assert.equal(read({ ...base, api: 2 }).error, 'This plugin needs a newer version of her. Update the app first')
    setLang('zh')
  },
}

;(async () => {
  // Each has its own folder and processes, so they run side by side; two change something global and go first.
  const names = Object.keys(tests)
  const failed = []
  const run = async (name) => {
    try {
      await tests[name]()
    } catch (e) {
      failed.push(name)
      console.error(`FAIL ${name}\n`, e)
    }
  }
  await run('no secrets in its environment') // touches process.env
  await run('manifests')
  await Promise.all(names.filter((n) => !['no secrets in its environment', 'manifests'].includes(n)).map(run))
  await Promise.all(hosts.map((h) => h.stopAll()))
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  if (failed.length) process.exit(1)
  console.log(`PASS plugins: ${names.length} checks (host, runner, manifest)`)
})()
