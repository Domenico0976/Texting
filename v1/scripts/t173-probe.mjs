// t173-probe.mjs — T173/T175: the cell picker overlay lines up with the drawn grid, and the
// Night glow is not cut at the canvas edge.
//
//   node scripts/cdp-run.mjs scripts/t173-probe.mjs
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

// 1. open the canvas cell picker: new preset row -> React to -> Cell -> Picking cells
await run(`document.querySelector('.dock-headadd')?.click(); return 1`)
await sleep(400)
await run(`const cells=document.querySelectorAll('.dock__rows .mod-row .mod-cell'); const b=cells[1]?.querySelector('button'); if(!b) throw new Error('no react-to button'); b.click(); return 1`)
await sleep(400)
await run(`const b=[...document.querySelectorAll('.picker__col[aria-label="Element"] button')].find(x=>x.textContent.trim()==='Cell'); if(!b) throw new Error('no Cell element'); b.click(); return 1`)
await sleep(300)
await run(`const b=[...document.querySelectorAll('.picker__item--action')].find(x=>x.textContent.includes('Picking')); if(!b) throw new Error('no Picking cells'); b.click(); return 1`)
await sleep(600)

const info = await run(`return window.__shapeStageInfo()`)
const first = await run(`const c=document.querySelector('.canvas-pick__cell'); if(!c) throw new Error('no pick grid'); const r=c.getBoundingClientRect(); return { left:r.left, top:r.top, width:r.width, height:r.height, label:c.getAttribute('aria-label') }`)
const expected = {
  left: info.left + info.ox,
  top: info.top + info.ph - (info.oy + info.rows * info.cellPx),
  size: info.cellPx,
}
const near = (a, b) => Math.abs(a - b) <= 1
near(first.left, expected.left) && near(first.top, expected.top) && near(first.width, expected.size)
  ? ok('picker cells sit exactly on the drawn grid', `${first.left.toFixed(1)},${first.top.toFixed(1)} vs ${expected.left.toFixed(1)},${expected.top.toFixed(1)} · ${first.width.toFixed(1)}px`)
  : fail('picker alignment', JSON.stringify({ first, expected }))
first.label === `Cell 1, ${info.rows}`
  ? ok('first DOM cell is the top-left (rows are y-up on the canvas)')
  : fail('picker row order', first.label)

// 1b. T178: picked cells land on the binding (they used to be dropped on Apply)
await run(`const cells=[...document.querySelectorAll('.canvas-pick__cell')]; cells[0].click(); cells[1].click(); return 1`)
await sleep(300)
await run(`const b=[...document.querySelectorAll('.canvas-pick__bar button')].find((x)=>x.textContent.trim()==='Confirm cells'); if(!b) throw new Error('no Confirm cells'); b.click(); return 1`)
await sleep(400)
await run(`const b=[...document.querySelectorAll('.panel__foot button')].find((x)=>x.textContent.trim()==='Apply'); if(!b) throw new Error('no Apply'); b.click(); return 1`)
await sleep(500)
const rowText = await run(`return document.querySelector('.dock__rows .mod-row')?.innerText ?? ''`)
rowText.includes('1·5') && rowText.includes('2·5')
  ? ok('picked cells stay on the binding', rowText.replace(/\n/g, ' | '))
  : fail('picked cells lost', JSON.stringify(rowText))

// 1c. hovering the preset row focuses its cells on the canvas (visual evidence)
const rowRect = await run(`const r=document.querySelector('.dock__rows .mod-row').getBoundingClientRect();return {x:r.left+40,y:r.top+r.height/2}`)
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rowRect.x, y: rowRect.y })
await sleep(700)
const canvasRect = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return { x: r.x, y: r.y, width: r.width, height: r.height }`)
const hoverShot = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t177-row-hover.png`, { ...canvasRect, scale: 1 })
console.log('shot', hoverShot.file, hoverShot.bytes, 'bytes')
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 80 })

// 2. Night look: the glow must fade inside the canvas, not be cut by its edge
await run(`const tab=[...document.querySelectorAll('.inspector__rail-btn')].find((b)=>b.getAttribute('aria-label')?.startsWith('Look')); if(!tab) throw new Error('no Look tab'); tab.click(); return 1`)
await sleep(300)
await run(`document.querySelector('button[aria-label="Style"]')?.click(); return 1`)
await sleep(250)
await run(`const o=[...document.querySelectorAll('[role="option"]')].find(x=>x.textContent.trim()==='Night'); if(!o) throw new Error('no Night option'); o.click(); return 1`)
await sleep(1200)
const rect = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return { x: r.x, y: r.y, width: r.width, height: r.height }`)
const saved = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t175-night-glow.png`, { ...rect, scale: 1 })
console.log('shot', saved.file, saved.bytes, 'bytes')
// 3. hiding the grid hides the cell guide too (it is a grid element)
await run(`const s=[...document.querySelectorAll('[role="switch"]')].find(x=>x.getAttribute('aria-label')==='Grid lines'); if(!s) throw new Error('no Grid lines switch'); s.click(); return 1`)
await sleep(900)
const hidden = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t180-grid-hidden.png`, { ...rect, scale: 1 })
console.log('shot', hidden.file, hidden.bytes, 'bytes')
cdp.close()
