// LayersPanel.tsx — T168: the scene as layers. One shape is the only canvas element; the grid is
// its background (hideable); every altered cell is a named row under the shape. Hovering a row
// focuses the cell on the canvas, clicking it selects the cell and opens its parameters.
import { useState } from 'react'
import { cn } from '../lib/cn'
import { Icon } from './Icon'
import { Text } from './atoms'

export type LayerCell = { id: number; x: number; y: number; name: string; selected: boolean }

function CellLayerRow({
  cell,
  onHover,
  onSelect,
  onRename,
}: {
  cell: LayerCell
  onHover: (cell: LayerCell | null) => void
  onSelect: (cell: LayerCell) => void
  onRename: (id: number, name: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(cell.name)
  const start = () => {
    setValue(cell.name)
    setEditing(true)
  }
  const commit = () => {
    const name = value.trim()
    if (name && name !== cell.name) onRename(cell.id, name)
    setEditing(false)
  }
  return (
    <div
      className={cn('tree-row', 'tree-row--child', 'tree-row--cell', cell.selected && 'tree-row--active')}
      onMouseEnter={() => onHover(cell)}
      onMouseLeave={() => onHover(null)}
    >
      {editing ? (
        <input
          className="tree-row__input"
          autoFocus
          value={value}
          aria-label={`Rename ${cell.name}`}
          onChange={(event) => setValue(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
            else if (event.key === 'Escape') setEditing(false)
          }}
        />
      ) : (
        <>
          <button
            type="button"
            className="tree-row__main"
            onClick={() => onSelect(cell)}
            onDoubleClick={start}
          >
            <Icon name="grid-3x3" size={16} />
            <Text className="flex-1 truncate text-left">{cell.name}</Text>
            <Text variant="caption" tone="muted">
              {cell.x + 1}·{cell.y + 1}
            </Text>
          </button>
          <button
            type="button"
            className="tree-row__edit"
            aria-label={`Rename ${cell.name}`}
            onClick={start}
          >
            <Icon name="pencil" size={14} />
          </button>
        </>
      )}
    </div>
  )
}

export function LayersPanel({
  gridVisible,
  onGridVisible,
  cells,
  audioTargets,
  onHover,
  onSelect,
  onRename,
  onExitCellMode,
}: {
  gridVisible: boolean
  onGridVisible: (visible: boolean) => void
  cells: LayerCell[]
  audioTargets: number
  onHover: (cell: LayerCell | null) => void
  onSelect: (cell: LayerCell) => void
  onRename: (id: number, name: string) => void
  onExitCellMode: () => void
}) {
  return (
    <div className="layers" aria-label="Layers">
      <button type="button" className="tree-row tree-row--root" onClick={onExitCellMode}>
        <Icon name="component" size={16} />
        <Text className="flex-1 text-left">Shape</Text>
      </button>
      <div className="tree-row tree-row--child">
        <Icon name="grid-3x3" size={16} />
        <Text className="flex-1 text-left">Grid</Text>
        <button
          type="button"
          className="tree-row__eye"
          aria-label={gridVisible ? 'Hide grid' : 'Show grid'}
          aria-pressed={!gridVisible}
          onClick={() => onGridVisible(!gridVisible)}
        >
          <Icon name={gridVisible ? 'eye' : 'eye-off'} size={14} />
        </button>
      </div>
      {cells.length ? (
        cells.map((cell) => (
          <CellLayerRow key={cell.id} cell={cell} onHover={onHover} onSelect={onSelect} onRename={onRename} />
        ))
      ) : (
        <Text variant="caption" tone="muted" className="layers__empty">
          No altered cells yet. Select cells on the canvas to shape them.
        </Text>
      )}
      <button type="button" className="tree-row tree-row--child" onClick={onExitCellMode}>
        <Icon name="volume-2" size={16} />
        <Text className="flex-1 text-left">Audio targets</Text>
        <Text variant="caption" tone="muted">
          {audioTargets}
        </Text>
      </button>
    </div>
  )
}
