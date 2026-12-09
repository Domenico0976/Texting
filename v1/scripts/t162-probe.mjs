// t162-probe.mjs — T162: one Select tool that is also the brush, plus the cell-mode confirm flow.
//
//   node scripts/cdp-run.mjs scripts/t162-probe.mjs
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

// the toolbar is Select only
const toolbar = await run(`return [...document.querySelectorAll('.toolbar__tools .toolbar__btn')].map((b) => b.getAttribute('aria-label'))`)
JSON.stringify(toolbar) === JSON.stringify(['Select'])
  ? ok('toolbar has only Select', toolbar.join(','))
  : fail('toolbar', JSON.stringify(toolbar))
// T163: panel width and label share
const panelStyle = await run(`const p=document.querySelector('.inspector__panel');const l=document.querySelector('.row__label');return { width: p ? getComputedStyle(p).width : null, grow: l ? getComputedStyle(l).flexGrow : null }`)
panelStyle.width === '350px' && panelStyle.grow === '0.45'
  ? ok('inspector is 350px wide and labels take 0.45', JSON.stringify(panelStyle))
  : fail('inspector style', JSON.stringify(panelStyle))
// T164: in the default (element) mode the Cells base section is offered too
const brushSections = await run(`return { element: !!document.querySelector('section[aria-label="Element"]'), cellsBase: !!document.querySelector('section[aria-label="Cells base"]') }`)
brushSections.element && brushSections.cellsBase
  ? ok('element mode also offers Cells base', JSON.stringify(brushSections))
  : fail('element mode sections', JSON.stringify(brushSections))

const clear = () => run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear');if(!b)throw new Error('no Clear');b.click();return 1`)
const setBrush1 = () => run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  if (!s) throw new Error('no Brush size')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
await setBrush1()
const info = await run(`return window.__shapeStageInfo()`)
const px = (cx) => info.left + info.ox + (cx + 0.5) * info.cellPx
const py = (cy) => info.top + info.ph - (info.oy + (cy + 0.5) * info.cellPx)
const press = async (cx, cy, { button = 'left', shift = false, ctrl = false } = {}) => {
  const modifiers = (shift ? 8 : 0) | (ctrl ? 2 : 0)
  const buttons = button === 'right' ? 2 : 1
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px(cx), y: py(cy), modifiers })
  await sleep(80)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px(cx), y: py(cy), button, buttons, clickCount: 1, modifiers })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px(cx), y: py(cy), button, buttons: 0, clickCount: 1, modifiers })
  await sleep(700)
}
const drag = async (from, to, { button = 'left', shift = false } = {}) => {
  const modifiers = shift ? 8 : 0
  const buttons = button === 'right' ? 2 : 1
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px(from[0]), y: py(from[1]), modifiers })
  await sleep(60)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px(from[0]), y: py(from[1]), button, buttons, clickCount: 1, modifiers })
  const steps = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1])
  for (let s = 1; s <= steps; s++) {
    const x = from[0] + (to[0] - from[0]) * (s / steps)
    const y = from[1] + (to[1] - from[1]) * (s / steps)
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px(x), y: py(y), button, buttons, modifiers })
    await sleep(60)
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px(to[0]), y: py(to[1]), button, buttons: 0, clickCount: 1, modifiers })
  await sleep(700)
}
const filled = async () => {
  const d = await run(`const d=window.__shapeFieldDebug;return d?d.cells.map(c=>c.x+','+c.y).sort():null`)
  return d ?? []
}
const has = (cells, x, y) => cells.includes(`${x},${y}`)

// 1. left click on empty draws; on filled erases
await clear(); await sleep(500)
await press(2, 2)
let cells = await filled()
has(cells, 2, 2) ? ok('left click draws on empty') : fail('draw', JSON.stringify(cells))
await press(2, 2)
cells = await filled()
!has(cells, 2, 2) ? ok('left click erases on filled') : fail('erase', JSON.stringify(cells))

// 2. right click erases, right click on empty does nothing
await press(2, 2) // draw
await press(2, 2, { button: 'right' })
cells = await filled()
cells.length === 0 ? ok('right click erases (and is a no-op on empty)') : fail('right erase', JSON.stringify(cells))

// 3. left drag draws the whole hovered row, right drag erases it
await drag([0, 1], [2, 1])
cells = await filled()
has(cells, 0, 1) && has(cells, 1, 1) && has(cells, 2, 1)
  ? ok('left drag draws every hovered cell', cells.join(' '))
  : fail('left drag', JSON.stringify(cells))
await drag([0, 1], [2, 1], { button: 'right' })
cells = await filled()
cells.length === 0 ? ok('right drag erases every hovered cell') : fail('right drag', JSON.stringify(cells))

// 4. shift drag toggles per cell: draw one first, then sweep over it and an empty one
await press(0, 2)
await drag([0, 2], [1, 2], { shift: true })
cells = await filled()
!has(cells, 0, 2) && has(cells, 1, 2)
  ? ok('shift drag toggles: filled erased, empty drawn', cells.join(' '))
  : fail('shift toggle', JSON.stringify(cells))

// 5. ctrl+click builds the selection cluster; the panel switches to cells
await press(0, 0)
await press(1, 0)
await press(2, 0)
await press(0, 0, { ctrl: true })
await press(2, 0, { ctrl: true })
await sleep(500)
const panel = await run(`return {
  element: !!document.querySelector('section[aria-label="Element"]'),
  cellsBase: !!document.querySelector('section[aria-label="Cells base"]'),
  locked: !!document.querySelector('.toolbar--locked'),
  labels: [...document.querySelectorAll('.toolbar--locked .toolbar__btn')].map((b) => b.getAttribute('aria-label')),
  targetRow: [...document.querySelectorAll('*')].some((n) => n.children.length === 0 && n.textContent === 'Target'),
}`)
!panel.element && panel.cellsBase && panel.locked && panel.labels.length === 4 && !panel.targetRow
  ? ok('cell mode: Element hidden, Cells base shown, 4-step toolbar, no Target row', panel.labels.join(' · '))
  : fail('cell mode panel', JSON.stringify(panel))
// a third ctrl+click toggles one off
await press(2, 0, { ctrl: true })
await sleep(400)
const label = await run(`const rows=[...document.querySelectorAll('.panel [role=row], .panel .inspector-row')];return document.body.innerText.includes('1 cells') || document.body.innerText.includes('Cell ')`)
console.log('selection label present:', label)

// 6. draft preview -> Cancel reverts, Confirm keeps
const sizeSlider = () => run(`const s=[...document.querySelectorAll('input[type=range]')].find((i) => (i.getAttribute('aria-label')||'').startsWith('Size'));return s?s.value:null`)
const cellSize = async () => {
  const d = await run(`const d=window.__shapeFieldDebug;return d?d.cells.map(c=>[c.x,c.y,c.size]):null`)
  return d ?? []
}
// leave exactly cell 0,0 selected (T190: every press toggles, nothing is re-added by the drag)
await press(1, 0, { ctrl: true })
await sleep(500)
const before = await cellSize()
const slider = await sizeSlider()
console.log('size slider before', slider, 'cell size', JSON.stringify(before))
const setSize = (v) => run(`const s=[...document.querySelectorAll('input[type=range]')].find((i) => (i.getAttribute('aria-label')||'').startsWith('Size'))
  if (!s) throw new Error('no Size slider')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'${v}'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value`)
if (slider !== null) {
  await setSize(0.4)
  await sleep(600)
  const preview = await cellSize()
  const cell00 = preview.find((c) => c[0] === 0 && c[1] === 0)
  Math.abs((cell00?.[2] ?? 0) - 0.4) < 0.02
    ? ok('draft previews on the canvas', `cell (0,0) size ${cell00?.[2]}`)
    : fail('draft preview', JSON.stringify(preview))
  // T163: the override mark sits next to the name, orange, explained on hover
  const mark = await run(`const m=document.querySelector('.row__override');return m ? { title: m.getAttribute('title'), color: getComputedStyle(m).backgroundColor } : null`)
  mark?.title === 'Parameter overridden'
    ? ok('override mark next to the label', `title "${mark.title}", ${mark.color}`)
    : fail('override mark', JSON.stringify(mark))
  // Cancel: the draft is dropped and the shape returns to its base
  await run(`const b=[...document.querySelectorAll('.toolbar--locked .toolbar__btn')].find((x)=>x.getAttribute('aria-label')==='Cancel cell selection');if(!b)throw new Error('no Cancel');b.click();return 1`)
  await sleep(700)
  const after = await cellSize()
  const back = after.find((c) => c[0] === 0 && c[1] === 0)
  Math.abs((back?.[2] ?? 0) - (before.find((c) => c[0] === 0 && c[1] === 0)?.[2] ?? 0)) < 1e-6
    ? ok('Cancel reverts the draft', `size back to ${back?.[2]}`)
    : fail('cancel', JSON.stringify(after))
  // reselect, edit, Enter confirms
  await press(0, 0, { ctrl: true })
  await sleep(500)
  await setSize(0.4)
  await sleep(500)
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await sleep(700)
  const confirmed = await cellSize()
  const kept = confirmed.find((c) => c[0] === 0 && c[1] === 0)
  Math.abs((kept?.[2] ?? 0) - 0.4) < 0.02
    ? ok('Enter confirms: the size stays', `size ${kept?.[2]}`)
    : fail('confirm', JSON.stringify(confirmed))
  const backToBrush = await run(`return !!document.querySelector('section[aria-label="Element"]') && !document.querySelector('.toolbar--locked')`)
  backToBrush ? ok('confirm returns to brush mode') : fail('brush mode after confirm', 'panel still in cells mode')
} else {
  fail('Size slider', 'not found in cell mode')
}
cdp.close()
