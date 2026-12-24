'use strict'
// What the panel's chat page needs to know without a DOM (UMD, like markdown.js, so it can be tested in node).
;(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.ChatView = api
})(typeof self !== 'undefined' ? self : this, function () {
  /**
   * Changes whenever the conversation on screen does. The number of messages alone is not enough: the history
   * is capped (a full one keeps its length), and two AI cores can have equally long conversations.
   */
  function chatKey(chat, backend) {
    const msgs = (chat && chat.messages) || []
    const first = msgs[0] || {}
    const last = msgs[msgs.length - 1] || {}
    return [backend, msgs.length, first.ts, last.ts, last.role, String(last.text || '').length, msgs.filter((m) => m.queued).length, msgs.filter((m) => m.with).length].join('|')
  }

  return { chatKey }
})
