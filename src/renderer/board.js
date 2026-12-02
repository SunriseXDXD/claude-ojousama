'use strict'
/* global pet */
// The blackboard window: long text (a small Markdown subset), artifacts (pages, pictures, documents and code
// she made, each in a sandboxed frame) and GitHub-style diffs of changed files.
const $ = (s) => document.querySelector(s)
let state = null
let shownId = null
let shownKey = ''

const { esc, markdown } = window.Markdown

const count = (lines, signs) => lines.filter((l) => signs.includes(l[0])).length

/** One changed file: header with +/- counts, then each hunk with old/new line numbers. */
function diffHtml(d) {
  const rows = []
  for (const h of d.hunks) {
    let a = h.oldStart
    let b = h.newStart
    rows.push(`<tr class="hunk"><td colspan="4">@@ -${h.oldStart},${count(h.lines, ' -')} +${h.newStart},${count(h.lines, ' +')} @@</td></tr>`)
    for (const line of h.lines) {
      const sign = line[0]
      const code = esc(line.slice(1)) || ' '
      if (sign === '+') rows.push(`<tr class="add"><td class="ln"></td><td class="ln">${b++}</td><td class="sign">+</td><td>${code}</td></tr>`)
      else if (sign === '-') rows.push(`<tr class="del"><td class="ln">${a++}</td><td class="ln"></td><td class="sign">-</td><td>${code}</td></tr>`)
      else if (sign === '\\') continue // "\ No newline at end of file"
      else rows.push(`<tr><td class="ln">${a++}</td><td class="ln">${b++}</td><td class="sign"></td><td>${code}</td></tr>`)
    }
  }
  return (
    `<section class="diff"><div class="file"><span class="path" title="${esc(d.file)}">&lrm;${esc(d.name || d.file)}</span>` +
    `${d.created ? T('<span class="badge">新文件</span>', '<span class="badge">new file</span>') : ''}<span class="plus">+${d.add}</span><span class="minus">−${d.del}</span></div>` +
    `<div class="scroll"><table>${rows.join('')}</table></div>${d.cut ? T(`<div class="cut">…还有 ${d.cut} 行没有显示</div>`, `<div class="cut">…${d.cut} more lines not shown</div>`) : ''}</section>`
  )
}

/** Several edits of one file are shown together under one header. */
function mergeDiffs(items) {
  const files = new Map()
  for (const d of items) {
    const f = files.get(d.file)
    if (!f) files.set(d.file, { ...d, hunks: [...d.hunks] })
    else Object.assign(f, { hunks: [...f.hunks, ...d.hunks], add: f.add + d.add, del: f.del + d.del, cut: (f.cut || 0) + (d.cut || 0), created: f.created })
  }
  return [...files.values()]
}

const KIND = { html: T('网页', 'Page'), svg: 'SVG', markdown: T('文档', 'Doc'), code: T('代码', 'Code') }

/** An artifact: a header with buttons, then its page in a frame that can run its own scripts and nothing else. */
function artifactHtml(a, alone) {
  const kind = a.kind === 'code' && a.lang ? a.lang : KIND[a.kind] || a.kind
  return (
    `<section class="artifact${alone ? ' alone' : ''}" data-id="${esc(a.id)}"><div class="file"><span class="badge">${esc(kind)}</span><b class="path" title="${esc(a.title)}">${esc(a.title)}</b>` +
    `<button type="button" data-act="panel" title="${T('在面板的「作品」页打开', 'Open on the panel’s Artifacts page')}">${T('面板', 'Panel')}</button>` +
    `<button type="button" data-act="browser" title="${T('在浏览器里打开', 'Open in the browser')}">${T('浏览器', 'Browser')}</button></div>` +
    (a.url ? `<iframe sandbox="allow-scripts allow-popups" src="${esc(a.url)}" title="${esc(a.title)}"></iframe>` : `<div class="cut">${T('找不到这个作品了', 'This artifact is gone')}</div>`) +
    `</section>`
  )
}

function render(s) {
  state = s
  document.body.dataset.side = s.side || 'left'
  document.body.classList.toggle('in', !!s.visible)
  const e = s.entry
  if (!e) return
  const body = $('#body')
  const same = shownId === e.id
  const nearEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 40
  const top = body.scrollTop
  const texts = e.items.filter((x) => x.type === 'text')
  const arts = e.items.filter((x) => x.type === 'artifact')
  const diffs = mergeDiffs(e.items.filter((x) => x.type === 'diff'))
  const add = diffs.reduce((n, d) => n + d.add, 0)
  const del = diffs.reduce((n, d) => n + d.del, 0)
  // Unchanged content is left alone: a running artifact (a timer, a game) keeps its state.
  const key = e.id + '|' + JSON.stringify(e.items.map((x) => (x.type === 'text' ? x.text.length + x.text.slice(-40) : x.type === 'artifact' ? x.id + x.url : x.file + x.add + x.del)))
  if (key !== shownKey) {
    shownKey = key
    body.innerHTML =
      texts.map((x) => `<div class="md">${markdown(x.text)}</div>`).join('') +
      arts.map((a) => artifactHtml(a, arts.length === 1 && !texts.length && !diffs.length)).join('') +
      (diffs.length ? T(`<h4 class="changes">改了 ${diffs.length} 个文件 <span class="muted">+${add} −${del}</span></h4>${diffs.map(diffHtml).join('')}`, `<h4 class="changes">Changed ${diffs.length} file(s) <span class="muted">+${add} −${del}</span></h4>${diffs.map(diffHtml).join('')}`) : '')
    // Streamed writing follows the chalk; otherwise keep the reader's place (a new entry starts at the top).
    body.scrollTop = same ? (e.live && nearEnd ? body.scrollHeight : top) : 0
  }
  shownId = e.id
  $('#title').textContent = e.title || T('黑板', 'Blackboard')
  $('#count').textContent = s.total > 1 ? `${s.index + 1}/${s.total}` : ''
  $('#prev').disabled = s.index <= 0
  $('#next').disabled = s.index >= s.total - 1
  $('#prev').hidden = $('#next').hidden = s.total < 2
  $('#pin').setAttribute('aria-pressed', String(!!s.pinned))
  $('#hint').textContent = e.live ? T('✍️ 正在写…', '✍️ Writing…') : s.pinned ? T('已钉住', 'Pinned') : ''
}

pet.on('board:state', render)
// A page on the board talking to her (ojousama.say / ask): only messages from our own artifact frames count.
window.addEventListener('message', (e) => {
  const d = e.data
  if (!d || (d.ojousama !== 'say' && d.ojousama !== 'ask')) return
  const frame = [...document.querySelectorAll('.artifact iframe')].find((f) => f.contentWindow === e.source)
  if (frame) pet.send('artifact:event', { id: frame.closest('.artifact').dataset.id, type: d.ojousama, text: String(d.text || '').slice(0, 2000) })
})
$('#body').addEventListener('click', (ev) => {
  const btn = ev.target.closest('button[data-act]')
  const card = btn && btn.closest('.artifact')
  if (!card) return
  if (btn.dataset.act === 'panel') pet.send('artifact:panel', card.dataset.id)
  else pet.invoke('artifact:browser', card.dataset.id)
})
$('#prev').addEventListener('click', () => pet.send('board:nav', -1))
$('#next').addEventListener('click', () => pet.send('board:nav', 1))
$('#close').addEventListener('click', () => pet.send('board:close'))
$('#pin').addEventListener('click', () => pet.send('board:pin', !(state && state.pinned)))
$('#copy').addEventListener('click', async () => {
  await pet.invoke('board:copy')
  $('#copy').textContent = T('已复制', 'Copied')
  setTimeout(() => ($('#copy').textContent = T('复制', 'Copy')), 1500)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') pet.send('board:close')
})
// Looking at it keeps it out: report attention at most once a second.
let lastPing = 0
for (const ev of ['mousemove', 'wheel', 'keydown', 'mousedown']) {
  window.addEventListener(
    ev,
    () => {
      if (Date.now() - lastPing < 1000) return
      lastPing = Date.now()
      pet.send('board:active')
    },
    { passive: true },
  )
}

;(async () => {
  const s = await pet.invoke('board:init')
  if (!s) return
  render({ ...s, visible: false })
  requestAnimationFrame(() => requestAnimationFrame(() => render(s))) // slide in
})()
