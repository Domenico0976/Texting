import { cn } from '../lib/cn'
import { Icon, type IconName } from './Icon'
import { Tooltip } from './Tooltip'

export type ToolId = 'select' | 'draw' | 'erase' | 'toggle'
/** T166: inside cell mode the toolbar splits into a select tool and a cells (draw/erase) tool. */
export type CellTool = 'select' | 'cells'

// T162: one tool. Select is also the brush (draw/erase/toggle live in its pointer model), so the
// toolbar no longer offers separate paint tools.
const TOOLS: Array<{ id: ToolId; label: string; icon: IconName }> = [
  { id: 'select', label: 'Select', icon: 'mouse-pointer-2' },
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
  onSelect,
  className,
}: {
  tool: ToolId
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
    </div>
  )
}
