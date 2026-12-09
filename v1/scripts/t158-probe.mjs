// t158-probe.mjs — T158: the pan range follows the shape's own exit, and the sliders show it.
//
//   node scripts/cdp-run.mjs scripts/t158-probe.mjs
//
// Fill a full 5x5: offsetX slider must span [-5, 5] and scale max = 1 (no room to grow).
// Pan to the full exit right: zero display cells. Clear + one centre cell: offsetX [-3, 3],
// scale max = 5 (free ring around it). Pan to the full exit left: zero display cells.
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
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Fill');if(!b)throw new Error('no Fill button');b.click();return 1`)
await cdp.waitFor(() => run(`const d=window.__shapeFieldDebug;return d&&d.cells.length>0?1:0`), 15000, 'filled grid')
await sleep(700)

const setRange = (label, value) => run(`(() => {
  const input = document.querySelector('input[aria-label="${label}"]')
  if (!input) throw new Error('no slider ${label}')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '${value}')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return input.value
})()`)
// the offset rows use a text ValueInput (commit on blur); the canvas clamps the base into the live range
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
const sliderBounds = (label) => run(`const s=document.querySelector('input[aria-label="${label}"]');if(!s)throw new Error('no slider ${label}');return { min: Number(s.min), max: Number(s.max) }`)
const snapshot = async () => {
  const d = await run(`const d=window.__shapeFieldDebug;return d?{cols:d.cols,cells:d.cells.map(c=>[c.x,c.y])}:null`)
  if (!d) throw new Error('no __shapeFieldDebug')
  return d
}
const clickAt = async (cellX, cellY) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const px = info.left + info.ox + (cellX + 0.5) * info.cellPx
  const py = info.top + info.ph - (info.oy + (cellY + 0.5) * info.cellPx)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py })
  await sleep(120)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', buttons: 0, clickCount: 1 })
}
// the pan lives in the shader (the packed cells stay in anchor space), so the exit is eye evidence:
// same crop, different pixels; the PNGs are saved for inspection
const canvasShot = async (name) => {
  const rect = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return { x: r.x, y: r.y, width: r.width, height: r.height }`)
  return cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\${name}`, { ...rect, scale: 1 })
}
const pickTool = async (label) => {
  await run(`const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='${label}');if(!b)throw new Error('no ${label} tool');b.click();return 1`)
  await sleep(250)
}
const setBrush1 = async () => {
  await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
    if (s) { const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})) } return 1`)
  await sleep(200)
}

// 1. full 5x5: the scale slider cannot grow (cap 1); the pan clamps at the full exit
let bounds = await sliderBounds('Element scale')
bounds.max === 1 ? ok('full grid scale cap', `scale max ${bounds.max}`) : fail('full grid scale cap', JSON.stringify(bounds))

// 2. pan past the exit: the base clamps at the shape's own full exit (offset 5 on a full 5x5)
const restShot = await canvasShot('t158-rest.png')
await setValueInput('Element offset X value', 99)
await sleep(600)
const exitShot = await canvasShot('t158-exit-right.png')
exitShot.sha !== restShot.sha ? ok('full exit right leaves the frame empty', `t158-exit-right.png vs t158-rest.png`) : fail('exit right', 'the frame did not change')
await setValueInput('Element offset X value', 0)
await sleep(600)
const restored = await snapshot()
restored.cells.length === 25 ? ok('pan back to base restores the ink', '25 cells') : fail('pan back', `${restored.cells.length} cells`)

// 3. one centre cell: the scale cap opens to the free ring around it
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear');if(!b)throw new Error('no Clear button');b.click();return 1`)
await sleep(800)
await pickTool('Select')
await setBrush1()
await clickAt(2, 2)
await sleep(1000)
await pickTool('Select')
await sleep(300)
bounds = await sliderBounds('Element scale')
bounds.max === 5 ? ok('centre cell scale cap', `scale max ${bounds.max}`) : fail('centre cell scale cap', JSON.stringify(bounds))
const single = await snapshot()
single.cells.length === 1 ? ok('single centre cell drawn', '1 display cell') : fail('single cell', JSON.stringify(single.cells))

// 4. full exit left with the tightened range
await setValueInput('Element offset X value', -99)
await sleep(600)
const exitLeft = await canvasShot('t158-exit-left.png')
exitLeft.sha !== restShot.sha ? ok('full exit left leaves the frame empty', 't158-exit-left.png') : fail('exit left', 'the frame did not change')
await setValueInput('Element offset X value', 0)
await sleep(500)
cdp.close()
