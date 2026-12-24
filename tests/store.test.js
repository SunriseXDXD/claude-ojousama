'use strict'
const assert = require('assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { Store } = require('../src/main/store')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ojousama-store-test-'))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let n = 0
const newDir = () => path.join(root, String(++n))
const corruptFiles = (dir) => fs.readdirSync(dir).filter((f) => /^pet-data\.corrupt-\d{8}-\d{6}(-\d+)?\.json$/.test(f))
/** A data folder that has been in use: a main file and an older backup. */
function used(memory) {
  const dir = newDir()
  const s = new Store(dir)
  s.data.memories = [{ id: 'm1', text: memory }]
  assert.equal(s.flush(), true)
  s.data.memories.push({ id: 'm2', text: '后来的' })
  assert.equal(s.flush(), true) // the first version becomes the backup
  return dir
}

;(async () => {
  // First start: nothing to recover.
  {
    const dir = newDir()
    const s = new Store(dir)
    assert.equal(s.recovered, null)
    assert.equal(s.flush(), true)
    assert.equal(new Store(dir).recovered, null)
  }
  // First-run questions: a new install gets them, someone who already used her doesn't.
  {
    assert.equal(new Store(newDir()).get('settings').onboarded, false)
    const dir = newDir()
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'pet-data.json'), JSON.stringify({ settings: { scale: 2 } }))
    assert.equal(new Store(dir).get('settings').onboarded, true, 'data from before the questions existed')
    fs.writeFileSync(path.join(dir, 'pet-data.json'), JSON.stringify({ settings: { onboarded: false } }))
    assert.equal(new Store(dir).get('settings').onboarded, false, 'closed without answering: still open')
  }
  // Cut off main file, backup there.
  {
    const dir = used('喜欢猫')
    const file = path.join(dir, 'pet-data.json')
    const broken = fs.readFileSync(file, 'utf8').slice(0, 50)
    fs.writeFileSync(file, broken)
    const s = new Store(dir)
    assert.equal(s.recovered.from, 'backup')
    assert.deepEqual(s.get('memories').map((m) => m.text), ['喜欢猫'])
    assert.equal(corruptFiles(dir).length, 1)
    assert.equal(s.recovered.corrupt, path.join(dir, corruptFiles(dir)[0]))
    assert.equal(fs.readFileSync(s.recovered.corrupt, 'utf8'), broken, 'the damaged file is kept as it was')
    // The damaged file must never become the backup.
    fs.utimesSync(path.join(dir, 'pet-data.bak.json'), 0, 0)
    assert.equal(s.flush(), true)
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'pet-data.bak.json'), 'utf8')).memories[0].text, '喜欢猫')
    assert.equal(new Store(dir).recovered, null)
  }
  // Cut off main file, no backup; and a file that is valid JSON but no data.
  for (const broken of ['{"settings": {"scale', '', 'null', '[]']) {
    const dir = newDir()
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'pet-data.json'), broken)
    const s = new Store(dir)
    assert.equal(s.recovered.from, 'none', JSON.stringify(broken))
    assert.deepEqual(s.get('memories'), [])
    assert.equal(fs.readFileSync(s.recovered.corrupt, 'utf8'), broken)
  }
  // Writing fails twice (a virus scanner holds the file), then works.
  {
    let fails = 2
    const io = { ...fs, renameSync: (a, b) => { if (path.basename(b) === 'pet-data.json' && fails-- > 0) throw Object.assign(new Error('busy'), { code: 'EPERM' }); fs.renameSync(a, b) } }
    const s = new Store(newDir(), { fs: io, retryMs: [5, 5] })
    const errors = []
    s.onError = (e) => errors.push(e.code)
    s.data.memories = [{ id: 'm1', text: '还在' }]
    assert.equal(s.flush(), false)
    for (let i = 0; i < 50 && !fs.existsSync(s.file); i++) await wait(10)
    assert.equal(JSON.parse(fs.readFileSync(s.file, 'utf8')).memories[0].text, '还在')
    assert.deepEqual(errors, ['EPERM'], 'told once per run of failures')
    fails = 1
    assert.equal(s.flush(), false)
    assert.equal(errors.length, 2, 'a new run of failures is told again')
    clearTimeout(s.timer)
  }
  // The main file can't be read or copied (locked): it is not overwritten until it has been kept.
  {
    const dir = used('锁住的')
    const file = path.join(dir, 'pet-data.json')
    const before = fs.readFileSync(file, 'utf8')
    let locked = true
    const guard = (fn) => (a, ...rest) => { if (locked && a === file) throw Object.assign(new Error('locked'), { code: 'EBUSY' }); return fn(a, ...rest) }
    const s = new Store(dir, { fs: { ...fs, readFileSync: guard(fs.readFileSync), copyFileSync: guard(fs.copyFileSync) }, retryMs: [1e6] })
    assert.equal(s.recovered.from, 'backup')
    assert.equal(s.flush(), false)
    assert.equal(fs.readFileSync(file, 'utf8'), before)
    locked = false
    assert.equal(s.flush(), true)
    assert.equal(fs.readFileSync(path.join(dir, corruptFiles(dir)[0]), 'utf8'), before)
    clearTimeout(s.timer)
  }
  // The backup is refreshed when it is older than ten minutes, not on every write.
  {
    const dir = used('一')
    const bak = path.join(dir, 'pet-data.bak.json')
    const s = new Store(dir)
    s.data.memories = []
    s.flush()
    assert.equal(JSON.parse(fs.readFileSync(bak, 'utf8')).memories.length, 1, 'still the first version')
    const old = Date.now() / 1000 - 11 * 60
    fs.utimesSync(bak, old, old)
    s.flush()
    assert.equal(JSON.parse(fs.readFileSync(bak, 'utf8')).memories.length, 0)
    assert.ok(Date.now() - fs.statSync(bak).mtimeMs < 60000)
  }
  console.log('PASS store: recovery, kept damaged file, failed writes, backup age')
})()
  .catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(() => fs.rmSync(root, { recursive: true, force: true }))
