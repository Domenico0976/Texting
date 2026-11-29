// audio-dock.tsx - the bottom dock of the beta bench, in the shape of the DS workspace but with the
// dev look: transport, waveform, timeline (ruler + clip + playhead, click to seek), presets rail.
import { useEffect, useRef, useState } from 'react'
import { AudioEngine, type CellAudioConfig, type CellAudioDebug } from '../lib/audio'
import { devPresets } from '../lib/dev-presets'
import { Waveform } from './waveform'

const pv = '#8b5cf6'
const box: React.CSSProperties = {
  position: 'relative', width: '100%', flex: 'none', zIndex: 19,
  background: 'rgba(14,15,20,0.96)', color: '#e9e9ee', borderTop: '1px solid rgba(255,255,255,0.12)',
  font: '12px system-ui', backdropFilter: 'blur(14px)',
}
const btn: React.CSSProperties = {
  background: '#1c1e26', color: '#e9e9ee', border: '1px solid #343845', borderRadius: 6,
  padding: '3px 8px', font: '11px system-ui', cursor: 'pointer',
}
const mono: React.CSSProperties = { font: '10px ui-monospace, SFMono-Regular, Menlo, monospace', color: '#8b8f9a' }

export default function AudioDock({ engine, config, debug, levelMods, onSelectLevel, showLevels = true }: {
  engine: AudioEngine
  config: CellAudioConfig
  debug: CellAudioDebug | null
  levelMods: Record<string, number>
  onSelectLevel: (id: string) => void
  showLevels?: boolean
}) {
  const [open, setOpen] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [ready, setReady] = useState(false)
  const [clock, setClock] = useState({ cur: 0, dur: 0 })
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  useEffect(() => {
    const id = window.setInterval(() => {
      setPlaying(engine.isPlaying)
      setReady(engine.ready)
      setClock({ cur: engine.currentTime ?? 0, dur: engine.duration ?? 0 })
    }, 180)
    return () => window.clearInterval(id)
  }, [engine])

  const pickFile = async (file?: File) => {
    if (!file) return
    setError('')
    try {
      await engine.loadFile(file)
      engine.play()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const seekTo = (clientX: number) => {
    const el = stripRef.current
    if (!el || engine.duration <= 0) return
    const r = el.getBoundingClientRect()
    engine.seek(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * engine.duration)
  }

  const duration = clock.dur > 0 ? clock.dur : 0
  const frac = duration > 0 ? Math.max(0, Math.min(1, clock.cur / duration)) : 0
  const preset = devPresets.find((p) => p.id === (config.devPreset ?? 'Bass')) ?? devPresets[0]

  return (
    <div style={box}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderBottom: open ? '1px solid rgba(255,255,255,0.06)' : 'none' }}>
        <button style={{ ...btn, padding: '2px 7px' }} title={open ? 'Collapse the dock' : 'Open the dock'}
          onClick={() => setOpen((v) => !v)}>{open ? '▾' : '▴'}</button>
        <span style={{ fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: '#9a9aa5' }}>Audio</span>
        <span style={{ ...mono, color: pv }}>{preset.id}</span>
        <span style={mono}>{clock.cur.toFixed(2)} / {clock.dur.toFixed(2)} s</span>
        <button style={btn} onClick={() => fileRef.current?.click()}>Load</button>
        <button style={{ ...btn, minWidth: 54 }} disabled={!ready}
          onClick={() => (playing ? engine.pause() : engine.play())}>{playing ? 'Pause' : 'Play'}</button>
        <span style={{ ...mono, color: error ? '#f87171' : ready ? '#8ee6a5' : '#fbbf24' }}>
          {error ? 'error' : ready ? 'ready' : 'no audio'}
        </span>
        <span style={{ flex: 1 }} />
      </div>
      <input ref={fileRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg" hidden
        onChange={(e) => { void pickFile(e.target.files?.[0]); e.currentTarget.value = '' }} />

      {open && (
        <div style={{ padding: '6px 12px 10px' }}>
          <Waveform engine={engine} />
          {error && <div style={{ marginTop: 4, fontSize: 10, color: '#f87171' }}>{error}</div>}

          {/* timeline: a ruler, one audio clip and the playhead; click or drag to seek */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'stretch', marginTop: 6 }}>
            <div style={{ width: 54, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <span style={{ ...mono, color: '#9a9aa5' }}>AUDIO</span>
              <span style={{ ...mono, fontSize: 9 }}>{duration > 0 ? `${duration.toFixed(1)} s` : '—'}</span>
            </div>
            <div ref={stripRef} style={{ flex: 1, position: 'relative', height: 34, cursor: duration > 0 ? 'pointer' : 'default' }}
              onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); seekTo(e.clientX) }}
              onPointerMove={(e) => { if (dragging.current) seekTo(e.clientX) }}
              onPointerUp={(e) => { dragging.current = false; try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* released */ } }}>
              {/* ruler ticks */}
              <div style={{ position: 'absolute', inset: '0 0 auto 0', height: 10 }}>
                {[0, 0.25, 0.5, 0.75, 1].map((f) => (
                  <span key={f} style={{ position: 'absolute', left: `${f * 100}%`, transform: 'translateX(-50%)', font: '9px ui-monospace, monospace', color: '#6f7380' }}>
                    {duration > 0 ? `${(duration * f).toFixed(1)}` : ''}
                  </span>
                ))}
              </div>
              {/* the loaded source as one clip spanning the track */}
              <div style={{ position: 'absolute', left: 0, right: 0, top: 14, height: 16, borderRadius: 4, background: 'rgba(139,92,246,0.16)', border: '1px solid rgba(139,92,246,0.45)', display: 'flex', alignItems: 'center', padding: '0 6px' }}>
                <span style={{ ...mono, color: '#cfcfe0' }}>{ready ? 'source' : 'empty'} · {preset.id}</span>
              </div>
              {/* playhead */}
              <div style={{ position: 'absolute', top: 10, bottom: 0, left: `${frac * 100}%`, width: 1.5, background: '#ffb86b' }} />
            </div>
          </div>

          {/* modulation track of the active level: a clip per modulation, live state from the debug
              payload. These clips are not time-based: they say which parameters this level owns. */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'stretch', marginTop: 6 }}>
            <div style={{ width: 54, display: 'flex', alignItems: 'center' }}>
              <span style={{ ...mono, color: '#9a9aa5' }}>MODS</span>
            </div>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 2 }}>
              {(() => {
                const liveOf = (id: string) => (debug?.modulations ?? []).find((d) => d.id === id)
                const clips = [
                  { id: 'm0', tag: 'base', target: 'cell.size', source: config.reactTo, live: liveOf('m0'), enabled: true, base: true },
                  ...(config.modulations ?? []).map((m) => ({
                    id: m.id,
                    tag: m.enabled === false ? 'off' : 'mod',
                    target: typeof m.target === 'string' ? m.target : `${m.target.effect}.${m.target.param}`,
                    source: m.source,
                    live: liveOf(m.id),
                    enabled: m.enabled !== false,
                    base: false,
                  })),
                ]
                return clips.map((c) => (
                  <div key={c.id} style={{
                    flex: 'none', minWidth: 118, padding: '3px 7px', borderRadius: 4,
                    background: c.enabled ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.02)',
                    border: `1px solid ${c.live?.applied ? 'rgba(139,92,246,0.55)' : 'rgba(255,255,255,0.1)'}`,
                    display: 'flex', alignItems: 'center', gap: 6,
                  }} title={`${c.id} · ${c.source} → ${c.target}`}>
                    <span style={{ ...mono, color: c.enabled ? '#cfcfd8' : '#6f7380' }}>{c.tag}</span>
                    <span style={{ flex: 1, fontSize: 11, color: '#a9adb9', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.target.replace('cell.', '')}
                    </span>
                    <span style={{ ...mono, color: c.live?.applied ? '#8ee6a5' : '#6f7380' }}>●</span>
                    <span style={{ ...mono, color: c.live?.applied ? '#c9b8ff' : '#6f7380' }}>
                      {c.live && c.live.applied ? (c.base ? c.live.amount.toFixed(2) : c.live.delta.toFixed(2)) : '—'}
                    </span>
                  </div>
                ))
              })()}
            </div>
          </div>

          {/* T64: the Levels module in the shell owns the roster; hide this duplicate when mounted there. */}
          {showLevels && <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
            <span style={{ ...mono, textTransform: 'uppercase', letterSpacing: 0.5, width: 54 }}>Levels</span>
            <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 2, flex: 1, minWidth: 0 }}>
              {devPresets.map((p) => {
                const active = p.id === preset.id
                return (
                  <button key={p.id} style={{
                    ...btn, flex: 'none', borderColor: active ? pv : '#343845',
                    background: active ? 'rgba(139,92,246,0.22)' : '#1c1e26', color: active ? '#e9e9ee' : '#a9adb9',
                  }} title={`${p.verb}${p.wired ? '' : ' · not wired'} — its React-to is independent`}
                    onClick={() => onSelectLevel(p.id)}>
                    {p.id}<span style={{ ...mono, marginLeft: 5 }}>{p.verb}</span>
                    {(levelMods[p.id] ?? 0) > 0 && (
                      <span style={{ ...mono, marginLeft: 5, color: '#c9b8ff' }} title={`${levelMods[p.id]} modulations on this level`}>
                        ·{levelMods[p.id]}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>}
        </div>
      )}
    </div>
  )
}
