// t213-probe.mjs - Add opens the ReactTo for a pending row: cancel creates nothing, apply creates
// it first in the list with no source (the source cell warns and opens the reactivity).
//
//   node scripts/cdp-run.mjs scripts/t213-probe.mjs
import { connectPage, sleep } from './cdp.mjs'

const cdp = await connectPage({ match: (t) => t.url.includes('localhost') })
const run = (body) => cdp.run(body)
const fail = (name, detail) => { console.log(`FAIL ${name}: ${detail}`); process.exitCode = 1 }
const ok = (name, detail = '') => console.log(`ok   ${name}${detail ? ` - ${detail}` : ''}`)

await cdp.send('Page.enable')
await cdp.navigate(`${process.env.V1_ORIGIN || 'http://localhost:5199'}/?fieldProbe=1&t=${Date.now()}`)
await cdp.send('Page.bringToFront')
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Editor');b.click();return 1`)
await cdp.waitFor(() => run(`return typeof window.__shapeStageInfo === 'function'`), 30000, 'stage info')
await sleep(900)

const rowCount = () => run(`return document.querySelectorAll('.dock__rows .mod-row').length`)
const firstRow = () => run(`return document.querySelector('.dock__rows .mod-row')?.innerText.replace(/\\n+/g, ' | ').slice(0, 160) ?? null`)
const before = await rowCount()

// 1. Add opens the ReactTo, nothing is created
await run(`document.querySelector('.dock-headadd')?.click(); return 1`)
await sleep(600)
const opened = await run(`return { picker: !!document.querySelector('.picker--4'), rows: document.querySelectorAll('.dock__rows .mod-row').length }`)
opened.picker && opened.rows === before
  ? ok('Add opens the ReactTo without creating a row', JSON.stringify(opened))
  : fail('add pending', JSON.stringify({ opened, before }))

// 2. Cancel drops it
await run(`const b=[...document.querySelectorAll('.panel__foot button')].find((x) => x.textContent.trim() === 'Cancel'); if (!b) throw new Error('no Cancel'); b.click(); return 1`)
await sleep(600)
const afterCancel = await rowCount()
afterCancel === before
  ? ok('Cancel creates nothing', `${before} rows`)
  : fail('cancel', JSON.stringify({ before, afterCancel }))

// 3. Add, choose a target, Apply: the row appears first, with no source
await run(`document.querySelector('.dock-headadd')?.click(); return 1`)
await sleep(600)
await run(`const col=document.querySelector('.picker__col[aria-label="Parameter"]')
  const b=[...col.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith('Rotation'))
  if (!b) throw new Error('no Rotation')
  b.click(); return 1`)
await sleep(300)
await run(`const b=[...document.querySelectorAll('.panel__foot button')].find((x) => x.textContent.trim() === 'Apply'); if (!b) throw new Error('no Apply'); b.click(); return 1`)
await sleep(800)
const afterApply = await rowCount()
const first = await firstRow()
const source = await run(`return {
  empty: !!document.querySelector('.dock__rows .mod-row .dock-source--empty'),
  text: document.querySelector('.dock__rows .mod-row .dock-source')?.innerText.trim() ?? null,
  gear: !!document.querySelector('.dock__rows .mod-row button[aria-label^="Reactivity and advanced"]'),
}`)
afterApply === before + 1 && /rotation/i.test(first ?? '') && source.empty && source.text?.includes('No source') && !source.gear
  ? ok('Apply creates the row first in the list, target set, source empty with its warning', JSON.stringify(source))
  : fail('pending apply', JSON.stringify({ before, afterApply, first, source }))

// 4. the source cell opens the reactivity directly
await run(`const b=document.querySelector('.dock__rows .mod-row .dock-source'); if (!b) throw new Error('no source cell'); b.click(); return 1`)
await sleep(700)
const reactivity = await run(`return { panel: !!document.querySelector('.dock-pop--react'), sourceRail: document.querySelectorAll('.preset-row').length }`)
reactivity.panel && reactivity.sourceRail > 0
  ? ok('the source cell opens the Reactivity panel (sources rail)', JSON.stringify(reactivity))
  : fail('source cell', JSON.stringify(reactivity))

cdp.close()
