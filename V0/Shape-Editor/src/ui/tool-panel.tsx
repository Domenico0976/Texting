// T65 — Tool panel, UI basica in flusso. Le modalita` restano nello schema Pointer (unica sorgente):
// questo modulo e` solo la vista e le azioni, non copia lo stato.
import type { CellCoord } from '../lib/audio'

type Tool = 'toggle' | 'draw' | 'erase' | 'select'
type Props = {
  tool: Tool
  brushSize: number
  onTool: (t: Tool) => void
  onBrush: (n: number) => void
  shapeSelected: boolean
  onScope: (shape: boolean) => void
  cells: CellCoord[]
  onClear: () => void
  onExportSvg: () => void
}

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'toggle', label: 'Toggle', hint: 'Click a cell to flip it' },
  { id: 'draw', label: 'Draw', hint: 'Drag to paint cells' },
  { id: 'erase', label: 'Erase', hint: 'Drag to erase cells' },
  { id: 'select', label: 'Select', hint: 'Click a filled cell to pick it (C)' },
]

export default function ToolPanel({ tool, brushSize, onTool, onBrush, shapeSelected, onScope, cells, onClear, onExportSvg }: Props) {
  const showBrush = tool !== 'select'
  return (
    <div role="toolbar" aria-label="Tool" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', background: '#151515', borderTop: '1px solid #333', flex: 'none' }}>
      {TOOLS.map((t) => (
        <button key={t.id} onClick={() => onTool(t.id)} title={t.hint} aria-pressed={tool === t.id}
          style={{
            padding: '4px 8px', cursor: 'pointer', borderRadius: 4,
            background: tool === t.id ? '#8b5cf6' : '#222', color: tool === t.id ? '#fff' : '#bbb', border: '1px solid #333',
          }}>
          {t.label}
        </button>
      ))}
      {showBrush && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#aaa', fontSize: 11 }}>
          Brush
          <input type="range" min={1} max={4} step={1} value={brushSize}
            onChange={(e) => onBrush(Number(e.target.value))} style={{ width: 64 }} />
          <span style={{ width: 14 }}>{brushSize}</span>
        </label>
      )}
      <span style={{ width: 8 }} />
      <span style={{ color: '#888', fontSize: 11 }}>Scope</span>
      <button onClick={() => onScope(false)} aria-pressed={!shapeSelected}
        style={{ padding: '4px 8px', cursor: 'pointer', background: !shapeSelected ? '#8b5cf6' : '#222', color: !shapeSelected ? '#fff' : '#bbb', border: '1px solid #333', borderRadius: 4 }}>
        Cells
      </button>
      <button onClick={() => onScope(true)} aria-pressed={shapeSelected}
        style={{ padding: '4px 8px', cursor: 'pointer', background: shapeSelected ? '#8b5cf6' : '#222', color: shapeSelected ? '#fff' : '#bbb', border: '1px solid #333', borderRadius: 4 }}>
        Shape
      </button>
      <span style={{ flex: 1 }} />
      <span style={{ color: '#bbb', font: '11px ui-monospace, Menlo, monospace' }}>
        {cells.length ? `${cells.length} cell${cells.length > 1 ? 's' : ''}` : 'no cell'}
      </span>
      <button onClick={onExportSvg} title="Export the current field as SVG"
        style={{ padding: '4px 8px', cursor: 'pointer', background: '#222', color: '#eee', border: '1px solid #333', borderRadius: 4 }}>
        SVG
      </button>
      <button onClick={onClear} disabled={cells.length === 0} title="Clear selection (Esc)"
        style={{ padding: '4px 8px', cursor: cells.length ? 'pointer' : 'default', background: '#222', color: cells.length ? '#eee' : '#666', border: '1px solid #333', borderRadius: 4 }}>
        Clear
      </button>
    </div>
  )
}
