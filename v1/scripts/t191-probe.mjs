// t191-probe.mjs - T191: per-cell modulation ownership.
// The same parameter can be bound to two disjoint cell groups from the Inspector, the menu
// offers both Assign and Remove on a partial selection, and deleting a binding releases its
// cells from the selection (no orange border outliving the modulation).
//
//   node scripts/cdp-run.mjs scripts/t191-probe.mjs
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
const press = async (cx, cy, { ctrl = false } = {}) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const modifiers = ctrl ? 2 : 0
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px(cx, info), y: py(cy, info), modifiers })
  await sleep(80)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px(cx, info), y: py(cy, info), button: 'left', buttons: 1, clickCount: 1, modifiers })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px(cx, info), y: py(cy, info), button: 'left', buttons: 0, clickCount: 1, modifiers })
  await sleep(500)
}
const setBrush1 = () => run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  if (!s) throw new Error('no Brush size')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
const openRowMenu = (label) => run(`const row=[...document.querySelectorAll('.row')].find((r) => r.querySelector('.row__label')?.textContent.trim() === '${label}')
  if (!row) throw new Error('no row ${label}')
  const r=row.getBoundingClientRect()
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.bottom - 4 }))
  return 1`)
const menuItems = () => run(`return [...document.querySelectorAll('.react-menu__item')].map((b) => b.textContent.trim())`)
const clickMenu = (text) => run(`const b=[...document.querySelectorAll('.react-menu__item')].find((x) => x.textContent.trim() === '${text}')
  if (!b) throw new Error('no menu item ${text}')
  b.click(); return 1`)
// the assign opens the dock's reactivity popover over the canvas: dismiss it (outside pointerdown,
// not Escape - Escape would also cancel the cell draft)
const closePopover = () => run(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return 1`)
const marks = async () => (await run(`const d=window.__shapeFieldDebug;return d&&d.marks?d.marks:null`)) ?? []
const focus = async () => (await run(`const d=window.__shapeFieldDebug;return d&&d.focus?d.focus:null`)) ?? []
const selectionLabel = () => run(`return document.querySelector('.cell-bar .badge')?.textContent ?? null`)
const rowCount = () => run(`return document.querySelectorAll('.dock-cell').length`)
const removeButtons = () => run(`return [...document.querySelectorAll('button[aria-label^="Remove "]')].map((b) => b.getAttribute('aria-label'))`)

// two filled cells
await setBrush1()
await press(0, 0)
await press(2, 2)
// select the first: rotation bound from the inspector
await press(0, 0, { ctrl: true })
await sleep(400)
const before = await removeButtons()
await openRowMenu('Rotation')
await sleep(300)
const firstMenu = await menuItems()
await clickMenu('Assign Reactivity')
await sleep(700)
await closePopover()
const afterFirst = await removeButtons()
firstMenu.includes('Assign Reactivity') && !firstMenu.includes('Remove reactivity') && afterFirst.length === before.length + 1
  ? ok('the first rotation binding is created on cell 0:0', JSON.stringify(firstMenu))
  : fail('first assign', JSON.stringify({ firstMenu, before: before.length, after: afterFirst.length }))

// add the second cell: the same parameter is free there, so both actions are offered
const atPointer = await run(`const el=document.elementFromPoint(${await (async () => {
  const info = await run(`return window.__shapeStageInfo()`)
  return `${px(2, info)},${py(2, info)}`
})()});return el ? (el.tagName + '.' + (el.className || '')) : null`)
console.log('element under the 2:2 press:', atPointer)
await press(2, 2)
await sleep(400)
console.log('after adding 2:2 ->', JSON.stringify({ label: await selectionLabel(), marks: await marks() }))
await openRowMenu('Rotation')
await sleep(300)
const secondMenu = await menuItems()
secondMenu.includes('Add to reactivity') && secondMenu.includes('Ignore cells') && secondMenu.includes('Delete reactivity')
  ? ok('a partial selection offers Add (free cell), Ignore and Delete (owned cell)', JSON.stringify(secondMenu))
  : fail('partial menu', JSON.stringify(secondMenu))
await clickMenu('Ignore cells')
await sleep(700)
await closePopover()
const afterSecond = await removeButtons()
afterSecond.length === afterFirst.length + 1
  ? ok('Ignore cells forks the free cell into its own binding', `${afterFirst.length} -> ${afterSecond.length}`)
  : fail('second binding', JSON.stringify({ afterFirst: afterFirst.length, afterSecond: afterSecond.length }))

// delete the first rotation binding: its cell leaves the selection, the other stays
const rotationRows = afterSecond.map((label, i) => ({ label, i })).filter((r) => /Rotation/i.test(r.label))
// hover the row first: the cell focus must not survive the row
await run(`const b=[...document.querySelectorAll('button[aria-label^="Remove "]')].find((x) => /Rotation/i.test(x.getAttribute('aria-label')))
  if (!b) throw new Error('no rotation remove button')
  b.closest('.mod-row').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
  return 1`)
await sleep(600)
const focusBefore = await focus()
await run(`const b=[...document.querySelectorAll('button[aria-label^="Remove "]')].find((x) => /Rotation/i.test(x.getAttribute('aria-label')))
  if (!b) throw new Error('no rotation remove button')
  b.click(); return 1`)
await sleep(700)
const focusAfter = await focus()
const finalMarks = await marks()
const finalLabel = await selectionLabel()
finalMarks.includes('2:2') && !finalMarks.includes('0:0')
  ? ok('deleting a binding releases its cell from the selection', `${finalMarks.join(' ')} · ${finalLabel}`)
  : fail('release on delete', JSON.stringify({ finalMarks, finalLabel, rotationRows }))
focusBefore.length > 0 && focusAfter.length === 0
  ? ok('the hovered cell focus dies with its row', `${focusBefore.length} -> ${focusAfter.length}`)
  : fail('stuck focus', JSON.stringify({ focusBefore, focusAfter }))

cdp.close()
