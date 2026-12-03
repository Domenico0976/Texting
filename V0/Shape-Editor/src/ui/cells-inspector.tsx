// cells-inspector.tsx — T87/T92: selection-gated per-cell appearance editor with per-property and per-group reset.
import { CELL_PROPERTY_GROUPS, cellInspectorRows, type CellPropertyGroup } from '../lib/cell-inspector'
import type { CellOverride, GlobalCellDefaults } from '../lib/cell-field'
import type { CellOverrideStore } from '../lib/cell-overrides'

type Props = {
  ids: readonly number[]
  globals: GlobalCellDefaults
  overrides: CellOverrideStore
  onPatch: (ids: readonly number[], patch: CellOverride) => void
}

export default function CellsInspector({ ids, globals, overrides, onPatch }: Props) {
  const valid = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))]
  if (!valid.length) {
    return (
      <div data-role="cells-inspector" style={{ color: '#888', lineHeight: 1.5 }}>
        Select cells on the canvas to edit their appearance.
      </div>
    )
  }
  const rows = cellInspectorRows(valid, globals, overrides)
  const groupOverridden = (group: CellPropertyGroup) =>
    CELL_PROPERTY_GROUPS[group].some((property) => rows.find((row) => row.property === property)?.overridden)
  const resetGroup = (group: CellPropertyGroup) => {
    const patch: CellOverride = {}
    for (const property of CELL_PROPERTY_GROUPS[group]) patch[property] = undefined
    onPatch(valid, patch)
  }
  return (
    <div data-role="cells-inspector" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ color: '#c9b8ff' }}>{valid.length} selected cell{valid.length === 1 ? '' : 's'}</div>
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
      {rows.map((row) => (
        <div key={row.property} data-property={row.property}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ flex: 1 }}>{row.label}</span>
            {row.mixed && <span style={{ color: '#fbbf24', fontSize: 10 }}>mixed</span>}
            <span style={{ color: row.overridden ? '#c9b8ff' : '#777', fontSize: 10 }}>{row.overridden ? 'override' : 'inherited'}</span>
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
            value={row.value}
            onChange={(event) => onPatch(valid, { [row.property]: Number(event.target.value) })}
            style={{ width: '100%' }}
          />
          <div style={{ color: '#666', fontSize: 10 }}>{row.unit}</div>
        </div>
      ))}
    </div>
  )
}
