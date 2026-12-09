// t182-probe.mjs — cell mode hover: the highlighted quadrant is the one under the pointer,
// with both the select tool and the cells tool.
//
//   node scripts/cdp-run.mjs scripts/t182-probe.mjs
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

const info = () => run(`return window.__shapeStageInfo()`)
const at = async (cx, cy) => {
  const s = await info()
  return { x: s.left + s.ox + (cx + 0.5) * s.cellPx, y: s.top + s.ph - (s.oy + (cy + 0.5) * s.cellPx) }
}
const move = async (cx, cy) => {
  const p = await at(cx, cy)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y })
  await sleep(350)
}
const press = async (cx, cy, mod = 0) => {
  const p = await at(cx, cy)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, modifiers: mod })
  await sleep(80)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', buttons: 1, clickCount: 1, modifiers: mod })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', buttons: 0, clickCount: 1, modifiers: mod })
  await sleep(600)
}
const hoverCell = () => run(`const d=window.__shapeFieldDebug; return d ? d.hover : 'no-debug'`)
const same = (a, b) => a && b && a.x === b.x && a.y === b.y
const show = (c) => (c ? `${c.x},${c.y}` : String(c))

await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear'); b?.click(); return 1`)
await sleep(600)
await press(2, 2)
await press(2, 2, 2) // ctrl+click -> cell mode (select tool)
const locked = await run(`return !!document.querySelector('.toolbar--locked')`)
if (!locked) fail('cell mode', 'toolbar not locked')

// select tool: hover is the quadrant under the pointer
await move(2, 3)
const hoverSelect = await hoverCell()
same(hoverSelect, { x: 2, y: 3 }) ? ok('select tool: hover is the pointed quadrant', show(hoverSelect)) : fail('select hover', show(hoverSelect))
const canvasRect = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return { x: r.x, y: r.y, width: r.width, height: r.height }`)
await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t182-hover-2-3.png`, { ...canvasRect, scale: 1 })
await move(2, 0)
await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t182-hover-2-0.png`, { ...canvasRect, scale: 1 })
console.log('shots', 't182-hover-2-3.png', 't182-hover-2-0.png')

// cells tool: same quadrant mapping
await run(`const b=[...document.querySelectorAll('.toolbar--locked .toolbar__btn')].find((x)=>x.getAttribute('aria-label')==='Draw or erase cells'); if(!b) throw new Error('no cells tool'); b.click(); return 1`)
await sleep(300)
await move(4, 1)
const hoverCells = await hoverCell()
same(hoverCells, { x: 4, y: 1 }) ? ok('cells tool: hover is the pointed quadrant', show(hoverCells)) : fail('cells hover', show(hoverCells))

// outside the grid: no hover
const s = await info()
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: s.left + 4, y: s.top + 4 })
await sleep(350)
const outside = await hoverCell()
outside === null ? ok('outside the grid: no hovered quadrant') : fail('outside hover', show(outside))

cdp.close()
