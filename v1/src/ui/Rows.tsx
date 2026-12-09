import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Kbd, Text, Dot, ModulationDiamond } from './atoms'

export function InspectorRow({
  label,
  children,
  modulated,
  active,
  hint,
  overridden,
  action,
  className,
  onMenu,
  onDiamond,
}: {
  label: string
  children: ReactNode
  modulated?: boolean
  /** a bound field is non-zero right now: the diamond lights up */
  active?: boolean
  hint?: string
  /** T163: the value was edited on the selected cells: an orange mark next to the name */
  overridden?: boolean
  action?: ReactNode
  className?: string
  /** T143: right-click or Shift+F10 opens the Reactivity menu at this row. */
  onMenu?: (pos: { x: number; y: number }) => void
  /** T143: a bound row's diamond opens the binding's source panel. */
  onDiamond?: () => void
}) {
  const openMenu = (el: HTMLElement) => {
    if (!onMenu) return
    const rect = el.getBoundingClientRect()
    onMenu({ x: rect.left + 16, y: rect.bottom })
  }
  return (
    <div
      className={cn('row', active && 'row--field-active', className)}
      title={hint}
      onContextMenu={onMenu ? (event) => { event.preventDefault(); openMenu(event.currentTarget) } : undefined}
      tabIndex={onMenu ? 0 : undefined}
      onKeyDown={onMenu ? (event) => {
        if (event.key === 'F10' && event.shiftKey) { event.preventDefault(); openMenu(event.currentTarget) }
      } : undefined}
    >
      <span className="row__label t-body flex items-center gap-1.5">
        {label}
        {overridden ? (
          <span className="row__override" role="img" aria-label="Parameter overridden" title="Parameter overridden" />
        ) : null}
        {modulated ? (onDiamond ? (
          <button
            type="button"
            className="mod-diamond-btn"
            aria-label={`Open reactivity for ${label}`}
            onClick={(event) => { event.preventDefault(); onDiamond() }}
          >
            <ModulationDiamond className={active ? 'mod-diamond--active' : undefined} />
          </button>
        ) : <ModulationDiamond className={active ? 'mod-diamond--active' : undefined} />) : null}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {action ? <span className="flex items-center">{action}</span> : null}
    </div>
  )
}

export function SettingRow({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('setting-row', className)}>
      <span className="row__label t-body">{label}</span>
      {children}
    </div>
  )
}

export function ShortcutRow({ label, keys }: { label: string; keys: string[] }) {
  return (
    <div className="shortcut-row">
      <span className="row__label t-body">{label}</span>
      <span className="flex items-center gap-2">
        {keys.map((key, index) => (
          <Kbd key={`${key}-${index}`}>{key}</Kbd>
        ))}
      </span>
    </div>
  )
}

export const THUMB_SEEDS = [
  [1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1],
  [1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1],
  [0, 1, 1, 1, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 0, 1, 0, 1, 1, 1, 0],
  [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0],
]

export function MiniThumb({ seed = 0, size = 32 }: { seed?: number; size?: number }) {
  const cells = THUMB_SEEDS[seed % THUMB_SEEDS.length]
  return (
    <span
      className="project-row__thumb"
      style={{ width: size, height: size, display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 1, padding: 3 }}
      aria-hidden
    >
      {cells.map((on, index) => (
        <span key={index} style={{ background: on ? 'var(--ink)' : 'transparent', borderRadius: 1 }} />
      ))}
    </span>
  )
}

export function ProjectRow({
  name,
  meta,
  seed = 0,
  state = 'default',
  current,
  onSelect,
}: {
  name: string
  meta: string
  seed?: number
  state?: 'default' | 'hover' | 'focus'
  current?: boolean
  onSelect?: (name: string) => void
}) {
  return (
    <button
      type="button"
      className="project-row"
      data-state={state === 'default' ? undefined : state}
      aria-current={current || undefined}
      onClick={() => onSelect?.(name)}
    >
      <MiniThumb seed={seed} />
      <span className="project-row__text">
        <Text className="truncate">{name}</Text>
        <Text variant="caption" tone="muted" className="truncate">
          {meta}
        </Text>
      </span>
      {current ? <Dot /> : null}
    </button>
  )
}
