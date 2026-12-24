'use strict'
const assert = require('assert/strict')
const { markdown } = require('../src/renderer/markdown')

assert.match(markdown('1. 甲\n\n```js\nx\n```\n\n2. 乙'), /<ol start="2"><li>乙<\/li><\/ol>/)
assert.equal(markdown('- a\n  - b\n- c'), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>')
assert.equal(markdown('1. x\n   继续\n2. y'), '<ol><li>x<br />继续</li><li>y</li></ol>')
assert.equal(markdown('- a\n1. b'), '<ul><li>a</li></ul><ol><li>b</li></ol>')
// The usual ways models write lists.
assert.equal(markdown('1. a\n\n2. b\n\n3. c'), '<ol><li>a</li><li>b</li><li>c</li></ol>', 'blank lines between the items')
assert.equal(markdown('1. a\n   - b\n   - c\n2. d'), '<ol><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ol>')
assert.equal(markdown('- a\n    - b\n        - c\n- d'), '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>')
assert.equal(markdown('  - a\n- b'), '<ul><li>a</li></ul><ul><li>b</li></ul>')
assert.equal(markdown('- a\n正文'), '<ul><li>a</li></ul><p>正文</p>')
assert.equal(markdown('- **粗** `x`'), '<ul><li><b>粗</b> <code>x</code></li></ul>')
assert.equal(markdown('- a\n\n正文'), '<ul><li>a</li></ul><p>正文</p>')
// Still never a live link or raw HTML.
assert.equal(markdown('[a](https://b.c) <img src=x onerror=1>'), '<p>a <span class="muted">(https://b.c)</span> &lt;img src=x onerror=1&gt;</p>')
console.log('PASS markdown: nested lists, continued lines, numbering')
