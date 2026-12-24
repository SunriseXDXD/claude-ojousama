'use strict'
// The place she stands in: a softly blurred picture per character and time of day (assets/portraits/<id>/
// scene-<phase>.webp), and a few things drifting through the air in front of it: petals, motes of light or
// bubbles. Nothing drifts while the window is hidden or when the system asks for less motion.
;(function (root) {
  const DIR = '../../assets/portraits/'
  const FPS = 30
  // The whole painting the scene was made from, for looking at the picture with the right button.
  const CG = { ojousama: { dawn: 'cg-day', day: 'cg-day', dusk: 'cg-dusk', night: 'cg-night' } }
  const AIR = {
    ojousama: { n: 13, size: [7, 17], up: -1, speed: [14, 34], draw: petal },
    dragon: { n: 20, size: [3, 11], up: 1, speed: [5, 15], draw: mote },
    whale: { n: 18, size: [3, 15], up: 1, speed: [16, 46], draw: bubble },
  }
  function phaseOf(hour) {
    return hour < 5 ? 'night' : hour < 8 ? 'dawn' : hour < 17 ? 'day' : hour < 20 ? 'dusk' : 'night'
  }

  function petal(c, r) {
    const g = c.createLinearGradient(0, -r, 0, r)
    g.addColorStop(0, '#ffd9a0')
    g.addColorStop(0.55, '#ff9a4a')
    g.addColorStop(1, '#e2651f')
    c.fillStyle = g
    c.beginPath()
    c.moveTo(0, -r)
    c.bezierCurveTo(r * 0.95, -r * 0.7, r * 0.75, r * 0.6, 0, r)
    c.bezierCurveTo(-r * 0.75, r * 0.6, -r * 0.95, -r * 0.7, 0, -r)
    c.fill()
  }
  function mote(c, r) {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r)
    g.addColorStop(0, 'rgba(255,252,240,1)')
    g.addColorStop(0.3, 'rgba(250,238,255,.55)')
    g.addColorStop(1, 'rgba(235,220,255,0)')
    c.fillStyle = g
    c.beginPath()
    c.arc(0, 0, r, 0, 7)
    c.fill()
  }
  function bubble(c, r) {
    const g = c.createRadialGradient(0, 0, r * 0.55, 0, 0, r)
    g.addColorStop(0, 'rgba(220,248,255,.05)')
    g.addColorStop(0.85, 'rgba(225,250,255,.38)')
    g.addColorStop(1, 'rgba(255,255,255,.8)')
    c.fillStyle = g
    c.beginPath()
    c.arc(0, 0, r, 0, 7)
    c.fill()
    c.fillStyle = 'rgba(255,255,255,.9)'
    c.beginPath()
    c.ellipse(-r * 0.36, -r * 0.42, r * 0.2, r * 0.12, -0.7, 0, 7)
    c.fill()
  }

  class Scene {
    /** box holds two pictures (one fades into the other), cg the whole painting, air the drifting things. */
    constructor(box, cg, air) {
      this.box = box
      this.cg = cg
      this.air = air
      this.shown = ''
      this.gaze = [0, 0]
      this.calm = matchMedia('(prefers-reduced-motion: reduce)')
      this.bits = []
      let last = 0
      const tick = (now) => {
        requestAnimationFrame(tick)
        if (this.calm.matches || now - last < 1000 / (document.hasFocus() ? FPS : FPS / 2) - 2) return
        const dt = Math.min(0.1, (now - last) / 1000)
        last = now
        this.move(now / 1000, dt)
      }
      requestAnimationFrame(tick)
      this.calm.addEventListener('change', () => this.air.getContext('2d').clearRect(0, 0, this.air.width, this.air.height))
    }
    show(id, phase = phaseOf(new Date().getHours())) {
      if (!AIR[id]) id = 'ojousama'
      if (this.shown === id + phase) return
      const [front, back] = this.box.children[0].classList.contains('on') ? this.box.children : [...this.box.children].reverse()
      this.shown = id + phase
      const key = this.shown
      const url = `${DIR}${id}/scene-${phase}.webp`
      const img = new Image()
      img.onload = () => {
        if (this.shown !== key) return
        back.style.backgroundImage = `url(${url})`
        back.classList.add('on')
        front.classList.remove('on')
      }
      img.src = url
      const cg = CG[id] && CG[id][phase]
      this.cg.style.backgroundImage = cg ? `url(${DIR}${id}/${cg}.webp)` : ''
      document.body.classList.toggle('has-cg', !!cg)
      if (this.id !== id) this.fill(id)
    }
    fill(id) {
      this.id = id
      const a = AIR[id]
      this.bits = Array.from({ length: a.n }, (_, i) => {
        const near = (i + 0.5) / a.n // 0 far .. 1 near
        const r = a.size[0] + (a.size[1] - a.size[0]) * near ** 1.7
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = Math.ceil(r * 2 + 8)
        const c = canvas.getContext('2d')
        c.translate(canvas.width / 2, canvas.height / 2)
        a.draw(c, r)
        return { canvas, x: Math.random(), y: Math.random(), v: a.speed[0] + (a.speed[1] - a.speed[0]) * near, spin: Math.random() * 6, turn: 0.3 + Math.random() * 0.7, alpha: 0.4 + 0.45 * Math.random() }
      })
    }
    look(x, y) {
      this.gazeTo = [x, y]
    }
    move(t, dt) {
      const { air, id } = this
      if (!id) return
      if (air.width !== innerWidth || air.height !== innerHeight) [air.width, air.height] = [innerWidth, innerHeight]
      const c = air.getContext('2d')
      const [w, h] = [air.width, air.height]
      c.clearRect(0, 0, w, h)
      const { up } = AIR[id]
      for (const b of this.bits) {
        b.y += (-up * b.v * dt) / h
        b.x += ((up < 0 ? b.v * 0.55 : 0) + Math.sin(t * b.turn + b.spin) * 9) * (dt / w)
        if (b.y > 1.05 || b.y < -0.05 || b.x > 1.05) {
          b.y = up > 0 ? 1.04 : -0.04
          b.x = Math.random() * 1.1 - 0.1
        }
        c.save()
        c.translate(b.x * w, b.y * h)
        c.globalAlpha = b.alpha
        if (up < 0) {
          c.rotate(b.spin + t * b.turn)
          c.scale(0.35 + 0.65 * Math.abs(Math.cos(t * b.turn * 1.3 + b.spin)), 1)
        }
        c.drawImage(b.canvas, -b.canvas.width / 2, -b.canvas.height / 2)
        c.restore()
      }
      // The far side moves a little against the mouse: depth.
      if (!this.gazeTo) return
      this.gaze = this.gaze.map((v, i) => v + (this.gazeTo[i] - v) * Math.min(1, dt * 3))
      const shift = `translate3d(${(-this.gaze[0] * 7).toFixed(2)}px, ${(-this.gaze[1] * 5).toFixed(2)}px, 0)`
      if (shift !== this.shift) this.box.style.transform = this.shift = shift
    }
  }

  root.Scene = Scene
  root.Scene.phaseOf = phaseOf
})(window)
