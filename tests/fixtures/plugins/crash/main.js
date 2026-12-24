'use strict'
module.exports = {
  async start() {
    setTimeout(() => {
      throw new Error('boom from the crash example')
    }, 20)
  },
  async stop() {},
}
