'use strict'
// Liquid glass: panes that bend what is behind them near their edge, then frost it.
// Each .glass element gets an SVG displacement map of its own size (red = how far to look sideways, green =
// up/down, grey = straight through) used by its backdrop-filter. The curve follows a rounded slab: flat in
// the middle, steep at the rim. Without it (switched off, "reduce transparency", an error) the pane is plain
// frosted CSS, never a hole. The idea follows liquidglass.onemorethink.dev; the code is our own.
;(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.Glass = api
})(typeof self !== 'undefined' ? self : this, function () {
  const NS = 'http://www.w3.org/2000/svg'
  const REACH = 30 // px a ray can be bent at the very edge

  /** Signed distance to a rounded box centred on 0 (negative inside) and the direction outwards. */
  function edgeOf(x, y, hw, hh, r) {
    const qx = Math.abs(x) - (hw - r)
    const qy = Math.abs(y) - (hh - r)
    const ax = Math.max(qx, 0)
    const ay = Math.max(qy, 0)
    const len = Math.hypot(ax, ay)
    const dist = len + Math.min(Math.max(qx, qy), 0) - r
    let nx = 0
    let ny = 0
    if (len > 0) [nx, ny] = [ax / len, ay / len]
    else if (qx > qy) nx = 1
    else ny = 1
    return [dist, nx * Math.sign(x || 1), ny * Math.sign(y || 1)]
  }

  /** RGBA bytes of the map for a pane: rim = how wide the bent border is. */
  function refraction(w, h, radius, rim) {
    const data = new Uint8ClampedArray(w * h * 4)
    const [hw, hh] = [w / 2, h / 2]
    const r = Math.min(radius, hw, hh)
    const band = Math.min(rim, hw, hh)
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i += 4) {
        const [dist, nx, ny] = edgeOf(x + 0.5 - hw, y + 0.5 - hh, hw, hh, r)
        const t = Math.max(0, Math.min(1, 1 + dist / band)) // 0 in the flat middle, 1 at the rim
        const bend = t > 0 && dist <= 0.5 ? 1 - Math.sqrt(Math.max(0, 1 - t ** 3)) : 0
        data[i] = 127.5 - nx * bend * 127
        data[i + 1] = 127.5 - ny * bend * 127
        data[i + 2] = 128
        data[i + 3] = 255
      }
    return data
  }

  // ------------------------------------------------------------ in the page

  const panes = new Map() // element -> { filter, key }
  let defs = null
  let on = false
  let count = 0

  function node(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
    if (parent) parent.append(e)
    return e
  }

  function fit(el) {
    const pane = panes.get(el)
    const w = Math.round(el.offsetWidth)
    const h = Math.round(el.offsetHeight)
    if (!pane || w < 8 || h < 8) return
    const st = getComputedStyle(el)
    const radius = parseFloat(st.borderTopLeftRadius) || 0
    const rim = parseFloat(st.getPropertyValue('--rim')) || 22
    const key = [w, h, radius, rim].join('x')
    if (pane.key === key) return
    pane.key = key
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    c.getContext('2d').putImageData(new ImageData(refraction(w, h, radius, rim), w, h), 0, 0)
    // A new id each time: Chromium keeps drawing the old filter when only its contents change.
    const id = 'glass-' + ++count
    const f = node('filter', { id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })
    node('feImage', { href: c.toDataURL(), x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'map' }, f)
    node('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: REACH * 2, xChannelSelector: 'R', yChannelSelector: 'G' }, f)
    defs.append(f)
    el.style.setProperty('--bend', `url(#${id})`)
    if (pane.filter) pane.filter.remove()
    pane.filter = f
  }

  let waiting = new Set()
  function later(el) {
    if (!waiting.size) requestAnimationFrame(() => {
      const list = waiting
      waiting = new Set()
      for (const x of list) fit(x)
    })
    waiting.add(el)
  }

  let sizes = null
  /** Give every .glass element its lens (again after a pane was added). */
  function apply(enabled = on) {
    on = !!enabled && !matchMedia('(prefers-reduced-transparency: reduce)').matches
    document.documentElement.classList.toggle('bent', on)
    if (!on) return
    if (!defs) {
      const holder = node('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' })
      defs = node('defs', {}, holder)
      document.body.append(holder)
      sizes = new ResizeObserver((list) => list.forEach((e) => later(e.target)))
    }
    for (const [el, pane] of panes) {
      if (el.isConnected) continue // choices come and go
      sizes.unobserve(el)
      if (pane.filter) pane.filter.remove()
      panes.delete(el)
    }
    for (const el of document.querySelectorAll('.glass')) {
      if (panes.has(el)) continue
      panes.set(el, { filter: null, key: '' })
      sizes.observe(el)
    }
  }

  return { apply, refraction, edgeOf, REACH }
})
