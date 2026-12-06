import type { ElementType, ReactNode } from 'react'
import { cn } from '../lib/cn'

type TextVariant = 'heading' | 'title' | 'subtitle' | 'body' | 'body-strong' | 'value' | 'label' | 'caption' | 'mono'

const cls: Record<TextVariant, string> = {
  heading: 't-heading',
  title: 't-title',
  subtitle: 't-subtitle',
  body: 't-body',
  'body-strong': 't-body-strong',
  value: 't-value',
  label: 't-label',
  caption: 't-caption',
  mono: 't-mono',
}

export function Text({
  variant = 'body',
  tone = 'default',
  as: Tag = 'span',
  className,
  children,
}: {
  variant?: TextVariant
  tone?: 'default' | 'muted'
  as?: ElementType
  className?: string
  children: ReactNode
}) {
  return (
    <Tag className={cn(cls[variant], tone === 'muted' && 'text-[var(--muted-fg)]', className)}>
      {children}
    </Tag>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'accent' | 'destructive'
}) {
  return <span className={cn('badge', tone === 'accent' && 'badge--accent', tone === 'destructive' && 'badge--destructive')}>{children}</span>
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn('divider', className)} />
}

export function Dot({ className }: { className?: string }) {
  return <span className={cn('dot', className)} aria-hidden />
}

export function ModulationDiamond({ className }: { className?: string }) {
  return <span className={cn('mod-diamond', className)} aria-hidden />
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} role="status" aria-label="Loading" />
}

export function Skeleton({ w = '100%', h = 16, radius = 6 }: { w?: number | string; h?: number; radius?: number }) {
  return (
    <span
      aria-hidden
      style={{
        display: 'block',
        width: w,
        height: h,
        borderRadius: radius,
        background: 'var(--secondary)',
        opacity: 0.6,
      }}
    />
  )
}
