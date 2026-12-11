// t196-probe.mjs - T196: activating the cell selection must not make the whole page scroll.
// The Inspector body clips its content (overflow auto); an absolutely positioned descendant
// with no positioned ancestor escapes that clip and stretches the document. The panel is
// anchored (position: relative) so nothing escapes.
//
//   node scripts/cdp-run.mjs scripts/t196-probe.mjs
import { connectPage, sleep } from './cdp.mjs'

const cdp = await connectPage({ match: (t) => t.url.includes('localhost') })
const run = (body) => cdp.run(body)
const fail = (name, detail) => { console.log(`FAIL ${name}: ${detail}`); process.exitCode = 1 }
const ok = (name, detail = '') => console.log(`ok   ${name}${detail ? ` - ${detail}` : ''}`)

await cdp.send('Page.enable')
await cdp.send('Page.bringToFront')

const measure = () => run(`const d=document.documentElement
  return { sh: d.scrollHeight, ch: d.clientHeight, sw: d.scrollWidth, cw: d.clientWidth }`)
const press = async (cx, cy, { ctrl = false } = {}) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const x = info.left + info.ox + (cx + 0.5) * info.cellPx
  const y = info.top + info.ph - (info.oy + (cy + 0.5) * info.cellPx)
  const modifiers = ctrl ? 2 : 0
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers })
  await sleep(60)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers })
  await sleep(350)
}

for (const [w, h] of [[1440, 900], [1280, 800], [1280, 720], [1024, 768]]) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
  await cdp.navigate(`${process.env.V1_ORIGIN || 'http://localhost:5199'}/?fieldProbe=1&t=${Date.now()}`)
  await sleep(400)
  await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Editor');b.click();return 1`)
  await cdp.waitFor(() => run(`return typeof window.__shapeStageInfo === 'function'`), 30000, 'stage info')
  await cdp.waitFor(() => run(`return !!document.querySelector('[data-backend]')`), 30000, 'stage mounted')
  await sleep(600)
  // a 3x3 cluster, then cells mode on it
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) await press(x, y)
  await press(1, 1, { ctrl: true })
  await press(2, 1, { ctrl: true })
  await press(0, 2, { ctrl: true })
  const m = await measure()
  m.sh <= m.ch && m.sw <= m.cw
    ? ok(`${w}x${h}: cells mode keeps the page inside the viewport`, `doc ${m.sh}x${m.sw} / view ${m.ch}x${m.cw}`)
    : fail(`${w}x${h}: page overflow`, JSON.stringify(m))
}
await cdp.send('Emulation.clearDeviceMetricsOverride')
cdp.close()
