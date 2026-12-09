// t166-shots.mjs — visual evidence for T166–T168: cell-mode toolbar and the layers panel.
//   node scripts/cdp-run.mjs scripts/t166-shots.mjs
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
const clickAt = async (cellX, cellY, { ctrl = false } = {}) => {
  const info = await run(`return window.__shapeStageInfo()`)
  const px = info.left + info.ox + (cellX + 0.5) * info.cellPx
  const py = info.top + info.ph - (info.oy + (cellY + 0.5) * info.cellPx)
  const modifiers = ctrl ? 2 : 0
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: px, y: py, modifiers })
  await sleep(120)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: px, y: py, button: 'left', buttons: 1, clickCount: 1, modifiers })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: px, y: py, button: 'left', buttons: 0, clickCount: 1, modifiers })
  await sleep(600)
}
await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
await clickAt(0, 0)
await clickAt(1, 0)
await clickAt(2, 0)
await clickAt(0, 0, { ctrl: true })
await clickAt(1, 0, { ctrl: true })
await sleep(500)
// give the cluster an override so the layers row exists
await run(`const s=[...document.querySelectorAll('input[type=range]')].find((i) => (i.getAttribute('aria-label')||'').startsWith('Size'))
  if (!s) throw new Error('no Size slider')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'0.6'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return s.value`)
await sleep(600)
// rename the first layer cell
await run(`document.querySelector('.layers .tree-row--cell .tree-row__edit')?.click();return 1`)
await sleep(200)
await run(`const i=document.querySelector('.layers .tree-row__input');if(!i)throw new Error('no input')
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'Lead'); i.dispatchEvent(new Event('input',{bubbles:true})); return 1`)
await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
await sleep(400)
const saved = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t166-cell-mode.png`)
console.log('shot', saved.file, saved.bytes, 'bytes')
cdp.close()
