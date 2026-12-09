// CanvasCellPicker.tsx — cell scope selection that happens ON the canvas
// (T145 follow-up): opening a cell group hides the ReactTo panel and turns
// the real canvas into the pick surface, framed by an orange border. This
// component only draws the frame + the transparent hit grid + the confirm
// bar; the canvas itself stays live underneath, so the user picks the cells
// they actually see. Esc cancels, Enter confirms, closing restores the view.
import { useEffect, useRef, useState } from 'react'
import { cn } from '../lib/cn'
import type { CellCoord } from '../canvas/lib/cell-group'
import { Button, IconButton } from './Button'
import { Text } from './atoms'
import { Icon } from './Icon'

const KEY = (x: number, y: number) => `${x}:${y}`

const toCoords = (keys: Set<string>): CellCoord[] =>
  [...keys].map((key) => {
    const [x, y] = key.split(':').map(Number)
    return { x, y }
  })

export function CanvasCellPicker({
  columns,
  rows,
  initial,
  title = 'Pick cells',
  layout,
  onConfirm,
  onCancel,
}: {
  columns: number
  rows: number
  initial: readonly CellCoord[]
  title?: string
  /** T173: the ink grid rect in CSS px, so the hit cells sit exactly over the drawn cells */
  layout?: { left: number; top: number; width: number; height: number; cell: number } | null
  onConfirm: (cells: CellCoord[]) => void
  onCancel: () => void
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial.map((cell) => KEY(cell.x, cell.y))))
  const [hover, setHover] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setSelected(new Set(initial.map((cell) => KEY(cell.x, cell.y))))
    setHover(null)
    ref.current?.focus()
  }, [initial])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCancel()
      } else if (event.key === 'Enter') {
        event.preventDefault()
        if (selected.size) onConfirm(toCoords(selected))
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [selected, onCancel, onConfirm])

  const toggle = (x: number, y: number) => {
    const key = KEY(x, y)
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <div
      ref={ref}
      className="canvas-pick"
      role="dialog"
      aria-modal="false"
      aria-label={title}
      tabIndex={-1}
    >
      <div className="canvas-pick__hint" aria-hidden="true">
        Click cells · Enter confirm · Esc cancel
      </div>
      <div
        className="canvas-pick__grid"
        role="grid"
        aria-label="Canvas cells"
        style={{
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          ...(layout
            ? {
                left: layout.left,
                top: layout.top,
                width: layout.width,
                height: layout.height,
                right: 'auto',
                bottom: 'auto',
                gap: 0,
                padding: 0,
              }
            : {}),
        }}
      >
        {Array.from({ length: rows }, (_, row) => {
          // T173: the canvas counts rows from the bottom (y up); the CSS grid counts from the top.
          const y = rows - 1 - row
          return Array.from({ length: columns }, (_, x) => {
            const key = KEY(x, y)
            const on = selected.has(key)
            return (
              <button
                key={key}
                type="button"
                role="gridcell"
                aria-pressed={on}
                aria-label={`Cell ${x + 1}, ${y + 1}`}
                className={cn('canvas-pick__cell', on && 'canvas-pick__cell--on', hover === key && 'canvas-pick__cell--hover')}
                onMouseEnter={() => setHover(key)}
                onMouseLeave={() => setHover(null)}
                onClick={() => toggle(x, y)}
              >
                {on ? <span className="canvas-pick__tick" aria-hidden="true" /> : null}
              </button>
            )
          })
        })}
      </div>
      <div className="canvas-pick__bar">
        <Icon name="layout-grid" size={16} />
        <Text variant="subtitle">{title}</Text>
        <span className="canvas-pick__count" aria-live="polite">
          {selected.size} {selected.size === 1 ? 'cell' : 'cells'}
        </span>
        <span className="canvas-pick__spacer" />
        <Button appearance="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={selected.size === 0} onClick={() => onConfirm(toCoords(selected))}>
          Confirm cells
        </Button>
        <IconButton icon="x" label="Cancel cell picking" onClick={onCancel} />
      </div>
    </div>
  )
}
