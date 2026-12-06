// cells-inspector.tsx — T87/T92: selection-gated per-cell appearance editor with per-property and per-group reset.
// T131: without selection the tab shows the Shape base read-only (same rows, no placeholder);
// with selection each overridden row shows its Shape base for comparison.
import { CELL_PROPERTY_GROUPS, cellBaseRows, cellInspectorRows, type CellPropertyGroup } from '../lib/cell-inspector'
import type { CellOverride, GlobalCellDefaults, CellPropertyName } from '../lib/cell-field'
import type { CellOverrideStore } from '../lib/cell-overrides'
import type { CellCoord } from '../lib/audio'
import { ModulationDiamond, type ModulatedProp } from '../controls-ui'
import { baseFromLive, liveValue } from '../lib/modulated-row'

type Props = {
  ids: readonly number[]
  globals: GlobalCellDefaults
  overrides: CellOverrideStore
  onPatch: (ids: readonly number[], patch: CellOverride) => void
  /** T135: per-cell live deltas keyed `${x}:${y}|cell.<prop>`, summed like the engine. */
  cellLive?: Map<string, ModulatedProp>
  selectedCoords?: readonly CellCoord[]
  hoveredCoord?: CellCoord | null
}

export default function CellsInspector({ ids, globals, overrides, onPatch, cellLive, selectedCoords = [], hoveredCoord = null }: Props) {
  const valid = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))]
  const base = valid.length === 0
  const rows = base ? cellBaseRows(globals) : cellInspectorRows(valid, globals, overrides)
  // T135: reference cell = hovered if inside the selection, else first selected coord.
  const coords = base ? [] : [...selectedCoords]
  const refCoord = (!base && hoveredCoord && coords.some((c) => c.x === hoveredCoord.x && c.y === hoveredCoord.y))
    ? hoveredCoord : coords[0] ?? null
  const liveOf = (property: CellPropertyName): ModulatedProp | undefined => {
    if (base || !refCoord || !cellLive) return undefined
    return cellLive.get(`${refCoord.x}:${refCoord.y}|cell.${property}`)
  }
  const boundOf = (property: CellPropertyName): boolean => {
    if (base || !cellLive || !coords.length) return false
    return coords.some((c) => cellLive.has(`${c.x}:${c.y}|cell.${property}`))
  }
  const groupOverridden = (group: CellPropertyGroup) =>
    !base && CELL_PROPERTY_GROUPS[group].some((property) => rows.find((row) => row.property === property)?.overridden)
  const resetGroup = (group: CellPropertyGroup) => {
    if (base) return
    const patch: CellOverride = {}
    for (const property of CELL_PROPERTY_GROUPS[group]) patch[property] = undefined
    onPatch(valid, patch)
  }
  return (
    <div data-role="cells-inspector" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ color: '#c9b8ff' }}>
        {base ? 'Shape base — select cells to override' : `${valid.length} selected cell${valid.length === 1 ? '' : 's'}`}
      </div>
      <div data-role="cells-groups" style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {(Object.keys(CELL_PROPERTY_GROUPS) as CellPropertyGroup[]).map((group) => (
          <button key={group} type="button" data-reset-group={group} disabled={!groupOverridden(group)}
            title={`Reset the ${group} group to Shape`}
            onClick={() => resetGroup(group)}
            style={{
              background: '#2a2238', color: groupOverridden(group) ? '#d8ccff' : '#666',
              border: '1px solid rgba(139,92,246,0.35)', borderRadius: 3, padding: '2px 6px',
              cursor: groupOverridden(group) ? 'pointer' : 'default', fontSize: 10,
            }}>
            reset {group}
          </button>
        ))}
      </div>
      {rows.map((row) => {
        const live = liveOf(row.property)
        const bound = boundOf(row.property)
        const shown = live && !base ? liveValue(row.value, live.delta, row.min, row.max) : row.value
        const setShown = (n: number) => {
          if (live && !base) onPatch(valid, { [row.property]: baseFromLive(n, live.delta, row.min, row.max) })
          else onPatch(valid, { [row.property]: n })
        }
        return (
        <div key={row.property} data-property={row.property}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {!base && bound && <ModulationDiamond title={live ? `Modulated by ${live.source}` : 'Modulated'} />}
            <span style={{ flex: 1 }}>{row.label}</span>
            {row.mixed && <span style={{ color: '#fbbf24', fontSize: 10 }}>mixed</span>}
            <span style={{ color: row.overridden ? '#c9b8ff' : '#777', fontSize: 10 }}>{row.overridden ? 'override' : base ? 'shape' : 'inherited'}</span>
            {row.overridden && !base && (
              <span style={{ color: '#666', fontSize: 10 }} title="Shape base value">base {row.base.toFixed(2)}</span>
            )}
            <span style={{ width: 42, textAlign: 'right' }}>{row.value.toFixed(2)}</span>
            <button disabled={!row.overridden} onClick={() => onPatch(valid, { [row.property]: undefined })}
              style={{ background: '#333', color: '#eee', border: 'none', padding: '2px 6px', cursor: row.overridden ? 'pointer' : 'default' }}>reset</button>
          </div>
          <input
            aria-label={row.label}
            type="range"
            min={row.min}
            max={row.max}
            step={row.step}
            value={shown}
            disabled={base}
            onChange={(event) => setShown(Number(event.target.value))}
            style={{ width: '100%', opacity: base ? 0.6 : 1 }}
          />
          <div style={{ color: '#666', fontSize: 10 }}>{row.unit}</div>
        </div>
        )
      })}
    </div>
  )
}
