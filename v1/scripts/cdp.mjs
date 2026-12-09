// cdp.mjs — one Chrome DevTools Protocol client for the probe scripts.
//
//   const cdp = await connectPage({ match: (t) => t.url.includes('localhost') })
//   await cdp.navigate('http://localhost:5199/?fieldProbe=1')
//   const value = await cdp.run('return window.__shapeFieldDebug')
//   await cdp.screenshot(file, clip)
//   cdp.close()
//
// A probe that launches its own Chrome (as11-probe) uses `Cdp.open` on the browser endpoint and
// `cdp.session(targetId)` for a flattened page session.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export class Cdp {
  constructor(ws) {
    this.ws = ws
    this.id = 0
    this.pending = new Map()
    this.events = []
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id) {
        const item = this.pending.get(message.id)
        if (!item) return
        this.pending.delete(message.id)
        if (message.error) item.reject(new Error(`${item.method}: ${message.error.message}`))
        else item.resolve(message.result)
      } else {
        this.events.push(message)
      }
    })
  }

  /** Open a websocket and wrap it. `url` is a page's or the browser's webSocketDebuggerUrl. */
  static async open(url) {
    const ws = new WebSocket(url)
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true })
      ws.addEventListener('error', reject, { once: true })
    })
    return new Cdp(ws)
  }

  send(method, params = {}, sessionId) {
    const id = ++this.id
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`timeout ${method}`))
      }, 60000)
      this.pending.set(id, {
        method,
        resolve: (value) => { clearTimeout(timer); resolve(value) },
        reject: (error) => { clearTimeout(timer); reject(error) },
      })
      const message = { id, method, params }
      if (sessionId) message.sessionId = sessionId
      this.ws.send(JSON.stringify(message))
    })
  }

  /** Raw evaluate; throws the page exception instead of returning it. */
  async evaluate(expression, { awaitPromise = false, sessionId } = {}) {
    const result = await this.send('Runtime.evaluate', {
      expression, awaitPromise, returnByValue: true, userGesture: true,
    }, sessionId)
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'evaluate failed')
    }
    return result.result?.value
  }

  /** Run a function body as an async IIFE and return its value (the probe shorthand). */
  run(body) {
    return this.evaluate(`(async()=>{${body}})()`, { awaitPromise: true })
  }

  /** A flattened page session with the same send/evaluate/waitFor shape as the browser client. */
  session(sessionId) {
    return {
      send: (method, params = {}) => this.send(method, params, sessionId),
      evaluate: (expression, awaitPromise = false) => this.evaluate(expression, { awaitPromise, sessionId }),
      waitFor: (expression, timeoutMs = 15000) => this.waitForExpression(expression, timeoutMs, sessionId),
    }
  }

  /** Poll `check` (a function, sync or async) until it returns a truthy value. */
  async waitFor(check, timeoutMs = 30000, what = 'condition') {
    const end = Date.now() + timeoutMs
    let value
    while (Date.now() < end) {
      value = await check()
      if (value) return value
      await sleep(150)
    }
    throw new Error(`wait failed: ${what} — last ${JSON.stringify(value)}`)
  }

  /** Poll a page expression as a boolean (probe scripts that pass strings). */
  async waitForExpression(expression, timeoutMs = 15000, sessionId) {
    const end = Date.now() + timeoutMs
    while (Date.now() < end) {
      if (await this.evaluate(`Boolean(${expression})`, { sessionId })) return true
      await sleep(120)
    }
    return false
  }

  /** Navigate the page and wait for `complete`. */
  async navigate(url, { timeoutMs = 20000 } = {}) {
    await this.send('Page.enable')
    await this.send('Page.navigate', { url })
    await this.waitFor(
      () => this.evaluate('document.readyState === "complete" && !!document.body'),
      timeoutMs,
      `page load ${url}`,
    )
  }

  /** Capture the page (or a clip) as PNG and return its path, size and sha. */
  async screenshot(file, clip) {
    const shot = await this.send('Page.captureScreenshot', clip ? { format: 'png', clip } : { format: 'png' })
    const buffer = Buffer.from(shot.data, 'base64')
    const filePath = path.resolve(file)
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, buffer)
    const sha = createHash('sha256').update(buffer).digest('hex')
    return { file: filePath, bytes: buffer.length, sha }
  }

  close() {
    try { this.ws.close() } catch { /* already closed */ }
  }
}

/** Connect to a page target on the CDP host (already launched by cdp-run or the caller). */
export async function connectPage({
  host = `http://127.0.0.1:${process.env.CDP_PORT || 9222}`,
  match = () => true,
} = {}) {
  const list = await (await fetch(host + '/json/list')).json()
  const page = list.find((target) => target.type === 'page' && match(target))
  if (!page) throw new Error(`no matching page on the CDP endpoint ${host}`)
  const cdp = await Cdp.open(page.webSocketDebuggerUrl)
  await cdp.send('Runtime.enable')
  return cdp
}
