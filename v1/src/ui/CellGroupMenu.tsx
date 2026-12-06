import type { CSSProperties } from 'react'
import { Icon } from './Icon'

export function CellGroupMenu({
  groupLabel,
  onModify,
  onDelete,
  onClose,
  style,
}: {
  groupLabel: string
  onModify: () => void
  onDelete: () => void
  onClose: () => void
  style?: CSSProperties
}) {
  return (
    <div
      className="cell-group-menu"
      role="menu"
      aria-label={`Group menu for ${groupLabel}`}
      style={style}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }}
    >
      <button
        type="button"
        role="menuitem"
        className="cell-group-menu__item"
        onClick={() => {
          onModify()
          onClose()
        }}
      >
        <Icon name="pencil" size={16} />
        <span>Modify</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="cell-group-menu__item cell-group-menu__item--danger"
        onClick={() => {
          onDelete()
          onClose()
        }}
      >
        <Icon name="trash-2" size={16} />
        <span>Delete</span>
      </button>
    </div>
  )
}
