// t206-probe.mjs - the Audio targets section of the Layers panel: expandable, cards, open/hover.
//
//   node scripts/cdp-run.mjs scripts/t206-probe.mjs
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

const closed = await run(`const s=document.querySelector('.layers__audio')
  const t=document.querySelector('.layers__audio-toggle')
  const inner=document.querySelector('.layers__audio-inner')
  return { present: !!s, expanded: t?.getAttribute('aria-expanded'), count: t?.innerText.replace(/\\n/g,' '),
    bodyH: inner ? Math.round(inner.getBoundingClientRect().height) : null }`)
closed.present && closed.expanded === 'false'
  ? ok('audio targets start collapsed with their count', JSON.stringify(closed))
  : fail('audio section', JSON.stringify(closed))

await run(`document.querySelector('.layers__audio-toggle').click(); return 1`)
await sleep(600)
const open = await run(`const inner=document.querySelector('.layers__audio-inner')
  return { expanded: document.querySelector('.layers__audio-toggle')?.getAttribute('aria-expanded'),
    cards: document.querySelectorAll('.layers__audio .audio-target-card').length,
    meters: document.querySelectorAll('.layers__audio .level-meter').length,
    bodyH: inner ? Math.round(inner.getBoundingClientRect().height) : null,
    treeScroll: getComputedStyle(document.querySelector('.layers__tree')).overflowY }`)
open.expanded === 'true' && open.cards > 0 && open.meters === open.cards && open.bodyH > 20 && open.treeScroll === 'auto'
  ? ok('expanding shows one card per modulation with its meter, tree keeps its own scroll', JSON.stringify(open))
  : fail('audio expanded', JSON.stringify(open))

// the section never escapes the layers panel (dock expanded): bounded box, inner scrolls
const geo = await run(`const l=document.querySelector('.layers').getBoundingClientRect()
  const a=document.querySelector('.layers__audio').getBoundingClientRect()
  const f=document.querySelector('.sidebar__foot').getBoundingClientRect()
  const i=document.querySelector('.layers__audio-inner')
  const ir=i.getBoundingClientRect()
  return { layers: [Math.round(l.top), Math.round(l.bottom)], audio: [Math.round(a.top), Math.round(a.bottom)],
    foot: Math.round(f.top), inner: [Math.round(ir.top), Math.round(ir.bottom)],
    scrollable: i.scrollHeight > i.clientHeight, overflowY: getComputedStyle(i).overflowY }`)
geo.audio[1] <= geo.foot + 1 && geo.audio[1] <= geo.layers[1] + 1 && geo.inner[1] <= geo.audio[1] + 1 && geo.overflowY === 'auto'
  ? ok('the audio section stays inside the layers panel, above the foot, and scrolls', JSON.stringify(geo))
  : fail('audio geometry', JSON.stringify(geo))

await run(`document.querySelector('.layers__audio .audio-target-card__head').click(); return 1`)
await sleep(700)
const panel = await run(`return { reactivity: !!document.querySelector('.dock-pop--react'), title: document.querySelector('.dock-pop--react .panel__head')?.innerText.replace(/\\n/g,' ') ?? null }`)
panel.reactivity
  ? ok('clicking a card opens its reactivity panel', panel.title)
  : fail('open reactivity', JSON.stringify(panel))

cdp.close()
