// t159-probe.mjs — T159: the goop surface is Force + Profile; the merged knobs are gone.
//
//   node scripts/cdp-run.mjs scripts/t159-probe.mjs
//
// Checks: only the two goop sliders exist in the Grid panel; with two adjacent padded cells the
// corridor between them fills with the force and thins/disappears with the profile.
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
await sleep(400)
await run(`const t=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Select');if(!t)throw new Error('no Select tool');t.click();return 1`)
await sleep(250)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear');if(!b)throw new Error('no Clear button');b.click();return 1`)
await sleep(800)

// draw two adjacent cells with brush 1; a 12 padding leaves a corridor between them (the base
// look is now padding 0, so the probe sets it explicitly from the Grid panel)
await run(`const t=[...document.querySelectorAll('button[role=tab]')].find(x=>x.getAttribute('aria-label')==='Grid');if(!t)throw new Error('no Grid tab');t.click();return 1`)
await sleep(300)
await run(`const s=[...document.querySelectorAll('input[aria-label="Padding"]')][0];if(!s)throw new Error('no Padding slider');const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;set.call(s,'12');s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));return s.value`)
await sleep(600)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Select');if(!b)throw new Error('no Select tool');b.click();return 1`)
await sleep(250)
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
await clickAt(2, 2)
await clickAt(3, 2)
await sleep(1000)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Select');b.click();return 1`)
await sleep(250)
const drawn = await run(`const d=window.__shapeFieldDebug;return d?d.cells.length:0`)
drawn >= 2 ? ok('two adjacent cells drawn', `${drawn} cells with the default brush`) : fail('draw', `${drawn} cells`)

// the goop knobs live in the Inspector's Grid panel (already open after the padding set)
await run(`const b=[...document.querySelectorAll('button[role=tab]')].find(x=>(x.getAttribute('aria-label')||'').startsWith('Grid'));if(b && b.getAttribute('aria-selected')!=='true')b.click();return 1`)
await sleep(400)

const setRange = (label, value) => run(`(() => {
  const input = document.querySelector('input[aria-label="${label}"]')
  if (!input) throw new Error('no slider ${label}')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '${value}')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return input.value
})()`)
const hasSlider = (label) => run(`return !!document.querySelector('input[aria-label="${label}"]')`)

// 1. the visible goop surface is exactly Force + Profile
for (const label of ['Goop force', 'Goop profile']) {
  if (await hasSlider(label)) ok(`slider ${label} exists`)
  else fail(`slider ${label}`, 'missing')
}
for (const label of ['Goop height', 'Goop decay', 'Goop strength', 'Join attack', 'Join release']) {
  if (!(await hasSlider(label))) ok(`dead knob removed: ${label}`)
  else fail(`dead knob still there: ${label}`, 'should not exist')
}

// 2. the corridor between the cells grows with the force and changes with the profile
const inkIn = async () => run(`const r = await window.__shapeFieldProbeRect({ x0: 2.4, y0: 2.1, x1: 3.6, y1: 2.9, size: 32, wrapX: false, wrapY: false })
  let n = 0; for (let i = 0; i < r.pixels.length; i += 4) if (r.pixels[i] < 0.5) n++; return n`)
const point = async (x, y) => run(`const r = await window.__shapeFieldProbeRect({ x0: ${x}, y0: ${y}, x1: ${x + 0.001}, y1: ${y + 0.001}, size: 1, wrapX: false, wrapY: false })
  return { d: (r.pixels[0] - 0.5) * 20, o: r.pixels[1], f: r.pixels[2] }`)
await setRange('Goop profile', 0)
await setRange('Goop force', 0)
await sleep(500)
const gap0 = await point(3.0, 2.5)
const dot0 = await point(2.5, 2.5)
console.log('diag points force0', { gap0, dot0 })
const zero = await inkIn()
await setRange('Goop force', 0.5)
await sleep(400)
const half = await inkIn()
await setRange('Goop force', 1)
await sleep(400)
const full = await inkIn()
zero <= half && half < full && full > 0
  ? ok('the corridor fills with the force (bridge appears past the reach threshold)', `force 0 -> ${zero}, 0.5 -> ${half}, 1 -> ${full}`)
  : fail('force ramp', `0 -> ${zero}, 0.5 -> ${half}, 1 -> ${full}`)

await setRange('Goop profile', 0)
await sleep(400)
const open = await inkIn()
await setRange('Goop profile', 1)
await sleep(400)
const pinched = await inkIn()
open !== pinched
  ? ok('the profile shapes the internal corners', `profile 0 -> ${open}, 1 -> ${pinched}`)
  : fail('profile effect', `profile 0 -> ${open}, 1 -> ${pinched}`)

// 3. visual pair for the eyes
await setRange('Goop profile', 0.65)
await setRange('Goop force', 0)
await sleep(500)
console.log('shot force0', await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t159-force0.png`))
await setRange('Goop force', 1)
await sleep(500)
console.log('shot force1', await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t159-force1.png`))
cdp.close()
