// cdp-run.mjs — T154: run a probe from a clean machine with one command.
//
// Ensures the dev server answers (starting it with a log file if needed), ensures a Chrome/CDP page
// exists (launching headless Chrome with a throwaway profile if needed), runs the probe script, then
// closes the browser only if this command started it. The dev server is left running.
//
//   node scripts/cdp-run.mjs scripts/parity-wrap.mjs run
//   npm run probe:wrap
//
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')
const ORIGIN = process.env.V1_ORIGIN || 'http://localhost:5199'
// Vite may bind 127.0.0.1 or ::1 depending on the launcher; a health check passes on either.
const HEALTHS = [ORIGIN, 'http://127.0.0.1:5199', 'http://[::1]:5199']
const PORT = Number(process.env.V1_CDP_PORT || process.env.CDP_PORT || 9222)
const OUT = process.env.V1_PROBE_OUT || path.join(os.tmpdir(), 'opencode')

const target = process.argv[2]
if (!target) {
  console.error('usage: node scripts/cdp-run.mjs <probe.mjs> [args...]')
  process.exit(2)
}
const script = path.resolve(root, target)
if (!fs.existsSync(script)) {
  console.error(`[cdp-run] probe not found: ${script}`)
  process.exit(2)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const reachable = async (url, timeoutMs = 1500) => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    return response.ok
  } catch {
    return false
  }
}
const reachableAny = async () => (await Promise.all(HEALTHS.map((url) => reachable(url)))).some(Boolean)
const tail = (file, lines = 12) => {
  try {
    return fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).slice(-lines).join('\n')
  } catch {
    return '(no log)'
  }
}

// 1. dev server: health check, start with a log when missing
if (!(await reachableAny())) {
  fs.mkdirSync(OUT, { recursive: true })
  const log = path.join(OUT, 'v1-dev.log')
  const errLog = path.join(OUT, 'v1-dev.err.log')
  console.log(`[cdp-run] dev server down, starting it (log: ${log})`)
  // Start-Process detaches from this Node process; a plain detached spawn dies with the job on Windows.
  const ps = [
    `Start-Process -WindowStyle Hidden -WorkingDirectory '${root.replace(/'/g, "''")}'`,
    `-FilePath 'npm.cmd' -ArgumentList 'run','dev','--','--port','5199','--strictPort'`,
    `-RedirectStandardOutput '${log}' -RedirectStandardError '${errLog}'`,
  ].join(' ')
  spawn('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'ignore', windowsHide: true }).unref()
  const deadline = Date.now() + 30000
  while (Date.now() < deadline && !(await reachableAny())) await sleep(400)
  if (!(await reachableAny())) {
    console.error(`[cdp-run] dev server did not start. Tail of ${log}:\n${tail(log)}\n${tail(errLog)}`)
    process.exit(1)
  }
}

// 2. browser: reuse a live CDP endpoint, otherwise launch headless Chrome on the origin
const cdpPages = async () => {
  try {
    const response = await fetch(`http://127.0.0.1:${PORT}/json/list`, { signal: AbortSignal.timeout(1200) })
    return (await response.json()).filter((targetInfo) => targetInfo.type === 'page')
  } catch {
    return []
  }
}
let launched = null
if ((await cdpPages()).length === 0) {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    path.join(process.env.LOCALAPPDATA ?? '', 'Google/Chrome/Application/chrome.exe'),
  ].filter(Boolean)
  const chrome = candidates.find((file) => fs.existsSync(file))
  if (!chrome) {
    console.error('[cdp-run] Chrome not found; set CHROME_PATH or start a CDP browser on port ' + PORT)
    process.exit(1)
  }
  const profile = path.join(OUT, `chrome-probe-${process.pid}`)
  console.log(`[cdp-run] launching headless Chrome on :${PORT} (profile ${profile})`)
  launched = spawn(chrome, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--enable-unsafe-webgpu',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,900',
    ORIGIN,
  ], { stdio: 'ignore', windowsHide: true })
  const deadline = Date.now() + 20000
  while (Date.now() < deadline && (await cdpPages()).length === 0) await sleep(300)
  if ((await cdpPages()).length === 0) {
    console.error('[cdp-run] Chrome CDP did not come up on :' + PORT)
    cleanup(launched, profile)
    process.exit(1)
  }
}

// 3. probe
console.log(`[cdp-run] ${path.relative(root, script)} ${process.argv.slice(3).join(' ')}`.trim())
const code = await new Promise((resolve) => {
  const child = spawn(process.execPath, [script, ...process.argv.slice(3)], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, CDP_PORT: String(PORT), V1_ORIGIN: ORIGIN },
  })
  child.on('exit', (exitCode) => resolve(exitCode ?? 1))
})

if (launched) cleanup(launched, path.join(OUT, `chrome-probe-${process.pid}`))
process.exit(code)

function cleanup(browser, profile) {
  if (!browser || browser.exitCode !== null) return
  // Chrome spawns renderer children; /T kills the tree.
  spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }) } catch { /* still locked */ }
}
