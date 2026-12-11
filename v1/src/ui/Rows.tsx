import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Kbd, Text, Dot, ModulationDiamond } from './atoms'
import { Slider } from './Controls'
import { ValueInput } from './ValueInput'

const openAt = (el: HTMLElement, onMenu?: (pos: { x: number; y: number }) => void) => {
  if (!onMenu) return
  const rect = el.getBoundingClientRect()
  onMenu({ x: rect.left + 16, y: rect.bottom })
}

/** T193: right click on the whole row, left click outside the controls, Shift+F10. */
const menuProps = (onMenu?: (pos: { x: number; y: number }) => void) => onMenu
  ? {
      onContextMenu: (event: MouseEvent<HTMLElement>) => { event.preventDefault(); openAt(event.currentTarget, onMenu) },
      onClick: (event: MouseEvent<HTMLElement>) => {
        const target = event.target as HTMLElement
        if (target.closest?.('input, button, select, textarea, [role="button"], [role="switch"]')) return
        openAt(event.currentTarget, onMenu)
      },
      tabIndex: 0,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === 'F10' && event.shiftKey) { event.preventDefault(); openAt(event.currentTarget, onMenu) }
      },
    }
  : {}

/** T193/T198: the modulation diamond. A parameter that CAN be modulated shows it: dimmed when
 *  nothing is bound, lit when a binding exists (glowing while the field is non-zero). */
function ModulationMark({
  label,
  modulated,
  active,
  onDiamond,
  onOpenMenu,
}: {
  label: string
  modulated?: boolean
  active?: boolean
  onDiamond?: () => void
  onOpenMenu?: (anchor: HTMLElement) => void
}) {
  if (!modulated && !onOpenMenu) return null
  if (modulated && onDiamond) {
    return (
      <button
        type="button"
        className="mod-diamond-btn"
        aria-label={`Open reactivity for ${label}`}
        onClick={(event) => { event.preventDefault(); onDiamond() }}
      >
        <ModulationDiamond className={active ? 'mod-diamond--active' : undefined} />
      </button>
    )
  }
  if (onOpenMenu) {
    return (
      <button
        type="button"
        className="mod-diamond-btn"
        aria-label={`Reactivity menu for ${label}`}
        aria-haspopup="menu"
        onClick={(event) => { event.stopPropagation(); onOpenMenu(event.currentTarget) }}
      >
        <ModulationDiamond className={active ? 'mod-diamond--active' : modulated ? undefined : 'mod-diamond--off'} />
      </button>
    )
  }
  return <ModulationDiamond className={active ? 'mod-diamond--active' : 'mod-diamond--off'} />
}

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
  return (
    <div className={cn('row', active && 'row--field-active', onMenu && 'row--target', className)} title={hint} {...menuProps(onMenu)}>
      <span className="row__label t-body flex items-center gap-1.5">
        <ModulationMark label={label} modulated={modulated} active={active} onDiamond={onDiamond} onOpenMenu={onMenu ? (el) => openAt(el, onMenu) : undefined} />
        {label}
        {overridden ? (
          <span className="row__override" role="img" aria-label="Parameter overridden" title="Parameter overridden" />
        ) : null}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {action ? <span className="flex items-center">{action}</span> : null}
    </div>
  )
}

/**
 * T197: the parameter row for a slider - one line with the diamond, the label and the value,
 * then the full-width track with its knob. No control shares the line with the value, so a
 * long label or a wide value can never overlap the slider.
 */
export function SliderRow({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  mixed = false,
  onChange,
  disabled,
  modulated,
  active,
  overridden,
  hint,
  onMenu,
  onDiamond,
}: {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  unit?: string
  /** several cells hold different values: the value slot reads Mix */
  mixed?: boolean
  onChange?: (value: number) => void
  disabled?: boolean
  modulated?: boolean
  active?: boolean
  overridden?: boolean
  hint?: string
  onMenu?: (pos: { x: number; y: number }) => void
  onDiamond?: () => void
}) {
  return (
    <div className={cn('row row--stacked', active && 'row--field-active', modulated && 'row--modulated', onMenu && 'row--target')} title={hint} {...menuProps(onMenu)}>
      <div className="row__line">
        <span className="row__label t-body flex items-center gap-1.5">
          <ModulationMark label={label} modulated={modulated} active={active} onDiamond={onDiamond} onOpenMenu={onMenu ? (el) => openAt(el, onMenu) : undefined} />
          {label}
          {overridden ? (
            <span className="row__override" role="img" aria-label="Parameter overridden" title="Parameter overridden" />
          ) : null}
        </span>
        <span className="row__value">
          {mixed ? (
            <span className="slider__mix" title="Mix of settings in this cells selection: moving the control sets the same value on every selected cell">
              Mix
            </span>
          ) : (
            <ValueInput
              value={value}
              min={min}
              max={max}
              step={step}
              label={`${label} value`}
              onChange={(next) => onChange?.(next)}
            />
          )}
        </span>
      </div>
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={onChange}
        label={label}
        width="fill"
        showValue={false}
        disabled={disabled}
      />
      {unit ? <span className="sr-only">{unit}</span> : null}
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