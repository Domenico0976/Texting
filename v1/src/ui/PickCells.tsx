import { useEffect, useRef, useState } from 'react'
import { cn } from '../lib/cn'
import type { CellCoord } from '../canvas/lib/cell-group'
import { Icon } from './Icon'

const COLS = 5
const ROWS = 5
const KEY = (x: number, y: number) => `${x}:${y}`

export function PickCells({
  open,
  initial,
  title = 'Pick cells',
  onConfirm,
  onCancel,
}: {
  open: boolean
  initial: readonly CellCoord[]
  title?: string
  onConfirm: (cells: CellCoord[]) => void
  onCancel: () => void
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial.map((cell) => KEY(cell.x, cell.y))))
  const [hover, setHover] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setSelected(new Set(initial.map((cell) => KEY(cell.x, cell.y))))
    setHover(null)
    ref.current?.focus()
  }, [open, initial])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
      }
      if (event.key === 'Enter' && selected.size > 0) {
        event.preventDefault()
        onConfirm([...selected].map((key) => {
          const [x, y] = key.split(':').map(Number)
          return { x, y }
        }))
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, selected, onCancel, onConfirm])

  if (!open) return null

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
    <div className="pick-cells" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
      <div className="pick-cells__canvas">
        <div className="pick-cells__grid" role="grid" aria-label="Cells">
          {Array.from({ length: ROWS }, (_, y) =>
            Array.from({ length: COLS }, (_, x) => {
              const key = KEY(x, y)
              const on = selected.has(key)
              return (
                <button
                  key={key}
                  type="button"
                  role="gridcell"
                  aria-pressed={on}
                  aria-label={`Cell ${x + 1}, ${y + 1}`}
                  className={cn('pick-cells__cell', on && 'pick-cells__cell--selected', hover === key && 'pick-cells__cell--hover')}
                  onMouseEnter={() => setHover(key)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => toggle(x, y)}
                >
                  <span className={cn('pick-cells__ink', (x + y) % 3 !== 0 && 'pick-cells__ink--on')} />
                </button>
              )
            }),
          )}
        </div>
        <div className="pick-cells__frame" aria-hidden />
        <button type="button" className="pick-cells__exit" aria-label="Exit cell picking" onClick={onCancel}>
          <Icon name="x" size={16} />
        </button>
        <span className="pick-cells__counter">{selected.size} cells</span>
        <button
          type="button"
          className="pick-cells__confirm"
          disabled={selected.size === 0}
          onClick={() => onConfirm([...selected].map((key) => {
            const [x, y] = key.split(':').map(Number)
            return { x, y }
          }))}
        >
          ↵ Confirm
        </button>
        <span className="pick-cells__esc">Esc</span>
        {selected.size === 0 ? <span className="pick-cells__hint">Select at least one cell</span> : null}
      </div>
    </div>
  )
}
