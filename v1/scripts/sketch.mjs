// sketch.mjs - login helpers for the Sketch Tools research session (credentials from .env.sketchTools).
import { sleep } from './cdp.mjs'

export const SKETCH_AUDIO = 'C:\\Users\\Utente\\Desktop\\robbe\\Musica\\peterkolaiko-interstellar-retrowave-228829.mp3'

export const openSketch = async (cdp) => {
  const run = (body) => cdp.run(body)
  await cdp.send('Page.enable')
  await cdp.navigate('https://tools.sketchdesign.club/#tools', { timeoutMs: 40000 })
  await sleep(3000)
  const click = (text) => run(`const b=[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '${text}')
    if (!b) throw new Error('no button ${text}')
    b.click(); return 1`)
  const fill = (selector, value) => run(`const i=document.querySelector('${selector}')
    if (!i) throw new Error('no ${selector}')
    i.focus()
    const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set; set.call(i, '${value}'); i.dispatchEvent(new Event('input',{bubbles:true}))
    return i.value`)
  await click('Already have an account? Sign In')
  await sleep(900)
  await fill('input[type=email]', 'grafico.good@gmail.com')
  await sleep(200)
  await click('Continue')
  await sleep(2500)
  await fill('input[type=password]', '123456')
  await sleep(200)
  await click('Sign In')
  await sleep(4500)
  return { run, click, fill }
}

/** Drop the research track on the page's file input. */
export const uploadTrack = async (cdp, run) => {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 })
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' })
  if (!nodeId) throw new Error('no file input')
  await cdp.send('DOM.setFileInputFiles', { files: [SKETCH_AUDIO], nodeId })
  await sleep(3000)
  return run(`return { text: document.body.innerText.slice(0, 400) }`)
}
