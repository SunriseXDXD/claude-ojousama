#!/usr/bin/env node
'use strict'
// 假的 Claude Code CLI：读一条 stream-json 消息，按提示词里的关键字吐回固定内容。不联网、不花 token。
// STREAM 普通流式回答 · GAP<毫秒> 每段间隔 · HANG 一直不回答 · FAIL 登录失败
const fs = require('fs')
let input = ''
process.stdin.on('data', (d) => (input += d)).on('end', async () => {
  const parts = JSON.parse(input.trim().split('\n')[0]).message.content
  const text = parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n')
  const q = text.split('</pet-context>').pop().trim()
  if (process.env.MOCK_LOG) fs.appendFileSync(process.env.MOCK_LOG, JSON.stringify({ t: Date.now(), images: parts.filter((p) => p.type === 'image').length, q: q.slice(0, 200) }) + '\n')
  const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')
  const session_id = 'mock-' + Math.random().toString(36).slice(2, 8)
  out({ type: 'system', subtype: 'init', session_id })
  if (/HANG/.test(q)) await new Promise((r) => setTimeout(r, 3600e3))
  if (/FAIL/.test(q)) {
    out({ type: 'result', subtype: 'success', is_error: true, result: 'Invalid API key · Please run /login', session_id })
    process.exit(1)
  }
  const reply = /STREAM/.test(q) ? '这个问题嘛，本小姐来告诉你。首先你要把依赖装好，然后再跑一次测试，看看是不是还有报错；如果还有，就把日志贴过来。……才不是担心你，只是看不惯乱七八糟的代码而已。' : '哼，知道了。'
  const gap = Number((q.match(/GAP(\d+)/) || [])[1] || 20)
  out({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } })
  for (let i = 0; i < reply.length; i += 3) {
    out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: reply.slice(i, i + 3) } } })
    await new Promise((r) => setTimeout(r, gap))
  }
  out({ type: 'assistant', message: { content: [{ type: 'text', text: reply }] } })
  out({ type: 'result', subtype: 'success', is_error: false, result: reply, session_id })
})
