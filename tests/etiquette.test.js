'use strict'
const assert = require('assert/strict')
const { mayInitiate } = require('../src/main/etiquette')
const { Brain } = require('../src/main/brain')

const FINE = { onboarded: true, proactive: true, quietHours: false, focus: false, quietNow: false, looksPerHour: 12 }
const COLUMNS = [{ onboarded: false }, { proactive: false }, { quietHours: true }, { focus: true }, { quietNow: true }, { looksPerHour: 0 }, { meeting: true }]
const TABLE = {
  look: [0, 0, 0, 0, 0, 0, 1], // quietNow is set in a meeting too, so `meeting` alone changes nothing here
  talk: [0, 0, 0, 0, 0, 1, 1],
  prank: [0, 0, 0, 0, 0, 1, 1],
  job: [0, 0, 1, 1, 0, 1, 1],
  'focus-guard': [0, 1, 1, 1, 0, 1, 1],
  plugin: [0, 1, 1, 0, 1, 1, 0],
}
for (const [kind, row] of Object.entries(TABLE)) {
  assert.equal(mayInitiate(kind, FINE), true, `${kind}: nothing in the way`)
  row.forEach((want, i) => assert.equal(mayInitiate(kind, { ...FINE, ...COLUMNS[i] }), !!want, `${kind} with ${JSON.stringify(COLUMNS[i])}`))
}
assert.throws(() => mayInitiate('dance', FINE), /dance/, 'an unknown kind is a mistake, not a yes')

// The brain asks for the right kind.
{
  const asked = []
  let allow = () => true
  const inbox = []
  const pet = {
    settings: () => ({ autonomy: 'active' }),
    may: (kind) => (asked.push(kind), allow(kind)),
    isBusy: () => false,
    userPresent: () => true,
    nextSuggestion: () => inbox.find((s) => s.kind === 'stock' || allow('talk')) || null,
    deliverSuggestion: () => {},
  }
  const brain = new Brain(pet)
  assert.equal(brain.canSpeak(), true)
  assert.equal(asked.at(-1), 'talk')
  assert.equal(brain.canSpeak(true, 'focus-guard'), true)
  assert.equal(asked.at(-1), 'focus-guard')
  assert.equal(brain.canLook(), true)
  assert.equal(asked.at(-1), 'look')
  allow = () => false
  assert.equal(brain.canSpeak(true), false, 'urgent does not get past the rules')
  assert.equal(brain.canLook(), false)
  inbox.push({ kind: 'tip' })
  assert.equal(brain.suggest(1e13), false, 'a tip waits')
  inbox.push({ kind: 'stock' })
  assert.equal(brain.suggest(1e13), true, 'the stock watch the user set up still reports')
}
// Keeping the user company in a program (a plugin said so): she stays on screen, and saves the looks.
;(async () => {
  const hidden = [], looks = [], moves = []
  let company = { processes: ['SlayTheSpire2.exe'], overlay: true }
  let info
  const show = (process, fullscreen = true) => (info = { process, title: process, key: process, fullscreen, own: false, shell: false, display: { id: 1 }, bounds: {} })
  const pet = {
    settings: () => ({ autonomy: 'active', hideOnFullscreen: true, idleActions: true, summaryTime: '' }),
    accompanying: () => company,
    may: () => true,
    screen: { foreground: async () => info, processWindows: async () => [], capture: async () => (looks.push('scan'), Promise.reject(new Error('no picture'))) },
    onDisplay: () => true,
    setHidden: (v) => hidden.push(v),
    logActivity() {}, agendaTick() {}, weatherTick: async () => {}, updateTick() {},
    idleSec: () => 0, userPresent: () => true, isBusy: () => false, isPerched: () => false, inFocus: () => false,
    nextSuggestion: () => null, screenAllowed: () => true, helpFactor: () => 1, hasUnlock: () => false, raining: () => false, mood: () => 0,
    autoLook: (why) => looks.push(why),
    once: (name) => moves.push(name), say() {}, perchOnTaskbar: () => moves.push('sit'),
  }
  const brain = new Brain(pet)
  const due = () => Object.assign(brain, { nextPeriodic: 0, nextErrorScan: 0, nextIdle: 0, nextMusic: Infinity, nextMoodDecay: Infinity, fgSince: 0, switchHandledKey: '' })
  show('slaythespire2')
  for (let i = 0; i < 5; i++) {
    due()
    await brain.step()
  }
  assert.deepEqual([hidden, looks, moves], [[], [], []], 'she stays, and neither looks nor fidgets')
  assert.equal(brain.canLook(), false, 'peeking for a prank is a look as well')
  show('vlc')
  due()
  await brain.step()
  assert.deepEqual(hidden, [true], 'another full-screen program: out of the way as ever')
  show('slaythespire2')
  await brain.step()
  assert.deepEqual(hidden, [true, false])
  show('notepad', false)
  due()
  await brain.step()
  assert.deepEqual(looks, ['scan', 'periodic'], 'back to normal in another window')
  company = { processes: ['slaythespire2'], overlay: false }
  show('slaythespire2')
  due()
  await brain.step()
  assert.equal(hidden.at(-1), true, 'the user does not want her over the game')
  company = null
  await brain.step()
  assert.equal(brain.canLook(), true)
  console.log('PASS etiquette: rule table and the brain')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
