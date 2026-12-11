// t166-probe.mjs — T166/T167/T168: cell-mode toolbar, multi-cell Mix and the layers panel.
//
//   node scripts/cdp-run.mjs scripts/t166-probe.mjs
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

const px = (cx, info) => info.left + info.ox + (cx + 0.5) * info.cellPx
const py = (cy, info) => info.top + info.ph - (info.oy + (cy + 0.5) * info.cellPx)
const press = async (cx, cy, { button = 'left', shift = false, ctrl = false } = {}) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const modifiers = (shift ? 8 : 0) | (ctrl ? 2 : 0)
  const buttons = button === 'right' ? 2 : 1
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px(cx, info), y: py(cy, info), modifiers })
  await sleep(80)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px(cx, info), y: py(cy, info), button, buttons, clickCount: 1, modifiers })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px(cx, info), y: py(cy, info), button, buttons: 0, clickCount: 1, modifiers })
  await sleep(700)
}
const setBrush1 = () => run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  if (!s) throw new Error('no Brush size')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
const clickTool = async (label) => {
  await run(`const b=[...document.querySelectorAll('.toolbar button')].find((x)=>x.getAttribute('aria-label')==='${label}');if(!b)throw new Error('no ${label}');b.click();return 1`)
  await sleep(250)
}
const setSize = (v) => run(`const s=[...document.querySelectorAll('input[type=range]')].find((i) => (i.getAttribute('aria-label')||'').startsWith('Size'))
  if (!s) throw new Error('no Size slider')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'${v}'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value`)
const cellSizes = async () => (await run(`const d=window.__shapeFieldDebug;return d?d.cells.map(c=>[c.x,c.y,c.size]):null`)) ?? []

// 1. idle toolbar: collapsed square that expands on hover
const idle = await run(`const t=document.querySelector('.toolbar__tools');return t?getComputedStyle(t).maxHeight:null`)
const rect = await run(`const r=document.querySelector('.toolbar').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}`)
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y })
await sleep(350)
const hovered = await run(`const t=document.querySelector('.toolbar__tools');return t?getComputedStyle(t).maxHeight:null`)
idle === '0px' && hovered !== '0px'
  ? ok('toolbar collapses to the active tool and expands on hover', `${idle} -> ${hovered}`)
  : fail('toolbar hover', JSON.stringify({ idle, hovered }))
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 80 })
await sleep(200)

// 2. draw two cells, ctrl+click enters cell mode: the lateral bar appears, the toolbar stays
await setBrush1()
await press(0, 0)
await press(1, 0)
await press(0, 0, { ctrl: true })
await sleep(400)
const bar = await run(`return {
  present: !!document.querySelector('.cell-bar'),
  title: document.querySelector('.cell-bar .panel__title')?.textContent ?? null,
  count: document.querySelector('.cell-bar .badge')?.textContent ?? null,
  chips: [...document.querySelectorAll('.cell-bar .cell-chip')].map((c) => c.textContent),
  tools: [...document.querySelectorAll('.cell-bar .seg__item')].map((b) => b.textContent.trim()),
  actions: [...document.querySelectorAll('.cell-bar button')].map((b) => b.textContent.trim()).filter(Boolean),
  locked: !!document.querySelector('.toolbar--locked'),
}`)
bar.present && !bar.locked && bar.title === 'Cell edits' && bar.count === '1' && bar.chips.length === 1
  && bar.tools.join(',') === 'Select,Cells' && bar.actions.includes('Confirm edits') && bar.actions.includes('Cancel')
  ? ok('cell mode is the inspector bar and the toolbar does not change', JSON.stringify({ count: bar.count, chips: bar.chips, tools: bar.tools }))
  : fail('cell mode bar', JSON.stringify(bar))

// 3. select tool: every press toggles a cell in the cluster (T190)
const chips = () => run(`return [...document.querySelectorAll('.cell-bar .cell-chip')].map((c) => c.textContent)`)
await press(1, 0)
const added = (await chips()).length === 2
const firstChips = await chips()
await press(1, 0)
const gone = (await chips()).length === 1
const secondChips = await chips()
added && gone ? ok('select tool: a press adds, a second press removes') : fail('select semantics', JSON.stringify({ added, gone, firstChips, secondChips }))

// 3b. cells tool flips a cell on every click (toggle, whatever its state) and touches one quadrant
const clickSeg = async (label) => {
  await run(`const b=[...document.querySelectorAll('.cell-bar .seg__item')].find((x)=>x.textContent.trim()==='${label}');if(!b)throw new Error('no ${label}');b.click();return 1`)
  await sleep(250)
}
const filled = async () => (await run(`const d=window.__shapeFieldDebug;return d?d.cells.map(c=>c.x+','+c.y):[]`)) ?? []
await clickSeg('Cells')
const beforeList = await filled()
const before = beforeList.includes('2,0')
await press(2, 0)
const afterList = await filled()
const after1 = afterList.includes('2,0')
await press(2, 0)
const after2 = (await filled()).includes('2,0')
await clickSeg('Select')
after1 !== before && after2 === before && Math.abs(afterList.length - beforeList.length) === 1
  ? ok('cells tool toggles one quadrant: each click flips one cell', `${before} -> ${after1} -> ${after2}`)
  : fail('cells tool', JSON.stringify({ before, after1, after2, n: [beforeList.length, afterList.length] }))

// 4. multi-cell Mix: different sizes -> Mix, moving the slider overwrites both
await setSize(0.4)
await sleep(300)
await press(1, 0)
await sleep(300)
const mixBefore = await run(`return document.querySelector('.slider__mix')?.textContent ?? null`)
await setSize(0.5)
await sleep(400)
const mixAfter = await run(`return document.querySelector('.slider__mix')?.textContent ?? null`)
const sizes = await cellSizes()
const both = sizes.filter((c) => c[0] <= 1 && c[1] === 0).map((c) => c[2])
mixBefore === 'Mix' && mixAfter === null && both.length === 2 && both.every((s) => Math.abs(s - 0.5) < 0.02)
  ? ok('mixed selection reads Mix, a move overwrites every cell', JSON.stringify(both))
  : fail('multi-cell mix', JSON.stringify({ mixBefore, mixAfter, both }))

// 5. layers panel lists the altered cells; rename is UI-only; click selects
const rows = await run(`return [...document.querySelectorAll('.layers .tree-row--cell')].map((r) => r.innerText.replace(/\\n/g,' '))`)
rows.length >= 2 ? ok('layers lists the altered cells', rows.join(' | ')) : fail('layers rows', JSON.stringify(rows))
await run(`const b=document.querySelector('.layers .tree-row--cell .tree-row__edit');if(!b)throw new Error('no rename');b.click();return 1`)
await sleep(150)
await run(`const i=document.querySelector('.layers .tree-row__input');if(!i)throw new Error('no input')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'Lead'); i.dispatchEvent(new Event('input',{bubbles:true})); return 1`)
await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
await sleep(300)
const renamed = await run(`return document.querySelector('.layers .tree-row--cell')?.innerText.includes('Lead') ?? false`)
renamed ? ok('a layer cell can be renamed') : fail('rename', 'row still shows the old name')
await run(`document.querySelector('.layers .tree-row--cell .tree-row__main')?.click();return 1`)
await sleep(500)
const focused = await run(`return { active: !!document.querySelector('.layers .tree-row--cell.tree-row--active'), label: document.querySelector('.panel')?.innerText.includes('Lead') ?? false }`)
focused.active && focused.label ? ok('clicking a layer cell selects it in the panel') : fail('layer select', JSON.stringify(focused))

// 6. confirm from the lateral bar ends the mode
await run(`const b=[...document.querySelectorAll('.cell-bar button')].find((x)=>x.textContent.trim()==='Confirm edits');if(!b)throw new Error('no confirm');b.click();return 1`)
await sleep(500)
const after = await run(`return { bar: !!document.querySelector('.cell-bar'), element: !!document.querySelector('section[aria-label="Element"]') }`)
!after.bar && after.element ? ok('confirm from the bar leaves cell mode') : fail('confirm', JSON.stringify(after))

cdp.close()
