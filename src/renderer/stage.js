'use strict'
// Herself in the panel: which pose goes with what she does and says, where she stands, and her lines appearing
// letter by letter. The choosing part has no DOM (UMD, tested in node); Actor and Line are used by panel.js.
;(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.Stage = api
})(typeof self !== 'undefined' ? self : this, function () {
  // What she does on the desktop -> how she stands here: pose pictures, best first. A character that lacks
  // them all just stands there (assets/portraits/<id>/manifest.json says which ones exist).
  const POSES = {
    happy: ['happy', 'gentle'],
    wave: ['wave', 'smile'],
    surprise: ['surprised', 'shocked'],
    error: ['shocked', 'surprised'],
    look: ['magnifier'],
    magnify: ['magnifier'],
    peek: ['smug', 'smile'],
    stretch: ['stretch', 'gentle'],
    yawn: ['yawn', 'gentle'],
    sleep: ['gentle'],
    nap: ['gentle'],
    water: ['tea', 'gentle'],
    relax: ['tea', 'gentle'],
    eat: ['cake', 'happy', 'gentle'],
    giggle: ['ojou', 'laugh', 'gentle'],
    laugh: ['ojou', 'laugh', 'gentle'],
    point: ['pointer', 'explain', 'serious'],
    sulk: ['pout'],
    cheer: ['cheer', 'smile'],
    shush: ['shush'],
    music: ['music', 'gentle'],
    cry: ['teary', 'thinking'],
    phone: ['phone'],
    umbrella: ['umbrella'],
    confused: ['thinking', 'surprised'],
    thinking: ['thinking', 'serious'],
    typing: ['write', 'serious'],
    write: ['write', 'serious'],
    read: ['read'],
    shy: ['blush'],
    pet: ['blush', 'gentle'],
    dizzy: ['dizzy', 'shocked', 'surprised'],
    angry: ['dark', 'serious'],
    thumbsup: ['thumbsup', 'cheer', 'smile'],
    sign: ['thumbsup', 'cheer', 'smile'],
    gift: ['gift', 'happy', 'smile'],
    dance: ['happy', 'gentle'],
    magic: ['magic', 'cheer', 'smile'],
    worry: ['sad', 'teary', 'thinking'], // only for lines: there is no such animation on the desktop
  }
  /** What she is busy with rather than what she feels: her words show on her face all the same. */
  const DAILY = new Set(['thinking', 'typing', 'write', 'read', 'sleep', 'nap', 'relax', 'yawn', 'stretch', 'water', 'eat', 'music', 'phone', 'umbrella'])
  /** The pose picture for one of her animations, out of the ones this character has; null = at ease. */
  const poseFor = (name, has) => (POSES[name] || []).find((p) => p in has) || null

  // A line without an emotion of its own still shows on her face. First match wins; only clear cases.
  const FACES = [
    ['cry', /呜+[…。，]|才没哭|sniff/i],
    ['angry', /真的(要)?生气了|够了！|enough!/i],
    ['surprise', /[！!]{2}|诶？|啊啊|炸了|糟了|不好了|\beh\?|oh no|exploded/i],
    ['laugh', /哈哈|噗|笑死|haha|pfft/i],
    ['giggle', /嘿嘿|呵呵|骗你的|开玩笑|hehe|just kidding/i],
    ['shy', /才、才|别、别|这、这种|害羞|不许看|i-it's|d-don't|o-of course|blush/i],
    ['sulk', /^(……)?哼|笨蛋|不理你|hmph|dummy/i],
    ['thumbsup', /搞定|完成了|好了。|做得(很)?好|真厉害|干得漂亮|well done|all done|nice work/i],
    ['cheer', /加油|一起(加油|努力)|你可以的|you can do it|good luck/i],
    ['worry', /没事吧|还好吗|辛苦了|可惜|抱歉|对不起|别太累|\bsorry\b|are you (ok|all right)|that's rough/i],
    ['confused', /没看懂|不太明白|怎么会|奇怪|hm+,? (weird|strange)|how odd/i],
  ]
  function faceFor(text) {
    const t = String(text || '').trim()
    const hit = FACES.find(([, re]) => re.test(t))
    return hit ? hit[0] : null
  }

  /** Where she stands, in window pixels: x = the middle of her face, top = the upper edge of her picture.
      room = the height above the text box; her face stays in it, and her picture always reaches the bottom. */
  function placeFor({ width, height, room, column = 0, frame, chin, size = 1 }) {
    const scale = Math.max(0.5, Math.min(1.5, height / 1060)) * size
    const x = column ? width - column / 2 : width > 860 ? width * 0.645 : width / 2
    const top = Math.max(height - frame[1] * scale + 14, Math.min(height * 0.06, room - (chin + 12) * scale))
    return { x: Math.round(x), top: Math.round(top), scale }
  }

  /** Whether the choices fit beside her, above the text box (room = the height there), without covering her face. */
  const choicesFit = ({ width, room, count }) => width > 860 && room - 70 >= count * 60

  // ------------------------------------------------------------ in the page

  const AT_EASE = 11000 // how long she stands one way before she shifts

  /** Which pose she is in. The picture itself is a Portrait (portrait.js). */
  class Actor {
    constructor(portrait) {
      this.portrait = portrait
      this.base = null // an animation that goes on (thinking, held feelings); null = at ease
      this.manifest = null
      this.teaching = false
      this.turn = 0
      setInterval(() => this.shift(), AT_EASE)
    }
    async dress({ manifest, load }) {
      this.manifest = null
      await this.portrait.wear(manifest, load)
      this.manifest = manifest
      this.turn = 0
      this.settle()
    }
    get resting() {
      const list = this.manifest[this.teaching ? 'teach' : 'rest']
      return list[this.turn % list.length]
    }
    settle() {
      clearTimeout(this.timer)
      this.timer = null
      if (this.manifest) this.portrait.show(this.held || this.resting)
    }
    /** The pose of what goes on right now. At the board she keeps explaining while she writes. */
    get held() {
      return this.base && !(this.teaching && /^(thinking|typing)$/.test(this.base)) ? poseFor(this.base, this.manifest.poses) : null
    }
    /** How she stands from now on (null, idle = at ease). */
    pose(name) {
      this.base = name in POSES ? name : null
      if (!this.timer) this.settle()
    }
    /** For a while, then back to how she stood. */
    once(name, ms = 4200) {
      const pose = this.manifest && poseFor(name, this.manifest.poses)
      if (!pose) return
      this.portrait.show(pose)
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.settle(), ms)
    }
    /** At the board: pointing and explaining instead of just standing there. */
    teach(on) {
      if (this.teaching === on) return
      this.teaching = on
      this.turn = 0
      this.settle()
    }
    hop() {
      this.portrait.hop()
    }
    shift() {
      if (this.timer || document.hidden || !this.manifest || this.held) return
      this.turn++
      this.settle()
    }
  }

  /** Her line in the text box. HTML goes in whole; its letters appear one after another. */
  class Line {
    constructor(el, box, { perSecond = 34, onLetter = () => {} } = {}) {
      this.el = el
      this.box = box
      this.perSecond = perSecond
      this.onLetter = onLetter
      this.calm = matchMedia('(prefers-reduced-motion: reduce)')
      this.count = 0
    }
    /** more: this is the same line with more words at the end (a reply being written). */
    set(html, { more = false, open = false } = {}) {
      this.el.innerHTML = html
      this.open = open // more is coming: no "that's all" mark yet
      const walk = document.createTreeWalker(this.el, NodeFilter.SHOW_TEXT)
      this.nodes = []
      while (walk.nextNode()) this.nodes.push({ node: walk.currentNode, text: walk.currentNode.data })
      this.total = this.nodes.reduce((n, x) => n + x.text.length, 0)
      if (!more) this.count = 0
      if (this.calm.matches) this.count = this.total
      this.draw()
      if (this.count < this.total) this.start()
    }
    start() {
      if (this.timer) return
      this.timer = setInterval(() => {
        // Catch up when a stream runs ahead.
        const left = this.total - this.count
        this.count = Math.min(this.total, this.count + Math.max(1, Math.round(this.perSecond / 30), Math.ceil(left / 60)))
        this.draw()
        this.onLetter(this.last)
      }, 33)
    }
    draw() {
      let n = this.count
      for (const { node, text } of this.nodes) {
        node.data = text.slice(0, Math.max(0, n))
        if (n > 0) this.last = node.data.slice(-1) || ' '
        n -= text.length
      }
      this.el.scrollTop = this.el.scrollHeight
      const all = this.count >= this.total
      if (all) {
        clearInterval(this.timer)
        this.timer = null
      }
      this.box.classList.toggle('done', all && !this.open && this.total > 0)
    }
    /** A click on the box: the rest at once. Returns false when there was nothing left. */
    finish() {
      if (this.count >= this.total) return false
      this.count = this.total
      this.draw()
      return true
    }
  }

  return { poseFor, faceFor, placeFor, choicesFit, Actor, Line, POSES, DAILY }
})
