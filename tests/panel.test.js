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
