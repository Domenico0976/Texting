// AS-11 deterministic browser probe. Uses Chrome's DevTools protocol directly (no extra deps):
// - starts Vite on 127.0.0.1:5173 when it is not already serving;
// - opens the Editor, opens the Reactivity panel, selects BPM, changes 1/4 -> 1/8;
// - measures rAF FPS and the JS heap from Performance.getMetrics;
// - runs the #as-08 / #as-09 gallery probes and proves the grid digest does not change.
//
// Usage: npm run probe:as11   (CHROME_PATH overrides the Chrome binary)
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Cdp, sleep } from './cdp.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const BASE = 'http://127.0.0.1:5173'

const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean)
const chromeBin = chromeCandidates.find((path) => existsSync(path))

async function reachable(url, timeout = 1500) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const response = await fetch(url, { signal: controller.signal })
    return response.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

async function waitFor(url, timeout = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (await reachable(url)) return true
    await sleep(200)
  }
  return false
}

const failures = []
const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok, detail })
  if (!ok) failures.push(`${name}${detail ? ` — ${detail}` : ''}`)
}

async function main() {
  if (!chromeBin) throw new Error('Chrome not found; set CHROME_PATH')

  let vite = null
  if (!(await reachable(BASE))) {
    vite = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', '5173', '--strictPort'], {
      cwd: ROOT,
      stdio: 'ignore',
      windowsHide: true,
    })
    if (!(await waitFor(BASE, 40000))) throw new Error('Vite did not start on 127.0.0.1:5173')
  }

  const profile = mkdtempSync(join(tmpdir(), 'as11-chrome-'))
  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--remote-debugging-port=0',
    '--remote-allow-origins=*',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-features=Translate',
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
    '--use-angle=swiftshader',
    'about:blank',
  ], { stdio: 'ignore', windowsHide: true })

  try {
    const activePort = join(profile, 'DevToolsActivePort')
    const start = Date.now()
    while (!existsSync(activePort)) {
      if (Date.now() - start > 20000) throw new Error('Chrome did not expose DevToolsActivePort')
      await sleep(120)
    }
    const [port, path] = readFileSync(activePort, 'utf8').trim().split(/\r?\n/)
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()
    const browser = await Cdp.open(version.webSocketDebuggerUrl)
    const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true })
    // Flattened sessions put the sessionId at the top level of every command.
    const page = browser.session(sessionId)
    await page.send('Page.enable')
    await page.send('Runtime.enable')
    await page.send('Log.enable')
    await page.send('Performance.enable')

    const navigate = async (url) => {
      await page.send('Page.navigate', { url })
      await page.waitFor('document.readyState === "complete"', 20000)
      await sleep(500)
    }

    await navigate(`${BASE}/`)
    check('gallery loads', await page.waitFor('document.querySelector(".devbar")', 10000))
    const shaderFailed = await page.evaluate('document.body.innerText.includes("shader failed to start")')
    check('WebGPU stage starts', !shaderFailed)

    const editorClicked = await page.evaluate(`(() => {
      const b = [...document.querySelectorAll('.devbar__btn')].find((el) => el.textContent.trim() === 'Editor')
      if (!b) return false
      b.click()
      return true
    })()`)
    check('editor opens', editorClicked && await page.waitFor('document.querySelector(".dock")', 10000))
    check('three default rows', await page.waitFor('document.querySelectorAll(".mod-row[role=row]").length >= 3', 5000))

    const gearClicked = await page.evaluate(`(() => {
      const b = document.querySelector('button[aria-label^="Reactivity and advanced for"]')
      if (!b) return false
      b.click()
      return true
    })()`)
    check('reactivity opens', gearClicked && await page.waitFor('document.querySelector("[role=dialog][aria-label^=Reactivity]")', 5000))

    const bpmSelected = await page.evaluate(`(() => {
      const b = [...document.querySelectorAll('.dock-float [role=option]')].find((el) => el.textContent.trim().includes('BPM'))
      if (!b) return false
      b.click()
      return true
    })()`)
    check('BPM source selectable', bpmSelected && await page.waitFor('document.querySelector("section[aria-label=BPM]")', 5000))

    const division = await page.evaluate(`(() => {
      const section = document.querySelector('section[aria-label=BPM]')
      if (!section) return null
      const b = [...section.querySelectorAll('button')].find((el) => el.textContent.trim() === '1/8')
      if (!b) return null
      b.click()
      return { before: section.querySelector('button[aria-pressed=true]')?.textContent.trim() ?? null }
    })()`)
    await sleep(150)
    const divisionState = await page.evaluate(`(() => {
      const section = document.querySelector('section[aria-label=BPM]')
      return {
        pressed: [...section.querySelectorAll('button[aria-pressed=true]')].map((el) => el.textContent.trim()),
        noLock: section.textContent.includes('NO LOCK'),
      }
    })()`)
    check('BPM 1/8 applies', divisionState.pressed.includes('1/8'), JSON.stringify(divisionState))
    check('no synthetic clock without audio', divisionState.noLock, JSON.stringify(divisionState))
    void division

    const closeClicked = await page.evaluate(`(() => {
      const b = document.querySelector('button[aria-label="Close reactivity"]')
      if (!b) return false
      b.click()
      return true
    })()`)
    check('reactivity closes', closeClicked)

    const fps = await page.evaluate(`new Promise((resolve) => {
      let frames = 0
      const started = performance.now()
      const tick = (now) => {
        frames += 1
        if (now - started < 1000) requestAnimationFrame(tick)
        else resolve(Math.round(frames * 1000 / (now - started)))
      }
      requestAnimationFrame(tick)
    })`, true)
    check('FPS measured', Number.isFinite(fps) && fps > 10, `${fps} fps`)

    const metrics = await page.send('Performance.getMetrics')
    const metric = (name) => metrics.metrics.find((item) => item.name === name)?.value ?? 0
    const heapMb = Math.round((metric('JSHeapUsedSize') / 1048576) * 10) / 10
    check('heap measured', heapMb > 0 && heapMb < 512, `${heapMb} MB`)

    const digest = (id) => `(() => {
      const s = window.__${id}Grid ? window.__${id}Grid() : null
      if (!s) return null
      let h = 0
      for (const v of s.values) h = ((h * 31) + v) >>> 0
      return s.values.length + ':' + h.toString(16)
    })()`

    // A bare hash change is same-document and would keep the Editor mounted; the query forces a reload.
    await navigate(`${BASE}/?probe=as08#as-08`)
    check('AS-08 probe mounts', await page.waitFor('typeof window.__as08Grid === "function"', 15000))
    await sleep(300)
    const as08Before = await page.evaluate(digest('as08'))
    await sleep(1700)
    const as08After = await page.evaluate(digest('as08'))
    check('AS-08 element transform leaves the grid untouched', Boolean(as08Before) && as08Before === as08After, `${as08Before} -> ${as08After}`)

    await navigate(`${BASE}/?probe=as09#as-09`)
    check('AS-09 probe mounts', await page.waitFor('typeof window.__as09Grid === "function"', 15000))
    await sleep(300)
    const as09Before = await page.evaluate(digest('as09'))
    await sleep(1700)
    const as09After = await page.evaluate(digest('as09'))
    const as09Mask = await page.evaluate(`document.querySelector('#as-09')?.innerText.includes('mask 1') ?? false`)
    check('AS-09 cell override leaves the grid untouched', Boolean(as09Before) && as09Before === as09After, `${as09Before} -> ${as09After}`)
    check('AS-09 override mask is active', as09Mask)

    const errors = browser.events
      .filter((event) => event.method === 'Runtime.exceptionThrown' || (event.method === 'Log.entryAdded' && event.params?.entry?.level === 'error'))
      // Only the dev favicon may be absent; every other failed resource stays an error.
      .filter((event) => !/favicon\.ico/i.test(event.params?.entry?.url ?? ''))
      .map((event) => event.params?.exceptionDetails?.text ?? event.params?.entry?.text ?? event.method)
    check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '))

    console.log(JSON.stringify({ fps, heapMb, checks, failures }, null, 2))
    if (failures.length) process.exitCode = 1
  } finally {
    chrome.kill()
    if (vite) vite.kill()
    await sleep(300)
    try { rmSync(profile, { recursive: true, force: true }) } catch {}
  }
}

main().catch((error) => {
  console.error(error.stack ?? String(error))
  process.exitCode = 1
})
