'use strict'
// Runs inside a plugin's own process: builds the `pet` object, loads the plugin, starts and stops it.
// Messages: { id, call, args } to the app and { id, ok, value | error } back; { event, args } both ways.
// Every rule about when she may speak is kept on the other side (host.js, main.js); nothing here protects the app.
const path = require('path')
const { format } = require('util')

const parent = process.parentPort // Electron's utilityProcess; child_process.fork in the tests
const post = (m) => (parent ? parent.postMessage(m) : process.connected && process.send(m))
const tell = (event, ...args) => post({ event, args })

let seq = 0
const waiting = new Map()
function call(name, ...args) {
  const id = ++seq
  const answer = new Promise((resolve, reject) => waiting.set(id, { resolve, reject }))
  answer.catch(() => {}) // a call nobody waits for may fail quietly
  post({ id, call: name, args })
  return answer
}

const listeners = {}
const on = (event) => (fn) => {
  ;(listeners[event] = listeners[event] || []).push(fn)
}

function makePet({ lang, character, dataDir, settings }) {
  const pet = { lang, character, dataDir, settings }
  for (const name of ['react', 'choose', 'comment', 'context', 'accompany', 'running', 'open']) pet[name] = (...args) => call(name, ...args)
  pet.onCharacter = on('character')
  pet.onSettings = on('settings')
  pet.onPanel = on('panel')
  pet.onCommand = on('command')
  pet.panel = (state) => tell('panel', state)
  pet.log = (...args) => tell('log', format(...args))
  // Electron's own fetch follows the system's proxy settings.
  pet.fetch = (url, init) => (parent ? require('electron').net.fetch(url, init) : fetch(url, init))
  return pet
}

let pet, plugin
const events = {
  async init({ dir, main, ...rest }) {
    pet = makePet(rest)
    plugin = require(path.join(dir, main))
    await plugin.start(pet)
    tell('started')
  },
  async stop() {
    if (plugin && plugin.stop) await plugin.stop()
    setImmediate(() => process.exit(0))
  },
}

function receive(m) {
  if (!m.event) {
    const w = waiting.get(m.id)
    waiting.delete(m.id)
    if (w) m.ok ? w.resolve(m.value) : w.reject(new Error(m.error))
    return
  }
  if (events[m.event]) return events[m.event](...m.args)
  if (m.event === 'character' || m.event === 'settings') pet[m.event] = m.args[0]
  for (const fn of listeners[m.event] || []) fn(...m.args)
}

// Whatever the plugin doesn't catch ends this process, with the reason on stderr; the host decides what comes next.
process.on('unhandledRejection', (e) => {
  throw e
})
if (parent) parent.on('message', (e) => receive(e.data))
else process.on('message', receive)
