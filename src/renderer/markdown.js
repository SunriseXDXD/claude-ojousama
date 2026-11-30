'use strict'
// A small Markdown subset (headings, lists, quotes, tables, code fences, `code`, **bold**, links shown as text).
// Used by the blackboard window and, in the main process, to turn Markdown artifacts into pages.
;(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.Markdown = api
})(typeof self !== 'undefined' ? self : this, function () {
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  /** Inline marks on already escaped text: `code`, **bold**, [text](url) (shown as text, never a link to click). */
  const inline = (s) =>
    esc(s)
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, '$1 <span class="muted">($2)</span>')
  
  function tableHtml(rows) {
    const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
    const head = cells(rows[0])
    const body = rows.slice(2).map(cells)
    return `<table><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</table>`
  }
  
  /** Text outside code fences: headings, lists, quotes, tables, paragraphs. */
  function blocks(text) {
    const out = []
    const lines = text.split('\n')
    for (let i = 0; i < lines.length; ) {
      const line = lines[i]
      if (!line.trim()) {
        i++
        continue
      }
      let m
      if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/))) {
        out.push(`<h${Math.min(3, m[1].length)}>${inline(m[2])}</h${Math.min(3, m[1].length)}>`)
        i++
      } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
        out.push('<hr />')
        i++
      } else if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] || '')) {
        const rows = []
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++])
        out.push(tableHtml(rows))
      } else if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line)
        const items = []
        while (i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, ''))
        out.push(`<${ordered ? 'ol' : 'ul'}>${items.map((x) => `<li>${inline(x)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`)
      } else if (/^\s*>\s?/.test(line)) {
        const quote = []
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ''))
        out.push(`<blockquote>${quote.map(inline).join('<br />')}</blockquote>`)
      } else {
        const para = []
        while (i < lines.length && lines[i].trim() && !/^\s{0,3}#{1,6}\s|^\s*([-*+]|\d+[.)])\s+|^\s*>\s?/.test(lines[i])) para.push(lines[i++])
        out.push(`<p>${para.map(inline).join('\n')}</p>`)
      }
    }
    return out.join('')
  }
  
  function markdown(text) {
    return String(text)
      .split(/```([\w+#.-]*)\n?([\s\S]*?)(?:```|$)/g)
      .map((part, i, all) => {
        if (i % 3 === 0) return blocks(part)
        if (i % 3 === 1) return ''
        const lang = all[i - 1]
        return `<pre>${lang ? `<span class="lang">${esc(lang)}</span>` : ''}<code>${esc(part.replace(/\n$/, ''))}</code></pre>`
      })
      .join('')
  }

  return { esc, inline, markdown }
})
