// AudioTargetCard.tsx - T201: one audio modulation as a compact level card for the Layers panel.
// The title is the ReactTo target (icon + human label), the cells are chips, and the level meter
// at the bottom shows the source live.
import { cn } from '../lib/cn'
import { Text } from './atoms'
import { Icon } from './Icon'
import { LevelMeter } from './LevelMeter'
import { targetDisplay } from './target-display'
import { cellKey, formatCell, type CellCoord, type CellNames } from '../canvas/lib/cell-group'

export function AudioTargetCard({
  target,
  cells,
  cellNames,
  level = 0,
  depth,
  onOpen,
  onHover,
  onLeave,
  compact = false,
  className,
}: {
  /** the modulated path, e.g. 'cell.rotation' */
  target: string
  cells: readonly CellCoord[]
  /** T170: coordinate -> layer name, shown in the chips. */
  cellNames?: CellNames
  /** live level of the source, 0..1 (the meter) */
  level?: number
  /** signed depth of the modulation, in the target's unit */
  depth?: number
  onOpen?: () => void
  onHover?: () => void
  onLeave?: () => void
  /** tight card for the layers sidebar: no dB ticks, smaller paddings */
  compact?: boolean
  className?: string
}) {
  const display = targetDisplay(target)
  return (
    <div className={cn('audio-target-card', compact && 'audio-target-card--compact', className)} onMouseEnter={onHover} onMouseLeave={onLeave}>
      <button type="button" className="audio-target-card__head" onClick={onOpen} title={`Open ${display.label} reactivity`}>
        <Icon name={display.icon} size={14} />
        <Text variant="value" className="audio-target-card__label truncate">{display.label}</Text>
        {typeof depth === 'number' ? (
          <span className="audio-target-card__depth">{depth > 0 ? '+' : ''}{depth.toFixed(2)}</span>
        ) : null}
      </button>
      {cells.length ? (
        <div className="audio-target-card__cells">
          {cells.map((cell) => (
            <span key={cellKey(cell)} className="cell-chip" title={`Cell ${formatCell(cell)}`}>
              <span className="cell-chip__coord">{cellNames?.[cellKey(cell)] ?? formatCell(cell)}</span>
            </span>
          ))}
        </div>
      ) : (
        <Text variant="caption" tone="muted">Whole shape</Text>
      )}
      <div className="level-meter__head" aria-hidden="true">
        <span>Level</span>
        <span>dBFS</span>
      </div>
      <LevelMeter level={level} label={`Level of ${display.label}`} showTicks={!compact} />
    </div>
  )
}
