// t203-probe.mjs - the Response block of the Reactivity panel patches the row's signal trims.
//
//   node scripts/cdp-run.mjs scripts/t203-probe.mjs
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
await sleep(800)

await run(`const b=document.querySelector('button[aria-label^="Range for "]');if(!b)throw new Error('no range cell');b.click();return 1`)
await sleep(700)

const values = () => run(`const v=(label)=>{const i=document.querySelector('input[aria-label="'+label+'"]');return i?i.value:null}
  return { threshold: v('Response threshold value'), attack: v('Response attack value'), release: v('Response release value'),
    attackDisabled: document.querySelector('input[aria-label="Response attack"]')?.disabled ?? null }`)
const first = await values()
first.threshold !== null && first.attack !== null && first.release !== null
  ? ok('the Response block shows threshold, attack and release', JSON.stringify(first))
  : fail('response block', JSON.stringify(first))

await run(`const b=[...document.querySelectorAll('.dock-pop [role=group] button')].find((x)=>x.textContent.trim()==='Tight');if(!b)throw new Error('no Tight');b.click();return 1`)
await sleep(500)
const tight = await values()
Math.abs(Number(tight.threshold) - 0.2) < 1e-6 && Number(tight.attack) < 0.01
  ? ok('the Tight character moves the three trims together', JSON.stringify(tight))
  : fail('tight character', JSON.stringify(tight))

await run(`const i=document.querySelector('input[aria-label="Response threshold value"]')
  if (!i) throw new Error('no threshold value')
  i.focus()
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'0'); i.dispatchEvent(new Event('input',{bubbles:true}))
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
  return i.value`)
await sleep(500)
const zero = await values()
Number(zero.threshold) === 0 && zero.attackDisabled === true
  ? ok('a closed gate disables attack and release', JSON.stringify(zero))
  : fail('gate disabled', JSON.stringify(zero))

// T209: Force is the row sensitivity (the dock column follows)
const forceBefore = await run(`return document.querySelector('input[aria-label="Force value"]')?.value ?? null`)
await run(`const i=document.querySelector('input[aria-label="Force value"]')
  if (!i) throw new Error('no force')
  i.focus()
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'40'); i.dispatchEvent(new Event('input',{bubbles:true}))
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
  return i.value`)
await sleep(600)
const dockSens = await run(`return [...document.querySelectorAll('input[aria-label^="Sensitivity for"]')].map((i) => i.value)`)
forceBefore !== null && dockSens.includes('40')
  ? ok('Force writes the row sensitivity', `${forceBefore} -> ${dockSens.join(',')}`)
  : fail('force', JSON.stringify({ forceBefore, dockSens }))

// T204: the range card edits the modulation window and the dock reads it
const rangeValues = () => run(`const v=(l)=>document.querySelector('input[aria-label="'+l+'"]')?.value ?? null
  return { lo: v('Modulation range low value'), hi: v('Modulation range high value') }`)
const beforeRange = await rangeValues()
await run(`const i=document.querySelector('input[aria-label="Modulation range high value"]')
  if (!i) throw new Error('no range high')
  i.focus()
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'0.9'); i.dispatchEvent(new Event('input',{bubbles:true}))
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
  return i.value`)
await sleep(600)
const afterRange = await rangeValues()
const rangeLabel = await run(`return document.querySelector('button[aria-label^="Range for "]')?.getAttribute('aria-label') ?? null`)
beforeRange.hi !== null && Number(afterRange.hi) > 0.89 && /: 0\.70 to 0\.90/.test(rangeLabel ?? '')
  ? ok('the range window edits the modulation and the dock reads it', `${JSON.stringify(beforeRange)} -> ${JSON.stringify(afterRange)} · ${rangeLabel}`)
  : fail('range card', JSON.stringify({ beforeRange, afterRange, rangeLabel }))

// T205: the calibration popover drives depth and glide, with a live meter
await run(`const b=document.querySelector('button.calib-pill'); if(!b) throw new Error('no calibration'); b.click(); return 1`)
await sleep(500)
const calib = await run(`const v=(l)=>document.querySelector('input[aria-label="'+l+'"]')?.value ?? null
  return { open: document.querySelector('button.calib-pill')?.getAttribute('aria-expanded'), depth: v('Calibration depth value'), glide: v('Calibration glide value'), meter: !!document.querySelector('[aria-label^="Live level of"]') }`)
calib.open === 'true' && calib.depth !== null && calib.glide !== null && calib.meter
  ? ok('the calibration popover shows depth, glide and the live meter', JSON.stringify(calib))
  : fail('calibration', JSON.stringify(calib))
await run(`const i=document.querySelector('input[aria-label="Calibration depth value"]')
  if (!i) throw new Error('no calibration depth')
  i.focus()
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'0.5'); i.dispatchEvent(new Event('input',{bubbles:true}))
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
  return i.value`)
await sleep(600)
const rangeAfterCalib = await run(`return document.querySelector('button[aria-label^="Range for "]')?.getAttribute('aria-label') ?? null`)
const calibWroteDepth = /: 0\.70 to 1\.20/.test(rangeAfterCalib ?? '')
calibWroteDepth
  ? ok('a calibration trim writes the row depth (and the range follows)', rangeAfterCalib)
  : fail('calibration depth', JSON.stringify(rangeAfterCalib))

// T205: scatter, speed and auto gain are the global trims
const setTrim = (label, v) => run(`const i=document.querySelector('input[aria-label="${label}"]')
  if (!i) throw new Error('no ${label}')
  i.focus()
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i,'${v}'); i.dispatchEvent(new Event('input',{bubbles:true}))
  i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
  return i.value`)
await setTrim('Calibration scatter value', '0.8')
await setTrim('Calibration speed value', '1.2')
await sleep(600)
const trims = await run(`const v=(l)=>document.querySelector('input[aria-label="'+l+'"]')?.value ?? null
  return { scatter: v('Calibration scatter value'), speed: v('Calibration speed value'),
    autoGain: document.querySelector('button[role=switch][aria-label="Auto gain for this row"]')?.getAttribute('aria-checked') }`)
Number(trims.scatter) === 0.8 && Number(trims.speed) === 1.2 && trims.autoGain !== null
  ? ok('scatter, speed and auto gain are wired', JSON.stringify(trims))
  : fail('calibration trims', JSON.stringify(trims))

// T211: changing the target resets the window to the new parameter's type
await run(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return 1`)
await sleep(300)
await run(`const b=document.querySelector('button[title^="Change target"], button[title^="Duplicate target"]'); if (!b) throw new Error('no react-to cell'); b.click(); return 1`)
await sleep(700)
await run(`const col=document.querySelector('.picker__col[aria-label="Parameter"]')
  const b=[...col.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith('Rotation'))
  if (!b) throw new Error('no Rotation parameter')
  b.click(); return 1`)
await sleep(300)
await run(`const b=[...document.querySelectorAll('.panel__foot button')].find((x) => x.textContent.trim() === 'Apply'); if (!b) throw new Error('no Apply'); b.click(); return 1`)
await sleep(800)
const newRange = await run(`return document.querySelector('button[aria-label^="Range for "]')?.getAttribute('aria-label') ?? null`)
const rangeIsRotation = /: 0\.00 to 360\.00/.test(newRange ?? '')
rangeIsRotation
  ? ok('a target change resets the window to its own type', newRange)
  : fail('target change range', JSON.stringify(newRange))

cdp.close()
