// LayersPanel.tsx — T168: the scene as layers. One shape is the only canvas element; the grid is
// its background (hideable); every altered cell is a named row under the shape. Hovering a row
// focuses the cell on the canvas, clicking it selects the cell and opens its parameters.
// T206: the audio targets are an expandable section at the bottom that opens upward - the tree
// shrinks into its own scroll area, the targets get theirs, with a smooth grid-row animation.
import { useState } from 'react'
import { cn } from '../lib/cn'
import { Icon } from './Icon'
import { Text } from './atoms'
import { AudioTargetCard } from './AudioTargetCard'
import { useLiveSample } from './LevelMeter'
import type { CellCoord } from '../canvas/lib/cell-group'

// S2/spec 144: x/y is the origin (editing target), sceneX/sceneY the display cell the ink occupies.
// `scene` false means the ink sits in the apron: the row stays (the cell is alive and editable),
// it is only marked as out of the visible window.
export type LayerCell = { id: number; x: number; y: number; name: string; selected: boolean; sceneX?: number; sceneY?: number; scene?: boolean }
export type LayerAudioTarget = { id: string; target: string; cells: CellCoord[]; depth: number }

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
      className={cn('tree-row', 'tree-row--child', 'tree-row--cell', cell.selected && 'tree-row--active', cell.scene === false && 'tree-row--apron')}
      title={cell.scene === false ? 'Out of scene: the ink sits in the apron and stays editable' : undefined}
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
              {cell.scene === false && cell.sceneX !== undefined && cell.sceneY !== undefined
                ? `out ${cell.sceneX}·${cell.sceneY}`
                : `${(cell.sceneX ?? cell.x) + 1}·${(cell.sceneY ?? cell.y) + 1}`}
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

/** One audio target with its own live source reading (rAF only while mounted). */
function LiveAudioTarget({
  item,
  onOpen,
  onHover,
  onLeave,
  sample,
}: {
  item: LayerAudioTarget
  onOpen?: () => void
  onHover?: () => void
  onLeave?: () => void
  sample?: () => number
}) {
  const level = useLiveSample(sample)
  return (
    <AudioTargetCard
      target={item.target}
      cells={item.cells}
      depth={item.depth}
      level={level}
      onOpen={onOpen}
      onHover={onHover}
      onLeave={onLeave}
      compact
    />
  )
}

export function LayersPanel({
  gridVisible,
  onGridVisible,
  cells,
  targets = [],
  onHover,
  onSelect,
  onRename,
  onExitCellMode,
  onAudioTarget,
  onAudioHover,
  sampleLevel,
}: {
  gridVisible: boolean
  onGridVisible: (visible: boolean) => void
  cells: LayerCell[]
  /** T206: the audio modulations as layers (target path + cells + depth) */
  targets?: LayerAudioTarget[]
  onHover: (cell: LayerCell | null) => void
  onSelect: (cell: LayerCell) => void
  onRename: (id: number, name: string) => void
  onExitCellMode: () => void
  onAudioTarget?: (id: string) => void
  onAudioHover?: (cells: CellCoord[] | null) => void
  /** live source level of a row, 0..1 */
  sampleLevel?: (id: string) => number
}) {
  const [audioOpen, setAudioOpen] = useState(false)
  return (
    <div className="layers" aria-label="Layers">
      <div className="layers__tree">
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
      </div>
      <div className={cn('layers__audio', audioOpen && 'layers__audio--open')}>
        <button
          type="button"
          className="tree-row tree-row--child layers__audio-toggle"
          aria-expanded={audioOpen}
          onClick={() => setAudioOpen((value) => !value)}
        >
          <Icon name="volume-2" size={16} />
          <Text className="flex-1 text-left">Audio targets</Text>
          <Text variant="caption" tone="muted">{targets.length}</Text>
          <Icon name={audioOpen ? 'chevron-down' : 'chevron-up'} size={14} />
        </button>
        <div className="layers__audio-body">
          <div className="layers__audio-inner">
            {targets.length ? (
              targets.map((item) => (
                <LiveAudioTarget
                  key={item.id}
                  item={item}
                  onOpen={() => onAudioTarget?.(item.id)}
                  onHover={() => onAudioHover?.(item.cells)}
                  onLeave={() => onAudioHover?.(null)}
                  sample={() => sampleLevel?.(item.id) ?? 0}
                />
              ))
            ) : (
              <Text variant="caption" tone="muted" className="layers__empty">
                No audio modulation yet. Assign a reactivity to a parameter.
              </Text>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
