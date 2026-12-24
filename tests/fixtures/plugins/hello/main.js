'use strict'
const fs = require('fs')
const path = require('path')
let pet
module.exports = {
  async start(p) {
    pet = p
    pet.log('hi')
    pet.log('env ' + JSON.stringify(Object.keys(process.env)))
    pet.log('pet ' + JSON.stringify({ lang: pet.lang, character: pet.character, settings: pet.settings }))
    pet.onCharacter((c) => pet.log('character ' + c.id + ' ' + pet.character.id))
    pet.panel({ status: 'ready' })
  },
  async stop() {
    fs.writeFileSync(path.join(pet.dataDir, 'stopped'), 'yes')
  },
}
