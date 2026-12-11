// sketch-settings.mjs - open the Reactivity Settings of an assigned parameter and read them.
import { connectPage, sleep } from './cdp.mjs'
import { openSketch, uploadTrack } from './sketch.mjs'

const cdp = await connectPage({ match: (t) => t.type === 'page' })
const { run } = await openSketch(cdp)
await uploadTrack(cdp, run)
await sleep(800)
const point = await run(`const els=[...document.querySelectorAll('*')].filter((n) => n.children.length === 0 && n.textContent.trim() === 'Frequency')
  const el=els.find((n) => { const r=n.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
  const r=el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }`)
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
await sleep(120)
await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'right', buttons: 2, clickCount: 1 })
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'right', buttons: 0, clickCount: 1 })
await sleep(1200)
await run(`const b=[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Assign Reactivity'); if (b) b.click(); return 1`)
await sleep(1500)
await run(`const b=[...document.querySelectorAll('button[aria-label^="Reactivity Settings"]')].find((x) => { const r=x.getBoundingClientRect(); return r.width > 0 })
  if (!b) throw new Error('no reactivity settings')
  b.click(); return 1`)
await sleep(1500)
const state = await run(`const vis = (n) => { const r=n.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const all=[...document.querySelectorAll('div, section, aside')].filter(vis).filter((n) => /Value Range/.test(n.textContent) && /Sensitivity/.test(n.textContent))
  const el=all.sort((a, b) => a.textContent.length - b.textContent.length)[0]
  if (!el) return { found: false }
  const r=el.getBoundingClientRect()
  return {
    found: true, rect: { x: r.x, y: r.y, width: r.width, height: r.height },
    inputs: [...el.querySelectorAll('input')].map((i) => ({ type: i.type, aria: i.getAttribute('aria-label'), min: i.min, max: i.max, step: i.step, value: i.value })).slice(0, 30),
    buttons: [...el.querySelectorAll('button')].map((b) => (b.textContent.trim() || b.getAttribute('aria-label') || '').slice(0, 40)).filter(Boolean).slice(0, 40),
    text: el.innerText.replace(/\\n+/g, ' | ').slice(0, 1000),
  }`)
console.log(JSON.stringify(state, null, 1))
if (state.found) {
  const saved = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\sketch-reactivity.png`, { ...state.rect, scale: 1 })
  console.log('shot', saved.file, saved.bytes)
}
console.log(JSON.stringify(state, null, 1))
cdp.close()
