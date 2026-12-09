import { cn } from '../lib/cn'
import { groupMeta, type CellGroup, type CellNames } from '../canvas/lib/cell-group'
import { Icon } from './Icon'
import { Text } from './atoms'

export function CellGroupCard({
  group,
  active,
  cellNames,
  onSelect,
  onMenu,
}: {
  group: CellGroup
  active: boolean
  /** T170: coordinate -> layer name, shown instead of the bare 1·1 coordinates. */
  cellNames?: CellNames
  onSelect: () => void
  onMenu: () => void
}) {
  return (
    <div
      className={cn('cell-group-card', active && 'cell-group-card--active')}
      role="option"
      aria-selected={active}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect()
        }
      }}
    >
      <div className="cell-group-card__title">
        <Text variant="subtitle" className="cell-group-card__label truncate">
          {group.label}
        </Text>
        <button
          type="button"
          className="cell-group-card__more"
          aria-label={`Menu for ${group.label}`}
          aria-haspopup="menu"
          onClick={(event) => {
            event.stopPropagation()
            onMenu()
          }}
        >
          <Icon name="more-horizontal" size={16} />
        </button>
      </div>
      <Text variant="caption" tone="muted" className="cell-group-card__meta truncate">
        {groupMeta(group, cellNames)}
      </Text>
    </div>
  )
}
