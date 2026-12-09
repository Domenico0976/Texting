// t190-probe.mjs - T190: multi-cell selection (press toggles), the fixed orange marker on every
// selected cell (empty ones included) and the draft that commits when the selection empties.
//
//   node scripts/cdp-run.mjs scripts/t190-probe.mjs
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

const px = (cx, info) => info.left + info.ox + (cx + 0.5) * info.cellPx
const py = (cy, info) => info.top + info.ph - (info.oy + (cy + 0.5) * info.cellPx)
const mouse = async (type, x, y, extra = {}) =>
  cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra })
const pressAt = async (x, y, { ctrl = false } = {}) => {
  const modifiers = ctrl ? 2 : 0
  await mouse('mouseMoved', x, y, { button: 'none', modifiers })
  await sleep(60)
  await mouse('mousePressed', x, y, { buttons: 1, modifiers })
  await mouse('mouseReleased', x, y, { buttons: 0, modifiers })
  await sleep(450)
}
const press = async (cx, cy, opts = {}) => {
  const info = await run(`return window.__shapeStageInfo()`)
  await pressAt(px(cx, info), py(cy, info), opts)
}
const pressOutside = async () => {
  const rect = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return {x:r.right-6,y:r.top+6}`)
  await pressAt(rect.x, rect.y)
}
const setBrush1 = () => run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  if (!s) throw new Error('no Brush size')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
const setSize = (v) => run(`const s=[...document.querySelectorAll('input[type=range]')].find((i) => (i.getAttribute('aria-label')||'').startsWith('Size'))
  if (!s) throw new Error('no Size slider')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'${v}'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value`)
const sizeValue = () => run(`const i=document.querySelector('input[aria-label="Size value"]');return i?i.value:null`)
const mixShown = () => run(`return document.querySelector('.slider__mix')?.textContent ?? null`)
const marks = async () => (await run(`const d=window.__shapeFieldDebug;return d&&d.marks?d.marks:null`)) ?? []
const hasCell = (list, cell) => list.includes(cell)

// 1. two filled cells, cell mode on the first: the marker is fixed on it, hover moves nothing
await setBrush1()
await press(0, 0)
await press(1, 0)
await press(0, 0, { ctrl: true })
await sleep(400)
let m = await marks()
hasCell(m, '0:0') ? ok('a selected cell carries the marker', m.join(' ')) : fail('selected marker', JSON.stringify(m))
const info = await run(`return window.__shapeStageInfo()`)
await mouse('mouseMoved', px(3, info), py(3, info), { button: 'none' })
await sleep(300)
m = await marks()
hasCell(m, '0:0') ? ok('the marker stays fixed while the pointer moves') : fail('fixed marker', JSON.stringify(m))

// 2. every press toggles: add a second cell, remove it again
await press(1, 0)
m = await marks()
hasCell(m, '0:0') && hasCell(m, '1:0') ? ok('a plain press adds a cell to the cluster', m.join(' ')) : fail('toggle add', JSON.stringify(m))
await press(1, 0)
m = await marks()
!hasCell(m, '1:0') && hasCell(m, '0:0') ? ok('a second press removes it') : fail('toggle remove', JSON.stringify(m))

// 3. an empty cell is selectable and marked too
await press(3, 3)
m = await marks()
hasCell(m, '3:3') ? ok('an empty selected cell shows the marker') : fail('empty marker', JSON.stringify(m))
await press(3, 3)

// 4. mixed selection: different values read Mix, a move makes them equal
await setSize(0.35)
await sleep(300)
await press(1, 0)
const mixBefore = await mixShown()
await setSize(0.5)
await sleep(400)
const mixAfter = await mixShown()
mixBefore === 'Mix' && mixAfter === null
  ? ok('mixed values read Mix and a move unifies them')
  : fail('mix', JSON.stringify({ mixBefore, mixAfter }))

// 5. deselecting commits the draft: re-entering on the first cell reads the committed value
await pressOutside()
const exited = await run(`return !document.querySelector('.toolbar--locked')`)
await press(0, 0, { ctrl: true })
await sleep(400)
const kept = await sizeValue()
exited && Number(kept) === 0.5
  ? ok('deselect commits the draft and cell mode closes', `Size ${kept}`)
  : fail('commit on deselect', JSON.stringify({ exited, kept }))

// 6. the marker follows the ink when the element is panned (the index includes the live pan)
await pressOutside()
await run(`const i=document.querySelector('input[aria-label="Element offset X value"]')
  if (!i) throw new Error('no Element offset X value')
  i.focus()
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'0.6'); i.dispatchEvent(new Event('input',{bubbles:true}))
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); return i.value`)
await sleep(400)
// the ink centre moved to display 1:0 with pan 0.6, so that is the cell to click
await press(1, 0, { ctrl: true })
await sleep(400)
m = await marks()
const diag = await run(`return {
  locked: !!document.querySelector('.toolbar--locked'),
  label: document.querySelector('.panel')?.innerText.match(/Selection\\n([^\\n]+)/)?.[1] ?? null,
  offset: document.querySelector('input[aria-label="Element offset X value"]')?.value ?? null,
}`)
hasCell(m, '1:0') && !hasCell(m, '0:0')
  ? ok('the marker follows the panned ink', m.join(' '))
  : fail('pan-aware marker', JSON.stringify({ m, diag }))
await pressOutside()

cdp.close()
