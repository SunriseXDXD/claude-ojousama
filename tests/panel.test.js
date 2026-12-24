'use strict'
const assert = require('assert/strict')
const { chatKey } = require('../src/renderer/chat-view')

const talk = (n, from) => ({ messages: Array.from({ length: n }, (_, i) => ({ role: 'user', text: 'x', ts: from + i })) })
assert.equal(chatKey(talk(4, 1), 'claude'), chatKey(talk(4, 1), 'claude'))
assert.notEqual(chatKey(talk(300, 1), 'claude'), chatKey(talk(300, 2), 'claude'), 'full history keeps moving')
assert.notEqual(chatKey(talk(4, 1), 'claude'), chatKey(talk(4, 1), 'codex'), 'another core, another conversation')
assert.equal(typeof chatKey({ messages: [] }, 'claude'), 'string')
// The last message changing in place, and a queued one getting its turn, are shown too.
const edited = talk(4, 1)
edited.messages[3].text = 'x…'
assert.notEqual(chatKey(edited, 'claude'), chatKey(talk(4, 1), 'claude'))
const queued = talk(4, 1)
queued.messages[2].queued = true
assert.notEqual(chatKey(queued, 'claude'), chatKey(talk(4, 1), 'claude'))
console.log('PASS panel: chat refresh key')

// ------------------------------------------------------------ plugin cards

const { pluginCard } = require('../src/renderer/plugin-view')
const el = (tag, attrs = {}, ...children) => ({ tag, attrs, children: children.filter((c) => c != null) })
const all = (node, ok) => (typeof node === 'object' ? [...(ok(node) ? [node] : []), ...node.children.flatMap((c) => all(c, ok))] : [])
const textOf = (node) => (typeof node === 'object' ? node.children.map(textOf).join(' ') : String(node))
const buttons = (node) => all(node, (n) => n.tag === 'button').map(textOf)
const press = (node, label) => all(node, (n) => n.tag === 'button' && textOf(n) === label)[0].attrs.onclick()

const loaded = {
  id: 'g', name: 'G', description: 'About G', version: '1.0.0', installed: true, linked: false, enabled: true, status: 'running', error: '', log: '', fits: true, here: true, does: [], bytes: 0, busy: null, update: '',
  panel: { status: 'All good', button: { id: 'go', label: 'Go', disabled: false }, progress: 0.4 },
  settings: [
    { key: 'loud', type: 'toggle', default: true, label: { zh: '大声', en: 'Loud' } },
    { key: 'talk', type: 'select', default: 'normal', label: { zh: '话多话少', en: 'How chatty' }, options: [{ value: 'quiet', label: { zh: '安静', en: 'Quiet' } }, { value: 'normal', label: { zh: '正常', en: 'Normal' } }] },
  ],
  values: { loud: false, talk: 'quiet' },
}
const offered = { ...loaded, installed: false, enabled: false, status: 'stopped', version: '1.2.0', does: ['Reads logs', 'Downloads a model'], bytes: 300000, panel: null, settings: [], values: {} }

for (const [T, words] of [
  [(zh) => zh, { loud: '大声', talk: '话多话少', quiet: '安静', install: '安装', first: '先更新她', here: '这个系统用不了', trust: '插件是会在你电脑上运行的程序，只装你信得过的。', update: '更新到 1.3.0', remove: '删除', log: '看日志', cancel: '取消' }],
  [(_zh, en) => en, { loud: 'Loud', talk: 'How chatty', quiet: 'Quiet', install: 'Install', first: 'Update her first', here: "Doesn't run on this system", trust: 'Plugins are programs that run on your computer. Only install ones you trust.', update: 'Update to 1.3.0', remove: 'Delete', log: 'See the log', cancel: 'Cancel' }],
]) {
  const did = []
  const asked = []
  let yes = true
  const draw = (p, more) => pluginCard({ ...p, ...more }, { el, T, act: (...a) => did.push(a), confirm: (q) => (asked.push(q), yes) })
  const card = draw(loaded)
  // both kinds of settings are drawn with their value, and saved
  const inputs = all(card, (n) => n.tag === 'input' || n.tag === 'select')
  const [onOff, loud, talk] = inputs
  assert.equal(inputs.length, 3)
  assert.ok('checked' in onOff.attrs && !('checked' in loud.attrs))
  assert.deepEqual(talk.children.map((o) => ['selected' in o.attrs, textOf(o)])[0], [true, words.quiet])
  assert.ok(textOf(card).includes(words.loud) && textOf(card).includes(words.talk))
  onOff.attrs.onchange({ target: { checked: false } })
  loud.attrs.onchange({ target: { checked: true } })
  talk.attrs.onchange({ target: { value: 'normal' } })
  press(card, 'Go')
  assert.deepEqual(did.splice(0), [['enable', { id: 'g', on: false }], ['set', { id: 'g', key: 'loud', value: true }], ['set', { id: 'g', key: 'talk', value: 'normal' }], ['button', { id: 'g', button: 'go' }]])
  assert.ok(textOf(card).includes('All good'))
  assert.equal(all(card, (n) => n.tag === 'progress')[0].attrs.value, '0.4')
  // deleting is asked about first
  yes = false
  press(card, words.remove)
  assert.deepEqual([did.length, asked.splice(0).length], [0, 1])
  yes = true
  press(card, words.remove)
  assert.deepEqual(did.splice(0), [['remove', { id: 'g' }]])
  asked.length = 0
  // installing lists everything it does, and warns
  const shop = draw(offered)
  assert.deepEqual(buttons(shop), [words.install])
  yes = false
  press(shop, words.install)
  assert.equal(did.length, 0)
  yes = true
  press(shop, words.install)
  assert.deepEqual(did.splice(0), [['install', { id: 'g' }]])
  for (const line of [...offered.does, words.trust]) assert.ok(asked[0].includes(line), line)
  // one that needs a newer version of her, and one for another system
  const future = draw(offered, { fits: false })
  assert.deepEqual(buttons(future), [words.first])
  press(future, words.first)
  assert.deepEqual(did.splice(0), [['update-her', { id: 'g' }]])
  assert.deepEqual([buttons(draw(offered, { here: false })), textOf(draw(offered, { here: false })).includes(words.here)], [[], true])
  // an update, one she is too old for, one under way
  press(draw(loaded, { update: '1.3.0' }), words.update)
  assert.deepEqual(did.splice(0), [['install', { id: 'g' }]])
  assert.ok(buttons(draw(loaded, { update: '1.3.0', fits: false })).includes(words.first))
  const busy = draw(offered, { busy: 0.5 })
  assert.deepEqual([buttons(busy), all(busy, (n) => n.tag === 'progress')[0].attrs.value], [[words.cancel], '0.5'])
  // something went wrong: in words, with the log
  const broken = draw(loaded, { status: 'failed', error: 'It keeps crashing', panel: null, log: 'C:/x.log' })
  assert.ok(textOf(broken).includes('It keeps crashing'))
  press(broken, words.log)
  assert.deepEqual(did.splice(0), [['log', { id: 'g', path: 'C:/x.log' }]])
}
console.log('PASS panel: plugin cards')
