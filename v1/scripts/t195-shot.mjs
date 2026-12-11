// t195-shot.mjs - screenshot of the Inspector cell bar with a multi-cell selection.
//   node scripts/cdp-run.mjs scripts/t195-shot.mjs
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
const px = (cx, info) => info.left + info.ox + (cx + 0.5) * info.cellPx
const py = (cy, info) => info.top + info.ph - (info.oy + (cy + 0.5) * info.cellPx)
const press = async (cx, cy, { ctrl = false } = {}) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const modifiers = ctrl ? 2 : 0
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px(cx, info), y: py(cy, info), modifiers })
  await sleep(80)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px(cx, info), y: py(cy, info), button: 'left', buttons: 1, clickCount: 1, modifiers })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px(cx, info), y: py(cy, info), button: 'left', buttons: 0, clickCount: 1, modifiers })
  await sleep(450)
}
await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
await press(0, 0)
await press(1, 0)
await press(1, 1)
await press(2, 2)
await press(0, 0, { ctrl: true })
await press(1, 1)
await press(2, 0)
await press(0, 3)
await sleep(500)
if (process.env.V1_THEME) await run(`document.documentElement.setAttribute('data-theme', '${process.env.V1_THEME}'); return 1`)
// keep one whole stacked slider row in view (the panel body scrolls)
await run(`document.querySelector('.row--stacked')?.scrollIntoView({ block: 'center' }); return 1`)
await sleep(400)
const rect = await run(`const r=document.querySelector('.inspector').getBoundingClientRect();return { x: r.x, y: r.y, width: r.width, height: r.height }`)
const saved = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t195-cellbar.png`, { ...rect, scale: 1 })
console.log('shot', saved.file, saved.bytes, 'bytes')
cdp.close()
