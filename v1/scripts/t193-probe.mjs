// t193-probe.mjs - T193: one parameter, one label; the diamond is always an affordance; the
// modulation does not paint a persistent frame; a clicked layer stays highlighted.
//
//   node scripts/cdp-run.mjs scripts/t193-probe.mjs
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
const pressAt = async (x, y, { ctrl = false } = {}) => {
  const modifiers = ctrl ? 2 : 0
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers })
  await sleep(80)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers })
  await sleep(500)
}
const press = async (cx, cy, opts = {}) => {
  const info = await run(`return window.__shapeStageInfo()`)
  await pressAt(px(cx, info), py(cy, info), opts)
}
const setBrush1 = () => run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
const marks = async () => (await run(`const d=window.__shapeFieldDebug;return d&&d.marks?d.marks:null`)) ?? []
const focus = async () => (await run(`const d=window.__shapeFieldDebug;return d&&d.focus?d.focus:null`)) ?? []
const sizeRow = `section[aria-label="Cells Geometry"] .row`
const closeMenu = () => run(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return 1`)

await setBrush1()
await press(0, 0)
await press(0, 0, { ctrl: true })
await sleep(400)

// 1. a modulable parameter shows the diamond, dimmed while nothing is bound
const off = await run(`const row=document.querySelector('${sizeRow}')
  const btn=row?.querySelector('button[aria-label^="Reactivity"]')
  return { off: !!row?.querySelector('.mod-diamond--off'), button: btn?.getAttribute('aria-label') ?? null }`)
off.off && off.button === 'Reactivity menu for Size'
  ? ok('a modulable but unbound parameter shows the dimmed diamond', JSON.stringify(off))
  : fail('off diamond', JSON.stringify(off))

// 2. right click on the row opens the menu
await run(`const row=document.querySelector('${sizeRow}')
  const r=row.getBoundingClientRect()
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.bottom - 4 }))
  return 1`)
await sleep(250)
const rightMenu = await run(`return [...document.querySelectorAll('.react-menu__item')].map((b) => b.textContent.trim())`)
await closeMenu()
await sleep(200)

// 3. left click on a non-configurable part of the row opens it too
await run(`const row=document.querySelector('${sizeRow}')
  const label=row.querySelector('.row__label')
  label.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return 1`)
await sleep(250)
const leftMenu = await run(`return [...document.querySelectorAll('.react-menu__item')].map((b) => b.textContent.trim())`)
rightMenu.includes('Assign Reactivity') && leftMenu.includes('Assign Reactivity')
  ? ok('right click on the row and left click on its label both open the menu')
  : fail('menu affordance', JSON.stringify({ rightMenu, leftMenu }))

// 4. assign, then deselect: the binding no longer frames its cell
await run(`const b=[...document.querySelectorAll('.react-menu__item')].find((x) => x.textContent.trim() === 'Assign Reactivity')
  if (!b) throw new Error('no assign')
  b.click(); return 1`)
await sleep(600)
const assigned = await run(`const row=document.querySelector('${sizeRow}');return { diamonds: row ? row.querySelectorAll('.mod-diamond').length : -1, off: !!row?.querySelector('.mod-diamond--off') }`)
await closeMenu()
await sleep(200)
const info = await run(`return window.__shapeStageInfo()`)
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.left + info.ox + 4 * info.cellPx, y: info.top + 8 })
const canvasRect = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return {x:r.right-6,y:r.top+6}`)
await pressAt(canvasRect.x, canvasRect.y) // outside the ink grid: clears the cell selection
await sleep(600)
const afterMarks = await marks()
assigned.diamonds === 1 && !assigned.off && afterMarks.length === 0
  ? ok('the assigned diamond is lit and the binding paints no persistent frame', `${JSON.stringify(assigned)} marks ${JSON.stringify(afterMarks)}`)
  : fail('persistent frame', JSON.stringify({ assigned, afterMarks }))

// 5. a clicked layer stays highlighted after the pointer leaves
await press(0, 0, { ctrl: true })
await run(`const s=[...document.querySelectorAll('input[type=range]')].find((i) => (i.getAttribute('aria-label')||'').startsWith('Size'))
  if (!s) throw new Error('no Size slider')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'0.4'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value`)
await sleep(500)
await run(`const row=document.querySelector('.layers .tree-row--cell');if(!row)throw new Error('no layer row');row.querySelector('.tree-row__main').click();return 1`)
await sleep(500)
const hovered = await focus()
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.left + info.ox + 4 * info.cellPx, y: info.top + 8 })
await sleep(600)
const pinned = await focus()
hovered.length >= 1 && JSON.stringify(pinned) === JSON.stringify(hovered)
  ? ok('the clicked layer stays highlighted after the pointer leaves', JSON.stringify(pinned))
  : fail('pinned layer', JSON.stringify({ hovered, pinned }))

cdp.close()
