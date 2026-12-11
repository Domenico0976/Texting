// t214-probe.mjs - the dock height: free between the two-row floor and the content ceiling, a
// wider hold at the floor, and a push under it that goes compact.
//
//   node scripts/cdp-run.mjs scripts/t214-probe.mjs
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
await sleep(1000)

const state = () => run(`const d=document.querySelector('.dock--expanded, .dock')
  return d ? { expanded: d.classList.contains('dock--expanded'), height: Math.round(d.getBoundingClientRect().height) } : null`)
const metrics = () => run(`const el=document.querySelector('.dock--expanded')
  if (!el) return null
  const table=el.querySelector('.dock__table'); const head=table.querySelector('.mod-head')
  const rows=el.querySelector('.dock__rows')
  const rowH=rows?.querySelector('.mod-row')?.getBoundingClientRect().height ?? 56
  const d=el.getBoundingClientRect(), t=table.getBoundingClientRect()
  const pad=parseFloat(getComputedStyle(el.querySelector('.dock__panel')).paddingBottom)||0
  const chrome=(t.top-d.top)+(head?.getBoundingClientRect().height??0)+pad
  const content=(head?.getBoundingClientRect().height??0)+(rows?.scrollHeight??0)
  const viewportCap=Math.round(window.innerHeight*0.7)
  return { minH: Math.round(chrome+rowH), maxH: Math.round(Math.max(chrome+rowH, Math.min(640, viewportCap, chrome+content))), rowH: Math.round(rowH), height: Math.round(d.height), rowsVisible: Math.round(table.clientHeight-(head?.getBoundingClientRect().height??0)) }`)
const handle = () => run(`const h=document.querySelector('.dock__resize');if(!h)throw new Error('no resize handle');const r=h.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}`)
const drag = async (dy) => {
  const at = await handle()
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y })
  await sleep(80)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 })
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y + (dy * i) / 6, buttons: 1 })
    await sleep(40)
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y + dy, button: 'left', buttons: 0, clickCount: 1 })
  await sleep(500)
}

const m0 = await metrics()
m0 && m0.maxH < 640
  ? ok('the ceiling follows the presets content, not a fixed 640', `max ${m0.maxH} · min ${m0.minH}`)
  : fail('content ceiling', JSON.stringify(m0))

// warm the pointer up: the very first synthetic move after load can be swallowed
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 300 })
await sleep(400)

// drag far up: it stops at the content ceiling
await drag(-200)
const top = await metrics()
top && top.height <= top.maxH + 1 && top.height >= top.maxH - 16
  ? ok('dragging up stops at the content ceiling', `h ${top.height} · max ${top.maxH}`)
  : fail('ceiling', JSON.stringify(top))

// drag down 60: free height in between
await drag(60)
const mid = await metrics()
mid && Math.abs(mid.height - (top.height - 60)) <= 18
  ? ok('a drag sets a free height in between', `${top.height} -> ${mid.height}`)
  : fail('free height', JSON.stringify({ top, mid }))

// near the floor it holds (wider snap), a bit under it still holds
await drag(mid.height - (mid.minH - 12))
const held = await metrics()
held && held.height >= held.minH - 1 && held.rowsVisible >= held.rowH - 2
  ? ok('the one-row floor blocks the drag', `h ${held.height} · rows ${held.rowsVisible}px`)
  : fail('floor hold', JSON.stringify(held))

// pushed well under the floor: compact
await drag(60)
const gone = await state()
gone && !gone.expanded
  ? ok('a forced push past the block goes compact')
  : fail('under floor', JSON.stringify(gone))

// reopen from the compact bar
const compact = await run(`const h=document.querySelector('.dock__resize--compact'); if (!h) throw new Error('no compact handle'); const r=h.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }`)
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: compact.x, y: compact.y })
await sleep(80)
await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: compact.x, y: compact.y, button: 'left', buttons: 1, clickCount: 1 })
for (let i = 1; i <= 6; i++) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: compact.x, y: compact.y - (100 * i) / 6, buttons: 1 })
  await sleep(40)
  if (i >= 3) console.log('pull', i, JSON.stringify(await state()))
}
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: compact.x, y: compact.y - 100, button: 'left', buttons: 0, clickCount: 1 })
await sleep(500)
const reopened = await state()
const reopenedMetrics = await metrics()
reopened?.expanded && reopenedMetrics && reopened.height >= reopenedMetrics.minH
  ? ok('a pull from the compact bar expands it and lands on the floor', `h ${reopened.height} · min ${reopenedMetrics.minH}`)
  : fail('compact expand', JSON.stringify({ reopened, reopenedMetrics }))

cdp.close()
