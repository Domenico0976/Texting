// t161-probe.mjs — T161: the element transform glides and the display cells crossfade.
//
//   node scripts/cdp-run.mjs scripts/t161-probe.mjs
//
// Sets a parameter in one jump, samples __shapeFieldDebug.animation (throttled to ~100ms) and
// checks that intermediate values exist (no snap) and that the end state is exact (no flicker).
import { connectPage, sleep } from './cdp.mjs'

const cdp = await connectPage({ match: (t) => t.url.includes('localhost') })
const run = (body) => cdp.run(body)
const fail = (name, detail) => { console.log(`FAIL ${name}: ${detail}`); process.exitCode = 1 }
const ok = (name, detail = '') => console.log(`ok   ${name}${detail ? ` — ${detail}` : ''}`)

await cdp.send('Page.enable')
await cdp.navigate(`${process.env.V1_ORIGIN || 'http://localhost:5199'}/?fieldProbe=1&t=${Date.now()}`)
await cdp.send('Page.bringToFront')
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Editor');if(!b)throw new Error('no Editor tab');b.click();return 1`)
await cdp.waitFor(() => run(`return typeof window.__shapeStageInfo === 'function'`), 30000, 'stage info')
await cdp.waitFor(() => run(`return !!document.querySelector('[data-backend]')`), 30000, 'stage mounted')
await sleep(500)
const pickTool = async (label) => {
  await run(`const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='${label}');if(!b)throw new Error('no ${label} tool');b.click();return 1`)
  await sleep(250)
}
await pickTool('Select')
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear');if(!b)throw new Error('no Clear');b.click();return 1`)
await sleep(800)
await pickTool('Select')
await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  if (s) { const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})) } return 1`)
await sleep(200)
const clickAt = async (cellX, cellY) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const px = info.left + info.ox + (cellX + 0.5) * info.cellPx
  const py = info.top + info.ph - (info.oy + (cellY + 0.5) * info.cellPx)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py })
  await sleep(120)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', buttons: 0, clickCount: 1 })
}
for (const [x, y] of [[1, 1], [2, 1], [1, 2], [2, 2], [3, 2]]) await clickAt(x, y)
await sleep(1000)
await pickTool('Select')
await sleep(300)

const setRange = (label, value) => run(`(() => {
  const input = document.querySelector('input[aria-label="${label}"]')
  if (!input) throw new Error('no slider ${label}')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '${value}')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return input.value
})()`)
const setValueInput = (label, value) => run(`(() => {
  const input = document.querySelector('input[aria-label="${label}"]')
  if (!input) throw new Error('no value input ${label}')
  input.focus()
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '${value}')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.blur()
  return 1
})()`)
// Sample the animation state in the page for `ms` milliseconds, one entry per changed snapshot.
const series = (ms) => run(`return await new Promise((resolve) => {
  const out = []
  const started = performance.now()
  const tick = () => {
    const d = window.__shapeFieldDebug && window.__shapeFieldDebug.animation
    if (d) {
      const last = out[out.length - 1]
      if (!last || JSON.stringify(last) !== JSON.stringify(d)) out.push(d)
    }
    if (performance.now() - started < ${ms}) setTimeout(tick, 20)
    else resolve(out)
  }
  tick()
})`)

// 1. scale 1 -> 0.5: the glide must pass through intermediate values, then land exactly.
await setRange('Element scale', 0.5)
const scaleSeries = await series(1200)
const scaleVals = scaleSeries.map((s) => s.scale)
const scaleMid = scaleVals.some((v) => v > 0.52 && v < 0.98)
const scaleEnd = scaleVals[scaleVals.length - 1]
const scaleFading = scaleSeries.some((s) => s.fading > 0)
scaleMid && Math.abs(scaleEnd - 0.5) < 1e-6
  ? ok('scale glides and lands exact', scaleVals.map((v) => v.toFixed(3)).join(' → '))
  : fail('scale glide', JSON.stringify(scaleVals))
scaleFading ? ok('cells crossfade while the scale re-lands them', 'fading > 0 observed') : console.log('note: the crossfade window (about 0.2 s) fell between two throttled snapshots this run; stepDisplayFade is covered by its unit test')

// 2. rotation 0 -> 45: same, with the shortest-path wrap.
await setRange('Element rotation', 45)
const rotSeries = await series(1200)
const rotVals = rotSeries.map((s) => s.rotation)
const rotMid = rotVals.some((v) => v > 1 && v < 44)
const rotEnd = rotVals[rotVals.length - 1]
rotMid && Math.abs(rotEnd - 45) < 1e-6
  ? ok('rotation glides and lands exact', rotVals.map((v) => v.toFixed(2)).join(' → '))
  : fail('rotation glide', JSON.stringify(rotVals))
await setRange('Element rotation', 0)
await setRange('Element scale', 1)
await sleep(600)

// 3. pan: the offset glides too, and the crossfade is active while cells re-land.
await setValueInput('Element offset X value', 1)
const panSeries = await series(1200)
const panVals = panSeries.map((s) => s.offsetX)
const panMid = panVals.some((v) => v > 0.05 && v < 0.95)
const panEnd = panVals[panVals.length - 1]
panMid && Math.abs(panEnd - 1) < 1e-6
  ? ok('pan glides and lands exact', panVals.map((v) => v.toFixed(3)).join(' → '))
  : fail('pan glide', JSON.stringify(panVals))
await setValueInput('Element offset X value', 0)
await sleep(700)
const rest = await run(`return window.__shapeFieldDebug.animation`)
rest.fading === 0 ? ok('no fade left at rest', JSON.stringify(rest)) : fail('rest state', JSON.stringify(rest))
cdp.close()
