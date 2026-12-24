'use strict'
// Artifacts: things she makes for the user to keep — a web page or small tool, an SVG picture, a Markdown
// document, a code file. The model writes them as fenced blocks in its reply:
//
//   ````artifact html Pomodoro timer
//   <!doctype html> ...
//   ````
//
// Each one is saved as a page under userData/artifacts/ (shown in a sandboxed frame on the blackboard and in
// the panel) plus its source, and listed in the store.

const fs = require('fs')
const path = require('path')
const { markdown, esc } = require('../renderer/markdown')

const KINDS = ['html', 'svg', 'markdown', 'code']
const MAX_KEPT = 60
const MAX_CHARS = 400000

const EXT = {
  html: 'html', svg: 'svg', markdown: 'md',
  python: 'py', py: 'py', javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', tsx: 'tsx', jsx: 'jsx',
  json: 'json', bash: 'sh', sh: 'sh', shell: 'sh', zsh: 'sh', powershell: 'ps1', ps1: 'ps1', css: 'css', sql: 'sql',
  java: 'java', c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs', cs: 'cs', go: 'go', rust: 'rs', rs: 'rs', ruby: 'rb',
  swift: 'swift', kotlin: 'kt', yaml: 'yaml', yml: 'yaml', toml: 'toml', xml: 'xml', r: 'r', lua: 'lua', php: 'php',
}

/** "html" | "svg" | "md"/"markdown" | "code:python" | "python" → { kind, lang } (null when unknown). */
function kindOf(word) {
  const w = String(word || '').toLowerCase()
  if (w === 'html' || w === 'svg') return { kind: w, lang: '' }
  if (w === 'md' || w === 'markdown' || w === 'doc' || w === 'document') return { kind: 'markdown', lang: '' }
  const m = w.match(/^code(?::(.+))?$/)
  if (m) return { kind: 'code', lang: m[1] || '' }
  if (EXT[w]) return { kind: 'code', lang: w }
  return null
}

/**
 * Take the artifact blocks out of a reply. Returns the text with each block replaced by a short marker line
 * and the artifacts found. The closing fence has to match the opening one (use four backticks so the
 * artifact may contain ``` fences of its own); a block cut off at the end still counts.
 */
function extractArtifacts(text) {
  const artifacts = []
  const re = /^(`{3,}|~{3,})[ \t]*artifact[ \t]+(\S+)[ \t]*([^\n]*)\n([\s\S]*?)(?:\n\1[ \t]*(?=\n|$)|$(?![\s\S]))/gm
  const rest = String(text || '').replace(re, (all, fence, word, title, body) => {
    const k = kindOf(word)
    if (!k) return all
    const content = body.replace(/\s+$/, '').slice(0, MAX_CHARS)
    if (!content.trim()) return ''
    const name = title.trim().replace(/^["'「]|["'」]$/g, '').slice(0, 80) || defaultTitle(k, content)
    artifacts.push({ ...k, title: name, content })
    return `\n[[artifact:${artifacts.length - 1}]]\n`
  })
  return { text: rest.replace(/\n{3,}/g, '\n\n').trim(), artifacts }
}

function defaultTitle({ kind, lang }, content) {
  if (kind === 'html') {
    const t = content.match(/<title>([^<]{1,80})<\/title>/i)
    if (t) return t[1].trim()
  }
  if (kind === 'markdown') {
    const h = content.match(/^\s{0,3}#{1,6}\s+(.+)$/m)
    if (h) return h[1].replace(/[*_`]/g, '').trim().slice(0, 80)
  }
  return { html: 'Page', svg: 'Picture', markdown: 'Document', code: lang ? `${lang} code` : 'Code' }[kind]
}

const PAGE_CSS = `
  :root { color-scheme: light; }
  body { margin: 0; padding: 18px 22px 28px; font: 14px/1.6 -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif; color: #2b2622; background: #fffdf8; }
  h1, h2, h3 { line-height: 1.25; margin: 1.1em 0 .45em; } h1 { font-size: 1.55em; } h2 { font-size: 1.25em; } h3 { font-size: 1.08em; }
  h1:first-child, h2:first-child, h3:first-child { margin-top: 0; }
  p, ul, ol, blockquote, table, pre { margin: 0 0 .8em; } ul, ol { padding-left: 1.4em; }
  code { font: 12.5px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: #f1ece4; padding: 1px 4px; border-radius: 4px; }
  pre { background: #f6f2eb; border: 1px solid #e6ded2; border-radius: 8px; padding: 12px 14px; overflow: auto; position: relative; }
  pre code { background: none; padding: 0; white-space: pre; display: block; }
  .lang { position: absolute; top: 4px; right: 8px; font-size: 11px; color: #9a8b7c; }
  blockquote { border-left: 3px solid #e0c9ab; padding-left: 12px; color: #6d5f52; }
  table { border-collapse: collapse; } th, td { border: 1px solid #e6ded2; padding: 4px 9px; text-align: left; } th { background: #f6f2eb; }
  hr { border: 0; border-top: 1px solid #e6ded2; margin: 1.2em 0; }
  body.code { padding: 0; background: #fbf8f2; } body.code pre { margin: 0; border: 0; border-radius: 0; min-height: 100vh; }
  body.svg { display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 12px; box-sizing: border-box; }
  body.svg svg { max-width: 100%; max-height: calc(100vh - 24px); height: auto; }
`

// Web links leave the sandboxed frame through window.open, which the app hands to the browser; the frame itself
// never navigates away from the artifact. The page can also talk to her: ojousama.say(text) puts a line in her
// bubble, ojousama.ask(text) sends a message into her chat (only from a click, so a page can't talk to itself).
const LINKS =
  `<script>addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(a&&/^https?:/i.test(a.href)&&!e.defaultPrevented){e.preventDefault();window.open(a.href,'_blank')}},true);` +
  `window.ojousama={say:function(t){try{parent!==window&&parent.postMessage({ojousama:'say',text:String(t)},'*')}catch(e){}},` +
  `ask:function(t){if(navigator.userActivation&&!navigator.userActivation.isActive)return false;try{parent!==window&&parent.postMessage({ojousama:'ask',text:String(t)},'*')}catch(e){}return true}}</script>`

// How every page starts. The policy keeps pages off the network; it only counts inside the head and for what comes
// after it, so it goes first, before anything the page brings along.
const HEAD =
  '<!doctype html><meta charset="utf-8">' +
  `<meta http-equiv="Content-Security-Policy" content="default-src 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'none'; form-action 'none'">`

/** A full document with our head in front: the parser merges its own <html> and <head> into the ones opened here. */
const wrapPage = (html) => HEAD + LINKS + html.replace(/^\s*<!doctype[^>]*>/i, '')

const page = (title, cls, body) =>
  `${HEAD}<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${PAGE_CSS}</style>${LINKS}</head><body class="${cls}">${body}</body></html>`

/** The page a viewer shows for an artifact (a full document). */
function pageFor(a) {
  if (a.kind === 'html') {
    if (/<html[\s>]|<!doctype/i.test(a.content)) return wrapPage(a.content)
    // A fragment: give it a document with a charset and sane defaults, then its own markup.
    return `${HEAD}<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(a.title)}</title><style>body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif}</style>${LINKS}</head><body>${a.content}</body></html>`
  }
  if (a.kind === 'svg') return page(a.title, 'svg', /<svg[\s>]/i.test(a.content) ? a.content : `<pre>${esc(a.content)}</pre>`)
  if (a.kind === 'markdown') return page(a.title, 'doc', markdown(a.content))
  return page(a.title, 'code', `<pre>${a.lang ? `<span class="lang">${esc(a.lang)}</span>` : ''}<code>${esc(a.content)}</code></pre>`)
}

/** The file extension for saving the source. */
function extOf(a) {
  if (a.kind === 'code') return EXT[String(a.lang || '').toLowerCase()] || 'txt'
  return EXT[a.kind]
}

/** A file name from the title (letters, digits, CJK, dashes). */
function fileName(a) {
  const base = String(a.title || 'artifact').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'artifact'
  return `${base}.${extOf(a)}`
}

class ArtifactStore {
  /**
   * @param {{ dir: string, get: () => object[], set: (list: object[]) => void, uid: () => string, now?: () => number }} o
   * The list (metadata + content) lives in the app store; each page is a file in `dir`.
   */
  constructor(o) {
    this.o = o
    this.now = o.now || Date.now
  }

  list() {
    return this.o.get() || []
  }

  get(id) {
    return this.list().find((a) => a.id === id) || null
  }

  pagePath(id) {
    return path.join(this.o.dir, `${id}.html`)
  }

  /**
   * Save an artifact from a reply ({ kind, lang, title, content } + who made it and in which conversation).
   * The same title again in the same conversation is a new version of that artifact: it replaces it in place.
   * Returns the stored entry (with `version`).
   */
  add(a, extra = {}) {
    const old = extra.session ? this.list().find((x) => x.session === extra.session && x.title === a.title) : null
    const entry = old
      ? { ...old, ...extra, kind: a.kind, lang: a.lang || '', content: a.content, ts: this.now(), version: (old.version || 1) + 1 }
      : { id: this.o.uid(), kind: a.kind, lang: a.lang || '', title: a.title, content: a.content, ts: this.now(), version: 1, ...extra }
    fs.mkdirSync(this.o.dir, { recursive: true })
    fs.writeFileSync(this.pagePath(entry.id), pageFor(entry), 'utf8')
    const list = [entry, ...this.list().filter((x) => x.id !== entry.id)]
    for (const old of list.splice(MAX_KEPT)) this.dropFile(old.id)
    this.o.set(list)
    return entry
  }

  remove(id) {
    this.dropFile(id)
    this.o.set(this.list().filter((a) => a.id !== id))
  }

  dropFile(id) {
    try {
      fs.rmSync(this.pagePath(id), { force: true })
    } catch {}
  }

  /** The page file for viewing, rewritten if it went missing. */
  ensurePage(id) {
    const a = this.get(id)
    if (!a) return null
    const file = this.pagePath(id)
    if (!fs.existsSync(file)) {
      fs.mkdirSync(this.o.dir, { recursive: true })
      fs.writeFileSync(file, pageFor(a), 'utf8')
    }
    return file
  }

  /** What the panel and the board need, without the content. The url changes with each version. */
  static meta(a, url) {
    return { id: a.id, kind: a.kind, lang: a.lang, title: a.title, ts: a.ts, by: a.by || '', version: a.version || 1, size: a.content.length, url: url ? `${url}?v=${a.ts}` : '' }
  }
}

module.exports = { extractArtifacts, kindOf, pageFor, extOf, fileName, ArtifactStore, KINDS, MAX_KEPT }
