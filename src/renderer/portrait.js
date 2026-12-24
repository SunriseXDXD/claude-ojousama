'use strict'
// Her as a living picture: a high-resolution standing picture bent a little in every frame by the graphics card.
// She breathes, tilts her head, her hair moves, she blinks (a patch with closed eyes) and her mouth follows the
// letters in the text box; one pose fades into the next. Without a real graphics card the same pictures are drawn
// on a plain canvas, a few times a second and without the bending. The pictures and patches come from assets/portraits/<id>/manifest.json, in frame
// units (frame = the size of every pose picture; cx, chin, neck say where her face is).
;(function (root) {
  const PATCHES = ['closed', 'rest', 'half', 'open']
  const KEEP = 6 // poses kept on the graphics card
  // Light of the scene on her: tint, and the colour and side of the light on her outline.
  const LIGHT = {
    dawn: { tint: [1, 0.96, 0.98], rim: [1, 0.86, 0.84], from: -1, k: 0.35 },
    day: { tint: [1, 1, 1], rim: [1, 0.97, 0.9], from: -1, k: 0.3 },
    dusk: { tint: [0.98, 0.91, 0.92], rim: [1, 0.66, 0.4], from: -1, k: 0.55 },
    night: { tint: [0.9, 0.88, 0.96], rim: [0.62, 0.7, 1], from: -1, k: 0.4 },
  }

  const VERTEX = `#version 300 es
  void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }`
  const FRAGMENT = `#version 300 es
  precision highp float;
  uniform vec2 uView, uAt, uFrame, uNeck, uSheet, uLook;
  uniform float uScale, uTime, uBreath, uTilt, uSway, uMix;
  uniform sampler2D uA, uB, uPatches;
  uniform vec4 uRect[8];   // where a patch goes: x, y, width, height
  uniform vec3 uFrom[8];   // where it is on the sheet, and how much of it shows
  uniform vec3 uTint, uRim; uniform vec2 uRimAt;
  out vec4 colour;
  vec4 worn(sampler2D s, vec2 p, int first) {
    if (p.x < 0. || p.y < 0. || p.x > uFrame.x || p.y > uFrame.y) return vec4(0.);
    vec4 c = texture(s, p / uFrame, -.6);
    for (int i = first; i < first + 4; i++) {
      vec2 q = p - uRect[i].xy;
      if (uFrom[i].z <= 0. || q.x < 0. || q.y < 0. || q.x > uRect[i].z || q.y > uRect[i].w) continue;
      vec4 t = texture(uPatches, (uFrom[i].xy + q) / uSheet) * uFrom[i].z;
      c = vec4(t.rgb * c.a + c.rgb * (1. - t.a), c.a);
    }
    vec2 r = p + uRimAt;
    float beside = r.x < 0. || r.y < 0. || r.x > uFrame.x ? 0. : texture(s, r / uFrame, 2.2).a;
    c.rgb += uRim * c.a * max(0., c.a - beside);
    return c;
  }
  void main() {
    vec2 p = (vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y) - uAt) / uScale;
    float side = p.x - uNeck.x;
    // her chest rises, everything above it goes along; her hips stay
    p.y += uBreath * (1. - smoothstep(uNeck.y + 130., uNeck.y + 760., p.y));
    p.x -= side * uBreath * .0011 * exp(-pow((p.y - uNeck.y - 260.) / 170., 2.));
    // the head turns about the neck
    float head = 1. - smoothstep(uNeck.y - 30., uNeck.y + 330., p.y);
    vec2 n = p - uNeck;
    p += head * (vec2(n.y, -n.x) * uTilt - uLook);
    // hair and ribbons, the further out and down the more
    float loose = smoothstep(150., 470., abs(side)) * smoothstep(uNeck.y - 260., uNeck.y + 620., p.y);
    float wave = uTime * 1.25 + p.y * .0052 + sign(side) * .8;
    p += loose * uSway * vec2(sin(wave), .35 * cos(wave * .9));
    vec4 a = worn(uA, p, 0);
    vec4 c = uMix <= 0. ? a : mix(a, worn(uB, p, 4), uMix);
    colour = vec4(c.rgb * uTint, c.a);
  }`

  const ease = (v, to, rate, dt) => to + (v - to) * Math.exp(-rate * dt)

  class Portrait {
    constructor(canvas) {
      this.canvas = canvas
      this.calm = matchMedia('(prefers-reduced-motion: reduce)')
      this.shots = new Map() // pose picture -> { bitmap, texture }
      this.patchNow = new Map() // pose -> how much of each patch shows
      this.at = null
      this.goal = null
      this.phase = 'day'
      this.mouth = 'rest'
      this.lid = 0
      this.gaze = [0, 0]
      this.gazeTo = [0, 0]
      this.hopAt = -1e9
      this.last = 0
      this.start()
      canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
      canvas.addEventListener('webglcontextrestored', () => this.start())
      this.calm.addEventListener('change', () => this.wake())
      this.nextBlink = performance.now() + 1500
      const tick = (now) => {
        requestAnimationFrame(tick)
        const gap = 1000 / (this.flat ? 10 : document.hasFocus() ? 30 : 15)
        if (now - this.last < gap - 2) return
        const dt = Math.min(0.1, (now - this.last) / 1000)
        this.last = now
        if (this.manifest && (!this.calm.matches || this.dirty)) this.frame(now, dt)
      }
      requestAnimationFrame(tick)
    }
    /** Builds the graphics side (again, after the graphics card was reset). */
    start() {
      const gl = (this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true }))
      if (!gl) {
        this.flat = this.canvas.getContext('2d')
        return
      }
      const shader = (type, source) => {
        const s = gl.createShader(type)
        gl.shaderSource(s, source)
        gl.compileShader(s)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s))
        return s
      }
      const program = (this.program = gl.createProgram())
      gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX))
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT))
      gl.linkProgram(program)
      gl.useProgram(program)
      this.u = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(program, k))) })
      gl.bindVertexArray(gl.createVertexArray())
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false) // the bitmaps already are
      gl.uniform1i(this.u.uA, 0)
      gl.uniform1i(this.u.uB, 1)
      gl.uniform1i(this.u.uPatches, 2)
      for (const s of this.shots.values()) s.texture = null
      this.sheetTexture = null
      this.wake()
    }
    texture(bitmap, small) {
      const { gl } = this
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR)
      if (!small) gl.generateMipmap(gl.TEXTURE_2D)
      return t
    }
    wake() {
      this.dirty = true
    }

    // ---------------------------------------------------------- what she wears and does

    /** Another character. load(file) gives the bytes of one of her pictures. */
    async wear(manifest, load) {
      this.forget()
      this.manifest = null
      const read = async (file) => createImageBitmap(new Blob([await load(file)], { type: 'image/webp' }), { premultiplyAlpha: 'premultiply' })
      const sheet = await read('patches.webp')
      this.read = read
      this.sheet = sheet
      this.manifest = manifest
      this.now = this.next = null
      this.wake()
    }
    forget() {
      for (const s of this.shots.values()) {
        if (s.texture) this.gl.deleteTexture(s.texture)
        if (s.bitmap) s.bitmap.close()
      }
      if (this.sheetTexture) this.gl.deleteTexture(this.sheetTexture)
      this.sheetTexture = null
      this.shots.clear()
      this.patchNow.clear()
    }
    async shot(file) {
      let s = this.shots.get(file)
      if (!s) {
        s = {}
        this.shots.set(file, s)
        s.ready = this.read(file).then((b) => (s.bitmap = b))
      }
      await s.ready
      // Most recently used last; the oldest go.
      this.shots.delete(file)
      this.shots.set(file, s)
      const worn = new Set([this.now, this.next].filter(Boolean).map((n) => this.manifest.poses[n].img).concat(file))
      for (const [f, old] of this.shots) {
        if (this.shots.size <= KEEP) break
        if (worn.has(f) || !old.bitmap) continue
        if (old.texture) this.gl.deleteTexture(old.texture)
        old.bitmap.close()
        this.shots.delete(f)
      }
      return s
    }
    /** Fades to a pose. */
    async show(name) {
      const { manifest } = this
      if (!manifest || !manifest.poses[name]) return
      this.wanted = name
      try {
        await this.shot(manifest.poses[name].img)
      } catch {
        return // a picture that cannot be read: she stays as she is
      }
      if (this.wanted !== name || this.manifest !== manifest) return
      if (!this.now) this.now = name
      else if (name !== (this.next || this.now)) {
        if (this.next && this.fade > 0.5) this.now = this.next
        this.next = name === this.now ? null : name
        this.fade = 0
        if (this.calm.matches && this.next) [this.now, this.next] = [this.next, null]
      }
      this.wake()
    }
    /** One letter of what she is saying: her mouth moves with it, and rests at commas and stops. */
    letter(ch) {
      const now = performance.now()
      this.quietAt = now + 150
      if (now < (this.mouthUntil || 0)) return
      this.mouthUntil = now + 85
      this.mouth = /[\s\p{P}]/u.test(ch) ? 'rest' : ['half', 'open', 'half', 'half', 'rest'][ch.codePointAt(0) % 5]
    }
    /** Where she stands: x = the middle of her face, top = the upper edge of her picture, in window pixels. */
    place(goal) {
      this.goal = goal
      if (!this.at || this.calm.matches) this.at = { ...goal }
      this.wake()
    }
    /** The mouse, -1..1 across the window: she looks a little that way. */
    look(x, y) {
      this.gazeTo = [x, y]
    }
    hop() {
      if (!this.calm.matches) this.hopAt = performance.now()
    }
    light(phase) {
      this.phase = phase
      this.wake()
    }

    // ---------------------------------------------------------- drawing

    size() {
      const { canvas } = this
      const k = this.flat ? 1 : Math.min(2, devicePixelRatio || 1)
      const [w, h] = [Math.round(innerWidth * k), Math.round(innerHeight * k)]
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h]
      return k
    }
    blink(now) {
      if (now > this.nextBlink) {
        this.blinkAt = now
        this.nextBlink = now + (Math.random() < 0.18 ? 260 : 2300 + Math.random() * 4200)
      }
      const t = now - (this.blinkAt || -1e9)
      return t < 60 ? t / 60 : t < 115 ? 1 : t < 215 ? 1 - (t - 115) / 100 : 0
    }
    /** How much of each patch of a pose shows, moving towards what her face is doing. */
    patches(name, lid, dt) {
      const pose = this.manifest.poses[name]
      const has = this.patchNow.get(name) || { closed: 0, rest: pose.rest ? 1 : 0, half: 0, open: 0 }
      const mouth = pose[this.mouth] || this.mouth === 'rest' ? this.mouth : pose.half ? 'half' : 'rest'
      const drawn = this.mouth === 'open' && !pose.open && pose.rest // the picture itself is the open mouth
      for (const m of ['rest', 'half', 'open']) has[m] = pose[m] ? ease(has[m], !drawn && m === mouth ? 1 : 0, 45, dt) : 0
      has.closed = pose.closed ? (pose.shut ? 1 : lid) : 0
      this.patchNow.set(name, has)
      return has
    }
    frame(now, dt) {
      const m = this.manifest
      if (!this.now || !this.goal) return
      this.dirty = false
      const calm = this.calm.matches
      const k = this.size()
      for (const v of ['x', 'top', 'scale']) this.at[v] = Math.abs(this.at[v] - this.goal[v]) < 0.001 ? this.goal[v] : ease(this.at[v], this.goal[v], 11, dt)
      if (this.next) {
        this.fade = calm ? 1 : this.fade + dt / 0.2
        if (this.fade >= 1) [this.now, this.next, this.fade] = [this.next, null, 0]
      }
      if (now > (this.quietAt || 0)) this.mouth = 'rest'
      const lid = calm ? 0 : this.blink(now)
      const t = calm ? 0 : now / 1000
      this.gaze = this.gaze.map((v, i) => ease(v, calm ? 0 : this.gazeTo[i], 3, dt))
      const since = (now - this.hopAt) / 1000 // a small jump that swings out
      const hop = since < 1 ? 15 * Math.exp(-since * 7) * Math.sin(since * 17) : 0
      const breath = 3.2 * Math.sin(t * 1.55) + 1.1 * Math.sin(t * 0.71)
      const tilt = 0.008 * Math.sin(t * 0.52) + 0.004 * Math.sin(t * 1.17 + 1) + this.gaze[0] * 0.008
      const look = [this.gaze[0] * 5, this.gaze[1] * 4]
      const faces = [this.now, this.next].map((n) => (n ? { pose: m.poses[n], show: this.patches(n, lid, dt) } : null))
      const fade = this.next ? this.fade * this.fade * (3 - 2 * this.fade) : 0
      if (this.gl) this.bent({ k, t, breath: breath + Math.max(-4, hop), tilt, look, faces, fade })
      else this.plain({ k, breath: calm ? 0 : breath + hop, faces, fade })
      if (calm && this.next) this.wake()
    }
    bent({ k, t, breath, tilt, look, faces, fade }) {
      const { gl, u, manifest: m, at } = this
      if (gl.isContextLost()) return
      gl.viewport(0, 0, this.canvas.width, this.canvas.height)
      if (!this.sheetTexture) this.sheetTexture = this.texture(this.sheet, true)
      faces.forEach((f, i) => {
        const s = f && this.shots.get(f.pose.img)
        if (!s || !s.bitmap) return
        if (!s.texture) s.texture = this.texture(s.bitmap)
        gl.activeTexture(gl.TEXTURE0 + i)
        gl.bindTexture(gl.TEXTURE_2D, s.texture)
      })
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, this.sheetTexture)
      const rect = new Float32Array(32)
      const from = new Float32Array(24)
      faces.forEach((f, i) => {
        if (!f) return
        PATCHES.forEach((name, j) => {
          const r = f.pose[name]
          if (!r) return
          const n = i * 4 + j
          rect.set([r[4], r[5], r[2], r[3]], n * 4)
          from.set([r[0], r[1], f.show[name]], n * 3)
        })
      })
      const l = LIGHT[this.phase] || LIGHT.day
      gl.uniform2f(u.uView, this.canvas.width, this.canvas.height)
      gl.uniform2f(u.uAt, (at.x - m.cx * at.scale) * k, at.top * k)
      gl.uniform2f(u.uFrame, ...m.frame)
      gl.uniform2f(u.uNeck, ...m.neck)
      gl.uniform2f(u.uSheet, ...m.patches)
      gl.uniform2f(u.uLook, ...look)
      gl.uniform1f(u.uScale, at.scale * k)
      gl.uniform1f(u.uTime, t % 4000)
      gl.uniform1f(u.uBreath, breath)
      gl.uniform1f(u.uTilt, tilt)
      gl.uniform1f(u.uSway, this.calm.matches ? 0 : 6)
      gl.uniform1f(u.uMix, fade)
      gl.uniform4fv(u.uRect, rect)
      gl.uniform3fv(u.uFrom, from)
      gl.uniform3f(u.uTint, ...l.tint)
      gl.uniform3f(u.uRim, ...l.rim.map((v) => v * l.k))
      gl.uniform2f(u.uRimAt, l.from * 11, -9)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    plain({ k, breath, faces, fade }) {
      const { flat: c, manifest: m, at, sheet } = this
      c.setTransform(1, 0, 0, 1, 0, 0)
      c.clearRect(0, 0, this.canvas.width, this.canvas.height)
      c.setTransform(at.scale * k, 0, 0, at.scale * k, (at.x - m.cx * at.scale) * k, (at.top - Math.max(0, breath) * at.scale) * k)
      faces.forEach((f, i) => {
        const s = f && this.shots.get(f.pose.img)
        if (!s || !s.bitmap) return
        const all = i ? fade : 1
        c.globalAlpha = all
        c.drawImage(s.bitmap, 0, 0)
        for (const name of PATCHES) {
          const r = f.pose[name]
          if (!r || f.show[name] < 0.02) continue
          c.globalAlpha = all * f.show[name]
          c.drawImage(sheet, r[0], r[1], r[2], r[3], r[4], r[5], r[2], r[3])
        }
      })
      c.globalAlpha = 1
    }
  }

  root.Portrait = Portrait
})(window)
