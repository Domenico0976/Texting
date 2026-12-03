// T72 — Reactivity panel: modifica la riga (source, spettro, range, reattività), non la config globale.
import { useState } from 'react'
import { devPresets } from '../lib/dev-presets'
import { clampBand, clampRange, DEFAULT_BAND, DEFAULT_RANGE, DEFAULT_REACTIVITY,
  type PresetRow, type RowReactivity } from '../lib/preset-row'
import type { CellAudioDebug } from '../lib/audio'

type Props = {
  row: PresetRow
  onPatch: (patch: Partial<PresetRow>) => void
  debug: CellAudioDebug | null
  ready: boolean
  error: string
  onClose: () => void
}
const rowStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }

export default function ReactivityPanel({ row, onPatch, debug, ready, error, onClose }: Props) {
  const [globalOpen, setGlobalOpen] = useState(false)
  const active = devPresets.find((p) => p.id === row.presetId) ?? devPresets[0]
  const patchReact = (p: Partial<RowReactivity>) => onPatch({ reactivity: { ...row.reactivity, ...p } })
  const state = error ? 'Error' : !ready ? 'NoAudio' : 'Live'
  return (
    <div data-role="reactivity-panel" style={{ display: 'flex', flexDirection: 'column', gap: 6, width: 520 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <strong>Reactivity / {active.id}</strong>
        <button onClick={() => setGlobalOpen((v) => !v)}>● Reactivity calibration</button>
        <span style={{ flex: 1 }} />
        <button onClick={onClose}>×</button>
      </div>
      {globalOpen && (
        <div style={{ padding: 8, border: '1px solid #333', borderRadius: 4 }}>
          <strong>Global modulation</strong>
          {(['force', 'reactivity'] as const).map((k) => k === 'force' ? (
            <label key={k} style={rowStyle}>
              Force
              <input type="range" min={0} max={1} step={0.05} value={row.reactivity.force}
                onChange={(e) => patchReact({ force: Number(e.target.value) })} />
            </label>
          ) : (
            <label key={k} style={rowStyle}>
              Curve
              <select value={row.reactivity.curve} onChange={(e) => patchReact({ curve: e.target.value as RowReactivity['curve'] })}>
                {(['linear', 'exp', 'spring'] as const).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          ))}
          <label style={rowStyle}>enabled <input type="checkbox" checked={row.enabled} onChange={(e) => onPatch({ enabled: e.target.checked })} /></label>
        </div>
      )}
      {state !== 'Live' && (
        <div style={{ color: '#fbbf24' }}>
          {state === 'Error' ? 'Audio could not start · Retry' : 'No audio source · Load a file to react to it.'}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 8 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {devPresets.map((p) => (
            <button key={p.id} onClick={() => onPatch({ presetId: p.id })}
              style={{ textAlign: 'left', background: p.id === row.presetId ? '#8b5cf6' : '#222', color: '#eee', border: '1px solid #333', borderRadius: 3, cursor: 'pointer' }}>
              {p.id === row.presetId ? '✓ ' : ''}{p.id}{p.wired ? '' : ' · not wired'}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div><strong>Spectrum</strong></div>
          {([0, 1] as const).map((i) => (
            <label key={i} style={rowStyle}>
              {i === 0 ? 'Lo Hz' : 'Hi Hz'}
              <input type="number" value={row.band[i]}
                onChange={(e) => { const b: [number, number] = [...row.band]; b[i] = Number(e.target.value); onPatch({ band: clampBand(b) }) }} />
            </label>
          ))}
          <div><strong>Response</strong></div>
          {(['threshold', 'attack', 'release', 'response'] as const).map((k) => (
            <label key={k} style={rowStyle}>
              {k}
              <input type="range" min={0} max={k === 'threshold' || k === 'response' ? 1 : 0.5} step={0.01} value={row.reactivity[k]}
                onChange={(e) => patchReact({ [k]: Number(e.target.value) } as Partial<RowReactivity>)} />
            </label>
          ))}
          <div><strong>Range · signed −1..+1, 1 = reference</strong></div>
          {([0, 1] as const).map((i) => (
            <label key={i} style={rowStyle}>
              {i === 0 ? 'Silent' : 'Peak'}
              <input type="range" min={-1} max={1} step={0.05} value={row.range[i]}
                onChange={(e) => { const r: [number, number] = [...row.range]; r[i] = Number(e.target.value); onPatch({ range: clampRange(r) }) }} />
            </label>
          ))}
          <div style={{ display: 'flex', gap: 4 }}>
            <button onClick={() => onPatch({ band: [...DEFAULT_BAND] as [number, number] })}>Reset spectrum</button>
            <button onClick={() => onPatch({ range: [...DEFAULT_RANGE] as [number, number], reactivity: { ...DEFAULT_REACTIVITY } })}>Reset reactivity</button>
          </div>
        </div>
      </div>
      <div style={{ color: '#777' }}>live {(debug?.amount ?? 0).toFixed(2)}</div>
    </div>
  )
}
