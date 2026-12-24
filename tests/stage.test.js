'use strict'
// The panel as a scene: the lens of the glass, her pictures and faces, and that every page is reachable.
const assert = require('assert/strict')
const fs = require('fs')
const path = require('path')
const Glass = require('../src/renderer/glass')
const Stage = require('../src/renderer/stage')

// ---- glass: straight through in the middle, bent inwards at the rim, the same on both sides
const [w, h] = [120, 60]
const map = Glass.refraction(w, h, 20, 16)
const at = (x, y) => [...map.slice((y * w + x) * 4, (y * w + x) * 4 + 4)]
assert.equal(map.length, w * h * 4)
assert.deepEqual(at(60, 30).slice(0, 2).map((v) => Math.abs(v - 127.5) < 1), [true, true], 'flat middle')
assert.ok(at(0, 30)[0] > 200 && at(w - 1, 30)[0] < 55, 'left rim looks right, right rim looks left')
assert.ok(at(60, 0)[1] > 200 && at(60, h - 1)[1] < 55, 'top rim looks down, bottom rim looks up')
assert.ok(Math.abs(at(3, 30)[0] - 127.5) > Math.abs(at(9, 30)[0] - 127.5), 'steeper towards the rim')
for (const [x, y] of [[2, 30], [10, 8], [40, 3]]) assert.ok(Math.abs(at(x, y)[0] + at(w - 1 - x, y)[0] - 255) <= 1, 'mirrored')
assert.ok([...Glass.refraction(9, 9, 40, 40)].every(Number.isFinite), 'a tiny pane with a big radius')

// ---- her pictures: everything a manifest names is there, patches lie on the sheet and inside the frame
const root = path.join(__dirname, '..')
/** Width and height from the head of a WebP file (lossy, lossless or extended). */
function webpSize(file) {
  const b = fs.readFileSync(file)
  assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP', file)
  const kind = b.toString('latin1', 12, 16)
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]
  if (kind === 'VP8L') return [(b.readUInt32LE(21) & 0x3fff) + 1, ((b.readUInt32LE(21) >> 14) & 0x3fff) + 1]
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
}
const anims = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'assets/sprites/manifest.json'), 'utf8')).anims)
const all = {}
for (const id of ['ojousama', 'dragon', 'whale']) {
  const dir = path.join(root, 'assets/portraits', id)
  const m = (all[id] = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')))
  assert.deepEqual(webpSize(path.join(dir, 'patches.webp')), m.patches, `${id}: patch sheet`)
  for (const [name, p] of Object.entries(m.poses)) {
    assert.deepEqual(webpSize(path.join(dir, p.img)), m.frame, `${id}/${name}`)
    for (const k of ['closed', 'rest', 'half', 'open']) {
      if (!p[k]) continue
      const [x, y, w, h, px, py] = p[k]
      assert.ok(x >= 0 && y >= 0 && x + w <= m.patches[0] && y + h <= m.patches[1], `${id}/${name}/${k} on the sheet`)
      assert.ok(px >= 0 && py >= 0 && px + w <= m.frame[0] && py + h <= m.frame[1], `${id}/${name}/${k} in the frame`)
    }
  }
  for (const n of [...m.rest, ...m.teach]) assert.ok(m.poses[n], `${id} rests on ${n}`)
  for (const phase of ['dawn', 'day', 'dusk', 'night']) assert.ok(webpSize(path.join(dir, `scene-${phase}.webp`))[0] >= 1200, `${id} ${phase}`)
  // Whatever the window's size: her picture reaches the bottom edge and her chin is above the text box.
  for (const [width, height] of [[480, 540], [1000, 660], [1600, 900], [2560, 1400]]) {
    for (const column of [0, 380]) {
      const room = height * 0.62
      const at = Stage.placeFor({ width, height, room, column, ...m })
      assert.ok(at.top + m.frame[1] * at.scale >= height + 6, `${id} ${width}x${height}: no gap below her`)
      assert.ok(at.top + m.chin * at.scale <= room, `${id} ${width}x${height}: her face shows`)
      assert.ok(at.x > 0 && at.x < width)
    }
  }
}
for (const phase of ['day', 'dusk', 'night']) assert.ok(webpSize(path.join(root, `assets/portraits/ojousama/cg-${phase}.webp`))[0] >= 1200)
// Every pose name is one that exists; every pose that exists is used.
const used = new Set([...Object.values(Stage.POSES).flat(), ...Object.values(all).flatMap((m) => [...m.rest, ...m.teach])])
for (const [anim, poses] of Object.entries(Stage.POSES)) {
  assert.ok(anims.includes(anim) || anim === 'worry', anim)
  assert.ok(Stage.poseFor(anim, all.ojousama.poses), `${anim} shows on her`)
  for (const p of poses) assert.ok(Object.values(all).some((m) => m.poses[p]), p)
}
assert.deepEqual(Object.keys(all.ojousama.poses).filter((p) => !used.has(p)), [], 'no pose is left out')
assert.equal(Stage.poseFor('idle', all.ojousama.poses), null, 'at her desk she just stands there')
assert.equal(Stage.poseFor('sulk', all.ojousama.poses), 'pout')
assert.equal(Stage.poseFor('laugh', all.whale.poses), 'laugh')
assert.equal(Stage.poseFor('phone', all.dragon.poses), null, 'a character without the picture stays as she is')
// The other two have faces of their own too, not one picture with a changed mouth.
for (const id of ['dragon', 'whale']) assert.ok(new Set(Object.values(all[id].poses).map((p) => p.img)).size >= 8, id)
for (const id of ['dragon', 'whale']) for (const a of ['happy', 'surprise', 'sulk', 'angry', 'cry', 'shy', 'thinking']) assert.ok(Stage.poseFor(a, all[id].poses), `${id}: ${a}`)
for (const a of Stage.DAILY) assert.ok(a in Stage.POSES, a)
for (const a of ['happy', 'angry', 'sulk', 'cry', 'shy']) assert.ok(!Stage.DAILY.has(a), `${a} is a feeling`)
// The licence of her pictures travels with them.
const credits = fs.readFileSync(path.join(root, 'assets/portraits/CREDITS.md'), 'utf8')
for (const who of ['opsCar/claude-daxiaojie-assets', 'ZipZipPipe', 'lmy414/ai-chan-sheets', 'JAdpp/dsh-whale-galgame', 'Small-tailqwq/dsh-deep-whale', '上善无形', 'CC BY-NC-SA 4.0']) assert.ok(credits.includes(who), who)
assert.match(fs.readFileSync(path.join(root, 'assets/portraits/LICENSE'), 'utf8'), /NonCommercial-ShareAlike 4\.0/)

// ---- faces for lines without an emotion of their own
for (const [text, face] of [['哼，来了啊。', 'sulk'], ['才、才不是在等你。', 'shy'], ['诶？窗口跑了！', 'surprise'], ['哈哈……抱歉，忍不住。', 'laugh'], ['搞定。', 'thumbsup'], ['加油，还差一点。', 'cheer'], ['……今天辛苦了。', 'worry'], ['今天的光很软。', null], ['', null], ["I-it's not like I was waiting.", 'shy']]) assert.equal(Stage.faceFor(text), face, text)

assert.ok(Stage.choicesFit({ width: 1000, room: 270, count: 3 }) && Stage.choicesFit({ width: 1000, room: 430, count: 4 }))
assert.ok(!Stage.choicesFit({ width: 560, room: 400, count: 1 }), 'a narrow window: inside the text box, not over her face')
assert.ok(!Stage.choicesFit({ width: 1000, room: 200, count: 4 }))

// ---- pages: each section of the panel belongs to a menu entry, and what the main process opens exists
const html = fs.readFileSync(path.join(root, 'src/renderer/panel.html'), 'utf8')
const js = fs.readFileSync(path.join(root, 'src/renderer/panel.js'), 'utf8')
const pages = js.slice(js.indexOf('const PAGES = {'), js.indexOf('const lastTab'))
const sections = [...html.matchAll(/id="tab-(\w+)"/g)].map((m) => m[1])
for (const s of sections) assert.ok(new RegExp(`\\b${s}: `).test(pages), `tab-${s} is on a page`)
for (const g of html.matchAll(/data-group="(\w+)"/g)) assert.ok(new RegExp(`\\b${g[1]}: `).test(pages), g[1])
for (const m of html.matchAll(/data-menu="(\w+)"/g)) assert.ok(new RegExp(`\\b${m[1]}: \\{ title`).test(pages), m[1])
const css = fs.readFileSync(path.join(root, 'src/renderer/panel.css'), 'utf8')
assert.ok(!/pixel/i.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'no pixel font or pixelated picture in the panel')
for (const m of css.matchAll(/url\('(vendor[^']+)'\)/g)) assert.ok(fs.existsSync(path.join(root, 'src/renderer', m[1])), m[1])
const main = fs.readFileSync(path.join(root, 'src/main/main.js'), 'utf8')
for (const m of main.matchAll(/openPanel\('(\w+)'\)/g)) assert.ok(m[1] === 'chat' || new RegExp(`\\b${m[1]}: `).test(pages), `openPanel('${m[1]}')`)
// Every element the script asks for by id is in the page (or made by the script).
for (const m of js.matchAll(/\$\('#([\w-]+)'\)/g)) assert.ok(html.includes(`id="${m[1]}"`) || js.includes(`id: '${m[1]}'`), `#${m[1]}`)
console.log('PASS stage: glass lens, portraits, faces, pages')
