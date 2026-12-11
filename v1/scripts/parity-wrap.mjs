// parity-wrap.mjs — T151 harness: CPU reference (field.ts) vs the GPU field shader.
//
// Drives the V1 dev server through CDP, fills the grid, then compares
// `samplePackedCellField` with `window.__shapeFieldProbeRect` texel by texel on a rect that
// covers the frame and a margin outside it. Run with the dev server on :5199.
//
//   node scripts/parity-wrap.mjs shot before.png
//   node scripts/parity-wrap.mjs run
//
// The CPU reference is imported straight from src (Node strips the types), so the comparison uses
// the same code the unit tests pin. `run` exits non-zero on any failure.
import fs from 'node:fs'
import path from 'node:path'
import { packCellFrames } from '../src/canvas/lib/cell-field.ts'
import { samplePackedCellField } from '../src/canvas/lib/field.ts'
import { connectPage, sleep } from './cdp.mjs'

const ORIGIN = process.env.V1_ORIGIN || 'http://localhost:5199'
const OUT = process.env.T151_OUT || path.join(process.env.TEMP || '.', 'opencode')

const mode = process.argv[2] || 'run'
const name = process.argv[3] || `t151-${mode}.png`

const cdp = await connectPage({ match: (target) => target.url.includes('localhost') })
const ev = (body) => cdp.run(body)

await cdp.send('Page.enable')
await cdp.send('Network.enable')
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
await cdp.navigate(`${ORIGIN}/?fieldProbe=1&t=${Date.now()}`)
await cdp.send('Page.bringToFront')
await cdp.waitFor(() => ev(`return document.readyState === 'complete' && !!document.body`), 20000, 'page load')

// Gallery is the entry view; the editor owns the canvas.
await ev(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Editor');if(!b)throw new Error('no Editor tab');b.click();return 1`)
await cdp.waitFor(() => ev(`return !!document.querySelector('[data-backend]')`), 30000, 'stage mounted')
await cdp.waitFor(() => ev(`return typeof window.__shapeStageInfo === 'function'`), 30000, 'stage info hook')
await sleep(600)

const fillAll = async () => {
  // Fill/Clear/Invert live in the Inspector while the Select tool is active.
  await ev(`const tab=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='Select');if(!tab)throw new Error('no Select tool');tab.click();return 1`)
  await sleep(300)
  await ev(`const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Fill');if(!b)throw new Error('no Fill button');b.click();return 1`)
  await cdp.waitFor(() => ev(`const d=window.__shapeFieldDebug;return d&&d.cells.length>0?d.cols*1:null`), 15000, 'filled grid')
  await sleep(500)
}
const shoot = async (file) => {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
  await sleep(250)
  const rect = await ev(`const r=document.querySelector('canvas').getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}`)
  return cdp.screenshot(path.join(OUT, file), { ...rect, scale: 1 })
}

await fillAll()

// T200: optionally exercise the per-corner radius path (V1_CORNERS=1): unlink the four corners
// and give them different values, so the CPU/GPU comparison covers the per-quadrant SDF.
if (process.env.V1_CORNERS) {
  await ev(`const tab=[...document.querySelectorAll('.inspector__rail-btn')].find((b)=>b.getAttribute('aria-label')?.startsWith('Grid'));if(!tab)throw new Error('no Grid tab');tab.click();return 1`)
  await sleep(300)
  await ev(`const b=document.querySelector('.inspector .radius-control__link');if(!b)throw new Error('no link');b.click();return 1`)
  await sleep(200)
  const setCorner = async (label, v) => {
    await ev(`const i=document.querySelector('input[aria-label="${label}"]')
      if (!i) throw new Error('no ${label}')
      i.focus()
      const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'${v}'); i.dispatchEvent(new Event('input',{bubbles:true}))
      i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
      return i.value`)
    await sleep(200)
  }
  await setCorner('Top left radius', '0.15')
  await setCorner('Top right radius', '0.35')
  await setCorner('Bottom right radius', '0.6')
  await setCorner('Bottom left radius', '0.9')
  await sleep(1500)
}

if (mode === 'shot') {
  const shot = await shoot(name)
  console.log(JSON.stringify({ mode, shot, backend: await ev(`return document.querySelector('canvas').dataset.backend`) }, null, 2))
  cdp.close()
  process.exit(0)
}

const snapshot = await ev(`return window.__shapeFieldDebug`)
if (!snapshot) throw new Error('no __shapeFieldDebug snapshot')
const packed = packCellFrames(snapshot.cells, 64)
const { cols, rows, globals, settings } = snapshot

const cases = [
  { id: 'rest', wrapX: false, wrapY: false },
  { id: 'wrap-x', wrapX: true, wrapY: false },
  { id: 'wrap-y', wrapX: false, wrapY: true },
  { id: 'wrap-both', wrapX: true, wrapY: true },
]

const runCase = async (c, label = c.id) => {
  // re-snapshot per case: the field must be the same data the GPU textures carry right now
  const snapshot = await ev(`return window.__shapeFieldDebug`)
  if (!snapshot) throw new Error('no __shapeFieldDebug snapshot')
  const packed = packCellFrames(snapshot.cells, 64)
  const { cols, rows, globals, settings } = snapshot
  const rect = { x0: -0.75, y0: -0.75, x1: cols + 0.75, y1: rows + 0.75, size: 64, wrapX: c.wrapX, wrapY: c.wrapY }
  const gpu = await ev(`return await window.__shapeFieldProbeRect(${JSON.stringify(rect)})`)
  if (!gpu || !gpu.pixels) throw new Error(`probe returned nothing for ${label}`)
  const sx = rect.x1 - rect.x0, sy = rect.y1 - rect.y0
  let failures = 0, maxDistance = 0, maxOpacity = 0
  let inkOutsideX = 0, inkOutsideY = 0, inkInside = 0
  const examples = []
  const ink = new Uint8Array(gpu.size * gpu.size)
  for (let py = 0; py < gpu.size; py++) for (let px = 0; px < gpu.size; px++) {
    const o = (py * gpu.size + px) * 4
    const x = rect.x0 + ((px + 0.5) / gpu.size) * sx
    const y = rect.y0 + (1 - (py + 0.5) / gpu.size) * sy
    const cpu = samplePackedCellField({
      x, y, cols, rows, packed, globals,
      outsideFill: settings.outsideFill,
      wrapX: gpu.wrapX >= 0.5, wrapY: gpu.wrapY >= 0.5,
      diagonalGoop: settings.diagonalGoop,
    })
    const gd = (gpu.pixels[o] - 0.5) * 20, gp = gpu.pixels[o + 1]
    const dd = Math.abs(cpu.distance - gd), do_ = Math.abs(cpu.opacity - gp)
    maxDistance = Math.max(maxDistance, dd); maxOpacity = Math.max(maxOpacity, do_)
    if (gd < 0) {
      ink[py * gpu.size + px] = 1
      const outX = x < 0 || x > cols, outY = y < 0 || y > rows
      if (outX) inkOutsideX++
      if (outY) inkOutsideY++
      if (!outX && !outY) inkInside++
    }
    if (dd > 1e-5 || do_ > 1e-5) {
      failures++
      if (examples.length < 5) examples.push({ x, y, cpu: { d: cpu.distance, o: cpu.opacity }, gpu: { d: gd, o: gp }, dd, do: do_ })
    }
  }
  // Visual: the ink mask of the probe rect as an SVG, frame rectangle included.
  const rects = []
  for (let py = 0; py < gpu.size; py++) for (let px = 0; px < gpu.size; px++) {
    if (!ink[py * gpu.size + px]) continue
    rects.push(`<rect x="${px}" y="${py}" width="1.02" height="1.02"/>`)
  }
  const fx = ((0 - rect.x0) / sx) * gpu.size, fw = (cols / sx) * gpu.size
  const fy = ((rect.y1 - rows) / sy) * gpu.size, fh = (rows / sy) * gpu.size
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${gpu.size} ${gpu.size}" width="${gpu.size * 6}" height="${gpu.size * 6}">`
    + `<rect width="${gpu.size}" height="${gpu.size}" fill="#ffffff"/><g fill="#202020">${rects.join('')}</g>`
    + `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" fill="none" stroke="#e04040" stroke-width="0.6"/></svg>`
  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(path.join(OUT, `t151-${label}.svg`), svg)
  return {
    id: label, wrapX: gpu.wrapX, wrapY: gpu.wrapY, samples: gpu.size * gpu.size,
    failures, maxDistance, maxOpacity,
    ink: { inside: inkInside, outsideX: inkOutsideX, outsideY: inkOutsideY },
    examples,
  }
}

const results = []
for (const c of cases) results.push(await runCase(c))

// Sensitivity: the harness must fail when CPU and GPU disagree on an axis. Same rect, GPU wrap x only,
// CPU forced to no wrap: if this reports zero failures the comparison itself is blind.
const sensitivityRect = { x0: cols - 0.6, y0: 0.25, x1: cols + 0.6, y1: rows - 0.25, size: 32, wrapX: true, wrapY: false }
const sensGpu = await ev(`return await window.__shapeFieldProbeRect(${JSON.stringify(sensitivityRect)})`)
let sensFailures = 0
for (let py = 0; py < sensGpu.size; py++) for (let px = 0; px < sensGpu.size; px++) {
  const o = (py * sensGpu.size + px) * 4
  const x = sensitivityRect.x0 + ((px + 0.5) / sensGpu.size) * (sensitivityRect.x1 - sensitivityRect.x0)
  const y = sensitivityRect.y0 + (1 - (py + 0.5) / sensGpu.size) * (sensitivityRect.y1 - sensitivityRect.y0)
  const cpu = samplePackedCellField({
    x, y, cols, rows, packed, globals, outsideFill: settings.outsideFill,
    wrapX: false, wrapY: false, diagonalGoop: settings.diagonalGoop,
  })
  if (Math.abs(cpu.distance - (sensGpu.pixels[o] - 0.5) * 20) > 1e-5) sensFailures++
}

const backend = await ev(`return document.querySelector('[data-backend]').dataset.backend`)
const report = {
  generatedAt: new Date().toISOString(),
  backend,
  grid: { cols, rows },
  settings: { outsideFill: settings.outsideFill, wrapX: settings.wrapX, wrapY: settings.wrapY },
  sensitivity: { samples: sensGpu.size * sensGpu.size, failures: sensFailures, expected: '> 0' },
  cases: results,
}
const file = path.join(OUT, 't151-parity.json')
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(file, JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))

cdp.close()
const failed = results.some((r) => r.failures > 0) || sensFailures === 0
if (failed) process.exitCode = 1


