// AS-07 prototype — source-specific Reactivity panel. Gallery only, mock data.
// Not wired to the engine and not mounted in the editor: AS-10 implements the
// agreed version in the dock. The point here is the information architecture:
// one panel, one source at a time, Depth from AS-06 and a source preview.
import { useEffect, useRef, useState } from 'react'
import { Badge, Divider, Spinner, Text } from '../ui/atoms'
import { Button } from '../ui/Button'
import { Checkbox, Segmented, Slider } from '../ui/Controls'
import { ValueInput } from '../ui/ValueInput'

type SourceId = 'BPM' | 'Pulse' | 'Snap & Hold' | 'dB' | 'Bass' | 'Spectral'
type PreviewState = 'Live' | 'No audio' | 'Loading' | 'Error'
type Curve = 'linear' | 'exp' | 'spring'

const SOURCES: SourceId[] = ['BPM', 'Pulse', 'Snap & Hold', 'dB', 'Bass', 'Spectral']
const isSource = (value: string | null): value is SourceId => value !== null && SOURCES.includes(value as SourceId)
const DIVISIONS = ['1/1', '1/2', '1/4', '1/8', '1/16']
const DIVISION_BEATS: Record<string, number> = { '1/1': 4, '1/2': 2, '1/4': 1, '1/8': 0.5, '1/16': 0.25 }

const SOURCE_NOTE: Record<SourceId, string> = {
  BPM: 'The tempo grid replaces the envelope. Division is the trim; phase is anchored at play/seek.',
  Pulse: 'Attack triggers, sustain fills. The preset owns the envelope; you trim the gate.',
  'Snap & Hold': 'A trigger samples the level and holds it. A new trigger replaces the value.',
  dB: 'Whole-track loudness. The band is idle and the analysis owns the response.',
  Bass: 'Fixed 20–500 Hz body. The band is analysis-owned; no frequency controls here.',
  Spectral: 'The custom band is only shown for Spectral. The analysis owns the detector.',
}

const PULSE_PRESETS: Record<string, { attack: number; sustain: number; release: number }> = {
  default: { attack: 0.82, sustain: 0.55, release: 140 },
  punchy: { attack: 0.95, sustain: 0.35, release: 90 },
  soft: { attack: 0.65, sustain: 0.9, release: 220 },
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))
const fract = (value: number): number => value - Math.floor(value)
const base = 0.35

function sourceAt(source: SourceId, seconds: number, options: {
  bpm: number
  division: string
  snapTrigger: 'BPM' | 'dB'
  snapDivision: string
}): number {
  if (source === 'BPM') {
    const beat = seconds * (options.bpm / 60)
    const span = DIVISION_BEATS[options.division] ?? 1
    return Math.exp(-fract(beat / span) * 5)
  }
  if (source === 'Pulse') {
    return Math.exp(-fract(seconds * 2.2) * 6)
  }
  if (source === 'Snap & Hold') {
    if (options.snapTrigger === 'dB') return 0.35 + 0.25 * Math.sin(seconds * 2.4)
    const span = DIVISION_BEATS[options.snapDivision] ?? 0.5
    return fract(seconds / span) < 0.18 ? 1 : 0.15
  }
  if (source === 'dB') {
    return clamp01(0.45 + 0.22 * Math.sin(seconds * 1.7) + 0.1 * Math.sin(seconds * 4.3 + 1))
  }
  if (source === 'Bass') {
    return clamp01(0.48 + 0.3 * Math.sin(seconds * 4.2) + 0.1 * Math.sin(seconds * 9.1))
  }
  return clamp01(0.38 + 0.25 * Math.sin(seconds * 2.3 + 0.4) + 0.12 * Math.sin(seconds * 7.4 + 2))
}

function MiniBar({ value, label }: { value: number; label: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <Text variant="caption" tone="muted">{label}</Text>
        <Text variant="value">{value.toFixed(2)}</Text>
      </div>
      <div style={{ height: 6, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }}>
        <div style={{ width: `${value * 100}%`, height: '100%', background: 'var(--selection-solid)' }} />
      </div>
    </div>
  )
}

function DivisionGrid({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 4 }}>
      {DIVISIONS.map((division) => (
        <button
          key={division}
          type="button"
          className={`preset-chip${division === value ? ' preset-chip--active' : ''}`}
          aria-pressed={division === value}
          onClick={() => onChange(division)}
          style={{ justifyContent: 'center' }}
        >
          {division}
        </button>
      ))}
    </div>
  )
}

function DepthControl({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const min = -0.6
  const max = 0.6
  const pct = ((value - min) / (max - min)) * 100
  const center = 50
  const left = Math.min(pct, center)
  const width = Math.abs(pct - center)
  const end = clamp01(base + value)
  return (
    <div className="dock-pop__card" aria-label="Depth">
      <div className="dock-pop__cardhead">
        <Text variant="body-strong">Depth</Text>
        <Badge tone="accent">signed</Badge>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Text variant="caption" tone="muted">−</Text>
        <div style={{ position: 'relative', flex: 1, height: 34 }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 14, height: 6, borderRadius: 999, background: 'var(--border)' }} />
          <div style={{ position: 'absolute', left: `${left}%`, width: `${width}%`, top: 14, height: 6, borderRadius: 999, background: 'var(--selection-solid)' }} />
          <div style={{ position: 'absolute', left: '50%', top: 8, height: 18, width: 1, background: 'var(--muted-fg)' }} />
          <div style={{ position: 'absolute', left: `${pct}%`, top: 7, width: 12, height: 20, marginLeft: -6, borderRadius: 4, background: 'var(--fg)', border: '2px solid var(--bg)' }} />
          <input
            type="range"
            min={min}
            max={max}
            step={0.01}
            value={value}
            aria-label="Depth"
            onChange={(event) => onChange(Number(event.target.value))}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }}
          />
        </div>
        <Text variant="caption" tone="muted">+</Text>
        <ValueInput value={value} min={min} max={max} step={0.01} label="Depth value" width={56} onChange={onChange} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <Text variant="caption" tone="muted">base {base.toFixed(2)} → {end.toFixed(2)}</Text>
        <Text variant="caption" tone="muted">0 = no modulation</Text>
      </div>
    </div>
  )
}

export function ReactivityPrototype() {
  const [source, setSource] = useState<SourceId>(() => {
    const requested = new URLSearchParams(window.location.search).get('source')
    return isSource(requested) ? requested : 'BPM'
  })
  const [status, setStatus] = useState<PreviewState>('Live')
  const [playing, setPlaying] = useState(true)
  const [depth, setDepth] = useState(0.4)
  const [curve, setCurve] = useState<Curve>('linear')
  const [glide, setGlide] = useState(0.2)
  const [phase, setPhase] = useState(0.18)
  const [division, setDivision] = useState('1/4')
  const [manual, setManual] = useState(false)
  const [bpm, setBpm] = useState(124)
  const [pulsePreset, setPulsePreset] = useState('default')
  const [gate, setGate] = useState(0.05)
  const [snapTrigger, setSnapTrigger] = useState<'BPM' | 'dB'>('BPM')
  const [snapDivision, setSnapDivision] = useState('1/8')
  const [snapGate, setSnapGate] = useState(0.2)
  const [hold, setHold] = useState(250)
  const [bandLo, setBandLo] = useState(80)
  const [bandHi, setBandHi] = useState(500)
  const [enabled, setEnabled] = useState(true)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (status !== 'Live' || !playing) return
    let raf = 0
    const tick = (now: number) => {
      setPhase((now % 4000) / 4000)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [status, playing])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height
    const styles = getComputedStyle(document.documentElement)
    const color = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback
    const background = color('--canvas-backdrop', '#0b0d12')
    const border = color('--border', '#2a2d36')
    const muted = color('--muted-fg', '#71717a')
    const sourceColor = color('--selection-solid', '#8b5cf6')
    const targetColor = color('--fg', '#f4f4f5')
    const danger = color('--destructive', '#ef4444')
    const pad = 22
    const plotW = w - pad * 2
    const plotH = h - pad * 2
    const y = (value: number) => pad + (1 - clamp01(value)) * plotH

    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = background
    ctx.fillRect(0, 0, w, h)

    ctx.strokeStyle = border
    ctx.lineWidth = 1
    ctx.globalAlpha = 0.65
    for (let i = 0; i <= 4; i++) {
      const gy = pad + (plotH * i) / 4
      ctx.beginPath()
      ctx.moveTo(pad, gy)
      ctx.lineTo(w - pad, gy)
      ctx.stroke()
    }
    for (let i = 0; i <= 8; i++) {
      const gx = pad + (plotW * i) / 8
      ctx.beginPath()
      ctx.moveTo(gx, pad)
      ctx.lineTo(gx, h - pad)
      ctx.stroke()
    }
    ctx.globalAlpha = 1

    if (status !== 'Live') {
      ctx.fillStyle = status === 'Error' ? danger : muted
      ctx.font = '12px Inter, sans-serif'
      ctx.fillText(status === 'No audio' ? 'No audio loaded — settings stay put' : status === 'Loading' ? 'Analysing audio…' : 'Audio engine error — retry the source', pad, h / 2)
      return
    }

    ctx.setLineDash([4, 5])
    ctx.strokeStyle = muted
    ctx.globalAlpha = 0.8
    ctx.beginPath()
    ctx.moveTo(pad, y(base))
    ctx.lineTo(w - pad, y(base))
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1

    const samples = 180
    ctx.beginPath()
    for (let i = 0; i <= samples; i++) {
      const u = i / samples
      const value = sourceAt(source, u * 4, { bpm, division, snapTrigger, snapDivision })
      const px = pad + u * plotW
      if (i === 0) ctx.moveTo(px, y(value))
      else ctx.lineTo(px, y(value))
    }
    ctx.strokeStyle = sourceColor
    ctx.lineWidth = 1.5
    ctx.globalAlpha = 0.75
    ctx.stroke()
    ctx.globalAlpha = 1

    ctx.beginPath()
    for (let i = 0; i <= samples; i++) {
      const u = i / samples
      const value = clamp01(base + depth * sourceAt(source, u * 4, { bpm, division, snapTrigger, snapDivision }))
      const px = pad + u * plotW
      if (i === 0) ctx.moveTo(px, y(value))
      else ctx.lineTo(px, y(value))
    }
    ctx.strokeStyle = targetColor
    ctx.lineWidth = 2.5
    ctx.stroke()

    const px = pad + phase * plotW
    ctx.strokeStyle = muted
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(px, pad)
    ctx.lineTo(px, h - pad)
    ctx.stroke()
    ctx.fillStyle = targetColor
    ctx.beginPath()
    ctx.arc(px, y(clamp01(base + depth * sourceAt(source, phase * 4, { bpm, division, snapTrigger, snapDivision }))), 4, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = muted
    ctx.font = '10px Inter, sans-serif'
    ctx.fillText('4 s', w - pad - 20, h - 6)
    ctx.fillText('1', pad - 4, pad + 4)
    ctx.fillText('0', pad - 4, h - pad + 3)
  }, [source, depth, status, phase, bpm, division, snapTrigger, snapDivision])

  const pulse = PULSE_PRESETS[pulsePreset] ?? PULSE_PRESETS.default
  const signal = sourceAt(source, phase * 4, { bpm, division, snapTrigger, snapDivision })
  const effective = clamp01(base + depth * signal)

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        border: '1px solid var(--border)',
        borderRadius: 12,
        background: 'var(--card)',
        overflow: 'hidden',
        maxWidth: 980,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '12px 16px' }}>
        <Text variant="subtitle">Reactivity</Text>
        <Text variant="caption" tone="muted">/</Text>
        <Text variant="subtitle">{source}</Text>
        <Badge tone="accent">PROTOTYPE</Badge>
        <span style={{ flex: 1 }} />
        <Text variant="caption" tone="muted">Preview state</Text>
        <Segmented
          value={status}
          options={['Live', 'No audio', 'Loading', 'Error']}
          label="Preview state"
          onChange={(value) => setStatus(value as PreviewState)}
        />
      </div>
      <Divider />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', minWidth: 0 }}>
        <aside style={{ width: 168, flex: 'none', borderRight: '1px solid var(--border)', padding: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Text variant="label" tone="muted">Sources</Text>
          {SOURCES.map((item) => (
            <button
              key={item}
              type="button"
              className={`preset-row${item === source ? ' preset-row--active' : ''}`}
              aria-pressed={item === source}
              onClick={() => setSource(item)}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item}</span>
              {item === source ? <span aria-hidden="true">✓</span> : null}
              {item === source ? <span className="preset-row__bar" aria-hidden="true" /> : null}
            </button>
          ))}
          <Divider />
          <Text variant="caption" tone="muted">Only the selected source is shown. No disabled duplicate list.</Text>
        </aside>

        <div style={{ flex: 1, minWidth: 0, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="dock-pop__card">
            <div className="dock-pop__cardhead">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Text variant="body-strong">Source preview</Text>
                {status === 'Loading' ? <Spinner size={14} /> : null}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Badge>{status.toUpperCase()}</Badge>
                <Button appearance="secondary" size="sm" onClick={() => setPlaying((value) => !value)}>
                  {playing ? 'Pause' : 'Play'}
                </Button>
              </div>
            </div>
            <canvas
              ref={canvasRef}
              width={900}
              height={170}
              style={{ display: 'block', width: '100%', height: 170, borderRadius: 8, border: '1px solid var(--border)' }}
              role="img"
              aria-label={`${source} source curve and effective parameter curve`}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Text variant="caption" tone="muted"><span style={{ color: 'var(--selection-solid)' }}>━</span> source</Text>
              <Text variant="caption" tone="muted"><span style={{ color: 'var(--fg)' }}>━</span> effective parameter</Text>
              <span style={{ flex: 1 }} />
              <Text variant="caption" tone="muted">base {base.toFixed(2)} · now {effective.toFixed(2)}</Text>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
            <DepthControl value={depth} onChange={setDepth} />
            <div className="dock-pop__card" aria-label="Response">
              <div className="dock-pop__cardhead">
                <Text variant="body-strong">Response</Text>
                <Text variant="value">{glide.toFixed(2)} glide</Text>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Text variant="caption" tone="muted">Curve</Text>
                <Segmented value={curve} options={['linear', 'exp', 'spring']} label="Curve" onChange={(value) => setCurve(value as Curve)} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Text variant="caption" tone="muted">Glide</Text>
                <Slider value={glide} min={0} max={1} step={0.01} showValue={false} width="fill" label="Glide" onChange={setGlide} />
                <Text variant="value">{glide.toFixed(2)}</Text>
              </div>
              <Text variant="caption" tone="muted">Sensitivity stays on the row; analysis owns attack/release.</Text>
            </div>
          </div>

          {source === 'BPM' ? (
            <div className="dock-pop__card" aria-label="BPM">
              <div className="dock-pop__cardhead">
                <Text variant="body-strong">BPM</Text>
                <Badge>{manual ? 'MANUAL' : 'DETECTED'}</Badge>
              </div>
              <DivisionGrid value={division} onChange={setDivision} label="BPM division" />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Checkbox checked={manual} onChange={setManual} label="Manual BPM" />
                <Text variant="caption" tone="muted">Manual</Text>
                {manual ? (
                  <ValueInput value={bpm} min={20} max={400} step={1} label="Manual BPM" width={70} onChange={setBpm} />
                ) : (
                  <Text variant="value">{bpm} BPM</Text>
                )}
                <span style={{ flex: 1 }} />
                <Text variant="caption" tone="muted">confidence {manual ? '1.00' : '0.72'}</Text>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Text variant="caption" tone="muted">phase</Text>
                <div style={{ position: 'relative', flex: 1, height: 5, borderRadius: 999, background: 'var(--border)' }}>
                  <div style={{ position: 'absolute', left: `${phase * 100}%`, top: -4, width: 12, height: 12, marginLeft: -6, borderRadius: 999, background: 'var(--selection-solid)' }} />
                </div>
                <Text variant="value">{phase.toFixed(2)}</Text>
              </div>
              <Text variant="caption" tone="muted">Phase anchors at play/seek. No downbeat detection; swing/quantize are out of V1.</Text>
            </div>
          ) : null}

          {source === 'Pulse' ? (
            <div className="dock-pop__card" aria-label="Pulse">
              <div className="dock-pop__cardhead">
                <Text variant="body-strong">Pulse</Text>
                <Badge>{pulsePreset.toUpperCase()}</Badge>
              </div>
              <Segmented value={pulsePreset} options={['default', 'punchy', 'soft']} label="Pulse preset" onChange={setPulsePreset} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Text variant="caption" tone="muted">Gate</Text>
                <Slider value={gate} min={0} max={1} step={0.01} showValue={false} width="fill" label="Pulse gate" onChange={setGate} />
                <Text variant="value">{gate.toFixed(2)}</Text>
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <MiniBar value={pulse.attack} label="Attack · analysis" />
                <MiniBar value={pulse.sustain} label="Sustain · analysis" />
                <Text variant="caption" tone="muted">{pulse.release} ms</Text>
              </div>
              <Text variant="caption" tone="muted">Attack triggers; sustain fills. Preset weights and release are analysis-owned.</Text>
            </div>
          ) : null}

          {source === 'Snap & Hold' ? (
            <div className="dock-pop__card" aria-label="Snap and hold">
              <div className="dock-pop__cardhead">
                <Text variant="body-strong">Snap & Hold</Text>
                <Badge>{snapTrigger}</Badge>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text variant="caption" tone="muted">Trigger</Text>
                <Segmented value={snapTrigger} options={['BPM', 'dB']} label="Snap trigger" onChange={(value) => setSnapTrigger(value === 'dB' ? 'dB' : 'BPM')} />
              </div>
              {snapTrigger === 'BPM' ? (
                <DivisionGrid value={snapDivision} onChange={setSnapDivision} label="Snap division" />
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Text variant="caption" tone="muted">Gate</Text>
                  <Slider value={snapGate} min={0} max={1} step={0.01} showValue={false} width="fill" label="Snap gate" onChange={setSnapGate} />
                  <Text variant="value">{snapGate.toFixed(2)}</Text>
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Text variant="caption" tone="muted">Hold</Text>
                <Slider value={hold} min={50} max={1000} step={10} showValue={false} width="fill" label="Snap hold" onChange={setHold} />
                <Text variant="value">{hold} ms</Text>
              </div>
              <Text variant="caption" tone="muted">Samples the normalized level. A new trigger replaces the held value; the hold does not retrigger.</Text>
            </div>
          ) : null}

          {source === 'dB' ? (
            <div className="dock-pop__card" aria-label="dB source">
              <div className="dock-pop__cardhead"><Text variant="body-strong">Whole-track level</Text><Badge>ANALYSIS</Badge></div>
              <Text variant="body">The band is idle. Depth and response are the only trims; threshold and auto-gain stay in analysis.</Text>
            </div>
          ) : null}

          {source === 'Bass' ? (
            <div className="dock-pop__card" aria-label="Bass source">
              <div className="dock-pop__cardhead"><Text variant="body-strong">Bass body</Text><Badge>20–500 Hz</Badge></div>
              <Text variant="body">Fixed band. The frequency controls are intentionally absent: the analysis owns the detector.</Text>
            </div>
          ) : null}

          {source === 'Spectral' ? (
            <div className="dock-pop__card" aria-label="Spectral band">
              <div className="dock-pop__cardhead"><Text variant="body-strong">Band</Text><Badge>SPECTRAL</Badge></div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Text variant="caption" tone="muted">Lo</Text>
                <Slider value={bandLo} min={20} max={20000} step={10} showValue={false} width="fill" label="Band low" onChange={setBandLo} />
                <Text variant="value">{Math.round(bandLo)} Hz</Text>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Text variant="caption" tone="muted">Hi</Text>
                <Slider value={bandHi} min={20} max={20000} step={10} showValue={false} width="fill" label="Band high" onChange={setBandHi} />
                <Text variant="value">{Math.round(bandHi)} Hz</Text>
              </div>
              <Text variant="caption" tone="muted">The band lives here only for Spectral; it replaces the single-band readout.</Text>
            </div>
          ) : null}

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 2 }}>
            <Checkbox checked={enabled} onChange={setEnabled} label="Enable row" />
            <Text variant="caption" tone="muted">enabled</Text>
            <span style={{ flex: 1 }} />
            <Button appearance="ghost" size="sm" onClick={() => { setDepth(0); setCurve('linear'); setGlide(0.2); setGate(0.05); setHold(250) }}>
              Reset audio
            </Button>
            <Text variant="caption" tone="muted">mock · gallery only</Text>
          </div>
          <Text variant="caption" tone="muted">{SOURCE_NOTE[source]}</Text>
        </div>
      </div>
    </div>
  )
}
