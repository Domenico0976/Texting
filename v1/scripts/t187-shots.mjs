// t187-shots.mjs — 10x10: draw cells at the top right and look at the empty-cell guides.
//   node scripts/cdp-run.mjs scripts/t187-shots.mjs
import { connectPage, sleep } from './cdp.mjs'

const cdp = await connectPage({ match: (t) => t.url.includes('localhost') })
const run = (body) => cdp.run(body)
await cdp.send('Page.enable')
await cdp.navigate(`${process.env.V1_ORIGIN || 'http://localhost:5199'}/?fieldProbe=1&t=${Date.now()}`)
await cdp.send('Page.bringToFront')
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Editor');b.click();return 1`)
await cdp.waitFor(() => run(`return typeof window.__shapeStageInfo === 'function'`), 30000, 'stage info')
await cdp.waitFor(() => run(`return !!document.querySelector('[data-backend]')`), 30000, 'stage mounted')
await sleep(500)

const setInput = (label, value) => run(`const i=[...document.querySelectorAll('input')].find((x)=>x.getAttribute('aria-label')==='${label}')
  if (!i) throw new Error('no input ${label}')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'${value}'); i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true}));
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true}));
  i.blur(); return i.value`)
await run(`const tab=[...document.querySelectorAll('.inspector__rail-btn')].find((b)=>b.getAttribute('aria-label')?.startsWith('Grid')); tab?.click(); return 1`)
await sleep(300)
await setInput('Columns', 10)
await setInput('Rows', 10)
await sleep(600)
await run(`const tab=[...document.querySelectorAll('.inspector__rail-btn')].find((b)=>b.getAttribute('aria-label')?.startsWith('Tool')); tab?.click(); return 1`)
await sleep(300)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear'); b?.click(); return 1`)
await sleep(600)
await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)

const info = await run(`return window.__shapeStageInfo()`)
const px = (cx) => info.left + info.ox + (cx + 0.5) * info.cellPx
const py = (cy) => info.top + info.ph - (info.oy + (cy + 0.5) * info.cellPx)
const press = async (cx, cy) => {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px(cx), y: py(cy) })
  await sleep(60)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px(cx), y: py(cy), button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px(cx), y: py(cy), button: 'left', buttons: 0, clickCount: 1 })
  await sleep(350)
}
// an L at the top right
await press(7, 9)
await press(8, 9)
await press(9, 9)
await press(9, 8)
await press(9, 7)
await sleep(700)
const rect = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return { x: r.x, y: r.y, width: r.width, height: r.height }`)
const saved = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t187-10x10-guides.png`, { ...rect, scale: 1 })
console.log('shot', saved.file, saved.bytes, 'bytes')
cdp.close()
