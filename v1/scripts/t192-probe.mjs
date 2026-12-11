// t192-probe.mjs - T192: the ReactTo Cells panel edits the real groups.
// The group cards come from the cell-scope bindings (chips + count), "Picking cells" creates a
// binding, a parameter already owned by another group reads "Action required" with its diamond,
// and the card menu deletes the binding.
//
//   node scripts/cdp-run.mjs scripts/t192-probe.mjs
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
await sleep(600)

const cards = () => run(`return [...document.querySelectorAll('.cell-group-card')].map((c) => ({
  label: c.querySelector('.cell-group-card__label')?.textContent ?? null,
  count: Number(c.querySelector('.cell-group-card__count')?.textContent ?? -1),
  chips: [...c.querySelectorAll('.cell-chip')].map((x) => x.textContent),
  active: c.classList.contains('cell-group-card--active'),
}))`)
const clickButton = (label) => run(`const b=[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '${label}')
  if (!b) throw new Error('no button ${label}')
  b.click(); return 1`)
const openPicker = () => run(`const rows=[...document.querySelectorAll('.mod-row:not(.mod-head)')]
  const row=rows.find((r) => /\\d+·\\d+/.test(r.textContent))
  if (!row) throw new Error('no cells row')
  const b=row.querySelector('button[title^="Change target"], button[title^="Duplicate target"]')
  if (!b) throw new Error('no react-to cell')
  b.click(); return 1`)

await openPicker()
await sleep(600)
const first = await cards()
first.length >= 1 && first[0].chips.length === first[0].count
  ? ok('the group cards come from the real bindings with chips + count', JSON.stringify(first[0]))
  : fail('group cards', JSON.stringify(first))

// choose Rotation, then pick the same cell: a second group on the same cell
await run(`const col=document.querySelector('.picker__col[aria-label="Parameter"]')
  const b=[...col.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith('Rotation'))
  if (!b) throw new Error('no Rotation parameter')
  b.click(); return 1`)
await sleep(200)
await run(`const b=[...document.querySelectorAll('.picker__item--action')].find((x) => x.textContent.includes('Picking cells'));if(!b)throw new Error('no picking cells');b.click();return 1`)
await sleep(500)
await run(`const b=[...document.querySelectorAll('button[aria-label^="Cell "]')].find((x) => x.getAttribute('aria-label') === 'Cell 3, 3');if(!b)throw new Error('no cell button');b.click();return 1`)
await sleep(200)
await clickButton('Create modulation')
await sleep(700)
const afterCreate = await cards()
afterCreate.length === first.length + 1
  ? ok('picking cells creates a real group', `${first.length} -> ${afterCreate.length}`)
  : fail('create group', JSON.stringify(afterCreate.map((c) => c.label)))
// the Scale parameter is now owned by the first group on the same cell
const actionRequired = await run(`const col=document.querySelector('.picker__col[aria-label="Parameter"]')
  const b=[...col.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith('Scale'))
  return b ? { text: b.innerText.replace(/\\n/g, ' '), diamond: !!b.querySelector('.mod-diamond'), disabled: b.disabled } : null`)
actionRequired?.text.includes('Action required') && actionRequired.diamond && actionRequired.disabled
  ? ok('an owned parameter reads Action required with its diamond', JSON.stringify(actionRequired.text))
  : fail('action required', JSON.stringify(actionRequired))

// the new card's menu deletes its binding
const createdIndex = afterCreate.length - 1
await run(`const card=[...document.querySelectorAll('.cell-group-card')][${createdIndex}]
  if (!card) throw new Error('no created card')
  card.querySelector('.cell-group-card__more').click(); return 1`)
await sleep(300)
await run(`const b=[...document.querySelectorAll('.cell-group-menu__item')].find((x) => x.textContent.includes('Delete'));if(!b)throw new Error('no delete');b.click();return 1`)
await sleep(700)
const afterDelete = await cards()
afterDelete.length === first.length
  ? ok('deleting the group removes its binding', `${afterCreate.length} -> ${afterDelete.length}`)
  : fail('delete group', JSON.stringify(afterDelete.map((c) => c.label)))

cdp.close()
