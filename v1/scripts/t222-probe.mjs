// t222-probe.mjs - 222/spec 144: the data-space roll.
//
//   node scripts/cdp-run.mjs scripts/t222-probe.mjs
//
// A whole-cell element offset must relocate the cells (identity follows), keep the ones that
// leave the window alive in the apron, and restore the default at offset 0.
import { connectPage, sleep } from './cdp.mjs'

const cdp = await connectPage({ match: (t) => t.url.includes('localhost') })
const run = (body) => cdp.run(body)
const fail = (name, detail) => { console.log(`FAIL ${name}: ${detail}`); process.exitCode = 1 }
const ok = (name, detail = '') => console.log(`ok   ${name}${detail ? ` - ${detail}` : ''}`)

await cdp.send('Page.enable')
await cdp.navigate(`${process.env.V1_ORIGIN || 'http://localhost:5199'}/?fieldProbe=1&t=${Date.now()}`)
await cdp.send('Page.bringToFront')
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Editor');if(!b)throw new Error('no Editor tab');b.click();return 1`)
await cdp.waitFor(() => run(`return typeof window.__shapeStageInfo === 'function'`), 30000, 'stage info')
await cdp.waitFor(() => run(`return !!document.querySelector('[data-backend]')`), 30000, 'stage mounted')
await sleep(500)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Select');if(!b)throw new Error('no Select tool');b.click();return 1`)
await sleep(250)
const info = await run(`return window.__shapeStageInfo()`)
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.left + info.ox + info.cellPx, y: info.top + info.oy + info.cellPx })
await sleep(200)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Fill');if(!b)throw new Error('no Fill');b.click();return 1`)
await cdp.waitFor(() => run(`const d=window.__shapeFieldDebug;return d&&d.cells.length >= d.cols*d.rows ? 1 : 0`), 15000, 'filled grid')
await sleep(500)

const registry = () => run(`const d=window.__shapeFieldDebug; return d && d.registry ? d.registry.map(e=>({id:e.id,x:e.x,y:e.y,dx:e.displayX,dy:e.displayY,s:e.scene})) : null`)
// ValueInput commits on blur, reading the DOM value (the range's synthetic event never reaches React).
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

const before = await registry()
if (!before) throw new Error('no registry')
const sample = before.find((e) => e.x === 2 && e.y === 2)
if (!sample) fail('registry seed', 'no cell at 2,2')

// 1. +1: the cell moves to the next quadrant, identity intact
await setValueInput('Element offset X value', 1)
await sleep(1300)
const rolled = await registry()
const moved = rolled.find((e) => e.id === sample.id)
moved && moved.x === 3 && moved.y === 2
  ? ok('offset +1 relocates the cell', `id ${sample.id}: 2,2 -> ${moved.x},${moved.y}`)
  : fail('offset +1', JSON.stringify(moved ?? null))

// 2. the cells pushed out of the window stay alive in the apron
const apronCells = rolled.filter((e) => e.s === false)
apronCells.length > 0 && apronCells.every((e) => e.dx >= 5)
  ? ok('cells out of the window stay alive in the apron', `${apronCells.length} cells at x >= 5`)
  : fail('apron', JSON.stringify(apronCells.slice(0, 3)))

// 3. back to 0: the default shape is restored, every cell in scene
await setValueInput('Element offset X value', 0)
await sleep(1400)
const back = await registry()
const restored = back.find((e) => e.id === sample.id)
const allScene = back.every((e) => e.s !== false)
restored && restored.x === 2 && restored.y === 2 && allScene
  ? ok('offset 0 restores the default shape', `id ${sample.id} back at ${restored.x},${restored.y}, ${back.length} cells`)
  : fail('offset 0', JSON.stringify({ restored: restored ?? null, allScene, total: back.length }))

// 4. Clear wipes the apron too: after rolling out, clearing and rolling back nothing returns
await setValueInput('Element offset X value', 1)
await sleep(1300)
const apronAgain = (await registry()).filter((e) => e.s === false).length
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear');if(!b)throw new Error('no Clear');b.click();return 1`)
await sleep(1000)
await setValueInput('Element offset X value', 0)
await sleep(1400)
const afterClear = await registry()
apronAgain > 0 && afterClear.length === 0
  ? ok('Clear wipes the apron: the shape cannot come back', `${apronAgain} apron cells cleared`)
  : fail('clear apron', JSON.stringify({ apronAgain, left: afterClear.length }))

cdp.close()
