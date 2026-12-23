'use strict'
const assert = require('assert/strict')
const { mayInitiate } = require('../src/main/etiquette')
const { Brain } = require('../src/main/brain')

const FINE = { onboarded: true, proactive: true, quietHours: false, focus: false, quietNow: false, looksPerHour: 12 }
const COLUMNS = [{ onboarded: false }, { proactive: false }, { quietHours: true }, { focus: true }, { quietNow: true }, { looksPerHour: 0 }]
const TABLE = {
  look: [0, 0, 0, 0, 0, 0],
  talk: [0, 0, 0, 0, 0, 1],
  prank: [0, 0, 0, 0, 0, 1],
  job: [0, 0, 1, 1, 0, 1],
  'focus-guard': [0, 1, 1, 1, 0, 1],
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
console.log('PASS etiquette: rule table and the brain')
