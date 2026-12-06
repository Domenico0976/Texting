import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Kbd, Text, Dot, ModulationDiamond } from './atoms'

export function InspectorRow({
  label,
  children,
  modulated,
  hint,
  action,
  className,
}: {
  label: string
  children: ReactNode
  modulated?: boolean
  hint?: string
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('row', className)} title={hint}>
      <span className="row__label t-body flex items-center gap-1.5">
        {label}
        {modulated ? <ModulationDiamond /> : null}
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
