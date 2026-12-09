// t160-probe.mjs — T160: the lattice stays under the pan, the active frame follows the display,
// and the scale knob reaches the live cap.
//
//   node scripts/cdp-run.mjs scripts/t160-probe.mjs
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
// Clear lives in the Select tool's inspector: clear FIRST, then draw.
await pickTool('Select')
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear');if(!b)throw new Error('no Clear button');b.click();return 1`)
await sleep(800)
const setBrush1 = () => run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  if (s) { const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})) } return 1`)
const clickAt = async (cellX, cellY) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const px = info.left + info.ox + (cellX + 0.5) * info.cellPx
  const py = info.top + info.ph - (info.oy + (cellY + 0.5) * info.cellPx)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py })
  await sleep(120)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', buttons: 0, clickCount: 1 })
  // let the frame process the press before the next one (a rapid second press can be read as
  // "on a filled cell" and flip the action)
  await sleep(350)
}
const snapshot = async () => {
  const d = await run(`const d=window.__shapeFieldDebug;return d?{cols:d.cols,cells:d.cells.map(c=>({x:c.x,y:c.y,fx:c.fromX,fy:c.fromY}))}:null`)
  if (!d) throw new Error('no __shapeFieldDebug')
  return d
}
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
const setRange = (label, value) => run(`(() => {
  const input = document.querySelector('input[aria-label="${label}"]')
  if (!input) throw new Error('no slider ${label}')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '${value}')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return input.value
})()`)
const sliderMax = (label) => run(`const s=document.querySelector('input[aria-label="${label}"]');if(!s)throw new Error('no slider ${label}');return Number(s.max)`)

// 1. a 2x2 block slightly off centre: scale cap must be > 1 and the scale slider must reach it
await pickTool('Select')
await setBrush1()
console.log('diag brush', await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')];return s.map((i) => i.type + '=' + i.value)`))
await clickAt(1, 1); await clickAt(2, 1); await clickAt(1, 2); await clickAt(2, 2)
await sleep(1000)
await pickTool('Select')
await sleep(300)
const cap = await sliderMax('Element scale')
cap > 1 ? ok('scale slider reaches the live cap', `max ${cap}`) : fail('scale cap on slider', `max ${cap}`)
const base = await snapshot()
console.log('diag cells', JSON.stringify(base.cells))
base.cells.length === 4 ? ok('2x2 block drawn', '4 display cells') : fail('draw', `${base.cells.length} cells`)

// 2. growth is visible: at the cap the block spreads out (bbox grows, same 4 sources)
const bboxSpan = (s) => {
  const xs = s.cells.map((c) => c.x), ys = s.cells.map((c) => c.y)
  return { w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 }
}
await setRange('Element scale', cap)
// the glide must snap before the integer cap can show (the spread appears exactly at 2.0):
// wait past the snap threshold plus one throttled snapshot
await sleep(1100)
const grown = await snapshot()
const before = bboxSpan(base), after = bboxSpan(grown)
after.w > before.w && after.h > before.h
  ? ok('scale up visibly expands', `${before.w}x${before.h} -> ${after.w}x${after.h} at scale ${cap}`)
  : fail('scale up', `${before.w}x${before.h} -> ${after.w}x${after.h}`)
await setRange('Element scale', 1)
await sleep(500)

// 3. rotation glides to its target (a 2x2 is symmetric: at 45 its cells map onto themselves;
// the re-landing itself is covered by t157-probe on the full grid)
await setRange('Element rotation', 45)
await sleep(600)
const rotAnim = await run('return window.__shapeFieldDebug.animation')
Math.abs(rotAnim.rotation - 45) < 0.2
  ? ok('rotation glides to 45', rotAnim.rotation.toFixed(2))
  : fail('rotation', JSON.stringify(rotAnim))
await setRange('Element rotation', 0)
await sleep(400)

// 4. visual shots: rest vs panned (the lattice must be identical, only the dots move)
const shot = async (name) => {
  const rect = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return { x: r.x, y: r.y, width: r.width, height: r.height }`)
  return cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\${name}`, { ...rect, scale: 1 })
}
console.log('shot rest', await shot('t160-rest.png'))
await setValueInput('Element offset X value', 1)
await sleep(600)
console.log('shot pan1', await shot('t160-pan1.png'))
await setValueInput('Element offset X value', 0)
await sleep(400)
cdp.close()
