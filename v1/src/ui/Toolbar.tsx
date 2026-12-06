import { cn } from '../lib/cn'
import { Icon, type IconName } from './Icon'
import { Tooltip } from './Tooltip'

export type ToolId = 'select' | 'draw' | 'erase' | 'toggle'

const TOOLS: Array<{ id: ToolId; label: string; icon: IconName }> = [
  { id: 'select', label: 'Select', icon: 'mouse-pointer-2' },
  { id: 'draw', label: 'Draw', icon: 'pencil' },
  { id: 'erase', label: 'Erase', icon: 'eraser' },
  { id: 'toggle', label: 'Toggle', icon: 'grid-3x3' },
]

export function ToolButton({
  icon,
  label,
  active,
  onClick,
}: {
  icon: IconName
  label: string
  active?: boolean
  onClick?: () => void
}) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        className={cn('toolbar__btn', active && 'toolbar__btn--active')}
        aria-label={label}
        aria-pressed={active || undefined}
        onClick={onClick}
      >
        <Icon name={icon} size={20} />
      </button>
    </Tooltip>
  )
}

export function Toolbar({
  tool,
  expanded,
  onSelect,
  className,
}: {
  tool: ToolId
  expanded: boolean
  onSelect?: (tool: ToolId) => void
  className?: string
}) {
  const current = TOOLS.find((item) => item.id === tool) ?? TOOLS[0]
  return (
    <div className={cn('toolbar', className)} role="toolbar" aria-label="Tools" aria-orientation="vertical">
      <Tooltip label={current.label}>
        <button
          type="button"
          className="toolbar__head"
          aria-label={`${current.label} (active tool)`}
          aria-pressed
        >
          <Icon name={current.icon} size={20} />
        </button>
      </Tooltip>
      {expanded ? (
        <div className="toolbar__tools">
          {TOOLS.map((item) => (
            <ToolButton
              key={item.id}
              icon={item.icon}
              label={item.label}
              active={item.id === tool}
              onClick={() => onSelect?.(item.id)}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}
