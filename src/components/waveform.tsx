// waveform.tsx - the DS-style source display: peaks, live wave, playhead, click to seek. One audio
// control for the beta bench: no second panel with the same transport.
import { useEffect, useRef } from 'react'
import type { AudioEngine } from '../lib/audio'

export function Waveform({ engine }: { engine: AudioEngine }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let raf = 0
    const draw = () => {
      const cv = ref.current
      if (cv) {
        const w = Math.max(1, cv.clientWidth), h = Math.max(1, cv.clientHeight), dpr = Math.min(2, window.devicePixelRatio || 1)
        if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
          cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
        }
        const g = cv.getContext('2d')!
        g.setTransform(dpr, 0, 0, dpr, 0, 0)
        g.clearRect(0, 0, w, h)
        g.fillStyle = '#0d0f13'; g.fillRect(0, 0, w, h)
        g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1
        for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo((w * i) / 4, 0); g.lineTo((w * i) / 4, h); g.stroke() }
        g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke()

        const peaks = engine.peaks
        g.strokeStyle = 'rgba(190,198,214,0.55)'; g.lineWidth = 1
        g.beginPath()
        for (let i = 0; i < peaks.length; i++) {
          const x = (i / Math.max(1, peaks.length - 1)) * w
          const a = peaks[i] * (h * 0.46)
          g.moveTo(x, h / 2 - a); g.lineTo(x, h / 2 + a)
        }
        g.stroke()

        const wave = engine.waveform
        g.strokeStyle = '#9dff9a'; g.lineWidth = 1.2; g.beginPath()
        for (let i = 0; i < wave.length; i++) {
          const x = (i / Math.max(1, wave.length - 1)) * w
          const y = h / 2 - wave[i] * (h * 0.45)
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y)
        }
        g.stroke()

        if (engine.duration > 0) {
          const x = Math.max(0, Math.min(1, engine.currentTime / engine.duration)) * w
          g.strokeStyle = '#ffb86b'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke()
        }
      }
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [engine])
  return (
    <canvas ref={ref} style={{ width: '100%', height: 76, marginTop: 8, borderRadius: 6, cursor: 'pointer' }}
      onClick={(e) => {
        if (engine.duration <= 0) return
        const r = e.currentTarget.getBoundingClientRect()
        engine.seek(((e.clientX - r.left) / r.width) * engine.duration)
      }} />
  )
}
