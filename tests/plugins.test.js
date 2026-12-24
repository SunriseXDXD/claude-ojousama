'use strict'
// The plugin host with real plugin processes (child_process.fork stands in for Electron's utilityProcess).
const assert = require('assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { fork } = require('child_process')
const { setLang } = require('../src/main/i18n')
const { API, readManifest } = require('../src/main/plugins/manifest')
const { PluginHost, TIMES } = require('../src/main/plugins/host')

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
async function until(fn, what, ms = 8000) {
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
