'use strict'
/* global pet */
// First meeting: who she is, whether she may look at the screen, how much she speaks up. Until this is
// finished she starts nothing by herself (etiquette.js).
const $ = (s) => document.querySelector(s)
const $$ = (s) => [...document.querySelectorAll(s)]
const picked = (name) => ($(`input[name="${name}"]:checked`) || {}).value || ''
let info = null
let step = 0
let testing = 0

/** Her wave strip, played frame by frame like on the desktop. */
let waveTimer = null
function showWave(p) {
  const { url, w, h, frames, fps } = p.wave
  const box = $('#wave')
  const k = Math.min(2, 170 / w, 260 / h)
  Object.assign(box.style, { width: w * k + 'px', height: h * k + 'px', backgroundImage: `url("${url}")`, backgroundSize: `${w * k * frames}px ${h * k}px` })
  clearInterval(waveTimer)
  let i = 0
  const draw = () => (box.style.backgroundPositionX = -w * k * (i++ % frames) + 'px')
  draw()
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) waveTimer = setInterval(draw, 1000 / fps)
  $('#who').textContent = p.name
}

function drawPeople() {
  const box = $('#people')
  for (const p of info.people) {
    const row = document.createElement('label')
    row.className = 'pick'
    const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'backend', value: p.id, checked: p.id === info.backend })
    radio.addEventListener('change', () => {
      showWave(p)
      testing++ // an answer still on its way belongs to someone else
      $('#try').disabled = false
      $('#try-state').textContent = ''
    })
    const img = Object.assign(document.createElement('img'), { src: p.head, alt: '' })
    const text = document.createElement('span')
    const name = Object.assign(document.createElement('b'), { textContent: p.name })
    const intro = Object.assign(document.createElement('small'), { textContent: p.intro })
    text.append(name, intro)
    const found = Object.assign(document.createElement('i'), { className: 'found' + (p.found ? '' : ' no'), textContent: p.found ? T(`${p.core} 已找到`, `${p.core} found`) : T(`没找到 ${p.core}`, `${p.core} not found`) })
    row.append(radio, img, text, found)
    box.append(row)
  }
  showWave(info.people.find((p) => p.id === info.backend) || info.people[0])
}

$('#try').addEventListener('click', async () => {
  const mine = ++testing
  const out = $('#try-state')
  $('#try').disabled = true
  out.classList.remove('bad')
  out.textContent = T('正在等她回话…（最多 30 秒）', 'Waiting for her answer… (up to 30 s)')
  const r = await pet.invoke('agent:test', picked('backend')).catch((e) => ({ ok: false, error: e.message }))
  if (mine !== testing) return
  $('#try').disabled = false
  out.classList.toggle('bad', !r.ok)
  out.textContent = r.ok ? T('✓ 她回话了，可以用', '✓ She answered. Ready to go') : T(`没说上话：${r.error}`, `No luck: ${r.error}`)
})

function show() {
  for (const c of $$('.card')) c.hidden = Number(c.dataset.step) !== step
  $$('#dots i').forEach((d, i) => d.classList.toggle('on', i <= step))
  $('#back').hidden = step === 0
  $('#next').textContent = step === 2 ? T('完成', 'Done') : T('下一步', 'Next')
  const missing = step === 1 && !picked('screen')
  $('#next').disabled = missing
  $('#need').textContent = missing ? T('选一个才能继续', 'Pick one to continue') : ''
}
$$('input[name="screen"]').forEach((r) => r.addEventListener('change', show))
$('#back').addEventListener('click', () => ((step = Math.max(0, step - 1)), show()))
$('#next').addEventListener('click', async () => {
  if (step < 2) {
    step++
    return show()
  }
  $('#next').disabled = true
  const r = await pet.invoke('onboard:finish', { backend: picked('backend'), screen: picked('screen'), clipboardWatch: $('#clip').checked, autonomy: picked('autonomy'), userName: $('#name').value }).catch((e) => ({ ok: false, error: e.message }))
  if (r.ok) return // the main process closes this window
  $('#next').disabled = false
  $('#need').textContent = r.error
})

pet.invoke('onboard:init').then((data) => {
  info = data
  $('#name').value = info.userName || ''
  drawPeople()
  show()
})
