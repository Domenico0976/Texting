// Waveform.tsx — spectrum navigator for the audio dock.
// x1 always fits the whole track; zooming in stretches it. A time ruler
// with adaptive ticks sits above the spectrum and scrolls with it. The
// playhead follows the engine on its own rAF, but following never fights
// the user: any manual scroll or drag pauses follow until the Follow
// button (or a seek near the playhead) resumes it. States: idle / loading
// / ready / error.
import { useEffect, useRef, useState } from 'react'
import type { AudioEngine } from '../canvas/lib/audio'
import { Text } from './atoms'
import { Button, IconButton } from './Button'

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120]

export function Waveform({
  engine,
  status,
  error,
  name,
  time,
  duration,
  zoom,
  onZoom,
  onSeek,
  onUpload,
}: {
  engine: AudioEngine
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  name: string
  time: number
  duration: number
  zoom: number
  onZoom: (zoom: number) => void
  onSeek: (seconds: number) => void
  onUpload: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const rulerRef = useRef<HTMLCanvasElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const playheadRef = useRef<HTMLDivElement>(null)
  const drag = useRef(false)
  const [follow, setFollow] = useState(true)
  const followRef = useRef(true)
  followRef.current = follow

  const peaks = engine.peaks
  const buckets = peaks.length || 512
  const peaksRef = useRef(peaks)
  peaksRef.current = peaks
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const durationRef = useRef(duration)
  durationRef.current = duration
  const lastFrac = useRef(-1)

  // Paint the spectrum for a live fraction. Called from the rAF loop, so
  // the played/unplayed colours always track the playhead — in play and
  // after any seek — instead of lagging on the slow state tick.
  const paintSpectrum = (frac: number) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const width = canvas.clientWidth || 1
    const specH = 64
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--selection-solid').trim() || '#8b5cf6'
    const fg = getComputedStyle(document.documentElement).getPropertyValue('--muted-fg').trim() || '#71717a'
    const live = peaksRef.current
    const n = live.length || 512
    ctx.clearRect(0, 0, width, specH)
    const barW = width / n
    for (let i = 0; i < n; i += 1) {
      const v = live[i] ?? 0
      const h = Math.max(2, Math.round(v * (specH - 12)))
      const x = i * barW
      const y = (specH - h) / 2
      ctx.fillStyle = i / n <= frac ? accent : fg
      ctx.globalAlpha = i / n <= frac ? 0.95 : 0.45
      ctx.fillRect(x, y, Math.max(1, barW - 1), h)
    }
    ctx.globalAlpha = 1
  }

  // Size + ruler. Width at x1 = visible width (whole track fits); zoom
  // stretches it. The spectrum itself is painted by the rAF loop.
  useEffect(() => {
    const scroll = scrollRef.current
    const canvas = canvasRef.current
    const ruler = rulerRef.current
    if (!canvas || !ruler || !scroll || status !== 'ready' || !duration) return
    const draw = () => {
      const viewW = Math.max(1, scroll.clientWidth)
      const width = Math.round(viewW * zoomRef.current)
      const specH = 64
      const rulerH = 20
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      for (const [el, h] of [[ruler, rulerH], [canvas, specH]] as const) {
        el.width = Math.max(1, Math.round(width * dpr))
        el.height = Math.round(h * dpr)
        el.style.width = `${width}px`
        el.style.height = `${h}px`
      }
      // canvas backing store is dpr-scaled: paint in CSS pixels
      const ctx = canvas.getContext('2d')
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const rctx = ruler.getContext('2d')
      if (!rctx) return
      rctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      // ruler: adaptive tick step, at least 64px apart
      const pxPerSec = width / durationRef.current
      const step = TICK_STEPS.find((s) => s * pxPerSec >= 64) ?? 300
      const fg = getComputedStyle(document.documentElement).getPropertyValue('--muted-fg').trim() || '#71717a'
      rctx.clearRect(0, 0, width, rulerH)
      rctx.fillStyle = fg
      rctx.font = '10px ui-monospace, monospace'
      rctx.globalAlpha = 0.9
      for (let t = 0; t <= durationRef.current + 0.001; t += step) {
        const x = Math.round(t * pxPerSec) + 0.5
        rctx.fillRect(x, rulerH - 8, 1, 8)
        rctx.fillText(clock(t), x + 4, 12)
      }
      lastFrac.current = -1
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(scroll)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peaks, zoom, status, duration, engine])

  // Smooth playhead + live spectrum colours: both follow the engine
  // directly on the same frame. Auto-scroll only while follow is on and
  // the user is not dragging.
  useEffect(() => {
    if (status !== 'ready') return
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const head = playheadRef.current
      const scroll = scrollRef.current
      const canvas = canvasRef.current
      if (!head || !scroll || !canvas) return
      const frac = durationRef.current > 0 ? engine.currentTime / durationRef.current : 0
      head.style.transform = `translateX(${frac * canvas.clientWidth}px)`
      if (Math.abs(frac - lastFrac.current) * Math.max(1, canvas.clientWidth) > 1) {
        lastFrac.current = frac
        paintSpectrum(frac)
      }
      if (followRef.current && engine.isPlaying && !drag.current) {
        const x = frac * canvas.clientWidth
        if (x < scroll.scrollLeft || x > scroll.scrollLeft + scroll.clientWidth - 40) {
          scroll.scrollLeft = Math.max(0, x - 40)
        }
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, duration, engine])

  const seekFromEvent = (clientX: number) => {
    const canvas = canvasRef.current
    if (!canvas || !duration) return
    const rect = canvas.getBoundingClientRect()
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)))
    onSeek(frac * duration)
  }

  if (status === 'idle') {
    return (
      <div className="dock__wave dock__wave--empty" aria-label="Waveform, no audio">
        <Text variant="caption" tone="muted">
          No audio loaded. Upload a file to see the spectrum.
        </Text>
        <Button appearance="outline" size="sm" onClick={onUpload}>
          Upload audio
        </Button>
      </div>
    )
  }

  if (status === 'loading') {
    return (
      <div className="dock__wave dock__wave--empty" aria-label="Waveform, decoding" aria-busy="true">
        <span className="dock__spinner" aria-hidden="true" />
        <Text variant="caption" tone="muted">
          Decoding audio...
        </Text>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="dock__wave dock__wave--error" aria-label="Waveform, decode error">
        <Text variant="body-strong">{error ?? 'Could not decode this file'}</Text>
        <Text variant="caption" tone="muted">
          {name ? `${name} is not a readable audio file.` : 'This file cannot be decoded.'} Choose another file.
        </Text>
        <Button appearance="outline" size="sm" onClick={onUpload}>
          Choose another file
        </Button>
      </div>
    )
  }

  return (
    <div className="dock__wavewrap">
      <div className="dock__wavetoolbar">
        <Button
          appearance={follow ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => setFollow((v) => !v)}
          title={follow ? 'Following the playhead' : 'Playhead free — click to follow'}
        >
          {follow ? 'Following' : 'Follow'}
        </Button>
        <div className="dock__wavezoom">
          <IconButton icon="minus" label="Zoom waveform out" disabled={zoom <= 1} onClick={() => onZoom(Math.max(1, zoom / 2))} />
          <Text variant="caption" tone="muted">
            x{zoom}
          </Text>
          <IconButton icon="plus" label="Zoom waveform in" disabled={zoom >= 8} onClick={() => onZoom(Math.min(8, zoom * 2))} />
        </div>
      </div>
      <div
        ref={scrollRef}
        className="dock__wavescroll"
        role="slider"
        tabIndex={0}
        aria-label="Audio timeline. Arrow keys seek."
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${clock(time)} of ${clock(duration)}`}
        onScroll={() => {
          if (!drag.current && followRef.current) setFollow(false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault()
            const step = event.shiftKey ? 10 : 1
            onSeek(Math.min(duration, Math.max(0, time + (event.key === 'ArrowRight' ? step : -step))))
          } else if (event.key === 'Home') {
            event.preventDefault()
            onSeek(0)
          } else if (event.key === 'End') {
            event.preventDefault()
            onSeek(duration)
          }
        }}
      >
        <div className="dock__wavecanvas">
          <canvas ref={rulerRef} className="dock__ruler" aria-hidden="true" />
          <canvas
            ref={canvasRef}
            className="dock__spectrum"
            aria-label="Audio spectrum"
            onPointerDown={(event) => {
              drag.current = true
              event.currentTarget.setPointerCapture(event.pointerId)
              seekFromEvent(event.clientX)
            }}
            onPointerMove={(event) => {
              if (drag.current) seekFromEvent(event.clientX)
            }}
            onPointerUp={() => {
              drag.current = false
            }}
          />
          <div ref={playheadRef} className="dock__playhead" aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}
