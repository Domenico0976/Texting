// t199-probe.mjs - Element opacity reads and writes in one unit (percent).
// The knob feed for element.opacity is a 0..1 weight; the slider is 0..100. Reading the feed
// raw pinned the control at 1 and every integer write collapsed it to 0.
//
//   node scripts/cdp-run.mjs scripts/t199-probe.mjs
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
await sleep(1500)
const state = () => run(`const slider=document.querySelector('input[aria-label="Opacity"]')
  const box=document.querySelector('input[aria-label="Opacity value"]')
  return { slider: slider?.value ?? null, box: box?.value ?? null }`)
const typeValue = (text) => run(`const i=document.querySelector('input[aria-label="Opacity value"]')
  if (!i) throw new Error('no Opacity value')
  i.focus()
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'${text}'); i.dispatchEvent(new Event('input',{bubbles:true}))
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
  return i.value`)
const drag = (v) => run(`const s=document.querySelector('input[aria-label="Opacity"]')
  if (!s) throw new Error('no Opacity slider')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'${v}'); s.dispatchEvent(new Event('input',{bubbles:true})); return s.value`)

const start = await state()
start.slider === '100' && start.box === '100'
  ? ok('Element opacity starts at 100', JSON.stringify(start))
  : fail('start', JSON.stringify(start))

await drag(40)
await sleep(400)
const dragged = await state()
dragged.slider === '40' && dragged.box === '40'
  ? ok('dragging moves the slider and the value', JSON.stringify(dragged))
  : fail('drag', JSON.stringify(dragged))

await typeValue('50')
await sleep(400)
const typed = await state()
typed.slider === '50' && typed.box === '50'
  ? ok('typing an integer moves the slider', JSON.stringify(typed))
  : fail('type 50', JSON.stringify(typed))

await typeValue('0')
await sleep(400)
const zero = await state()
zero.slider === '0' && zero.box === '0'
  ? ok('zero is reachable and stays', JSON.stringify(zero))
  : fail('type 0', JSON.stringify(zero))

cdp.close()
