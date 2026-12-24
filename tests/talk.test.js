'use strict'
// How she talks: the last check on her own lines, what the prompts carry, lines that don't repeat, the bond.
const assert = require('assert/strict')
const i18n = require('../src/main/i18n')
i18n.setLang('zh')
const P = require('../src/main/persona')
const { bondOf, STEPS } = require('../src/main/bond')

// ---- announcing what the user does and sending them off to work: cut; everything else: left alone
const cut = [
  ['你正在看YouTube上有关dota2的视频，看够了就去复习', ''],
  ['你正在看 YouTube 上有关 Dota 2 的视频，看够了就去复习。', ''],
  ['哼，你在看比赛啊。别忘了还有作业。', ''],
  ['看起来你在写 Python 代码，加油！', ''],
  ['我注意到你在刷微博，这波团打得也太急了吧。', '这波团打得也太急了吧。'],
  ['你正在写代码，第 12 行少了一个 return。', '第 12 行少了一个 return。'],
  ['这波团也敢先手？看完就去复习吧。', '这波团也敢先手？'],
  ['屏幕上显示的是一篇论文，图三的坐标轴画反了。', '图三的坐标轴画反了。'],
]
for (const [said, want] of cut) assert.equal(P.humanize(said), want, said)
for (const said of [
  '这波团……他怎么敢先手的啊。',
  '你在看哪一队？',
  '你在第 12 行漏了个 return。',
  '你在写的这个函数，返回值忘了。',
  '屏幕上有个拼写错误，recieve。',
  '这样改应该就能工作了。',
  '本小姐才没有一直在看你。',
  '又是这个英雄……你到底有多喜欢他。',
  '```js\n你正在看\n```',
]) assert.equal(P.humanize(said), said, said)
i18n.setLang('en')
for (const [said, want] of [
  ["You're watching a Dota 2 video on YouTube. Go study when you're done.", ''],
  ["Looks like you're writing Python. That loop skips every other item.", 'That loop skips every other item.'],
  ["They're really starting that fight? Don't forget to review.", "They're really starting that fight?"],
]) assert.equal(P.humanize(said), want, said)
for (const said of ["You're using == there; it should be ===.", 'What are you watching?', "I'd have banned that hero."]) assert.equal(P.humanize(said), said, said)

// ---- the prompts, for all three of them in both languages
const now = Date.now()
const data = { todos: [{ id: 't1', text: '复习线代', due: now + 30 * 3600e3 }, { id: 't2', text: '交周报', due: now + 3600e3 }], reminders: [{ id: 'r1', text: '开会', at: now + 9e6 }], goals: [{ id: 'g1', title: '每天背单词', status: 'active' }], idleSec: 0, mood: 0, affection: 75, cwd: '/tmp' }
for (const lang of ['zh', 'en']) {
  i18n.setLang(lang)
  for (const id of ['ojousama', 'dragon', 'whale']) {
    P.setCharacter(id)
    const c = P.character()
    const prompt = P.personaPrompt({})
    for (const k of ['talk', 'teach']) {
      assert.ok(c[k][lang].length > 40, `${id} ${lang} ${k}`)
      assert.ok(prompt.includes(c[k][lang]), `${id} ${lang} ${k} is in the prompt`)
    }
    assert.ok(!/undefined|\[object/.test(prompt), `${id} ${lang}`)
    const look = P.glancePrompt({ reason: 'periodic', app: 'Chrome', title: 'Dota 2 - YouTube', said: ['line one', 'line two'] })
    assert.ok(look.includes('- line two'), 'her latest lines go along')
    assert.ok(look.includes('✗') && !P.glancePrompt({ reason: 'error', app: 'a', title: 't' }).includes('✗'), 'an error is about the error')
  }
}
i18n.setLang('zh')
P.setCharacter('ojousama')
const full = P.contextBlock(data)
const casual = P.contextBlock({ ...data, casual: true })
for (const t of ['复习线代', '交周报', '每天背单词', '开会', '/tmp']) assert.ok(full.includes(t), t)
for (const t of ['复习线代', '每天背单词', '开会', '/tmp']) assert.ok(!casual.includes(t), `not on her mind: ${t}`)
assert.ok(casual.includes('交周报'), 'due within two hours')
assert.ok(full.includes(bondOf(75).how) && !/好感度/.test(full), 'the bond in words, not a number')

// ---- out of the blue
const topics = new Set()
for (let i = 0; i < 60; i++) topics.add(P.remarkPrompt({ memories: true, chatty: true, random: () => (i % 30) / 30 }).split('\n')[1])
assert.ok(topics.size >= 8, 'many different reasons to speak')
assert.ok(!P.remarkPrompt({ random: () => 0.999 }).includes('你记得的'), 'nothing remembered, nothing to bring up')

// ---- a list is gone through before a line comes again
const lines = ['a', 'b', 'c', 'd']
let prev = null
for (let round = 0; round < 50; round++) {
  const x = P.pick(lines)
  assert.notEqual(x, prev)
  prev = x
}
const fresh = ['a', 'b', 'c', 'd']
assert.equal(new Set([1, 2, 3, 4].map(() => P.pick(fresh))).size, 4)
assert.equal(P.pick(['only']), 'only')
assert.ok(P.line('noted', { text: '写周报' }).includes('写周报'))

// ---- the bond
assert.deepEqual([0, 19, 20, 59, 60, 140, 299, 300, 999].map((n) => bondOf(n).stage), [1, 1, 2, 2, 3, 4, 4, 5, 5])
assert.equal(bondOf(undefined).stage, 1)
assert.equal(bondOf(0).of, STEPS.length)
i18n.setLang(null)
console.log('PASS talk: humanize, prompts for each character, casual context, topics, no repeats, bond')
