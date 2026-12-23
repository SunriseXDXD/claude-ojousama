'use strict'
// Artifacts: finding them in a reply, the pages shown for them, and keeping them on disk.
const assert = require('assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { extractArtifacts, kindOf, pageFor, extOf, fileName, ArtifactStore, MAX_KEPT } = require('../src/main/artifacts')

const reply = [
  '做好了一个番茄钟。',
  '',
  '````artifact html 番茄钟',
  '<!doctype html><html><head><title>t</title></head><body><script>let n = 25</script></body></html>',
  '````',
  '',
  '还有说明文档：',
  '````artifact markdown',
  '# 使用说明',
  '```js',
  'start()',
  '```',
  '````',
  '```artifact code:python fib.py',
  'print("<hi>")',
  '```',
  '普通代码块不是作品：',
  '```js',
  'x()',
  '```',
  '````artifact svg',
  '<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>',
].join('\n')

const { text, artifacts } = extractArtifacts(reply)
assert.deepEqual(artifacts.map((a) => [a.kind, a.lang, a.title]), [
  ['html', '', '番茄钟'],
  ['markdown', '', '使用说明'],
  ['code', 'python', 'fib.py'],
  ['svg', '', 'Picture'],
], 'four artifacts, titles from the fence, the heading or the kind')
assert.match(artifacts[1].content, /```js\nstart\(\)\n```/, 'a four-backtick artifact keeps its own ``` fences')
assert.match(artifacts[3].content, /<\/svg>$/, 'a block cut off at the end still counts')
assert.match(text, /^做好了一个番茄钟。/)
assert.match(text, /```js\nx\(\)\n```/, 'ordinary code blocks stay in the text')
assert.equal((text.match(/\[\[artifact:\d\]\]/g) || []).length, 4, 'each artifact leaves a marker')
assert.equal(extractArtifacts('````artifact banana x\nhi\n````').artifacts.length, 0, 'unknown kinds are left alone')
assert.equal(extractArtifacts('````artifact html\n\n````').artifacts.length, 0, 'empty blocks are dropped')
assert.deepEqual(kindOf('py'), { kind: 'code', lang: 'py' })
assert.deepEqual(kindOf('doc'), { kind: 'markdown', lang: '' })

// Pages: full HTML as is, fragments wrapped, code and Markdown escaped/rendered.
assert.ok(pageFor(artifacts[0]).includes('<script>let n = 25</script>'), 'a full page keeps its own markup')
assert.match(pageFor(artifacts[0]), /<script>addEventListener\('click'/, 'web links are routed to the browser')
// No page can reach the network. The policy only counts as the first thing in the head, before any script.
const CSP = /^<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'none'; form-action 'none'">/
for (const a of artifacts) assert.match(pageFor(a), CSP, a.kind)
for (const content of [
  '<p>片段</p>',
  '<html><body><header>没有 head</header></body></html>',
  '<!-- <head> --><script>fetch("https://a.example")</script><!doctype html><html><head></head></html>',
  '\n<!DOCTYPE html>\n<html lang="zh"><head><title>t</title></head><body></body></html>',
]) {
  const html = pageFor({ kind: 'html', title: 't', content })
  assert.match(html, CSP, content)
  assert.equal(html.match(/Content-Security-Policy/g).length, 1)
}
for (const a of artifacts) assert.match(pageFor(a), /window\.ojousama=\{say:/, `every page can talk to her (${a.kind})`)
assert.match(pageFor(artifacts[0]), /ask:function\(t\)\{if\(navigator\.userActivation&&!navigator\.userActivation\.isActive\)return false/, 'ask only from a click')
assert.match(pageFor({ kind: 'html', title: 'frag', content: '<p>hi</p>' }), /^<!doctype html>.*<meta charset="utf-8">.*<p>hi<\/p>/s)
assert.match(pageFor(artifacts[2]), /print\(&quot;&lt;hi&gt;&quot;\)/, 'code is escaped')
assert.match(pageFor(artifacts[1]), /<h1>使用说明<\/h1>/)
assert.match(pageFor(artifacts[3]), /<body class="svg"><svg/)
assert.deepEqual([extOf(artifacts[0]), extOf(artifacts[1]), extOf(artifacts[2]), extOf(artifacts[3]), extOf({ kind: 'code', lang: 'brainfuck' })], ['html', 'md', 'py', 'svg', 'txt'])
assert.equal(fileName({ kind: 'code', lang: 'python', title: 'a/b: c?' }), 'a b c.py')

// The store: pages on disk, newest first, capped, removable, rewritten when missing.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ojousama-artifacts-'))
try {
  let list = []
  let n = 0
  const store = new ArtifactStore({ dir, get: () => list, set: (l) => (list = l), uid: () => 'af' + n++, now: () => 1000 + n })
  const a = store.add(artifacts[0], { by: 'Claude 大小姐' })
  const b = store.add(artifacts[2])
  assert.deepEqual(list.map((x) => x.id), [b.id, a.id])
  assert.equal(fs.readFileSync(store.pagePath(a.id), 'utf8'), pageFor(artifacts[0]))
  assert.equal(ArtifactStore.meta(a, 'file:///x').by, 'Claude 大小姐')
  assert.equal('content' in ArtifactStore.meta(a, ''), false, 'the panel gets no content')
  fs.rmSync(store.pagePath(b.id))
  assert.equal(store.ensurePage(b.id), store.pagePath(b.id))
  assert.ok(fs.existsSync(store.pagePath(b.id)), 'a missing page is written again')
  store.remove(a.id)
  assert.equal(store.get(a.id), null)
  assert.equal(fs.existsSync(store.pagePath(a.id)), false)
  // Versions: the same title in the same conversation replaces it in place; another conversation makes a new one.
  const v1 = store.add({ ...artifacts[0], title: 'Chess' }, { session: 'claude:s1' })
  const v2 = store.add({ ...artifacts[0], title: 'Chess', content: '<p>v2</p>' }, { session: 'claude:s1' })
  assert.equal(v2.id, v1.id)
  assert.equal(v2.version, 2)
  assert.equal(list[0].id, v1.id, 'the new version moves to the top')
  assert.equal(list.filter((x) => x.title === 'Chess').length, 1)
  assert.match(fs.readFileSync(store.pagePath(v1.id), 'utf8'), /<p>v2<\/p>/)
  assert.notEqual(store.add({ ...artifacts[0], title: 'Chess' }, { session: 'claude:s2' }).id, v1.id)
  assert.notEqual(store.add({ ...artifacts[0], title: 'Chess' }).id, v1.id, 'no conversation, no merging')
  assert.match(ArtifactStore.meta(v2, 'file:///p.html').url, /^file:\/\/\/p\.html\?v=\d+$/)
  for (let i = 0; i < MAX_KEPT + 3; i++) store.add(artifacts[1])
  assert.equal(list.length, MAX_KEPT)
  assert.equal(fs.readdirSync(dir).length, MAX_KEPT, 'old pages go with their entries')
  console.log('PASS artifacts: finding blocks in replies, pages, the page-to-her bridge, versions, file names, store on disk')
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
