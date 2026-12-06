// DockPanels.tsx — dock popovers, one logic each (T132/T134 + Figma alignment).
// Geometry follows the Figma masters:
// - FrequencyPanel 320x239: Head (title + close) / Plot 320x94 (band, bars,
//   chip, axis) / Divider / Bands (Low/Mid/High) / Footer (Feeds + Reset).
//   No description under the header; no low/high sliders.
// - RangePanel 300x235: Head (title + ValueChip + close) / Travel (track,
//   span, handles, Preview) / Divider / Note / Footer (Feeds + Reset).
//   No description under the header; the handles ARE the controls.
// - ReactivityPanel: split view — Head (Reactivity / preset + calibration +
//   close) / Content (Rail 168 preset list + Sections 344 cards Band,
//   Response, Force, Pulse) / Footer (enabled + reset). Source selection is
//   the rail; settings sit side by side in the sections.
// - AdvancedPanel: target-only — Head (Advanced + target chip + close) /
//   target settings (ceiling/range + motion/direction/edge for movement
//   targets). No line params (band/range live in Frequency/Range).
import { useEffect, useRef, useState } from 'react'
import { PRESET_COPY } from '../canvas/lib/preset-copy'
import type { Modulation } from '../canvas/lib/modulation'
import { Button, IconButton } from './Button'
import { Checkbox, Segmented, Slider } from './Controls'
import { Divider, Text } from './atoms'
import { ValueInput } from './ValueInput'
import { DEFAULT_REACTIVITY, type PresetRow, type RowReactivity } from '../canvas/lib/preset-row'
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

const fmtRange = (v: number): string => {
  const r = Math.round(v * 100) / 100
  return `${r}`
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

function EnvelopePreview({ attack, release, threshold }: { attack: number; release: number; threshold: number }) {
  return (
    <Preview
      height={56}
      label="Response envelope preview"
      draw={(ctx, w, h) => {
        const accent = cssVar('--selection-solid', '#8b5cf6')
        const fg = cssVar('--muted-fg', '#71717a')
        const pad = 6
        const yOf = (v: number) => h - pad - v * (h - pad * 2)
        ctx.strokeStyle = fg
        ctx.globalAlpha = 0.7
        ctx.setLineDash([4, 3])
        ctx.beginPath()
        ctx.moveTo(0, yOf(threshold))
        ctx.lineTo(w, yOf(threshold))
        ctx.stroke()
        ctx.setLineDash([])
        const tauA = 0.02 + attack * 1.2
        const tauR = 0.02 + release * 1.2
        ctx.strokeStyle = accent
        ctx.lineWidth = 2
        ctx.beginPath()
        let level = 0
        for (let x = 0; x <= w; x += 1) {
          const t = x / w
          const target = t < 0.45 ? 1 : 0
          const tau = target > level ? tauA : tauR
          level += (target - level) * (1 - Math.exp(-(1 / 60) / (tau / 3)))
          const y = yOf(level)
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.stroke()
        ctx.globalAlpha = 1
      }}
    />
  )
}

function ForcePreview({ force }: { force: number }) {
  return (
    <Preview
      height={56}
      label="Force curve preview"
      draw={(ctx, w, h) => {
        const accent = cssVar('--selection-solid', '#8b5cf6')
        const fg = cssVar('--muted-fg', '#71717a')
        const pad = 6
        const curve = (x: number) => Math.pow(x, 1.7)
        ctx.strokeStyle = fg
        ctx.globalAlpha = 0.6
        ctx.beginPath()
        ctx.moveTo(pad, h - pad)
        ctx.lineTo(w - pad, h - pad)
        ctx.moveTo(pad, h - pad)
        ctx.lineTo(pad, pad)
        ctx.stroke()
        ctx.globalAlpha = 1
        ctx.strokeStyle = accent
        ctx.lineWidth = 2
        ctx.beginPath()
        for (let x = 0; x <= w - pad * 2; x += 1) {
          const t = x / (w - pad * 2)
          const y = h - pad - curve(t) * (h - pad * 2)
          if (x === 0) ctx.moveTo(pad + x, y)
          else ctx.lineTo(pad + x, y)
        }
        ctx.stroke()
        const mx = pad + force * (w - pad * 2)
        const my = h - pad - curve(force) * (h - pad * 2)
        ctx.fillStyle = accent
        ctx.beginPath()
        ctx.arc(mx, my, 4, 0, Math.PI * 2)
        ctx.fill()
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

function TravelHandle({ value, label, min, max, onChange }: {
  value: number
  label: string
  min: number
  max: number
  onChange: (v: number) => void
}) {
  const track = useRef<HTMLDivElement>(null)
  const t = (value - min) / (max - min)
  const startDrag = (event: React.PointerEvent) => {
    event.preventDefault()
    ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
    const move = (e: PointerEvent) => {
      const el = track.current?.parentElement
      if (!el) return
      const rect = el.getBoundingClientRect()
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
      const next = min + ratio * (max - min)
      const snapped = Math.round(next / 0.05) * 0.05
      onChange(Math.round(Math.min(max, Math.max(min, snapped)) * 100) / 100)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return (
    <div
      ref={track}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-valuetext={`${label} ${fmtRange(value)}`}
      className="travel__handle"
      style={{ left: `${t * 100}%` }}
      onPointerDown={startDrag}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
          event.preventDefault()
          onChange(Math.round(Math.min(max, Math.max(min, value - 0.05)) * 100) / 100)
        } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
          event.preventDefault()
          onChange(Math.round(Math.min(max, Math.max(min, value + 0.05)) * 100) / 100)
        } else if (event.key === 'Home') {
          event.preventDefault()
          onChange(min)
        } else if (event.key === 'End') {
          event.preventDefault()
          onChange(max)
        }
      }}
    >
      <span className="travel__stem" aria-hidden="true" />
      <span className="travel__tip" aria-hidden="true" />
    </div>
  )
}

/** Range — Figma `Organism/RangePanel` 300x235. Handles are the controls. */
export function RangePanel({ silent, peak, feeds, playing, canPlay, style, onTogglePlay, onChange, onReset, onClose }: {
  silent: number
  peak: number
  feeds: string
  playing: boolean
  canPlay: boolean
  style?: React.CSSProperties
  onTogglePlay: () => void
  onChange: (range: [number, number]) => void
  onReset: () => void
  onClose: () => void
}) {
  const lo = Math.min(silent, peak)
  const hi = Math.max(silent, peak)
  const left = ((lo + 1) / 2) * 100
  const width = Math.max(1.5, ((hi - lo) / 2) * 100)
  return (
    <PanelShell title="Range" chip={`${fmtRange(silent)} - ${fmtRange(peak)}`} onClose={onClose} width={300} style={style}>
      <div className="travel" aria-label="Silent to peak range">
        <div className="travel__track" aria-hidden="true">
          <span className="travel__span" style={{ left: `${left}%`, width: `${width}%` }} />
        </div>
        <TravelHandle value={silent} label="Silent" min={-1} max={peak} onChange={(v) => onChange([v, peak])} />
        <TravelHandle value={peak} label="Peak" min={silent} max={1} onChange={(v) => onChange([silent, v])} />
        <button
          type="button"
          className="travel__preview"
          disabled={!canPlay}
          onClick={onTogglePlay}
          aria-label={playing ? 'Pause range preview' : 'Preview range on shape'}
          aria-pressed={playing}
        >
          <span className="travel__play" aria-hidden="true">{playing ? '❚❚' : '▶'}</span>
          <Text variant="caption" tone="muted">Preview</Text>
        </button>
      </div>
      <Divider />
      <Text variant="caption" tone="muted">
        Silent is the low handle, Peak the high one. The span is the parameter own range; the handles are its min and max.
      </Text>
      <PanelFooter feeds={feeds} onReset={onReset} />
    </PanelShell>
  )
}

const WIRED_PRESETS = PRESET_COPY.filter((p) => p.wired).map((p) => p.id)

/** Split width floor: below it the panel stacks (sources on top). */
const REACT_MIN_SPLIT = 560

function ReactivitySections({ row, presetNote, onPatchReactivity }: {
  row: PresetRow
  presetNote: string
  onPatchReactivity: (patch: Partial<RowReactivity>) => void
}) {
  const r = row.reactivity
  const pulse = row.presetId === 'Pulse'
  return (
    <div className="react-sections">
      <section className="dock-pop__card" aria-label="Band">
        <div className="dock-pop__cardhead">
          <Text variant="body-strong">Band</Text>
          <Text variant="value">{Math.round(row.band[0])} – {Math.round(row.band[1])} Hz</Text>
        </div>
        <Text variant="caption" tone="muted">{presetNote}</Text>
      </section>

      <section className="dock-pop__card" aria-label="Response">
        <div className="dock-pop__cardhead">
          <Text variant="body-strong">Response</Text>
        </div>
        <EnvelopePreview attack={r.attack} release={r.release} threshold={r.threshold} />
        <div className="dock-pop__row">
          <Text variant="label" tone="muted">Threshold</Text>
          <div className="param-control">
            <Slider value={r.threshold} min={0} max={1} step={0.01} showValue={false} width="fill" label="Threshold" onChange={(v) => onPatchReactivity({ threshold: v })} />
            <ValueInput value={r.threshold} min={0} max={1} step={0.01} label="Threshold value" onChange={(v) => onPatchReactivity({ threshold: v })} />
          </div>
        </div>
        <div className="dock-pop__row dock-pop__indent">
          <Text variant="label" tone="muted">Attack</Text>
          <div className="param-control">
            <Slider value={r.attack} min={0} max={0.5} step={0.005} showValue={false} width="fill" label="Attack" onChange={(v) => onPatchReactivity({ attack: v })} />
            <ValueInput value={r.attack} min={0} max={0.5} step={0.005} label="Attack value" onChange={(v) => onPatchReactivity({ attack: v })} />
          </div>
        </div>
        <div className="dock-pop__row dock-pop__indent">
          <Text variant="label" tone="muted">Release</Text>
          <div className="param-control">
            <Slider value={r.release} min={0} max={0.5} step={0.005} showValue={false} width="fill" label="Release" onChange={(v) => onPatchReactivity({ release: v })} />
            <ValueInput value={r.release} min={0} max={0.5} step={0.005} label="Release value" onChange={(v) => onPatchReactivity({ release: v })} />
          </div>
        </div>
        <div className="dock-pop__row">
          <Text variant="label" tone="muted">Glide</Text>
          <div className="param-control">
            <Slider value={r.response} min={0} max={1} step={0.01} showValue={false} width="fill" label="Response glide" onChange={(v) => onPatchReactivity({ response: v })} />
            <ValueInput value={r.response} min={0} max={1} step={0.01} label="Response glide value" onChange={(v) => onPatchReactivity({ response: v })} />
          </div>
        </div>
      </section>

      <section className="dock-pop__card" aria-label="Force">
        <div className="dock-pop__cardhead">
          <Text variant="body-strong">Force</Text>
        </div>
        <ForcePreview force={r.force} />
        <div className="param-control">
          <Slider value={r.force} min={0} max={1} step={0.01} showValue={false} width="fill" label="Force" onChange={(v) => onPatchReactivity({ force: v })} />
          <ValueInput value={r.force} min={0} max={1} step={0.01} label="Force value" onChange={(v) => onPatchReactivity({ force: v })} />
        </div>
        <Text variant="caption" tone="muted">
          Eased: 0.5 on the slider is 0.32 of the gain.
        </Text>
      </section>

      {pulse ? (
        <section className="dock-pop__card" aria-label="Pulse">
          <div className="dock-pop__cardhead">
            <Text variant="body-strong">Pulse</Text>
          </div>
          <div className="flex items-center gap-2">
            <Text variant="label" tone="muted">Curve</Text>
            <Segmented value={r.curve} options={['linear', 'exp', 'spring']} label="Pulse curve" onChange={(value) => onPatchReactivity({ curve: value as RowReactivity['curve'] })} />
          </div>
        </section>
      ) : null}
    </div>
  )
}

/**
 * Reactivity — split view with a min width (rail 168 + sections); when the
 * host cannot fit it, the panel stacks to a single view with the Sources
 * panel on top. `layout` forces a view; `auto` measures the parent.
 */
export function ReactivityPanel({ row, presetNote, enabled, layout = 'auto', style, onPresetChange, onPatchReactivity, onToggleEnabled, onResetAudio, onClose }: {
  row: PresetRow
  presetNote: string
  enabled: boolean
  layout?: 'auto' | 'split' | 'stacked'
  style?: React.CSSProperties
  onPresetChange: (presetId: string) => void
  onPatchReactivity: (patch: Partial<RowReactivity>) => void
  onToggleEnabled: (enabled: boolean) => void
  onResetAudio: () => void
  onClose: () => void
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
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
  const sections = <ReactivitySections row={row} presetNote={presetNote} onPatchReactivity={onPatchReactivity} />
  return (
    <div ref={rootRef} className={`panel dock-pop dock-pop--react${stacked ? ' dock-pop--react-stacked' : ''}`} role="dialog" aria-modal="false" aria-label={`Reactivity, ${row.presetId}`} style={style}>
      <div className="panel__head">
        <Text variant="subtitle" className="truncate">Reactivity</Text>
        <Text variant="caption" tone="muted" aria-hidden="true">/</Text>
        <Text variant="subtitle" className="truncate">{row.presetId}</Text>
        <span className="dock-head__spacer" aria-hidden="true" />
        <span className="calib-pill" title="Audio calibration of the source preset">
          <span className="dot" aria-hidden="true" />
          Reactivity calibration
        </span>
        <IconButton icon="x" label="Close reactivity" onClick={onClose} />
      </div>
      <Divider />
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
export function AdvancedPanel({ target, modulation, link, defaults, style, onPatchModulation, onToggleLink, onResetTarget, onClose }: {
  target: string | null
  modulation: Modulation | undefined
  link: LinkState
  defaults: { motion: string; direction: string }
  style?: React.CSSProperties
  onPatchModulation: (patch: ModPatch) => void
  onToggleLink: (key: LinkKey) => void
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
      width={320}
      style={style}
      className="dock-pop--adv"
      onPatchModulation={onPatchModulation}
      onToggleLink={onToggleLink}
      onReset={onResetTarget}
      onClose={onClose}
    />
  )
}

export { DEFAULT_REACTIVITY }
