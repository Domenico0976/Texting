// T67 — Dock shell, UI basica: bar, waveform, tabella preset a 7 colonne, add/edit/delete.
// La logica viene da src/lib/preset-row.ts; nessun design system, scenes fuori scope.
import { useEffect, useRef, useState } from 'react'
import { Waveform } from '../components/waveform'

// Injected by vite.config.ts (define) in dev and build; 'dev-fallback' if missing.
declare const __BUILD_ID__: string | undefined
const BUILD_STAMP: string = (() => {
  try { return typeof __BUILD_ID__ === 'string' && __BUILD_ID__ ? __BUILD_ID__ : 'dev-fallback' }
  catch { return 'dev-fallback' }
})()
import { devPresets } from '../lib/dev-presets'
import { clampBand, clampRange, pathLabel, rowEffectParam, type PresetRow } from '../lib/preset-row'
import { downloadPresetExport, exportPresetRows } from '../lib/preset-export'
import { makeDemoKickWav } from '../lib/demo-audio'
import { CELL_PROPERTIES } from '../lib/cell-field'
import { canonicalCellProperty } from '../lib/cell-inspector'
import ReactivityPanel from './reactivity-panel'
import ReactToPanel from './react-to-panel'
import type { AudioEngine, CellAudioDebug, CellCoord } from '../lib/audio'

type PanelKind = 'reactToPanel' | 'source' | 'sensitivity' | 'range' | 'frequency'
type Props = {
  engine: AudioEngine
  rows: PresetRow[]
  onRows: (rows: PresetRow[]) => void
  onAdd: () => string
  debug: CellAudioDebug | null
  selected: CellCoord | null
  activeRowId: string | null
  onActivateRow: (id: string) => void
  onPickCells: (enabled: boolean) => void
  onPreviewRange: (id: string, range: [number, number]) => void
  statusLine?: string
}

const cell: React.CSSProperties = {
  padding: '3px 7px', background: '#1c1e26', color: '#d6d6de', border: '1px solid #343845',
  borderRadius: 4, cursor: 'pointer', font: '11px ui-monospace, Menlo, monospace',
}
const head: React.CSSProperties = { color: '#8b8f9a', font: '10px ui-monospace, Menlo, monospace', letterSpacing: 0.5 }
const targetLabel = (t: string): string => {
  const canonical = canonicalCellProperty(t)
  if (canonical) return CELL_PROPERTIES[canonical].label
  const labels: Record<string, string> = {
    'shape.size': 'Whole Shape · Size', 'shape.padding': 'Shape · Padding',
    'shape.cornerRadius': 'Shape · Corner radius', 'shape.innerRadius': 'Shape · Inner radius',
    'shape.goop': 'Shape · Goop diameter', 'shape.goopHeight': 'Shape · Goop height',
    'shape.goopProfile': 'Shape · Bridge pinch', 'shape.goopStrength': 'Shape · Goop force',
    'shape.goopDecay': 'Shape · Goop decay',
    'shape.joinAttack': 'Shape · Join attack', 'shape.joinRelease': 'Shape · Join release',
  }
  return labels[t] ?? t.replace('cell.', '').replace('grid.', '')
}

export default function Dock({ engine, rows, onRows, onAdd, debug, selected, activeRowId, onActivateRow, onPickCells, onPreviewRange, statusLine }: Props) {
  const [view, setView] = useState<'Presets' | 'Collapsed'>('Presets')
  const [open, setOpen] = useState<{ kind: PanelKind; id: string } | null>(null)
  const [exportText, setExportText] = useState<string | null>(null)
  const [clock, setClock] = useState({ cur: 0, dur: 0 })
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock({ cur: engine.currentTime, dur: engine.duration })
      setReady(engine.ready)
      setPlaying(engine.isPlaying)
    }, 180)
    return () => window.clearInterval(id)
  }, [engine])

  const patch = (id: string, p: Partial<PresetRow>) => onRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)))
  const remove = (id: string) => {
    if (!window.confirm('Delete this preset row?')) return
    onRows(rows.filter((r) => r.id !== id))
    setOpen(null)
  }
  const openCell = (kind: PanelKind, id: string) => {
    onActivateRow(id)
    setOpen((v) => (v?.kind === kind && v.id === id ? null : { kind, id }))
  }
  const row = open ? rows.find((r) => r.id === open.id) : undefined

  return (
    <div style={{ position: 'relative', flex: 'none', background: '#0e0f14', color: '#e9e9ee', font: '12px system-ui', borderTop: '1px solid #333' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <span style={{ fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: '#9a9aa5' }}>Audio</span>
        <span style={{ ...head, color: '#8b5cf6' }}>{devPresets.find((p) => p.id === rows[0]?.presetId)?.id ?? '—'}</span>
        <span style={{ ...head, border: '1px solid #8b5cf6', borderRadius: 3, padding: '1px 4px' }}>REACTIVE</span>
        <button data-role="view-switch" onClick={() => setView((v) => (v === 'Presets' ? 'Collapsed' : 'Presets'))} style={cell} title="Collapse or open the dock">
          {view === 'Presets' ? 'Presets' : 'Collapsed'}
        </button>
        <span style={{ flex: 1 }} />
        <span style={head}>{clock.cur.toFixed(2)} / {clock.dur.toFixed(2)} s</span>
        <button onClick={() => { const payload = exportPresetRows(rows); setExportText(JSON.stringify(payload, null, 2)); downloadPresetExport(payload) }} style={cell} title="Export React-to settings as JSON">Export</button>
        <button onClick={() => { void (async () => { await engine.loadFile(makeDemoKickWav()); engine.play() })() }} style={cell} title="Start the built-in kick loop">Demo audio</button>
        <button onClick={() => fileRef.current?.click()} style={cell}>Upload audio</button>
        <input ref={fileRef} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void engine.loadFile(f); e.currentTarget.value = '' }} />
        <button disabled={!ready} onClick={() => (playing ? engine.pause() : engine.play())} style={cell}>{playing ? 'Pause' : 'Play'}</button>
        <span style={{ ...head, color: ready ? '#8ee6a5' : '#fbbf24' }}>{ready ? 'ready' : 'no audio'}</span>
        <span style={{ ...head, opacity: 0.55 }} title="build che gira in questa pagina">build {BUILD_STAMP}</span>
        {statusLine ? <span style={{ ...head, opacity: 0.55 }} title="valori effettivi che alimentano il campo">{statusLine}</span> : null}
      </div>

      {exportText !== null && (
        <div style={{ position: 'absolute', right: 16, top: 38, zIndex: 31, width: 520, maxHeight: 360, overflow: 'auto', padding: 10, background: '#15161c', border: '1px solid #333', borderRadius: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <strong>Export · react-to settings</strong>
            <button style={cell} onClick={() => setExportText(null)}>×</button>
          </div>
          <pre data-role="export-payload" style={{ margin: 0, color: '#c9b8ff', fontSize: 11, whiteSpace: 'pre-wrap' }}>{exportText}</pre>
        </div>
      )}

      {view === 'Presets' && (
        <div style={{ padding: '6px 12px 10px' }}>
          <Waveform engine={engine} />
          <div style={{ marginTop: 6, display: 'grid', gridTemplateColumns: 'minmax(160px,2fr) minmax(120px,1fr) minmax(80px,1fr) minmax(90px,1fr) minmax(90px,1fr) minmax(80px,0.6fr) 28px', gap: 8, alignItems: 'center' }}>
            {['PRESET', 'REACT TO', 'SOURCE', 'SENSITIVITY', 'RANGE', 'FREQUENCY', ''].map((h, i) => <span key={i} style={head}>{h}</span>)}
            {rows.map((r) => (
              <div key={r.id} data-role="preset-row" style={{ display: 'contents' }}>
                <span data-role="preset-name" style={{ color: '#d6d6de', padding: '3px 7px', background: r.id === activeRowId ? 'rgba(139,92,246,0.18)' : 'transparent', borderRadius: 3 }}>{pathLabel(r.path)}</span>
                <button style={cell} onClick={() => openCell('reactToPanel', r.id)} title="Choose the parameter to modulate">
                  {typeof r.modulations[0]?.target === 'string'
                    ? `ReactTo: ${targetLabel(String(r.modulations[0].target))}`
                    : rowEffectParam(r) ? `Dancing · ${rowEffectParam(r)}` : 'Choose parameter'}
                </button>
                <button style={cell} onClick={() => openCell('source', r.id)} title="Choose the source preset">{r.presetId} ▾</button>
                <input type="range" min={0} max={100} step={1} value={r.sensitivity}
                  onChange={(e) => patch(r.id, { sensitivity: Number(e.target.value) })} style={{ width: '100%' }} />
                <div data-role="range-inline" style={{ display: 'flex', gap: 2 }}>
                  {([0, 1] as const).map((i) => (
                    <input key={i} type="range" min={-1} max={1} step={0.05} value={r.range[i]} title={i === 0 ? 'Silent' : 'Peak'}
                      onChange={(e) => { const v: [number, number] = [...r.range]; v[i] = Number(e.target.value); patch(r.id, { range: clampRange(v) }) }} style={{ width: '50%' }} />
                  ))}
                </div>
                <div data-role="freq-inline" style={{ display: 'flex', gap: 2 }}>
                  {([0, 1] as const).map((i) => (
                    <input key={i} type="number" value={r.band[i]} title={i === 0 ? 'Lo Hz' : 'Hi Hz'}
                      onChange={(e) => { const b: [number, number] = [...r.band]; b[i] = Number(e.target.value); patch(r.id, { band: clampBand(b) }) }} style={{ width: '50%' }} />
                  ))}
                </div>
                <button style={cell} onClick={() => remove(r.id)} title="Delete row">×</button>
              </div>
            ))}
          </div>
          <button onClick={() => { const id = onAdd(); setOpen({ kind: 'reactToPanel', id }) }} style={{ ...cell, marginTop: 6 }}>+ Add preset</button>
        </div>
      )}

      {open && (open.kind === 'reactToPanel' || row) && (
        <div data-role="dock-panel" style={{ position: 'absolute', right: 16, top: 38, zIndex: 30, width: 540, padding: 10, background: '#15161c', border: '1px solid #333', borderRadius: 6 }}>
          {open.kind === 'reactToPanel' ? (
            row ? (
              <ReactToPanel row={row} rows={rows} selected={selected} onPickCells={onPickCells} onPatch={(p) => patch(row.id, p)} debug={debug} onClose={() => { setOpen(null); onPickCells(false) }} />
            ) : <div style={{ color: '#888' }}>Add a preset row first.</div>
          ) : open.kind === 'source' && row ? (
            <ReactivityPanel
              row={row}
              onPatch={(p) => patch(row.id, p)}
              debug={debug}
              ready={ready}
              error={''}
              onClose={() => setOpen(null)}
            />
          ) : row ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong>{open.kind.toUpperCase()}</strong>
                <button style={cell} onClick={() => setOpen(null)}>×</button>
              </div>
              {open.kind === 'frequency' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {([0, 1] as const).map((i) => (
                    <label key={i} style={{ display: 'flex', gap: 4 }}>
                      {i === 0 ? 'Lo Hz' : 'Hi Hz'}
                      <input type="number" value={row.band[i]}
                        onChange={(e) => { const b: [number, number] = [...row.band]; b[i] = Number(e.target.value); patch(row.id, { band: clampBand(b) }) }} style={{ flex: 1 }} />
                    </label>
                  ))}
                  <div style={{ display: 'flex', gap: 4 }}>
                    {([['Low', [20, 250]], ['Mid', [250, 2000]], ['High', [2000, 20000]]] as const).map(([label, b]) => (
                      <button key={label} style={cell} onClick={() => patch(row.id, { band: [...b] as [number, number] })}>{label}</button>
                    ))}
                    <button style={cell} onClick={() => patch(row.id, { band: [20, 20000] })}>Reset</button>
                  </div>
                </div>
              )}
              {open.kind === 'range' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {([0, 1] as const).map((i) => (
                    <label key={i} style={{ display: 'flex', gap: 4 }}>
                      {i === 0 ? 'Silent' : 'Peak'}
                      <input type="range" min={-1} max={1} step={0.05} value={row.range[i]}
                        onChange={(e) => { const r: [number, number] = [...row.range]; r[i] = Number(e.target.value); patch(row.id, { range: clampRange(r) }) }} style={{ flex: 1 }} />
                      <span>{row.range[i]}</span>
                    </label>
                  ))}
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button style={cell} onClick={() => onPreviewRange(row.id, row.range)}>Preview</button>
                    <button style={cell} onClick={() => patch(row.id, { range: [1, 0.55] })}>Reset</button>
                  </div>
                  <span style={{ color: '#777' }}>live {(debug?.amount ?? 0).toFixed(2)}</span>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}
    </div>
  )
}
