// t198-shot.mjs - screenshots of the control-set sections (gallery).
//   node scripts/cdp-run.mjs scripts/t198-shot.mjs
import { connectPage, sleep } from './cdp.mjs'

const cdp = await connectPage({ match: (t) => t.url.includes('localhost') })
const run = (body) => cdp.run(body)
await cdp.send('Page.enable')
await cdp.navigate(`${process.env.V1_ORIGIN || 'http://localhost:5199'}/?t=${Date.now()}`)
await cdp.send('Page.bringToFront')
await sleep(1500)

const shootSection = async (needle, file) => {
  await run(`const s=[...document.querySelectorAll('.g-section')].find((x) => x.textContent.includes('${needle}'))
    if (!s) throw new Error('no section ${needle}')
    s.scrollIntoView({ block: 'start' }); return 1`)
  await sleep(500)
  const rect = await run(`const s=[...document.querySelectorAll('.g-section')].find((x) => x.textContent.includes('${needle}'))
    const r=s.getBoundingClientRect()
    return { x: Math.max(0, r.x), y: Math.max(0, r.y) + window.scrollY, width: r.width, height: Math.min(r.height, window.innerHeight - Math.max(0, r.y) - 8) }`)
  const saved = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\${file}`, { ...rect, scale: 1 })
  console.log('shot', saved.file, saved.bytes, 'bytes', JSON.stringify(rect))
}

await shootSection('parameter controls', 't198-controls.png')
const radius = await run(`const el=document.querySelector('.radius-control')
  if (!el) throw new Error('no radius control')
  const r=el.getBoundingClientRect()
  return { x: r.x - 8, y: r.y - 8 + window.scrollY, width: r.width + 16, height: r.height + 16 }`)
const savedRadius = await cdp.screenshot(`${process.env.TEMP || '.'}\\opencode\\t198-radius.png`, { ...radius, scale: 2 })
console.log('shot', savedRadius.file, savedRadius.bytes, 'bytes', JSON.stringify(radius))
await shootSection('audio target card', 't201-audio-card.png')
cdp.close()
