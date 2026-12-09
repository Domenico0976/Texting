// t160-shots.mjs — visual evidence: the lattice stays under the pan, follows the scatter.
//   node scripts/cdp-run.mjs scripts/t160-shots.mjs
import { connectPage, sleep } from './cdp.mjs'

const cdp = await connectPage({ match: (t) => t.url.includes('localhost') })
const run = (body) => cdp.run(body)
await cdp.send('Page.enable')
await cdp.navigate(`${process.env.V1_ORIGIN || 'http://localhost:5199'}/?fieldProbe=1&t=${Date.now()}`)
await cdp.send('Page.bringToFront')
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Editor');b.click();return 1`)
await cdp.waitFor(() => run(`return typeof window.__shapeStageInfo === 'function'`), 30000, 'stage info')
await cdp.waitFor(() => run(`return !!document.querySelector('[data-backend]')`), 30000, 'stage mounted')
await sleep(500)
const pickTool = async (label) => {
  await run(`const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='${label}');if(!b)throw new Error('no ${label} tool');b.click();return 1`)
  await sleep(250)
}
await pickTool('Select')
await run(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Clear');if(!b)throw new Error('no Clear');b.click();return 1`)
await sleep(800)
await pickTool('Select')
await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  if (s) { const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})) } return 1`)
await sleep(200)
const clickAt = async (cellX, cellY) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const px = info.left + info.ox + (cellX + 0.5) * info.cellPx
  const py = info.top + info.ph - (info.oy + (cellY + 0.5) * info.cellPx)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py })
  await sleep(120)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', buttons: 0, clickCount: 1 })
}
// an L-shape: 3 cells on row 1, 1 cell below the left end
await clickAt(1, 1); await clickAt(2, 1); await clickAt(3, 1); await clickAt(1, 2)
await sleep(1000)
await pickTool('Select')
await sleep(300)

const setRange = (label, value) => run(`(() => {
  const input = document.querySelector('input[aria-label="${label}"]')
  if (!input) throw new Error('no slider ${label}')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '${value}')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return input.value
})()`)
const setValueInput = (label, value) => run(`(() => {
  const input = document.querySelector('input[aria-label="${label}"]')
  if (!input) throw new Error('no value input ${label}')
  input.focus()
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, '${value}')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.blur()
  return 1
})()`)
const shot = async (name) => {
  const rect = await run(`const r=document.querySelector('canvas').getBoundingClientRect();return { x: r.x, y: r.y, width: r.width, height: r.height }`)
  const saved = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\${name}`, { ...rect, scale: 1 })
  console.log('shot', name, saved.bytes, 'bytes')
}
await shot('t160-shape-rest.png')
await setValueInput('Element offset X value', 1)
await sleep(600)
await shot('t160-shape-pan1.png')
await setValueInput('Element offset X value', 0)
await setRange('Element scale', 0.5)
await sleep(600)
await shot('t160-shape-scale05.png')
await setRange('Element scale', 1)
await setRange('Element rotation', 45)
await sleep(600)
await shot('t160-shape-rot45.png')
cdp.close()
