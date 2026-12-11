// DockPanels.tsx — dock popovers, one logic each (T132/T134 + Figma alignment).
// Geometry follows the Figma masters:
// - FrequencyPanel 320x239: Head (title + close) / Plot 320x94 (band, bars,
//   chip, axis) / Divider / Bands (Low/Mid/High) / Footer (Feeds + Reset).
//   No description under the header; no low/high sliders.
// - ReactivityPanel: split view — Head (Reactivity / preset + calibration +
//   close) / Content (Rail 168 preset list + Sections 344 cards Band,
//   Response, Force, Pulse) / Footer (enabled + reset). Source selection is
//   the rail; settings sit side by side in the sections.
// - AdvancedPanel: target-only — Head (Advanced + target chip + close) /
//   target settings (ceiling/range + motion/direction/edge for movement
//   targets). No line params (band/range live in Frequency/Range).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PRESET_COPY } from '../canvas/lib/preset-copy'
import { configFromPreset } from '../canvas/lib/audio'
import type { Modulation } from '../canvas/lib/modulation'
import { PROPERTY_SPAN, type PropertyPath } from '../canvas/lib/modulation'
import type { ElementRange } from '../canvas/lib/element-resample'
import { Button, IconButton } from './Button'
import { Checkbox, RangeSlider, Segmented, Slider, Switch } from './Controls'
import { Badge, Divider, Text } from './atoms'
import { Icon } from './Icon'
import { LevelMeter, useLiveSample } from './LevelMeter'
import { ValueInput } from './ValueInput'
import { targetDisplay } from './target-display'
import { DEFAULT_REACTIVITY, RESPONSE_CHARACTERS, depthSpanFor, rowTarget, type PresetRow, type RowReactivity, type RowSignal } from '../canvas/lib/preset-row'
import { BPM_DIVISIONS, DIVISION_BEATS, PULSE_PRESETS, type BpmDivision, type PulsePreset, type RowAnalysis, type SnapMode } from '../canvas/lib/analysis'
import { AdvancedTargetPanel, type LinkKey, type LinkState, type ModPatch } from './AdvancedTarget'

export type { LinkKey, LinkState }
export type { ModPatch }

const HZ_MIN = 20
const HZ_MAX = 20000

const fmtHz = (hz: number): string => {
  const v = Math.round(hz)
  if (v >= 1000) {
    const k = v / 1000
    return `${Number(k.toFixed(k >= 10 ? 0 : 1))}k`
  }
  return `${v}`
}

function cssVar(name: string, fallback: string) {
  if (typeof document === 'undefined') return fallback
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

/** Fixed-height canvas that fills its parent width. Repaints on every
 *  render (cheap, panels only) and on parent resize, so it can never
 *  outgrow its card and cause horizontal overflow. */
function Preview({ height, label, draw }: { height: number; label: string; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const drawRef = useRef(draw)
  drawRef.current = draw
  const [, setTick] = useState(0)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !canvas.parentElement) return
    const observer = new ResizeObserver(() => setTick((t) => t + 1))
    observer.observe(canvas.parentElement)
    return () => observer.disconnect()
  }, [height])
  useEffect(() => {
    const canvas = ref.current
    if (!canvas || !canvas.parentElement) return
    const w = Math.max(1, Math.min(canvas.parentElement.clientWidth, 640))
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(height * dpr)
    canvas.style.width = `${w}px`
    canvas.style.height = `${height}px`
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, w, height)
    drawRef.current(ctx, w, height)
  })
  return <canvas ref={ref} className="dock-preview" role="img" aria-label={label} />
}

function BandPreview({ lo, hi, peaks, sampleRate }: { lo: number; hi: number; peaks: Float32Array; sampleRate: number }) {
  return (
    <Preview
      height={72}
      label={`Spectrum preview, band ${Math.round(lo)} to ${Math.round(hi)} hertz`}
      draw={(ctx, w, h) => {
        const accent = cssVar('--selection-solid', '#8b5cf6')
        const fg = cssVar('--muted-fg', '#71717a')
        const nyquist = Math.max(12000, sampleRate / 2)
        const toLog = (hz: number) => {
          const c = Math.min(HZ_MAX, Math.max(HZ_MIN, hz))
          return (Math.log(c / HZ_MIN) / Math.log(HZ_MAX / HZ_MIN)) * w
        }
        const xLo = toLog(lo)
        const xHi = toLog(hi)
        ctx.fillStyle = accent
        ctx.globalAlpha = 0.16
        ctx.fillRect(xLo, 0, Math.max(2, xHi - xLo), h)
        const n = peaks.length || 1
        ctx.globalAlpha = 0.85
        for (let i = 0; i < n; i += 1) {
          const freq = (i / n) * nyquist
          if (freq < HZ_MIN || freq > HZ_MAX) continue
          const x = toLog(freq)
          const v = peaks[i] ?? 0
          const bh = Math.max(1, v * (h - 8))
          const inBand = freq >= lo && freq <= hi
          ctx.fillStyle = inBand ? accent : fg
          ctx.fillRect(x, h - bh, Math.max(1, w / n), bh)
        }
        ctx.globalAlpha = 1
      }}
    />
  )
}

/** Figma head: Title + spacer + optional chip + close. No description. */
function PanelShell({ title, chip, onClose, width, style, children }: {
  title: string
  chip?: string
  onClose: () => void
  width: number
  style?: React.CSSProperties
  children: React.ReactNode
}) {
  return (
    <div className="panel dock-pop" role="dialog" aria-modal="false" aria-label={chip ? `${title}, ${chip}` : title} style={{ width, ...style }}>
      <div className="panel__head">
        <Text variant="subtitle" className="panel__title">
          {title}
        </Text>
        {chip ? <span className="value-chip" aria-label={chip}>{chip}</span> : <span className="dock-head__spacer" aria-hidden="true" />}
        <IconButton icon="x" label={`Close ${title}`} onClick={onClose} />
      </div>
      <Divider />
      <div className="dock-pop__body">{children}</div>
    </div>
  )
}

/** Figma footer: Feeds note left, Reset ghost right. */
function PanelFooter({ feeds, onReset }: { feeds: string; onReset: () => void }) {
  return (
    <div className="dock-pop__foot">
      <Text variant="caption" tone="muted" className="truncate">
        Feeds {feeds}
      </Text>
      <Button appearance="ghost" size="sm" onClick={onReset}>
        Reset
      </Button>
    </div>
  )
}

const LOW_BAND: [number, number] = [20, 200]
const MID_BAND: [number, number] = [200, 2000]
const HIGH_BAND: [number, number] = [2000, 20000]

const bandActive = (lo: number, hi: number, band: readonly [number, number]): boolean =>
  Math.round(lo) === band[0] && Math.round(hi) === band[1]

/** Frequency — Figma `Organism/FrequencyPanel` 320x239. */
export function FrequencyPanel({ lo, hi, feeds, peaks, sampleRate, style, onChange, onReset, onClose }: {
  lo: number
  hi: number
  feeds: string
  peaks: Float32Array
  sampleRate: number
  style?: React.CSSProperties
  onChange: (band: [number, number]) => void
  onReset: () => void
  onClose: () => void
}) {
  return (
    <PanelShell title="Frequency" onClose={onClose} width={320} style={style}>
      <div className="dock-plot">
        <BandPreview lo={lo} hi={hi} peaks={peaks} sampleRate={sampleRate} />
        <span className="dock-plot__chip">{fmtHz(lo)} - {fmtHz(hi)}</span>
      </div>
      <Divider />
      <div className="dock-bands" role="group" aria-label="Frequency band">
        <Button appearance={bandActive(lo, hi, LOW_BAND) ? 'secondary' : 'ghost'} size="sm" onClick={() => onChange([...LOW_BAND])}>
          Low Freq
        </Button>
        <Button appearance={bandActive(lo, hi, MID_BAND) ? 'secondary' : 'ghost'} size="sm" onClick={() => onChange([...MID_BAND])}>
          Mid Freq
        </Button>
        <Button appearance={bandActive(lo, hi, HIGH_BAND) ? 'secondary' : 'ghost'} size="sm" onClick={() => onChange([...HIGH_BAND])}>
          High Freq
        </Button>
      </div>
      <PanelFooter feeds={feeds} onReset={onReset} />
    </PanelShell>
  )
}

const WIRED_PRESETS = PRESET_COPY.filter((p) => p.wired).map((p) => p.id)

/** Split width floor: below it the panel stacks (sources on top). */
const REACT_MIN_SPLIT = 560

function DivisionGrid({ value, onChange, label }: { value: BpmDivision; onChange: (value: BpmDivision) => void; label: string }) {
  return (
    <div role="group" aria-label={label} style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 4 }}>
      {BPM_DIVISIONS.map((division) => (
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

function MiniBar({ value, label }: { value: number; label: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <Text variant="caption" tone="muted">{label}</Text>
        <Text variant="value">{value.toFixed(2)}</Text>
      </div>
      <div style={{ height: 6, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: '100%', background: 'var(--selection-solid)' }} />
      </div>
    </div>
  )
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))
const fract = (value: number): number => value - Math.floor(value)

function previewSource(source: string, u: number, options: {
  bpm: number
  division: BpmDivision
  snapMode: SnapMode
  snapDivision: BpmDivision
}): number {
  if (source === 'BPM') {
    const beat = u * 4 * (options.bpm / 60)
    const span = DIVISION_BEATS[options.division] ?? 1
    return Math.exp(-fract(beat / span) * 5)
  }
  if (source === 'Pulse') return Math.exp(-fract(u * 4 * 2.2) * 6)
  if (source === 'Snap & Hold') {
    if (options.snapMode === 'db') return clamp01(0.35 + 0.25 * Math.sin(u * 4 * 2.4))
    const span = DIVISION_BEATS[options.snapDivision] ?? 1
    return fract((u * 4 * 2) / span) < 0.18 ? 1 : 0.15
  }
  if (source === 'dB') return clamp01(0.45 + 0.22 * Math.sin(u * 4 * 1.7) + 0.1 * Math.sin(u * 4 * 4.3 + 1))
  if (source === 'Bass') return clamp01(0.48 + 0.3 * Math.sin(u * 4 * 4.2) + 0.1 * Math.sin(u * 4 * 9.1))
  return clamp01(0.38 + 0.25 * Math.sin(u * 4 * 2.3 + 0.4) + 0.12 * Math.sin(u * 4 * 7.4 + 2))
}

function SourcePreview({ source, depth, bpm, division, snapMode, snapDivision, phase, status, playing, bpmLocked = true }: {
  source: string
  depth: number
  bpm: number
  division: BpmDivision
  snapMode: SnapMode
  snapDivision: BpmDivision
  phase: number
  status: 'idle' | 'loading' | 'ready' | 'error'
  playing: boolean
  bpmLocked?: boolean
}) {
  const base = 0.35
  return (
    <Preview
      height={124}
      label={`${source} source curve and effective parameter preview`}
      draw={(ctx, w, h) => {
        const accent = cssVar('--selection-solid', '#8b5cf6')
        const fg = cssVar('--muted-fg', '#71717a')
        const target = cssVar('--fg', '#f4f4f5')
        const danger = cssVar('--destructive', '#ef4444')
        const pad = 16
        const plotW = w - pad * 2
        const plotH = h - pad * 2
        const y = (value: number) => pad + (1 - clamp01(value)) * plotH
        const options = { bpm, division, snapMode, snapDivision }

        ctx.clearRect(0, 0, w, h)
        ctx.globalAlpha = 0.55
        ctx.strokeStyle = fg
        ctx.lineWidth = 1
        for (let i = 0; i <= 4; i++) {
          const gy = pad + (plotH * i) / 4
          ctx.beginPath()
          ctx.moveTo(pad, gy)
          ctx.lineTo(w - pad, gy)
          ctx.stroke()
        }
        ctx.globalAlpha = 1

        if (status !== 'ready') {
          ctx.fillStyle = status === 'error' ? danger : fg
          ctx.font = '12px Inter, sans-serif'
          ctx.fillText(
            status === 'idle' ? 'No audio loaded — settings stay put' : status === 'loading' ? 'Analysing audio…' : 'Audio engine error — retry the source',
            pad,
            h / 2,
          )
          return
        }
        const needsLock = source === 'BPM' || (source === 'Snap & Hold' && snapMode === 'bpm')
        if (needsLock && !bpmLocked) {
          ctx.fillStyle = fg
          ctx.font = '12px Inter, sans-serif'
          ctx.fillText('No BPM lock — source inactive', pad, h / 2)
          return
        }

        ctx.setLineDash([4, 5])
        ctx.strokeStyle = fg
        ctx.globalAlpha = 0.7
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
          const value = previewSource(source, u, options)
          const px = pad + u * plotW
          if (i === 0) ctx.moveTo(px, y(value))
          else ctx.lineTo(px, y(value))
        }
        ctx.strokeStyle = accent
        ctx.lineWidth = 1.5
        ctx.globalAlpha = 0.75
        ctx.stroke()

        ctx.beginPath()
        for (let i = 0; i <= samples; i++) {
          const u = i / samples
          const value = clamp01(base + depth * previewSource(source, u, options))
          const px = pad + u * plotW
          if (i === 0) ctx.moveTo(px, y(value))
          else ctx.lineTo(px, y(value))
        }
        ctx.strokeStyle = target
        ctx.lineWidth = 2.5
        ctx.globalAlpha = 1
        ctx.stroke()

        const px = pad + Math.max(0, Math.min(1, phase)) * plotW
        ctx.strokeStyle = fg
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(px, pad)
        ctx.lineTo(px, h - pad)
        ctx.stroke()
        ctx.fillStyle = playing ? target : fg
        ctx.beginPath()
        ctx.arc(px, y(clamp01(base + depth * previewSource(source, phase, options))), 4, 0, Math.PI * 2)
        ctx.fill()
      }}
    />
  )
}

// One row idiom for the Reactivity cards: a muted field label, the control, a tabular value.
function FieldRow({ label, value, children }: { label: string; value?: ReactNode; children?: ReactNode }) {
  return (
    <div className="react-row">
      <Text variant="caption" tone="muted">{label}</Text>
      {children}
      {value !== undefined ? (
        <Text variant="value" className="react-row__value">{value}</Text>
      ) : null}
    </div>
  )
}

function ReactivitySections({ row, presetNote, manualBpm, detectedBpm, bpmConfidence, bpmPhase, bpmLocked, playing, status, onPatchReactivity, onPatchAnalysis, onPatchSignal, onPatchRange, onSensitivity, onManualBpm, elementRange }: {
  row: PresetRow
  presetNote: string
  manualBpm: number | null
  detectedBpm: number | null
  bpmConfidence: number
  bpmPhase: number
  bpmLocked: boolean
  playing: boolean
  status: 'idle' | 'loading' | 'ready' | 'error'
  onPatchReactivity: (patch: Partial<RowReactivity>) => void
  onPatchAnalysis: (patch: Partial<RowAnalysis>) => void
  onPatchSignal: (patch: RowSignal) => void
  onPatchRange: (range: [number, number]) => void
  onSensitivity: (value: number) => void
  onManualBpm: (bpm: number | null) => void
  elementRange?: ElementRange | null
}) {
  const r = row.reactivity
  const analysis = row.analysis
  const target = rowTarget(row)
  const source = row.presetId
  // T204: the modulation window. The depth is its width; the target's span is the track.
  const range = row.modulations[0]?.reactivity.range ?? ([0, row.depth] as [number, number])
  // T210: the range card is bounded by what the target can really reach (live pan / scale cap)
  const spanOf = (t: string | null): [number, number] => {
    const base = PROPERTY_SPAN[t as PropertyPath] ?? ([0, 1] as [number, number])
    if (!t || !elementRange) return base
    if (t === 'element.scale') return [base[0], Math.min(base[1], elementRange.scaleCap)]
    if (t === 'element.offsetX') return elementRange.offsetX
    if (t === 'element.offsetY') return elementRange.offsetY
    return base
  }
  const rangeSpan = spanOf(target)
  const rangeStep = Math.max(0.001, Math.round(((rangeSpan[1] - rangeSpan[0]) / 200) * 1000) / 1000)
  const bpm = manualBpm ?? detectedBpm ?? 120
  const manual = manualBpm != null
  const pulse = PULSE_PRESETS[analysis.pulsePreset] ?? PULSE_PRESETS.default
  // T203: the Response block trims the source's own envelope; the row shows what the runtime reads.
  const presetCopy = PRESET_COPY.find((p) => p.id === row.presetId)
  const baseSignal = configFromPreset(presetCopy?.engine ?? 'level')
  const signal = {
    threshold: row.signal?.threshold ?? baseSignal.threshold,
    attack: row.signal?.attack ?? baseSignal.attack,
    release: row.signal?.release ?? baseSignal.release,
  }
  const character = (Object.keys(RESPONSE_CHARACTERS) as Array<keyof typeof RESPONSE_CHARACTERS>)
    .reduce((best, key) =>
      Math.abs(RESPONSE_CHARACTERS[key].threshold - signal.threshold) < Math.abs(RESPONSE_CHARACTERS[best].threshold - signal.threshold) ? key : best,
    'mid')
  const gated = signal.threshold > 0
  return (
    <div className="react-sections">
      <section className="dock-pop__card" aria-label="Source preview">
        <div className="dock-pop__cardhead">
          <Text variant="body-strong">Source preview</Text>
          <Badge>{status === 'ready' ? 'LIVE' : status.toUpperCase()}</Badge>
        </div>
        <SourcePreview
          source={source}
          depth={row.depth}
          bpm={bpm}
          division={analysis.bpmDivision}
          snapMode={analysis.snapMode}
          snapDivision={analysis.snapDivision}
          phase={bpmPhase}
          status={status}
          playing={playing}
          bpmLocked={bpmLocked}
        />
        <Text variant="caption" tone="muted">{presetNote}</Text>
      </section>

      <section className="dock-pop__card" aria-label="Range">
        <div className="dock-pop__cardhead">
          <Text variant="body-strong">Range</Text>
          <Text variant="value">
            {Math.min(range[0], range[1]).toFixed(2)} – {Math.max(range[0], range[1]).toFixed(2)}
          </Text>
        </div>
        <RangeSlider
          lo={Math.min(range[0], range[1])}
          hi={Math.max(range[0], range[1])}
          min={rangeSpan[0]}
          max={rangeSpan[1]}
          step={rangeStep}
          onChange={onPatchRange}
          label="Modulation range"
        />
        <Text variant="caption" tone="muted">The window the signal travels; the depth is its width.</Text>
      </section>

      <section className="dock-pop__card" aria-label="Response">
        <div className="dock-pop__cardhead">
          <Text variant="body-strong">Response</Text>
          <Segmented
            value={character === 'tight' ? 'Tight' : character === 'soft' ? 'Soft' : 'Mid'}
            options={['Tight', 'Mid', 'Soft']}
            label="Response character"
            onChange={(value) => onPatchSignal({ ...RESPONSE_CHARACTERS[value.toLowerCase() as keyof typeof RESPONSE_CHARACTERS] })}
          />
        </div>
        <div className="dock-pop__row">
          <Text variant="label" tone="muted">Threshold</Text>
          <div className="param-control">
            <Slider value={signal.threshold} min={0} max={1} step={0.01} showValue={false} width="fill" label="Response threshold" onChange={(v) => onPatchSignal({ threshold: v })} />
            <ValueInput value={signal.threshold} min={0} max={1} step={0.01} label="Response threshold value" onChange={(v) => onPatchSignal({ threshold: v })} />
          </div>
        </div>
        <div className="dock-pop__row">
          <Text variant="label" tone="muted">Force</Text>
          <div className="param-control">
            <Slider value={row.sensitivity} min={0} max={100} step={1} showValue={false} width="fill" label="Force" onChange={onSensitivity} />
            <ValueInput value={row.sensitivity} min={0} max={100} step={1} label="Force value" onChange={onSensitivity} />
          </div>
        </div>
        <div className="dock-pop__row">
          <Text variant="label" tone="muted">Attack</Text>
          <div className="param-control">
            <Slider value={signal.attack} min={0} max={1} step={0.005} showValue={false} width="fill" disabled={!gated} label="Response attack" onChange={(v) => onPatchSignal({ attack: v })} />
            <ValueInput value={signal.attack} min={0} max={1} step={0.005} disabled={!gated} label="Response attack value" onChange={(v) => onPatchSignal({ attack: v })} />
          </div>
        </div>
        <div className="dock-pop__row">
          <Text variant="label" tone="muted">Release</Text>
          <div className="param-control">
            <Slider value={signal.release} min={0} max={1} step={0.005} showValue={false} width="fill" disabled={!gated} label="Response release" onChange={(v) => onPatchSignal({ release: v })} />
            <ValueInput value={signal.release} min={0} max={1} step={0.005} disabled={!gated} label="Response release value" onChange={(v) => onPatchSignal({ release: v })} />
          </div>
        </div>
        <div className="dock-pop__row">
          <Text variant="label" tone="muted">Curve</Text>
          <Segmented value={r.curve} options={['linear', 'exp', 'spring']} label="Curve" onChange={(value) => onPatchReactivity({ curve: value as RowReactivity['curve'] })} />
        </div>
        <div className="dock-pop__row">
          <Text variant="label" tone="muted">Glide</Text>
          <div className="param-control">
            <Slider value={r.response} min={0} max={1} step={0.01} showValue={false} width="fill" label="Response glide" onChange={(v) => onPatchReactivity({ response: v })} />
            <ValueInput value={r.response} min={0} max={1} step={0.01} label="Response glide value" onChange={(v) => onPatchReactivity({ response: v })} />
          </div>
        </div>
        <Text variant="caption" tone="muted">Attack and release depend on the threshold.</Text>
      </section>

      {source === 'BPM' ? (
        <section className="dock-pop__card" aria-label="BPM">
          <div className="dock-pop__cardhead">
            <Text variant="body-strong">BPM</Text>
            <Badge>{manual ? 'MANUAL' : !bpmLocked ? 'NO LOCK' : 'DETECTED'}</Badge>
          </div>
          <DivisionGrid value={analysis.bpmDivision} onChange={(bpmDivision) => onPatchAnalysis({ bpmDivision })} label="BPM division" />
          <FieldRow label="Source" value={manual ? undefined : detectedBpm == null ? 'waiting' : `${detectedBpm} BPM`}>
            <Checkbox checked={manual} onChange={(on) => onManualBpm(on ? (detectedBpm ?? 120) : null)} label="Manual BPM" />
            {manual ? (
              <ValueInput value={manualBpm ?? 120} min={20} max={400} step={1} label="Manual BPM" width={70} onChange={onManualBpm} />
            ) : null}
          </FieldRow>
          <FieldRow label="Confidence" value={bpmConfidence.toFixed(2)} />
          <FieldRow label="Phase" value={bpmPhase.toFixed(2)}>
            <div className="react-phase" aria-hidden="true">
              <div className="react-phase__dot" style={{ left: `${clamp01(bpmPhase) * 100}%` }} />
            </div>
          </FieldRow>
          <Text variant="caption" tone="muted">Phase anchors at play/seek. Without a lock the source is inactive, not a synthetic clock.</Text>
        </section>
      ) : null}

      {source === 'Pulse' ? (
        <section className="dock-pop__card" aria-label="Pulse">
          <div className="dock-pop__cardhead">
            <Text variant="body-strong">Pulse</Text>
          </div>
          <Segmented
            value={analysis.pulsePreset}
            options={['default', 'punchy', 'soft']}
            label="Pulse preset"
            onChange={(value) => onPatchAnalysis({ pulsePreset: value as PulsePreset, pulseGate: PULSE_PRESETS[value as PulsePreset].gate })}
          />
          <FieldRow label="Gate" value={analysis.pulseGate.toFixed(2)}>
            <Slider value={analysis.pulseGate} min={0} max={1} step={0.01} showValue={false} width="fill" label="Pulse gate" onChange={(v) => onPatchAnalysis({ pulseGate: v })} />
          </FieldRow>
          <div style={{ display: 'flex', gap: 12 }}>
            <MiniBar value={pulse.attack} label="Attack · analysis" />
            <MiniBar value={pulse.sustain} label="Sustain · analysis" />
            <Text variant="caption" tone="muted">{pulse.releaseMs} ms</Text>
          </div>
          <Text variant="caption" tone="muted">Attack triggers; sustain fills. Preset weights and release are analysis-owned.</Text>
        </section>
      ) : null}

      {source === 'Snap & Hold' ? (
        <section className="dock-pop__card" aria-label="Snap and hold">
          <div className="dock-pop__cardhead">
            <Text variant="body-strong">Snap &amp; Hold</Text>
          </div>
          <FieldRow label="Trigger">
            <Segmented
              value={analysis.snapMode === 'db' ? 'dB' : 'BPM'}
              options={['BPM', 'dB']}
              label="Snap trigger"
              onChange={(value) => onPatchAnalysis({ snapMode: value === 'dB' ? 'db' : 'bpm' })}
            />
          </FieldRow>
          {analysis.snapMode === 'bpm' ? (
            <DivisionGrid value={analysis.snapDivision} onChange={(snapDivision) => onPatchAnalysis({ snapDivision })} label="Snap division" />
          ) : (
            <FieldRow label="Gate" value={analysis.snapGate.toFixed(2)}>
              <Slider value={analysis.snapGate} min={0} max={1} step={0.01} showValue={false} width="fill" label="Snap gate" onChange={(v) => onPatchAnalysis({ snapGate: v })} />
            </FieldRow>
          )}
          <FieldRow label="Hold" value={`${Math.round(analysis.snapHoldMs)} ms`}>
            <Slider value={analysis.snapHoldMs} min={50} max={1000} step={10} showValue={false} width="fill" label="Snap hold" onChange={(v) => onPatchAnalysis({ snapHoldMs: v })} />
          </FieldRow>
          <Text variant="caption" tone="muted">Samples the normalized level. A new trigger replaces the held value; the hold does not retrigger.</Text>
        </section>
      ) : null}

      {source === 'Spectral' ? (
        <section className="dock-pop__card" aria-label="Spectral band">
          <div className="dock-pop__cardhead">
            <Text variant="body-strong">Band</Text>
          </div>
          <Text variant="value">{Math.round(row.band[0])} – {Math.round(row.band[1])} Hz</Text>
          <Text variant="caption" tone="muted">Open Frequency to choose the band. The detector itself is analysis-owned.</Text>
        </section>
      ) : null}

      {source === 'dB' || source === 'Bass' ? (
        <section className="dock-pop__card" aria-label="Source analysis">
          <div className="dock-pop__cardhead">
            <Text variant="body-strong">{source === 'dB' ? 'Whole-track level' : 'Bass body'}</Text>
            <Badge>ANALYSIS</Badge>
          </div>
          <Text variant="caption" tone="muted">
            {source === 'dB' ? 'The band is idle; depth and response are the only trims.' : 'Fixed 20–500 Hz body; the frequency controls stay out of this source.'}
          </Text>
        </section>
      ) : null}
    </div>
  )
}

/**
 * Reactivity — split view with a min width (rail 168 + sections); when the
 * host cannot fit it, the panel stacks to a single view with the Sources
 * panel on top. Only the selected source's settings are rendered.
 */
/** Live source level: rAF sampling, re-rendering only when the rounded value moves. */
function LiveLevel({ sample, label }: { sample?: () => number; label: string }) {
  const level = useLiveSample(sample)
  return <LevelMeter level={level} label={label} showTicks={false} />
}

/** T205: the Reactivity calibration popover block (Molecule/ReactivityGlobalMenu). */
function ReactivityCalibration({ enabled, depth, glide, scatter, speed, autoGain, depthSpan, sourceLabel, onDepth, onGlide, onScatter, onSpeed, onAutoGain, sample }: {
  enabled: boolean
  depth: number
  glide: number
  scatter: number
  speed: number
  autoGain?: boolean
  depthSpan: [number, number]
  sourceLabel: string
  onDepth: (depth: number) => void
  onGlide: (glide: number) => void
  onScatter: (scatter: number) => void
  onSpeed: (speed: number) => void
  onAutoGain: (autoGain: boolean) => void
  sample?: () => number
}) {
  return (
    <section className="dock-pop__card" aria-label="Reactivity calibration">
      <div className="dock-pop__cardhead">
        <Text variant="body-strong">Reactivity calibration</Text>
        <Badge tone={enabled ? 'accent' : 'neutral'}>{enabled ? 'ON' : 'OFF'}</Badge>
      </div>
      <div className="dock-pop__row">
        <Text variant="label" tone="muted">Depth</Text>
        <div className="param-control">
          <Slider value={depth} min={depthSpan[0]} max={depthSpan[1]} step={0.01} showValue={false} width="fill" label="Calibration depth" onChange={onDepth} />
          <ValueInput value={depth} min={depthSpan[0]} max={depthSpan[1]} step={0.01} label="Calibration depth value" onChange={onDepth} />
        </div>
      </div>
      <div className="dock-pop__row">
        <Text variant="label" tone="muted">Scatter</Text>
        <div className="param-control">
          <Slider value={scatter} min={0} max={1} step={0.01} showValue={false} width="fill" label="Calibration scatter" onChange={onScatter} />
          <ValueInput value={scatter} min={0} max={1} step={0.01} label="Calibration scatter value" onChange={onScatter} />
        </div>
      </div>
      <div className="dock-pop__row">
        <Text variant="label" tone="muted">Speed</Text>
        <div className="param-control">
          <Slider value={speed} min={0.3} max={1.6} step={0.01} showValue={false} width="fill" label="Calibration speed" onChange={onSpeed} />
          <ValueInput value={speed} min={0.3} max={1.6} step={0.01} label="Calibration speed value" onChange={onSpeed} />
        </div>
      </div>
      <div className="dock-pop__row">
        <Text variant="label" tone="muted">Glide</Text>
        <div className="param-control">
          <Slider value={glide} min={0} max={1} step={0.01} showValue={false} width="fill" label="Calibration glide" onChange={onGlide} />
          <ValueInput value={glide} min={0} max={1} step={0.01} label="Calibration glide value" onChange={onGlide} />
        </div>
      </div>
      <div className="dock-pop__row">
        <Text variant="label" tone="muted">Auto gain</Text>
        <Switch checked={autoGain ?? true} onChange={onAutoGain} label="Auto gain for this row" />
      </div>
      <div className="flex flex-col gap-1">
        <div className="level-meter__head" aria-hidden="true">
          <span>{sourceLabel}</span>
          <span>live</span>
        </div>
        <LiveLevel sample={sample} label={`Live level of ${sourceLabel}`} />
      </div>
      <Text variant="caption" tone="muted">
        Depth caps the amount; Scatter caps the radius and the grain; Speed scales the motion; Glide smooths the return.
      </Text>
    </section>
  )
}

export function ReactivityPanel({ row, presetNote, enabled, layout = 'auto', style, manualBpm, detectedBpm, bpmConfidence, bpmPhase, bpmLocked = true, playing, status, onPresetChange, onPatchReactivity, onPatchAnalysis, onPatchSignal, onPatchRange, onSensitivity, onDepth, onManualBpm, onToggleEnabled, onResetAudio, onClose, sample, scatter = 0, speed = 1, autoGain, onScatter, onSpeed, onAutoGain, elementRange }: {
  row: PresetRow
  presetNote: string
  enabled: boolean
  layout?: 'auto' | 'split' | 'stacked'
  style?: React.CSSProperties
  manualBpm: number | null
  detectedBpm: number | null
  bpmConfidence: number
  bpmPhase: number
  bpmLocked?: boolean
  playing: boolean
  status: 'idle' | 'loading' | 'ready' | 'error'
  onPresetChange: (presetId: string) => void
  onPatchReactivity: (patch: Partial<RowReactivity>) => void
  onPatchAnalysis: (patch: Partial<RowAnalysis>) => void
  onPatchSignal: (patch: RowSignal) => void
  onPatchRange: (range: [number, number]) => void
  onSensitivity: (value: number) => void
  onDepth: (depth: number) => void
  onManualBpm: (bpm: number | null) => void
  onToggleEnabled: (enabled: boolean) => void
  onResetAudio: () => void
  onClose: () => void
  /** live value of the row's source, 0..1 (calibration live row) */
  sample?: () => number
  /** T205: dancing base trims edited from the calibration menu */
  scatter?: number
  speed?: number
  autoGain?: boolean
  onScatter?: (scatter: number) => void
  onSpeed?: (speed: number) => void
  onAutoGain?: (autoGain: boolean) => void
  /** T210: live element pan/scale ranges for the range card bounds */
  elementRange?: ElementRange | null
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  const [calibration, setCalibration] = useState(false)
  // the calibration is a floating panel inside the reactivity section: outside click or Escape closes it
  useEffect(() => {
    if (!calibration) return
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement
      if (target.closest?.('.react-calibration, .calib-pill')) return
      setCalibration(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCalibration(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [calibration])
  useEffect(() => {
    if (layout !== 'auto') return
    const parent = rootRef.current?.parentElement
    if (!parent) return
    const measure = () => setNarrow(parent.getBoundingClientRect().width < REACT_MIN_SPLIT)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(parent)
    return () => ro.disconnect()
  }, [layout])
  const stacked = layout === 'stacked' || (layout === 'auto' && narrow)
  const display = targetDisplay(rowTarget(row) ?? '')
  const depthSpan = depthSpanFor(rowTarget(row))
  const calibrationCard = calibration ? (
    <ReactivityCalibration
      enabled={enabled}
      depth={row.depth}
      glide={row.reactivity.response}
      scatter={scatter}
      speed={speed}
      autoGain={autoGain}
      depthSpan={depthSpan}
      sourceLabel={row.presetId}
      onDepth={onDepth}
      onGlide={(glide) => onPatchReactivity({ response: glide })}
      onScatter={(next) => onScatter?.(next)}
      onSpeed={(next) => onSpeed?.(next)}
      onAutoGain={(next) => onAutoGain?.(next)}
      sample={sample}
    />
  ) : null
  const sections = (
    <ReactivitySections
      row={row}
      presetNote={presetNote}
      manualBpm={manualBpm}
      detectedBpm={detectedBpm}
      bpmConfidence={bpmConfidence}
      bpmPhase={bpmPhase}
      bpmLocked={bpmLocked}
      playing={playing}
      status={status}
      onPatchReactivity={onPatchReactivity}
      onPatchAnalysis={onPatchAnalysis}
      onPatchSignal={onPatchSignal}
      onPatchRange={onPatchRange}
      onSensitivity={onSensitivity}
      onManualBpm={onManualBpm}
      elementRange={elementRange}
    />
  )
  return (
    <div ref={rootRef} className={`panel dock-pop dock-pop--react${stacked ? ' dock-pop--react-stacked' : ''}`} role="dialog" aria-modal="false" aria-label={`Reactivity, ${display.label}`} style={style}>
      <div className="panel__head">
        <Icon name={display.icon} size={16} />
        <Text variant="subtitle" className="truncate">{display.label}</Text>
        <span className="dock-head__spacer" aria-hidden="true" />
        <button
          type="button"
          className="calib-pill"
          aria-expanded={calibration}
          title="Audio calibration of the source preset"
          onClick={() => setCalibration((value) => !value)}
        >
          <span className="dot" aria-hidden="true" />
          Reactivity calibration
        </button>
        <IconButton icon="x" label="Close reactivity" onClick={onClose} />
      </div>
      <Divider />
      {calibrationCard ? (
        <div className="react-calibration" role="dialog" aria-label="Reactivity calibration">
          {calibrationCard}
        </div>
      ) : null}
      <div className="dock-pop__body">
        {stacked ? (
          <div className="react-stack">
            <section className="dock-pop__card" aria-label="Sources">
              <div className="dock-pop__cardhead">
                <Text variant="body-strong">Sources</Text>
                <Text variant="value">{row.presetId}</Text>
              </div>
              <div className="preset-chips" role="listbox" aria-label="Source preset" aria-orientation="horizontal">
                {WIRED_PRESETS.map((id) => {
                  const active = id === row.presetId
                  return (
                    <button
                      key={id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`preset-chip${active ? ' preset-chip--active' : ''}`}
                      onClick={() => onPresetChange(id)}
                    >
                      {active ? <span aria-hidden="true">✓ </span> : null}
                      {id}
                    </button>
                  )
                })}
              </div>
              <Text variant="caption" tone="muted">{presetNote}</Text>
            </section>
            {sections}
          </div>
        ) : (
          <div className="react-split">
            <div className="react-rail" role="listbox" aria-label="Source preset" aria-orientation="vertical">
              {WIRED_PRESETS.map((id) => {
                const active = id === row.presetId
                return (
                  <button
                    key={id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`preset-row${active ? ' preset-row--active' : ''}`}
                    onClick={() => onPresetChange(id)}
                  >
                    <span className="truncate">{id}</span>
                    {active ? <span aria-hidden="true">✓</span> : null}
                    {active ? <span className="preset-row__bar" aria-hidden="true" /> : null}
                  </button>
                )
              })}
            </div>
            {sections}
          </div>
        )}
        <div className="dock-pop__foot dock-pop__foot--react">
          <Checkbox checked={enabled} onChange={onToggleEnabled} label={enabled ? 'Disable this row' : 'Enable this row'} />
          <Text variant="caption" tone="muted">enabled</Text>
          <span className="dock-head__spacer" aria-hidden="true" />
          <Button appearance="ghost" size="sm" onClick={onResetAudio}>Reset audio</Button>
        </div>
      </div>
    </div>
  )
}

/** Advanced — target-only sidecar: the shared panel, reactivity context. */
export function AdvancedPanel({ target, modulation, link, defaults, enabled, source, depth, style, onPatchModulation, onToggleLink, onToggleEnabled, onResetTarget, onClose }: {
  target: string | null
  modulation: Modulation | undefined
  link: LinkState
  defaults: { motion: string; direction: string }
  enabled?: boolean
  source?: string
  depth?: number
  style?: React.CSSProperties
  onPatchModulation: (patch: ModPatch) => void
  onToggleLink: (key: LinkKey) => void
  onToggleEnabled?: (enabled: boolean) => void
  onResetTarget: () => void
  onClose: () => void
}) {
  return (
    <AdvancedTargetPanel
      target={target}
      context="reactivity"
      modulation={modulation}
      link={link}
      defaults={defaults}
      enabled={enabled}
      source={source}
      depth={depth}
      width={320}
      style={style}
      className="dock-pop--adv"
      onPatchModulation={onPatchModulation}
      onToggleLink={onToggleLink}
      onToggleEnabled={onToggleEnabled}
      onReset={onResetTarget}
      onClose={onClose}
    />
  )
}
