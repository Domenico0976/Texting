// t180-probe.mjs — grid resize keeps the drawn content (columns / rows change).
//
//   node scripts/cdp-run.mjs scripts/t180-probe.mjs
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
const press = async (cx, cy) => {
  const s = await info()
  const px = s.left + s.ox + (cx + 0.5) * s.cellPx
  const py = s.top + s.ph - (s.oy + (cy + 0.5) * s.cellPx)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py })
  await sleep(60)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', buttons: 0, clickCount: 1 })
  await sleep(500)
}
const filled = async () => (await run(`const d=window.__shapeFieldDebug;return d?d.cells.map(c=>c.x+','+c.y).sort():[]`)) ?? []
const setInput = (label, value) => run(`const i=[...document.querySelectorAll('input')].find((x)=>x.getAttribute('aria-label')==='${label}')
  if (!i) throw new Error('no input ${label}')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'${value}'); i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true}));
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true}));
  i.blur(); return i.value`)

// a small drawn shape on the first row
// brush 2: the pointer's position in the quadrant picks the axis (centre -> horizontal, right)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear'); b?.click(); return 1`)
await sleep(600)
await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'2'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
await press(1, 1)
const twoCells = await filled()
const brushSet = [...new Set(twoCells)].sort().join(' ')
brushSet === '1,1 1,2 2,1 2,2'
  ? ok('brush 2 paints a 2x2 block', brushSet)
  : fail('brush block', brushSet)
await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear'); b?.click(); return 1`)
await sleep(600)

// a small drawn shape on the first row
await press(0, 0)
await press(1, 0)
await press(2, 0)
const before = await filled()
before.length >= 3 ? ok('drawn content before the resize', before.join(' ')) : fail('draw', JSON.stringify(before))

// Grid panel -> Columns 5 -> 7
await run(`const tab=[...document.querySelectorAll('.inspector__rail-btn')].find((b)=>b.getAttribute('aria-label')?.startsWith('Grid')); if(!tab) throw new Error('no Grid tab'); tab.click(); return 1`)
await sleep(300)
await setInput('Columns', 7)
await sleep(900)
const after = await filled()
const gridNow = await run(`return window.__shapeStageInfo()`)
const kept = before.every((c) => after.includes(c))
kept && after.length === before.length && gridNow.cols === 7
  ? ok('columns resize keeps every drawn cell', `${gridNow.cols} cols · ${after.join(' ')}`)
  : fail('columns resize', JSON.stringify({ before, after, cols: gridNow.cols }))

// back down: 7 -> 4
await setInput('Columns', 4)
await sleep(900)
const shrunk = await filled()
const keptShrink = before.filter((c) => Number(c.split(',')[0]) < 4).every((c) => shrunk.includes(c))
keptShrink && shrunk.length === before.filter((c) => Number(c.split(',')[0]) < 4).length
  ? ok('shrinking columns drops only the out-of-range cells', shrunk.join(' '))
  : fail('shrink', JSON.stringify({ before, shrunk }))
// select a cell, change its size (an override), then resize: the cell and its override must survive
const s0 = await info()
const px = s0.left + s0.ox + 0.5 * s0.cellPx
const py = s0.top + s0.ph - (s0.oy + 0.5 * s0.cellPx)
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py, modifiers: 2 })
await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1, modifiers: 2 })
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', buttons: 0, clickCount: 1, modifiers: 2 })
await sleep(700)
await run(`const tab=[...document.querySelectorAll('.inspector__rail-btn')].find((b)=>b.getAttribute('aria-label')?.startsWith('Tool')); if(!tab) throw new Error('no Tool tab'); tab.click(); return 1`)
await sleep(300)
const setSize = (v) => run(`const s=[...document.querySelectorAll('input[type=range]')].find((i) => (i.getAttribute('aria-label')||'').startsWith('Size'))
  if (!s) throw new Error('no Size slider')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'${v}'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value`)
await setSize(0.4)
await sleep(500)
await run(`const b=[...document.querySelectorAll('.toolbar--locked .toolbar__btn')].find((x)=>x.getAttribute('aria-label')==='Confirm cell edits'); if(!b) throw new Error('no confirm'); b.click(); return 1`)
await sleep(700)
const withOverride = await run(`const d=window.__shapeFieldDebug;return d?d.cells.map(c=>[c.x,c.y,c.size]):[]`)
const cell00 = withOverride.find((c) => c[0] === 0 && c[1] === 0)
Math.abs((cell00?.[2] ?? 0) - 0.4) < 0.02
  ? ok('an override is set on cell (0,0)', `size ${cell00?.[2]}`)
  : fail('override setup', JSON.stringify(withOverride))

await run(`const tab=[...document.querySelectorAll('.inspector__rail-btn')].find((b)=>b.getAttribute('aria-label')?.startsWith('Grid')); if(!tab) throw new Error('no Grid tab'); tab.click(); return 1`)
await sleep(300)
await setInput('Columns', 8)
await sleep(1000)
const resized = await run(`const d=window.__shapeFieldDebug;return d?d.cells.map(c=>[c.x,c.y,c.size]):[]`)
const stillThere = before.every((c) => resized.some((r) => `${r[0]},${r[1]}` === c))
const keptOverride = resized.find((c) => c[0] === 0 && c[1] === 0)
stillThere && Math.abs((keptOverride?.[2] ?? 0) - 0.4) < 0.02
  ? ok('resize keeps the cells and their overrides', JSON.stringify(keptOverride))
  : fail('resize with overrides', JSON.stringify({ before, resized }))

cdp.close()
