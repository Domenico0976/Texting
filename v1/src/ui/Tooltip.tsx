import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

export function Tooltip({
  label,
  side = 'right',
  children,
  className,
}: {
  label: string
  side?: 'right' | 'top'
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cn('tooltip-wrap', className)}>
      {children}
      <span role="tooltip" className="tooltip" data-side={side}>
        {label}
      </span>
    </span>
  )
}
