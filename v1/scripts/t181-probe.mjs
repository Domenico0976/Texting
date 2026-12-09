// t181-probe.mjs — 10x10 grid: the pointer must hit the quadrant under it, and every cell renders.
//
//   node scripts/cdp-run.mjs scripts/t181-probe.mjs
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

const setInput = (label, value) => run(`const i=[...document.querySelectorAll('input')].find((x)=>x.getAttribute('aria-label')==='${label}')
  if (!i) throw new Error('no input ${label}')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'${value}'); i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true}));
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true}));
  i.blur(); return i.value`)
await run(`const tab=[...document.querySelectorAll('.inspector__rail-btn')].find((b)=>b.getAttribute('aria-label')?.startsWith('Grid')); if(!tab) throw new Error('no Grid tab'); tab.click(); return 1`)
await sleep(300)
await setInput('Columns', 10)
await setInput('Rows', 10)
await sleep(800)
// back to the Tool panel: Clear / Fill / Brush size live there
await run(`const tab=[...document.querySelectorAll('.inspector__rail-btn')].find((b)=>b.getAttribute('aria-label')?.startsWith('Tool')); tab?.click(); return 1`)
await sleep(300)

const info = await run(`return window.__shapeStageInfo()`)
info.cols === 10 && info.rows === 10
  ? ok('grid is 10x10', `${info.cols}×${info.rows} · cell ${info.cellPx.toFixed(1)}px`)
  : fail('grid size', `${info.cols}×${info.rows}`)
const px = (cx) => info.left + info.ox + (cx + 0.5) * info.cellPx
const py = (cy) => info.top + info.ph - (info.oy + (cy + 0.5) * info.cellPx)
const press = async (cx, cy) => {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px(cx), y: py(cy) })
  await sleep(80)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px(cx), y: py(cy), button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px(cx), y: py(cy), button: 'left', buttons: 0, clickCount: 1 })
  await sleep(500)
}
const filled = async () => (await run(`const d=window.__shapeFieldDebug;return d?d.cells.map(c=>c.x+','+c.y):[]`)) ?? []

await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear'); b?.click(); return 1`)
await sleep(600)
const setBrush1 = () => run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
await setBrush1()

// 1. hit test in all four corners and the middle
const hits = []
for (const [cx, cy] of [[0, 0], [9, 9], [0, 9], [9, 0], [4, 5]]) {
  await press(cx, cy)
  const cells = await filled()
  hits.push({ want: `${cx},${cy}`, got: cells.join(' ') })
  await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear'); b?.click(); return 1`)
  await sleep(500)
}
const hitOk = hits.every((h) => h.got === h.want)
hitOk ? ok('10x10 pointer hits the quadrant under it', hits.map((h) => h.want).join(' ')) : fail('10x10 hit test', JSON.stringify(hits))

// 2. every cell renders: fill the whole grid and count the packed display cells
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Fill'); b?.click(); return 1`)
await sleep(900)
const all = await filled()
all.length === 100 ? ok('10x10 renders all 100 quadrants', String(all.length)) : fail('10x10 cells', `${all.length} of 100`)

// 3. the ink is not cut at the grid border: the outermost cells keep ink up to the edge
const shot = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return { x: r.x, y: r.y, width: r.width, height: r.height }`)
const saved = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t181-10x10.png`, { ...shot, scale: 1 })
console.log('shot', saved.file, saved.bytes, 'bytes')
cdp.close()
