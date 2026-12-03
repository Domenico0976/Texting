// T75 — React to a tre livelli: SCENE → CELLS → PARAMETERS. Il bind crea il target della riga.
// Le voci dei pannelli Figma restano una fase LAB successiva.
import { useState } from 'react'
import { defaultCeiling, modulationFromConfig, type DancingScope, type PropertyPath } from '../lib/modulation'
import { targetsForScope } from '../lib/modulation-catalog'
import type { CellAudioDebug, CellCoord } from '../lib/audio'
import { rowEffectParam, rowTarget, targetTaken, type PresetRow } from '../lib/preset-row'
import { CELL_PROPERTIES } from '../lib/cell-field'
import { canonicalCellProperty } from '../lib/cell-inspector'

type Props = {
  row: PresetRow
  rows: PresetRow[]
  selected?: CellCoord | null
  onPickCells: (enabled: boolean) => void
  onPatch: (patch: Partial<PresetRow>) => void
  debug: CellAudioDebug | null
  onClose: () => void
}
const LABELS: Record<string, string> = {
  'cell.size': 'Size', 'cell.padding': 'Padding', 'cell.offset': 'Offset', 'cell.offsetX': 'Offset X',
  'cell.offsetY': 'Offset Y', 'cell.scale': 'Scale', 'cell.rotation': 'Rotation', 'cell.opacity': 'Opacity',
  'cell.cornerRadius': 'Corner radius', 'cell.innerRadius': 'Inner radius',
  'grid.lineWidth': 'Line width', 'shape.goop': 'Shape · Goop diameter', 'shape.size': 'Whole Shape · Size',
  'shape.padding': 'Shape · Padding', 'shape.cornerRadius': 'Shape · Corner radius',
  'shape.innerRadius': 'Shape · Inner radius', 'shape.goopHeight': 'Shape · Goop height',
  'shape.goopProfile': 'Shape · Bridge pinch', 'shape.goopStrength': 'Shape · Goop force',
  'shape.goopDecay': 'Shape · Goop decay',
  'shape.joinAttack': 'Shape · Join attack', 'shape.joinRelease': 'Shape · Join release',
}
const labelOf = (t: unknown): string => {
  if (typeof t !== 'string') return `${(t as { effect: string }).effect}`
  const canonical = canonicalCellProperty(t)
  return canonical ? CELL_PROPERTIES[canonical].label : (LABELS[t] ?? t)
}
const unitOf = (target: string): string | undefined => {
  const canonical = canonicalCellProperty(target)
  return canonical ? CELL_PROPERTIES[canonical].unit : undefined
}
const btn = (on: boolean): React.CSSProperties => ({
  textAlign: 'left', background: on ? '#8b5cf6' : '#222', color: '#eee',
  border: '1px solid #333', borderRadius: 3, cursor: 'pointer', padding: '3px 6px',
})

export default function ReactToPanel({ row, rows, selected, onPickCells, onPatch, debug, onClose }: Props) {
  const bound = rowTarget(row)
  const effectBound = rowEffectParam(row)
  const [category, setCategory] = useState<'Properties' | 'Effects'>('Properties')
  const [effectParam, setEffectParam] = useState<'radius' | 'grain' | 'speed' | 'response'>(effectBound ?? 'radius')
  const [effectScope, setEffectScope] = useState<DancingScope>(row.effectScope ?? 'both')
  const scopeTargets = targetsForScope(row.scope)
  const available = scopeTargets.filter((p) => !targetTaken(rows, row.id, p))
  const picked = selected ? `Cell ${selected.x + 1}·${selected.y + 1}` : null
  const cells = ['Whole Shape', ...(picked ? [picked] : []), 'Pick cells…']
  const [scene, setScene] = useState('Grid')
  const [cell, setCell] = useState(row.path.cell ?? row.path.element ?? 'Whole Shape')
  const [param, setParam] = useState<string>(bound && scopeTargets.some((t) => t === bound) ? bound : available[0] ?? 'shape.size')
  const pick = (v: string) => {
    const nextScope = v === 'Whole Shape' ? 'shape' : 'cells'
    const nextOptions = targetsForScope(nextScope).filter((p) => !targetTaken(rows, row.id, p))
    if (!nextOptions.some((t) => t === param)) setParam(nextOptions[0] ?? 'shape.size')
    setCell(v)
    if (v === 'Whole Shape') { onPatch({ scope: 'shape', cells: [], path: { ...row.path, element: 'Whole Shape', cell: undefined } }); onPickCells(false) }
    else if (v === 'Pick cells…') { onPatch({ scope: 'cells', path: { ...row.path, element: row.cells.length ? `Cells (${row.cells.length})` : 'Cells' } }); onPickCells(true) }
    else { onPatch({ scope: 'cells', cells: selected ? [{ x: selected.x, y: selected.y }] : row.cells, path: { ...row.path, element: v, cell: v } }); onPickCells(false) }
  }
  const bind = () => {
    if (!param || targetTaken(rows, row.id, param)) return
    if (row.scope === 'cells' && row.cells.length === 0 && cell === 'Pick cells…') return
    const mod = modulationFromConfig(`m${Date.now()}`, row.presetId || 'dB', {
      band: row.band, response: row.reactivity.response, range: row.range,
      force: row.reactivity.force, curve: row.reactivity.curve,
    }, param as PropertyPath, defaultCeiling(param as PropertyPath))
    const scope = cell === 'Whole Shape' ? 'shape' : 'cells'
    const element = scope === 'shape' ? 'Whole Shape' : row.cells.length ? `Cells (${row.cells.length})` : cell
    onPatch({
      scope,
      path: { scene, element, cell: scope === 'cells' && cell !== 'Pick cells…' ? cell : undefined, param },
      modulations: [mod],
    })
    onPickCells(false)
  }
  const bindEffect = () => {
    const mod = modulationFromConfig(`m${Date.now()}`, row.presetId || 'dB', {
      band: row.band, response: row.reactivity.response, range: row.range,
      force: row.reactivity.force, curve: row.reactivity.curve,
    }, { effect: 'dancing', param: effectParam }, defaultCeiling({ effect: 'dancing', param: effectParam }))
    onPatch({
      effectScope,
      path: { scene: 'Grid', element: 'Dancing', param: effectParam },
      modulations: [mod],
    })
    onPickCells(false)
  }
  return (
    <div data-role="react-to-panel" style={{ display: 'flex', flexDirection: 'column', gap: 6, width: 420 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <strong>React to</strong><span style={{ color: '#8b5cf6' }}>L2</span><span style={{ flex: 1 }} />
        <button onClick={onClose}>×</button>
      </div>
      <div style={{ display: 'flex', gap: 4 }}>
        {(['Properties', 'Effects'] as const).map((c) => (
          <button key={c} onClick={() => setCategory(c)} style={btn(category === c)}>{c}</button>
        ))}
      </div>
      {category === 'Properties' ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1.4fr', gap: 8 }}>
            <div>
              <div style={{ color: '#888', fontSize: 10 }}>SCENE</div>
              <button onClick={() => setScene('Grid')} style={btn(scene === 'Grid')}>Grid</button>
            </div>
            <div>
              <div style={{ color: '#888', fontSize: 10 }}>CELLS</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {cells.map((v) => <button key={v} onClick={() => pick(v)} style={btn(cell === v)}>{v}</button>)}
                {row.scope === 'cells' && (
                  <div style={{ color: '#aaa', fontSize: 11 }}>{row.cells.length} selected · {row.cells.map((c) => `${c.x + 1}·${c.y + 1}`).join(', ')}</div>
                )}
                {row.scope === 'cells' && row.cells.length > 0 && (
                  <button onClick={() => onPatch({ cells: [], path: { ...row.path, element: 'Cells' } })}>Clear cells</button>
                )}
              </div>
            </div>
            <div>
              <div style={{ color: '#888', fontSize: 10 }}>PARAMETERS</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {available.map((v) => <button key={v} title={unitOf(v)} onClick={() => setParam(v)} style={btn(param === v)}>{labelOf(v)}</button>)}
              </div>
            </div>
          </div>
          {bound ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ flex: 1 }}>Target: {labelOf(bound)}</span>
              <button onClick={() => onPatch({ modulations: [], path: { ...row.path, param: '' } })}>Remove</button>
            </div>
          ) : <button onClick={bind}>↵ bind</button>}
        </>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ color: '#888', fontSize: 10 }}>DANCING · EFFECT PARAMETER</div>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['radius', 'grain', 'speed', 'response'] as const).filter((p) => !targetTaken(rows, row.id, `dancing.${p}`)).map((p) => (
              <button key={p} onClick={() => setEffectParam(p)} style={btn(effectParam === p)}>{p}</button>
            ))}
          </div>
          <label style={{ display: 'flex', gap: 4 }}>
            Scope
            <select value={effectScope} onChange={(e) => setEffectScope(e.target.value as DancingScope)}>
              {(['cells', 'shape', 'both'] as const).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          {effectBound ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ flex: 1 }}>Target: Dancing · {effectBound}</span>
              <button onClick={() => onPatch({ modulations: [], effectScope: undefined, path: { ...row.path, param: '' } })}>Remove</button>
            </div>
          ) : <button onClick={bindEffect}>↵ bind effect</button>}
        </div>
      )}
      <div style={{ color: '#777' }}>live {(debug?.amount ?? 0).toFixed(2)}</div>
    </div>
  )
}
