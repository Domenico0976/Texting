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
const locked = await run(`return !!document.querySelector('.cell-bar')`)
if (!locked) fail('cell mode', 'lateral bar missing')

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
await run(`const b=[...document.querySelectorAll('.cell-bar .seg__item')].find((x)=>x.textContent.trim()==='Cells'); if(!b) throw new Error('no cells tool'); b.click(); return 1`)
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

// T215: with an element transform active the hover reference follows the DISPLAY cell under the
// pointer (the ink as drawn), not the source cell it would be at identity.
await cdp.navigate(`${process.env.V1_ORIGIN || 'http://localhost:5199'}/?fieldProbe=1&t=${Date.now()}`)
await cdp.send('Page.bringToFront')
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Editor');if(!b)throw new Error('no Editor tab');b.click();return 1`)
await cdp.waitFor(() => run(`return typeof window.__shapeStageInfo === 'function'`), 30000, 'stage info')
await cdp.waitFor(() => run(`return !!document.querySelector('[data-backend]')`), 30000, 'stage mounted')
await sleep(500)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Select');if(!b)throw new Error('no Select tool');b.click();return 1`)
await sleep(250)
const s2 = await info()
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: s2.left + s2.ox + s2.cellPx, y: s2.top + s2.oy + s2.cellPx })
await sleep(200)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Fill');if(!b)throw new Error('no Fill button');b.click();return 1`)
await cdp.waitFor(() => run(`const d=window.__shapeFieldDebug;return d&&d.cells.length >= d.cols*d.rows ? 1 : 0`), 15000, 'filled grid')
await sleep(500)
// drive the real slider track with a trusted click. Rotation (not Scale): the default preset row
// `row-shape-size` owns element.scale with an absolute range, so the base knob cannot move it.
const clickRange = async (selector, fraction) => {
  const r = await run(`const i=document.querySelector('${selector}'); if(!i) throw new Error('no ${selector}'); i.scrollIntoView({ block: 'center' }); const b=i.getBoundingClientRect(); return { x: b.x + b.width * ${fraction}, y: b.y + b.height / 2, w: b.width, h: b.height }`)
  if (!(r.w > 0 && r.h > 0)) throw new Error(`${selector} not visible: ${JSON.stringify(r)}`)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 })
  await sleep(600)
}
await clickRange('section[aria-label="Element"] input[aria-label="Element rotation slider"]', 45 / 360)
const anim = await run(`const d=window.__shapeFieldDebug; return d ? d.animation : null`)
const rotated = anim && anim.rotation > 5
rotated ? ok('element rotation applied', `rotation ${anim.rotation}`) : fail('element rotation', JSON.stringify(anim))
let discriminating = false
for (const [px, py] of [[2, 3], [1, 1], [3, 0]]) {
  await move(px, py)
  const hover = await hoverCell()
  const block = await run(`const d=window.__shapeFieldDebug; return d ? d.hoverBlock : 'no-debug'`)
  const source = await run(`const d=window.__shapeFieldDebug; const c=d&&d.cells.find(c=>c.x===${px}&&c.y===${py}); return c?{x:c.fromX,y:c.fromY}:null`)
  if (source && (source.x !== px || source.y !== py)) discriminating = true
  const blockOk = block && block.minX === px && block.minY === py && block.maxX === px && block.maxY === py
  same(hover, { x: px, y: py }) && blockOk
    ? ok(`transform on: hover ${px},${py} is the display cell`, `source would be ${source ? `${source.x},${source.y}` : 'empty'}`)
    : fail(`transform hover ${px},${py}`, `hover ${show(hover)} block ${JSON.stringify(block)} source ${source ? `${source.x},${source.y}` : 'empty'}`)
}
discriminating ? ok('the transform case really differs from identity') : fail('transform case', 'source == display at every tested point')

// S7/spec 144: the Motion selector reaches the canvas (the preset id is in the debug snapshot).
await run(`const b=document.querySelector('button[aria-label="Motion preset"]'); if(!b) throw new Error('no Motion preset'); b.click(); return 1`)
await sleep(250)
await run(`const o=[...document.querySelectorAll('[data-select-menu] [role="option"]')].find((x) => x.textContent.trim() === 'Spring'); if(!o) throw new Error('no Spring option'); o.click(); return 1`)
await sleep(400)
const motion = await run(`const d=window.__shapeFieldDebug; return d ? d.animation.preset : null`)
motion === 'spring' ? ok('motion preset reaches the canvas', motion) : fail('motion preset', String(motion))

// the Scale knob moves the bound window instead of being overridden by it
await clickRange('section[aria-label="Element"] input[aria-label="Scale"]', 0.35)
const scaleAfter = await run(`const d=window.__shapeFieldDebug; return d ? d.animation.scale : null`)
scaleAfter !== null && scaleAfter < 0.99 ? ok('element scale knob moves the canvas', String(scaleAfter)) : fail('element scale knob', String(scaleAfter))
await clickRange('section[aria-label="Element"] input[aria-label="Scale"]', 0.999)
await sleep(400)

// S6/spec 144: the cell chip follows the registry (display cell in scene), not the origin.
await press(2, 2, 2)
await sleep(700)
const chip = await run(`const c=document.querySelector('.cell-chip__coord'); return c ? c.textContent.trim() : null`)
const chipExpected = `${2 + 1}·${2 + 1}`
chip === chipExpected
  ? ok('cell chip shows the display cell in scene', chip)
  : fail('cell chip', `${chip} (expected ${chipExpected})`)

// S2/S5/spec 144: the registry keeps every live id. Rotation is a ring permutation, so no cell
// leaves the scene; the apron is for translation/scale (unit-tested in cell-space).
const dims = await run(`const d=window.__shapeFieldDebug; return d ? { cols: d.cols, rows: d.rows } : null`)
const registry = await run(`const d=window.__shapeFieldDebug; return d && d.registry ? d.registry.map(e=>({id:e.id,x:e.x,y:e.y,dx:e.displayX,dy:e.displayY,s:e.scene})) : null`)
if (!registry || !dims) fail('registry', 'missing from the debug snapshot')
else {
  const apron = registry.filter((e) => e.s === false)
  const unique = new Set(registry.map((e) => e.id)).size === registry.length
  const moved = registry.filter((e) => e.dx !== e.x || e.dy !== e.y).length
  registry.length === dims.cols * dims.rows && apron.length === 0 && unique && moved > 0
    ? ok('rotation permutes the rings: every id in scene, moved cells carried', `${registry.length} ids, ${moved} moved`)
    : fail('registry', `${registry.length} ids, ${apron.length} apron, ${moved} moved, unique ${unique}`)
}

cdp.close()
