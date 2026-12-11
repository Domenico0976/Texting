// CellInfoBar.tsx - T194/T195: the one bar of cell work, shared by the picking-cells workflow
// and the cells mode. It takes the Inspector header's place while a cell session is open: the
// mode, the count, one chip per selected cell and the actions that close the session.
// It is built from the design system (panel title, Badge, Segmented, Button), not its own look.
import type { ReactNode } from 'react'
import { Button } from './Button'
import { Badge, Text } from './atoms'
import { cn } from '../lib/cn'
import { cellKey, formatCell, type CellCoord, type CellNames } from '../canvas/lib/cell-group'

export function CellInfoBar({
  title,
  cells,
  cellNames,
  confirmLabel = 'Confirm',
  onConfirm,
  onCancel,
  children,
}: {
  title: string
  /** S6: origin cell plus, when the registry knows it, the display cell and scene presence */
  cells: readonly (CellCoord & { displayX?: number; displayY?: number; scene?: boolean })[]
  /** T170: coordinate -> layer name, shown in the chips next to the coordinate. */
  cellNames?: CellNames
  confirmLabel?: string
  onConfirm?: () => void
  onCancel?: () => void
  /** extra controls between the chips and the actions (the cell tool switch) */
  children?: ReactNode
}) {
  const count = cells.length
  return (
    <section className="cell-bar" aria-label={title}>
      <div className="cell-bar__head">
        <Text variant="subtitle" className="panel__title truncate">{title}</Text>
        <Badge tone={count ? 'accent' : 'neutral'}>{count}</Badge>
      </div>
      <div className="cell-bar__chips" aria-live="polite" aria-label={`${count} selected cells`}>
        {count ? (
          cells.map((cell) => {
            const name = cellNames?.[cellKey(cell)]
            // S6/spec 144: the chip shows the display cell when the ink is in scene, and stays
            // muted on the origin when it sits in the apron (the identity is never dropped).
            const apron = cell.scene === false
            const shown = !apron && cell.displayX !== undefined && cell.displayY !== undefined
              ? { x: cell.displayX, y: cell.displayY }
              : cell
            const where = `cell ${formatCell(shown)}`
            return (
              <span key={cellKey(cell)} className={cn('cell-chip', apron && 'cell-chip--apron')} title={name ? `${name} · ${where}` : `Cell ${formatCell(shown)}`}>
                <span className="cell-chip__dot" aria-hidden="true" />
                <span className="cell-chip__coord">{formatCell(shown)}</span>
                {apron ? <span className="cell-chip__name">out of scene</span> : name ? <span className="cell-chip__name">{name}</span> : null}
              </span>
            )
          })
        ) : (
          <Text variant="caption" tone="muted">Click cells on the canvas to add them.</Text>
        )}
      </div>
      {children}
      <div className="cell-bar__foot">
        <Button appearance="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" className="flex-1" disabled={!count} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </section>
  )
}
