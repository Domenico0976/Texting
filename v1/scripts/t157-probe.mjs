// t157-probe.mjs — T157: the element protocol is mounted and the pointer edits the source cell.
//
//   node scripts/cdp-run.mjs scripts/t157-probe.mjs
//
// Steps: fill the grid, read the display cells (identity must be exact), erase sanity at identity,
// rotate 45°, collapse to scale 0 (one point at the anchor), shrink to 0.5 (OR-merge), then erase at
// the screen position of a displayed dot and prove the erase landed on the SOURCE the dot carries.
import { connectPage, sleep } from './cdp.mjs'

const cdp = await connectPage({ match: (t) => t.url.includes('localhost') })
const run = (body) => cdp.run(body)
const fail = (name, detail) => { console.log(`FAIL ${name}: ${detail}`); process.exitCode = 1 }
const ok = (name, detail = '') => console.log(`ok   ${name}${detail ? ` — ${detail}` : ''}`)

await cdp.send('Page.enable')
await cdp.navigate(`${process.env.V1_ORIGIN || 'http://localhost:5199'}/?fieldProbe=1&t=${Date.now()}`)
await cdp.send('Page.bringToFront')
// the hooks exist only once the editor canvas is mounted
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Editor');if(!b)throw new Error('no Editor tab');b.click();return 1`)
await cdp.waitFor(() => run(`return typeof window.__shapeStageInfo === 'function'`), 30000, 'stage info')
await cdp.waitFor(() => run(`return !!document.querySelector('[data-backend]')`), 30000, 'stage mounted')
await sleep(400)
await run(`const t=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Select');if(!t)throw new Error('no Select tool');t.click();return 1`)
await sleep(250)
// headless Chrome throttles requestAnimationFrame on an idle page: a pointer event wakes the
// loop, so the fill can actually ease before we read it
const stageInfo = await run(`return window.__shapeStageInfo()`)
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: stageInfo.left + stageInfo.ox + stageInfo.cellPx, y: stageInfo.top + stageInfo.oy + stageInfo.cellPx })
await sleep(200)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Fill');if(!b)throw new Error('no Fill button');b.click();return 1`)
await cdp.waitFor(() => run(`const d=window.__shapeFieldDebug;return d&&d.cells.length >= d.cols * d.rows ? 1 : 0`), 15000, 'filled grid')
await sleep(600)

const setRange = (label, value) => run(`(() => {
  const input = document.querySelector('input[aria-label="${label}"]')
  if (!input) throw new Error('no slider ${label}')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '${value}')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return input.value
})()`)
const snapshot = async () => {
  const d = await run(`const d=window.__shapeFieldDebug;return d?{cols:d.cols,rows:d.rows,cells:d.cells.map(c=>({x:c.x,y:c.y,fx:c.fromX,fy:c.fromY,id:c.id}))}:null`)
  if (!d) throw new Error('no __shapeFieldDebug')
  return d
}
const cellsKey = (s) => s.cells.map((c) => `${c.x},${c.y}<${c.fx},${c.fy}`).sort().join(' ')
const had = (s, x, y) => s.cells.some((c) => c.x === x && c.y === y)
const clickAt = async (cellX, cellY) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const px = info.left + info.ox + (cellX + 0.5) * info.cellPx
  // grid-map.ts: oy is the grid origin in a y-up pixel space; CSS clicks measure from the top
  const py = info.top + info.ph - (info.oy + (cellY + 0.5) * info.cellPx)
  const what = await run(`const el=document.elementFromPoint(${px}, ${py});return el?el.tagName+'.'+(el.className||''):'null'`)
  console.log(`click (${cellX},${cellY}) -> px ${Math.round(px)},${Math.round(py)} on ${what}`)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py })
  await sleep(120)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', buttons: 0, clickCount: 1 })
}
const pickTool = async (label) => {
  await run(`const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='${label}');if(!b)throw new Error('no ${label} tool');b.click();return 1`)
  await sleep(250)
}
// the Brush slider lives in the tool settings, mounted only while draw/erase/toggle is active
const setBrush1 = async () => {
  await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
    if (s) { const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})) } return 1`)
  await sleep(200)
}

await pickTool('Select')
await setBrush1()
await pickTool('Select')

const stage = await run(`return window.__shapeStageInfo()`)
const grid = await snapshot()

// 1. identity: the scatter must be exact
const identityOk = grid.cells.length === grid.cols * grid.rows
  && grid.cells.every((c) => c.x === c.fx && c.y === c.fy)
identityOk ? ok('identity scatter exact', `${grid.cells.length} cells`) : fail('identity scatter', JSON.stringify(grid.cells.slice(0, 3)))

// 2. erase sanity at identity: one click erases exactly the clicked cell, redraw restores it
await pickTool('Select')
await clickAt(0, 0)
await sleep(1100)
const sanity = await snapshot()
sanity.cells.length === grid.cells.length - 1 && !had(sanity, 0, 0)
  ? ok('erase sanity at identity', `${sanity.cells.length} cells`)
  : fail('erase sanity', `${sanity.cells.length} cells: ${cellsKey(sanity)}`)
await pickTool('Select')
await clickAt(0, 0)
await sleep(1100)
const restored = await snapshot()
restored.cells.length === grid.cells.length && had(restored, 0, 0)
  ? ok('redraw restores the grid', `${restored.cells.length} cells`)
  : fail('redraw', `${restored.cells.length} cells`)
await pickTool('Select')

// 3. rotation 45: the pattern re-lands on the grid, sources travel with the dots
await setRange('Element rotation', 45)
await sleep(400)
const rotated = await snapshot()
const moved = rotated.cells.filter((c) => c.x !== c.fx || c.y !== c.fy)
rotated.cells.length < grid.cells.length && moved.length > 0
  ? ok('rotation 45 re-lands the pattern', `${rotated.cells.length} cells, ${moved.length} carried from another source`)
  : fail('rotation 45', `${rotated.cells.length} cells, ${moved.length} moved: ${cellsKey(rotated)}`)
await setRange('Element rotation', 0)
await sleep(300)

// 4. scale 0: a single point at the anchor cell
await setRange('Element scale', 0)
await sleep(400)
const collapsed = await snapshot()
collapsed.cells.length === 1 && collapsed.cells[0].x === 2 && collapsed.cells[0].y === 2
  ? ok('scale 0 is one point at the anchor', `cell ${collapsed.cells[0].x},${collapsed.cells[0].y} from ${collapsed.cells[0].fx},${collapsed.cells[0].fy}`)
  : fail('scale 0', JSON.stringify(collapsed.cells))

// 5. scale 0.5: OR-merge into the inner square
await setRange('Element scale', 0.5)
await sleep(400)
const shrunk = await snapshot()
const inside = shrunk.cells.every((c) => c.x >= 1 && c.x <= 3 && c.y >= 1 && c.y <= 3)
shrunk.cells.length === 9 && inside
  ? ok('scale 0.5 fuses 25 sources into 9 dots', 'all inside the inner 3x3')
  : fail('scale 0.5', `${shrunk.cells.length} cells: ${cellsKey(shrunk)}`)

// 6. hit-test: erase the dot displayed at (1,1) — only its source (0,0) must vanish
await pickTool('Select')
await clickAt(1, 1)
await sleep(1100)
const erased = await snapshot()
const rest = erased.cells.length === 8 && had(erased, 2, 1) && had(erased, 1, 2) && had(erased, 2, 2) && had(erased, 3, 3)
!had(erased, 1, 1) && rest
  ? ok('erase at the displayed dot hit its source (0,0)', 'display (1,1) gone, the other 8 intact')
  : fail('hit-test erase', `${erased.cells.length} cells: ${cellsKey(erased)}`)

// 7. visual evidence (the Element sliders live on the Select tool's panel)
await pickTool('Select')
await setRange('Element rotation', 0)
await setRange('Element scale', 0)
await sleep(500)
console.log('shot scale0', await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t157-scale0.png`))
await setRange('Element scale', 0.5)
await sleep(500)
console.log('shot scale05', await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t157-scale05.png`))
await setRange('Element scale', 1)
await sleep(400)
cdp.close()
