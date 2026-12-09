// t190-marker-pixels.mjs - T190: the orange selection marker must land exactly on the selected
// cells (empty ones included, any row). Reads the screenshot pixels, not the writer's intent.
//
//   node scripts/cdp-run.mjs scripts/t190-marker-pixels.mjs
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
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
  await sleep(500)
}
await run(`const s=[...document.querySelectorAll('input[aria-label="Brush size"]')][0]
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(s,'1'); s.dispatchEvent(new Event('input',{bubbles:true})); s.dispatchEvent(new Event('change',{bubbles:true})); return 1`)
await clickAt(0, 0)
await clickAt(1, 0)
await clickAt(1, 1)
await clickAt(2, 2)
// selection: two filled cells, one empty cell in row 0 and one empty cell in row 3
const expected = ['0:0', '1:1', '2:0', '0:3']
// the default audio preset is bound to (2,2): its group ring is orange too and is not ours
const extras = ['2:2']
await clickAt(0, 0, { ctrl: true })
await clickAt(1, 1, { ctrl: true })
await clickAt(2, 0, { ctrl: true })
await clickAt(0, 3, { ctrl: true })
const marks = await run(`const d=window.__shapeFieldDebug;return d?d.marks:null`)
JSON.stringify([...(marks ?? [])].sort()) === JSON.stringify([...expected].sort())
  ? ok('the texture carries the marker for exactly the selected cells', marks.join(' '))
  : fail('marks', JSON.stringify({ expected, marks }))
// park the pointer away so no hover block is painted
const info = await run(`return window.__shapeStageInfo()`)
await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: info.left + info.ox + 4 * info.cellPx, y: info.top + 8 })
await sleep(1500)

const file = path.join(process.env.TEMP || os.tmpdir(), 'opencode', 't190-marker-pixels.png')
const saved = await cdp.screenshot(file)
const b64 = fs.readFileSync(saved.file).toString('base64')
// orange = the marker colour (#ff5a3c) blended over ink or paper: red strong, green ~90, blue low
const hits = await run(`const img = new Image()
img.src = 'data:image/png;base64,${b64}'
await img.decode()
const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0)
const d = ctx.getImageData(0, 0, c.width, c.height).data
const out = []
for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
  const o = (y * c.width + x) * 4
  const r = d[o], g = d[o + 1], b = d[o + 2]
  if (r > 200 && g >= 55 && g <= 145 && b < 120 && r - g > 90) out.push([x, y])
}
return out`)
const rectOf = (key) => {
  const [ux, uy] = key.split(':').map(Number)
  const x0 = info.left + info.ox + ux * info.cellPx, x1 = x0 + info.cellPx
  const y1 = info.top + info.ph - info.oy - uy * info.cellPx, y0 = y1 - info.cellPx
  return { x0, x1, y0, y1 }
}
const distToRect = (x, y, r) => {
  const dx = Math.max(r.x0 - x, 0, x - r.x1)
  const dy = Math.max(r.y0 - y, 0, y - r.y1)
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy)
  return Math.min(x - r.x0, r.x1 - x, y - r.y0, r.y1 - y)
}
const allowed = [...expected, ...extras].map(rectOf)
const perCell = new Map(expected.map((key) => [key, 0]))
let far = 0
for (const [x, y] of hits) {
  const dists = allowed.map((r, i) => [distToRect(x, y, r), i])
  const [d, i] = dists.sort((a, b) => a[0] - b[0])[0]
  if (d <= 2 && i < expected.length) perCell.set(expected[i], perCell.get(expected[i]) + 1)
  if (d > 2) far++
}
const thin = [...perCell].filter(([, n]) => n < 30)
thin.length === 0
  ? ok('every selected cell shows its orange frame', [...perCell].map(([k, n]) => `${k}:${n}px`).join(' '))
  : fail('frame per cell', JSON.stringify([...perCell]))
far < 20
  ? ok('no orange away from the selected cells', `${far} px`)
  : fail('stray orange', `${far} px far from every expected frame`)
cdp.close()
