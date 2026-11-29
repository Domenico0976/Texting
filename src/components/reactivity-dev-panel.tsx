// reactivity-dev-panel.tsx - the dev bench for the reactivity panel.
// Same logic as the Figma panel, minimal design: core sections in signal order
// (Band -> Response -> Range -> Force), the preset section adds/replaces/hides,
// roam calibration last, live readout at the bottom.
// One file, native controls, no tokens and no components: this is the bench, not the design.
import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_CHANNELS, DEFAULT_GLOBAL, globalOf, radiusCells, SNAP_HOLD_MS,
  type AudioEngine, type AudioPresetKey, type CellAudioConfig, type CellAudioDebug, type CellCoord, type ModCurve,
} from '../lib/audio'

import { presetCopy, type ExtraKind } from '../lib/preset-copy'
import { dancingOf, defaultCeiling, EFFECT_SPAN, modulationFromConfig, type Modulation, type MoveDirection, type MoveMotion, type Target } from '../lib/modulation'
import type { EdgeMode } from '../lib/cell-travel'
import { devPresets, levelConfig } from '../lib/dev-presets'

type Props = {
  engine: AudioEngine
  config: CellAudioConfig
  onConfig: (c: CellAudioConfig) => void
  selected: CellCoord | null
  shapeSelected: boolean
  onShapeSelected: (v: boolean) => void
  debug: CellAudioDebug | null
  /** the ring the old bench exposed; it lives in the debug section now */
  debugRing?: boolean
  onDebugRing?: (v: boolean) => void
}

type Extra = ExtraKind

const CURVES: ModCurve[] = ['linear', 'exp', 'spring']

const pv = '#8b5cf6'
// T64: the panel is part of the timeline module, in flow below the canvas, not an overlay.
const box: React.CSSProperties = {
  position: 'relative', width: '100%', maxHeight: 'none',
  overflow: 'visible', padding: 10, background: 'rgba(14,15,20,0.95)', color: '#e9e9ee',
  border: 'none', borderTop: '1px solid rgba(255,255,255,0.12)', borderRadius: 0, font: '12px system-ui',
}
const card: React.CSSProperties = { marginTop: 8, padding: '8px 10px', background: 'rgba(255,255,255,0.035)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 8 }
const head: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }
const title: React.CSSProperties = { fontSize: 11, letterSpacing: 0.5, textTransform: 'uppercase', color: '#9a9aa5', flex: 1 }
const row: React.CSSProperties = { display: 'grid', gridTemplateColumns: '74px 1fr 46px', gap: 8, alignItems: 'center', marginTop: 6 }
const input: React.CSSProperties = { width: '100%', background: '#1c1e26', color: '#e9e9ee', border: '1px solid #343845', borderRadius: 6, padding: '3px 6px', font: '11px system-ui' }
const chip: React.CSSProperties = { textAlign: 'right', font: '11px ui-monospace, SFMono-Regular, Menlo, monospace', color: '#cfcfd8' }
const note: React.CSSProperties = { marginTop: 6, fontSize: 10, lineHeight: 1.35, color: '#8b8f9a' }
const badge = (tone: string): React.CSSProperties => ({
  fontSize: 9, letterSpacing: 0.5, textTransform: 'uppercase', padding: '2px 5px', borderRadius: 4,
  background: tone === 'off' ? 'rgba(255,255,255,0.08)' : 'rgba(139,92,246,0.22)', color: tone === 'off' ? '#9a9aa5' : '#c9b8ff',
})

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const fmt = (v: number, d = 2) => v.toFixed(d)

export default function ReactivityDevPanel({ engine, config, onConfig, selected, shapeSelected, onShapeSelected, debug, debugRing, onDebugRing }: Props) {
  const [open, setOpen] = useState(true)
  const [debugOpen, setDebugOpen] = useState(false)
  const [fps, setFps] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let raf = 0, n = 0, t0 = performance.now()
    const tick = () => {
      n++
      const t = performance.now()
      if (t - t0 >= 500) { setFps(Math.round((n * 1000) / (t - t0))); n = 0; t0 = t }
      const p = engine.isPlaying
      setPlaying((v) => (v === p ? v : p))
      setReady((v) => (v === engine.ready ? v : engine.ready))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [engine])

  const patch = (p: Partial<CellAudioConfig>) => onConfig({ ...config, ...p })
  const patchMod = (id: string, p: Partial<Modulation>) => patch({ modulations: (config.modulations ?? []).map((x) => (x.id === id ? { ...x, ...p } : x)) })
  const patchGlobal = (p: Partial<typeof DEFAULT_GLOBAL>) => patch({ global: { ...globalOf(config), ...p } })
  const preset = devPresets.find((p) => p.id === (config.devPreset ?? 'Bass')) ?? devPresets[0]
  const copy = presetCopy(preset.id)
  const conflicts = debug?.conflicts ?? []
  const dance = dancingOf(config.effects?.dancing)
  const patchDance = (p: Partial<typeof dance>) => patch({ effects: { ...(config.effects ?? {}), dancing: { ...(config.effects?.dancing ?? {}), ...p } } })
  const addMod = (target: Target) => {
    const id = 'm' + Math.random().toString(36).slice(2, 6)
    const base = config.modulations ?? []
    const effectSpan = typeof target === 'string' ? undefined : EFFECT_SPAN[target.effect]?.[target.param]
    const peak = effectSpan ? Math.min(0, effectSpan[0]) : 0
    onConfig({
      ...config,
      modulations: [...base, modulationFromConfig(id, config.reactTo, {
        band: config.band,
        response: glob.response,
        // an extra is its own process: full swing and full force, otherwise it inherits #0's size
        // range and half force and every effect reads one seventh of its knob
        range: [1, peak],
        force: 1,
        curve: config.curve ?? 'linear',
        channels: config.channels,
      }, target, defaultCeiling(target))],
    })
  }
  const bandOff = (copy.hide ?? []).includes('Band')
  const respOff = (copy.hide ?? []).includes('Response')
  const respReplaced = copy.replace === 'Response'
  const dimCard: React.CSSProperties = { opacity: 0.45, pointerEvents: 'none' }
  const range: [number, number] = config.range ?? [1, config.minScale]
  const force = config.force ?? config.sensitivity / 100
  const glob = globalOf(config)
  const band = config.band ?? [20, 500]
  const curve = config.curve ?? 'linear'
  const ch = config.channels ?? DEFAULT_CHANNELS
  const level = debug?.raw ?? 0
  const shaped = debug?.shaped ?? 0
  const size = debug?.size ?? range[0]
  const amount = debug?.amount ?? 0
  const curveOut = debug?.curve ?? 0
  const gainRange = debug?.gainRange ?? 0
  const bandLevel = debug?.band ?? 0
  const radius = radiusCells(amount, bandLevel, glob.scatter)
  const ceiling = Math.pow(Math.min(1, Math.max(0, force)), 1.7) * glob.depth
  const state = !ready ? 'NoAudio' : 'Live'
  const dim: React.CSSProperties = state === 'Live' ? {} : { opacity: 0.35, pointerEvents: 'none' }
  const target = shapeSelected ? 'Shape' : selected ? `Cell ${selected.x + 1}·${selected.y + 1}` : 'none'
  const status = state === 'NoAudio' ? 'load audio' : !config.enabled ? 'disabled' : !shapeSelected && !selected ? 'pick a target' : amount === 0 && playing ? 'waiting for signal' : 'live'

  if (!open) {
    return (
      <button
        style={{ ...box, width: 40, height: 40, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#e9e9ee' }}
        title={`React to · ${status} (click to open)`}
        onClick={() => setOpen(true)}>
        <svg width='20' height='20' viewBox='0 0 20 20' aria-hidden>
          <path d='M2 10h2.2l1.8-5.2L9 15.2l2.2-7 1.3 1.8H18' fill='none' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round' />
        </svg>
        <span style={{
          position: 'absolute', top: 5, right: 5, width: 6, height: 6, borderRadius: 3,
          background: state === 'Live' ? '#8ee6a5' : '#fbbf24',
        }} />
      </button>
    )
  }

  return (
    <div style={box}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <strong style={{ fontSize: 12 }}>React to</strong>
        <span style={badge('on')}>beta</span>
        <span style={badge('off')}>{preset.id}</span>
        <span style={{ flex: 1 }} />
        <span style={{ ...chip, color: '#8b8f9a', textAlign: 'left' }}>{fps} fps</span>
        <button style={{ ...input, width: 24, padding: 0, cursor: 'pointer' }} title="Collapse to the icon" onClick={() => setOpen(false)}>×</button>
      </div>

      {/* the audio control lives in the bottom dock; this panel starts at the target */}
      <div style={dim}>
      {/* target: the panel is bound to the audio, the target only says where it lands */}
      <div style={{ display: 'flex', gap: 6 }}>
        <Seg options={['Cells', 'Shape']} active={shapeSelected ? 'Shape' : 'Cells'}
          onChange={(v) => onShapeSelected(v === 'Shape')} />
        <span style={{ ...chip, flex: 1, textAlign: 'left', color: '#9a9aa5', overflow: 'hidden', whiteSpace: 'nowrap' }}>{target}</span>
      </div>

      <div style={{ ...note, textTransform: 'uppercase', letterSpacing: 0.6, color: '#9a9aa5', marginTop: 10 }}>Reactivity</div>

      {/* core 1/4 - Band */}
      <div style={{ ...card, ...(bandOff ? dimCard : {}) }}>
        <div style={head}>
          <span style={title}>1 · Band</span>
          <span style={badge(bandOff ? 'off' : 'off')}>{bandOff ? 'hidden' : config.reactTo}</span>
        </div>
        <Slider label="Lo Hz" value={band[0]} min={20} max={2000} step={10}
          onChange={(v) => patch({ band: [clamp(v, 20, band[1] - 10), band[1]] })} />
        <Slider label="Hi Hz" value={band[1]} min={100} max={16000} step={10}
          onChange={(v) => patch({ band: [band[0], clamp(v, band[0] + 10, 16000)] })} />
        <div style={note}>{copy.bandNote || 'No band for this preset: the source arrives already separated.'}</div>
      </div>

      {/* core 2/4 - Response */}
      <div style={{ ...card, ...((respOff || respReplaced) ? dimCard : {}) }}>
        <div style={head}>
          <span style={title}>2 · Response</span>
          <span style={badge('off')}>{respOff ? 'hidden' : respReplaced ? 'replaced' : 'envelope'}</span>
        </div>
        <Slider label="Threshold" value={config.threshold} min={0} max={0.95} step={0.01} onChange={(v) => patch({ threshold: v })} />
        <Slider label="Attack ms" value={config.attack * 1000} min={0} max={1000} step={1} onChange={(v) => patch({ attack: v / 1000 })} />
        <Slider label="Release ms" value={config.release * 1000} min={0} max={2000} step={1} onChange={(v) => patch({ release: v / 1000 })} />
        <Slider label="Steps" value={config.steps} min={0} max={16} step={1} onChange={(v) => patch({ steps: v })} />
        {(respOff || respReplaced) && (
          <div style={note}>
            {respOff ? 'This preset has no envelope: the curve is the source.' : `Replaced by the ${preset.id} section below.`}
          </div>
        )}
      </div>

      {/* core 3/4 - Range */}
      <div style={card}>
        <div style={head}><span style={title}>3 · Range</span><span style={badge('off')}>{range[1] >= 0.999 ? 'flat' : range[1] < 0.2 ? 'deep' : 'shrink'}</span></div>
        <Slider label="Silent" value={range[0]} min={-1} max={1} step={0.01}
          onChange={(v) => patch({ range: [v, range[1]] })} />
        <Slider label="Peak" value={range[1]} min={-1} max={1} step={0.01}
          onChange={(v) => patch({ range: [range[0], v] })} />
        <Transfer range={range} />
        <div style={note}>Silence is the zero point: the travel Silent → Peak is the depth. Both are sizes, 1 = reference; Peak below Silent shrinks.</div>
      </div>

      {/* core 4/4 - Force */}
      <div style={card}>
        <div style={head}><span style={title}>4 · Force</span><span style={badge('off')}>{fmt(force, 2)}</span></div>
        <Slider label="Force" value={force} min={0} max={1} step={0.01}
          onChange={(v) => patch({ force: v, sensitivity: Math.round(v * 100) })} />
        <div style={note}>Eased: 0.5 on the slider is 0.32 of the gain, 1 is 1. Ceiling now {fmt(ceiling, 2)}.</div>
      </div>

      {/* global power layer: bounds the whole chain so a control at 1 stays playable */}
      <div style={{ ...card, borderColor: 'rgba(139,92,246,0.35)' }}>
        <div style={head}>
          <span style={title}>Global · power</span>
          <span style={badge('on')}>{fmt(glob.depth, 2)}</span>
        </div>
        <Slider label="Depth" value={glob.depth} min={0} max={1} step={0.01} onChange={(v) => patchGlobal({ depth: v })} />
        <Slider label="Scatter" value={glob.scatter} min={0} max={1} step={0.01} onChange={(v) => patchGlobal({ scatter: v })} />
        <Slider label="Speed" value={glob.speed} min={0} max={1} step={0.01} onChange={(v) => patchGlobal({ speed: v })} />
        <Slider label="Glide" value={glob.response} min={0} max={1} step={0.01} onChange={(v) => patchGlobal({ response: v })} />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8 }}>
          <input type="checkbox" checked={config.autoGain !== false} onChange={(e) => patch({ autoGain: e.target.checked })} />
          <span style={{ fontSize: 11, color: '#b9bcc6' }}>auto gain · learn the track range</span>
        </label>
        <div style={note}>
          Depth caps the amount ({fmt(ceiling, 2)}), Scatter caps the radius ({fmt(0.9 + 2.1 * glob.scatter, 2)} cells),
          Speed goes 0.3×–1.6×. Glide is the final smoothing: 0 follows every hit, 1 swells over ~0.4 s.
          Max is fast, not violent.
        </div>
      </div>

      {/* preset section: add / replace / hide, never moves the core */}
      {preset.extra && (
        <div style={{ ...card, borderLeft: `2px solid ${preset.wired ? pv : '#4a4d59'}` }}>
          <div style={head}>
            <span style={{ ...title, color: '#cfcfe0' }}>{preset.id}</span>
            <span style={badge(preset.wired ? 'on' : 'off')}>{preset.verb}</span>
            <span style={{ flex: 1 }} />
            <span style={{ ...chip, color: preset.wired ? '#c9b8ff' : '#8b8f9a', textAlign: 'left' }}>
              {preset.wired ? 'wired' : 'label only'}
            </span>
          </div>
          {preset.extra === 'pulse' && (
            <>
              <Seg options={CURVES} active={curve} onChange={(v) => patch({ curve: v as ModCurve })} />
              <Slider label="Attack" value={ch.attack} min={0} max={1} step={0.01}
                onChange={(v) => patch({ channels: { ...ch, attack: v } })} />
              <Slider label="Sustain" value={ch.sustain} min={0} max={1} step={0.01}
                onChange={(v) => patch({ channels: { ...ch, sustain: v } })} />
              <div style={note}>Two channels, one effect: the attack and the band's sustain are normalised separately, so neither takes the range from the other.</div>
            </>
          )}
          {preset.extra === 'snap' && (
            <>
              <div style={row}><span>Interval</span><span style={{ color: '#8b8f9a' }}>1/8</span><span style={chip}>idle</span></div>
              <div style={row}><span>Hold</span><span style={{ color: '#8b8f9a' }}>{SNAP_HOLD_MS} ms</span><span style={chip}>fixed</span></div>
            </>
          )}
          {preset.extra === 'bpm' && (
            <div style={row}><span>Division</span><span style={{ color: '#8b8f9a' }}>1/4</span><span style={chip}>idle</span></div>
          )}
          {preset.extra === 'stems' && (
            <>
              <span style={{ ...note, marginTop: 2 }}>Stem (band proxy)</span>
              <Seg options={['drums', 'bass', 'vocals', 'other']} active={config.stem ?? 'drums'}
                onChange={(v) => patch({ stem: v as CellAudioConfig['stem'] })} />
            </>
          )}
          {copy.extra?.note && <div style={note}>{copy.extra.note}</div>}
          {!preset.wired && <div style={{ ...note, color: '#7f8391' }}>Params are shown, the engine ignores them.</div>}
        </div>
      )}

      {/* modulations: the two levels. #0 is the panel's own react-to (size); extras target another
          property or a numeric Dancing parameter and compose over its base value. */}
      <div style={card}>
        <div style={head}>
          <span style={title}>Modulations</span>
          <span style={badge('off')}>{(debug?.modulations ?? []).length}</span>
        </div>
        {(debug?.modulations ?? []).map((m) => {
          const cfgMod = (config.modulations ?? []).find((x) => x.id === m.id)
          const isMove = m.target === 'cell.offsetX' || m.target === 'cell.offsetY'
          const isRot = m.target === 'cell.rotation'
          const isRadius = m.target === 'cell.cornerRadius' || m.target === 'cell.innerRadius'
          const isY = m.target === 'cell.offsetY'
          const rangeX = Math.max(1, debug?.group?.rangeX ?? 15)
          const rangeY = Math.max(1, debug?.group?.rangeY ?? 15)
          const effectSpan = cfgMod && typeof cfgMod.target !== 'string' ? EFFECT_SPAN[cfgMod.target.effect]?.[cfgMod.target.param] : undefined
          const effectParam = cfgMod && typeof cfgMod.target !== 'string' ? cfgMod.target.param : ''
          const effectMax = effectSpan ? effectSpan[1] - effectSpan[0] : undefined
          const unitMax = isMove ? (isY ? rangeY : rangeX) : isRot ? 180 : isRadius ? 0.5 : effectMax ?? 1
          const step = isRot ? 1 : isMove ? 0.25 : 0.01
          const ceiling = cfgMod?.ceiling
          const edge: EdgeMode = cfgMod?.edge ?? 'stop'
          const motion: MoveMotion = cfgMod?.motion ?? 'fade'
          const dir: MoveDirection = cfgMod?.direction ?? (isY ? 'down' : 'right')
          const nextEdge: EdgeMode = edge === 'stop' ? 'loop' : edge === 'loop' ? 'pingpong' : 'stop'
          const nextDir: MoveDirection = isY ? (dir === 'up' ? 'down' : 'up') : (dir === 'left' ? 'right' : 'left')
          const arrow = dir === 'left' ? '←' : dir === 'right' ? '→' : dir === 'up' ? '↑' : '↓'
          return (
            <div key={m.id}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4, font: '10px ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                <span style={{ width: 72, color: m.id === 'm0' ? '#c9b8ff' : '#cfcfd8', overflow: 'hidden' }}>{m.source}</span>
                <span style={{ flex: 1, color: '#8b8f9a', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.target}</span>
                {isMove && (
                  <span style={{ width: 20, textAlign: 'right', color: '#9a9aa5' }} title="Onsets of the source band">
                    #{m.steps ?? 0}
                  </span>
                )}
                <span style={{ width: 34, textAlign: 'right', color: m.applied ? '#c9b8ff' : '#6f7380' }}>
                  {m.applied ? fmt(m.delta, 2) : '—'}
                </span>
                {m.id !== 'm0' && (
                  <button style={{ ...input, width: 18, padding: 0, cursor: 'pointer' }} title="Remove this modulation"
                    onClick={() => patch({ modulations: (config.modulations ?? []).filter((x) => x.id !== m.id) })}>×</button>
                )}
              </div>
              {m.id !== 'm0' && (
                <div style={{ display: 'flex', gap: 4, alignItems: 'center', margin: '2px 0 0 10px', font: '10px ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                  <span style={{ color: '#6f7380' }} title="Ceiling: the audio sweeps the value from 0 to this number, never past it">ceil</span>
                  <input type="range" min={0} max={unitMax} step={step} value={ceiling ?? unitMax}
                    onChange={(e) => patchMod(m.id, { ceiling: Number(e.target.value) })}
                    onDoubleClick={() => patchMod(m.id, { ceiling: undefined })}
                    title={`Ceiling in ${isMove ? 'cells' : isRot ? 'degrees' : isRadius ? 'cells of radius' : effectParam === 'radius' ? 'cells of radius' : effectParam === 'speed' ? 'speed multiplier' : 'fraction'}: 0 → value. Auto = the ${isMove ? 'grid range on this group' : 'maximum delta'}. Double-click for auto.`}
                    style={{ width: isMove ? 46 : 96, accentColor: '#c9b8ff' }} />
                  <span style={{ width: 30, textAlign: 'right', color: ceiling == null ? '#7f8391' : '#cfcfd8' }}>
                    {ceiling == null ? 'auto' : isRot ? `${Math.round(ceiling)}°` : isMove ? `${ceiling.toFixed(1)}c` : ceiling.toFixed(2)}
                  </span>
                  {isMove && (
                    <>
                      <span style={{ color: '#6f7380', marginLeft: 2 }}>edge</span>
                      <button style={{ ...input, width: 'auto', padding: '1px 4px', cursor: 'pointer', color: '#c9b8ff' }}
                        title="Each trigger moves one cell: stop at the range, loop ignores it and wraps on the grid, ping-pong bounces inside it"
                        onClick={() => patchMod(m.id, { edge: nextEdge })}>{edge === 'pingpong' ? 'ping' : edge}</button>
                      <span style={{ color: '#6f7380' }}>move</span>
                      <button style={{ ...input, width: 'auto', padding: '1px 4px', cursor: 'pointer', color: '#c9b8ff' }}
                        title="What moves: the picked group, or the whole filled shape as one block. Movement is committed to the grid data."
                        onClick={() => patchMod(m.id, { motion: motion === 'whole' ? undefined : 'whole' })}>{motion === 'whole' ? 'whole' : 'group'}</button>
                      <span style={{ color: '#6f7380' }}>dir</span>
                      <button style={{ ...input, width: 'auto', padding: '1px 5px', cursor: 'pointer', color: '#c9b8ff' }}
                        title="The step direction: left/up take the negative sign and measure the range to that edge"
                        onClick={() => patchMod(m.id, { direction: nextDir })}>{arrow}</button>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
        {conflicts.length > 0 && (
          <div style={{ ...note, color: '#f87171' }}>
            {conflicts.join(', ')} already has a modulation: the second one is ignored.
          </div>
        )}
        <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod('cell.padding')}>+ padding</button>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod('cell.size')} title="Shows the conflict: size is already taken by #0">+ size</button>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod('shape.goop')}
            title="Modulates the goop of the shape, the same parameter that lives in Controls · Shape SDF">+ goop</button>
        </div>
        <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod('cell.offsetX')}
            title="Moves the picked cells along X; the ceiling is the cells to the edge of the grid">+ offset X</button>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod('cell.offsetY')}
            title="Moves the picked cells along Y; the ceiling is the cells to the edge of the grid">+ offset Y</button>
        </div>
        <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod('cell.rotation')}
            title="Rotates the picked cells' ink around their own centre, in degrees">+ rotation</button>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod('cell.opacity')}
            title="Fades the picked cells' ink out (1 = opaque)">+ opacity</button>
        </div>
        <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod('cell.cornerRadius')}
            title="Rounds the picked cells' own corners, on top of the global corner radius">+ radius</button>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod('cell.innerRadius')}
            title="Rounds the inner joint between two filled cells (the concave fillet)">+ inner radius</button>
        </div>
        <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod({ effect: 'dancing', param: 'radius' })}
            title="Modulates Dancing radius in cells">+ dance radius</button>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod({ effect: 'dancing', param: 'grain' })}
            title="Modulates Dancing grain, capped by global Scatter">+ dance grain</button>
        </div>
        <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod({ effect: 'dancing', param: 'speed' })}
            title="Modulates Dancing speed multiplier">+ dance speed</button>
          <button style={{ ...input, flex: 1, cursor: 'pointer' }} onClick={() => addMod({ effect: 'dancing', param: 'response' })}
            title="Modulates Dancing final glide">+ dance glide</button>
        </div>
        <div style={note}>
          #0 follows this panel's react-to and owns cell.size. Extras get their own follower, gain window and glide;
          values are summed and clamped, so their order does not matter.
          <br />
          <b>ceil</b> is the value the loudest sound reaches: silence 0 → ceil, never past it. <b>auto</b> = the
          parameter max (the grid range for an offset). Double-click the slider to go back to auto.
        </div>
        {debug?.group && (
          <div style={{ ...note, color: '#8b93a7', font: '10px ui-monospace, SFMono-Regular, Menlo, monospace' }}>
            group {debug.group.mask}/{debug.group.cells} cells · pass {debug.group.on} · off{' '}
            {fmt(debug.group.offX, 2)}, {fmt(debug.group.offY, 2)} · move {debug.group.moveX ?? 0},{debug.group.moveY ?? 0} · {fmt(debug.group.scale ?? 1, 2)}×{' '}
            {Math.round(debug.group.rot ?? 0)}° · α {fmt(debug.group.alpha ?? 1, 2)} · r {fmt(debug.group.radius ?? 0.5, 2)}/{fmt(debug.group.inner ?? 0.5, 2)} · {debug.group.coords}
            {debug.group.grid && <> · grid {debug.group.grid.ox} / {debug.group.grid.oyBottom} / {debug.group.grid.cell}</>}
            {debug.kinetic && <> · k {fmt(debug.kinetic.amt, 2)}/{debug.kinetic.selOn} @{debug.kinetic.selX}:{debug.kinetic.selY} r{fmt(debug.kinetic.radiusCells ?? 0, 1)}</>}
          </div>
        )}
      </div>

      {/* the Dancing effect: its own five parameters, so the shape's properties stay free. It is a
          modulation level of its own and starts disabled. */}
      <div style={{ ...card, borderLeft: `2px solid ${dance.enabled ? pv : '#4a4d59'}` }}>
        <div style={head}>
          <span style={{ ...title, color: dance.enabled ? '#cfcfe0' : '#8b8f9a' }}>Dancing</span>
          <span style={badge(dance.enabled ? 'on' : 'off')}>{dance.enabled ? 'effect' : 'off'}</span>
          <span style={{ flex: 1 }} />
          <label style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 10, color: '#b9bcc6' }}>
            <input type="checkbox" checked={dance.enabled} onChange={(e) => patchDance({ enabled: e.target.checked })} /> effect on
          </label>
          <span style={chip} title="Scope: what the effect may move">{dance.scope}</span>
        </div>
        <div style={dance.enabled ? undefined : { opacity: 0.45, pointerEvents: 'none' }}>
          <Slider label="Radius" value={dance.radius} min={0.5} max={3} step={0.01} onChange={(v) => patchDance({ radius: v })} />
          <Slider label="Grain" value={dance.grain} min={0} max={1} step={0.01} onChange={(v) => patchDance({ grain: v })} />
          <Slider label="Speed" value={dance.speed} min={0.3} max={1.6} step={0.01} onChange={(v) => patchDance({ speed: v })} />
          <Slider label="Glide" value={dance.response} min={0} max={1} step={0.01} onChange={(v) => patchDance({ response: v })} />
          <Seg options={['cells', 'shape', 'both']} active={dance.scope} onChange={(v) => patchDance({ scope: v as typeof dance.scope })} />
        </div>
        <div style={note}>
          Off by default. Cells move the per-cell grain only, shape the space warp only. Radius scales the warp,
          grain is capped by global Scatter. Numeric fields accept audio modulations; scope stays manual.
          {debug?.dancing && <> · live r{fmt(debug.dancing.radius, 2)} g{fmt(debug.dancing.grain, 2)} s{fmt(debug.dancing.speed, 2)} gl{fmt(debug.dancing.response, 2)}</>}
        </div>
      </div>

      {/* debug: the bench readouts, closed by default so the beta UI stays readable */}
      <div style={{ ...card, padding: 8 }}>
        <button style={{ ...input, width: '100%', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          onClick={() => setDebugOpen((v) => !v)}>
          <span>Debug · roam + live</span>
          <span style={{ color: '#8b8f9a' }}>{debugOpen ? '▾' : '▸'}</span>
        </button>
        {debugOpen && (
          <>
            <div style={{ ...head, marginTop: 10 }}><span style={title}>Roam</span><span style={badge('off')}>calibration</span></div>
            <Slider label="Seed" value={config.roamSeed ?? 0} min={0} max={64} step={1} onChange={(v) => patch({ roamSeed: v })} />
            <Slider label="Band" value={config.roamBand ?? 0.5} min={0} max={1} step={0.01} onChange={(v) => patch({ roamBand: v })} />
            <Slider label="Speed" value={config.roamSpeed ?? 1} min={0} max={3} step={0.01} onChange={(v) => patch({ roamSpeed: v })} />
            <div style={{ ...head, marginTop: 10 }}>
              <span style={title}>Live</span>
              <span style={badge(status === 'live' || status === 'waiting for signal' ? 'on' : 'off')}>{status}</span>
            </div>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4, fontSize: 11, color: '#b9bcc6' }}>
              <input type="checkbox" checked={!!debugRing} onChange={(e) => onDebugRing?.(e.target.checked)} /> debug ring
            </label>
            <Meter label="level" value={level} />
            <Meter label="curve" value={curveOut} />
            <Meter label="shaped" value={shaped} />
            <Meter label="range" value={Math.min(1, gainRange)} note={fmt(gainRange, 3)} />
            <Meter label="size" value={(size + 1) / 2} note={fmt(size, 2)} />
            <Meter label="amount" value={(amount + 1) / 2} note={fmt(amount, 2)} />
            <div style={{ display: 'flex', gap: 10, marginTop: 6, font: '11px ui-monospace, monospace', color: '#a9adb9', flexWrap: 'wrap' }}>
              <span>radius {fmt(radius, 2)} cells</span>
              <span>engine {engine.id}</span>
              <span>{fmt(fps, 0)} fps</span>
              <span title="Onset counts per band: kick / snare / hihat / low">onsets {(debug?.onsets ?? [0, 0, 0, 0]).join('/')}</span>
            </div>
          </>
        )}
      </div>
      </div>

      <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', flex: 1 }}>
          <input type="checkbox" checked={config.enabled} onChange={(e) => patch({ enabled: e.target.checked })} /> enabled
        </label>
        <button style={{ ...input, width: 'auto', cursor: 'pointer' }} onClick={() => onConfig(levelConfig(config.devPreset ?? 'Bass'))}>reset level</button>
      </div>
      <div style={note}>Drive: the Range end decides depth and direction, Force multiplies it, the curve eases the signal. Power shell: run the dev to see the values move.</div>
    </div>
  )
}

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label style={row}>
      <span style={{ color: '#b9bcc6' }}>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span style={chip}>{step < 0.1 ? fmt(value, 2) : Math.round(value)}</span>
    </label>
  )
}

function Seg({ options, active, onChange }: { options: string[]; active: string; onChange: (v: string) => void }) {
  return (
    <div style={{ display: 'flex', gap: 2, padding: 2, background: 'rgba(255,255,255,0.05)', borderRadius: 8 }}>
      {options.map((o) => (
        <button key={o} onClick={() => onChange(o)}
          style={{
            flex: 1, padding: '4px 8px', border: 'none', borderRadius: 6, cursor: 'pointer', font: '11px system-ui',
            background: o === active ? pv : 'transparent', color: o === active ? '#fff' : '#a9adb9',
          }}>{o}</button>
      ))}
    </div>
  )
}

function Meter({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '52px 1fr 42px', gap: 8, alignItems: 'center', marginTop: 4 }}>
      <span style={{ fontSize: 10, color: '#8b8f9a' }}>{label}</span>
      <div style={{ height: 4, background: 'rgba(255,255,255,0.08)', borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${clamp(value, 0, 1) * 100}%`, background: pv }} />
      </div>
      <span style={{ ...chip, fontSize: 10 }}>{note ?? fmt(value, 2)}</span>
    </div>
  )
}

// transfer preview: input -> output size, with the reference at 1
function Transfer({ range }: { range: [number, number] }) {
  const w = 100, h = 28
  const y = (v: number) => h - ((clamp(v, -1, 1) + 1) / 2) * h
  return (
    <svg width='100%' height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio='none' style={{ marginTop: 8, display: 'block' }}>
      <line x1={0} y1={y(1)} x2={w} y2={y(1)} stroke='rgba(255,255,255,0.16)' strokeDasharray='2 3' strokeWidth={0.6} />
      <line x1={0} y1={y(range[0])} x2={w} y2={y(range[1])} stroke={pv} strokeWidth={1.4} />
      <circle cx={0} cy={y(range[0])} r={1.8} fill={pv} />
      <circle cx={w} cy={y(range[1])} r={1.8} fill={pv} />
    </svg>
  )
}
