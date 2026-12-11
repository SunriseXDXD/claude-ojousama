'use strict'
// A small Markdown subset (headings, lists, quotes, tables, code fences, `code`, **bold**, links shown as text)
// plus TeX math ($…$, $$…$$, \(…\), \[…\]). Math is drawn with KaTeX where it is loaded (the blackboard);
// elsewhere it stays as its source text. Used by the blackboard window and, in the main process, to turn
// Markdown artifacts into pages.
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
  
  /**
   * Inline code (group 1, left alone so `$x$` in code is not math) or math: $$display$$ (2), \[display\] (3),
   * \(inline\) (4), $inline$ (5). A lone $ (prices like "$5 and $10") is not math: the inside may not start
   * or end with a space, holds no CJK text or backtick, and the closing $ may not be followed by a digit.
   */
  const MATH_RE = /(`[^`\n]+`)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\\w$])\$(?=[^\s$])([^$\n`\u3000-\u9fff\uff00-\uffef]+?)(?<=[^\s\\])\$(?!\d)/g

  /** TeX → KaTeX HTML; without KaTeX (or on a TeX error) the source is shown as written. */
  function tex(src, display, original) {
    const k = typeof katex !== 'undefined' ? katex : null // eslint-disable-line no-undef
    if (k)
      try {
        return k.renderToString(src.trim(), { displayMode: display, throwOnError: false, output: 'html', strict: false })
      } catch (_) {}
    return display ? `<code class="tex">${esc(original)}</code>` : esc(original)
  }

  /** Text outside code fences: math is set aside (so Markdown marks don't touch it), then put back drawn. */
  function withMath(part) {
    const found = []
    const held = part.replace(MATH_RE, (all, code, d1, d2, i1, i2) => {
      if (code) return all
      const display = d1 != null || d2 != null
      found.push(tex(display ? d1 != null ? d1 : d2 : i1 != null ? i1 : i2, display, all))
      const mark = `\u0000${found.length - 1}\u0000`
      return display ? `\n\n${mark}\n\n` : mark
    })
    if (!found.length) return blocks(part)
    return blocks(held)
      .replace(/<p>\u0000(\d+)\u0000<\/p>/g, (_, n) => `<div class="math">${found[n]}</div>`)
      .replace(/\u0000(\d+)\u0000/g, (_, n) => found[n])
  }

  function markdown(text) {
    return String(text)
      .split(/```([\w+#.-]*)\n?([\s\S]*?)(?:```|$)/g)
      .map((part, i, all) => {
        if (i % 3 === 0) return withMath(part)
        if (i % 3 === 1) return ''
        const lang = all[i - 1]
        return `<pre>${lang ? `<span class="lang">${esc(lang)}</span>` : ''}<code>${esc(part.replace(/\n$/, ''))}</code></pre>`
      })
      .join('')
  }

  return { esc, inline, markdown, MATH_RE }
})
