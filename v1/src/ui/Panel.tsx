import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { IconButton } from './Button'
import { Divider, Kbd, Text } from './atoms'

export function Panel({
  title,
  width,
  height,
  headRight,
  footer,
  children,
  onClose,
  className,
  bodyClassName,
  footClassName,
}: {
  title: string
  width: number
  height?: number
  headRight?: ReactNode
  footer?: ReactNode
  children: ReactNode
  onClose?: () => void
  className?: string
  bodyClassName?: string
  footClassName?: string
}) {
  return (
    <section className={cn('panel', className)} style={{ width, height }} aria-label={title}>
      <div className="panel__head">
        <Text variant="subtitle" className="panel__title">
          {title}
        </Text>
        {headRight ?? <Kbd>Esc</Kbd>}
        {onClose ? <IconButton icon="x" label={`Close ${title}`} onClick={onClose} /> : null}
      </div>
      <Divider />
      <div className={cn('panel__body', bodyClassName)}>{children}</div>
      {footer ? <div className={cn('panel__foot', footClassName)}>{footer}</div> : null}
    </section>
  )
}
