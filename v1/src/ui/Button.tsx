import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Icon, type IconName } from './Icon'
import { Spinner } from './atoms'

export type ButtonAppearance = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive'

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  appearance?: ButtonAppearance
  size?: 'sm' | 'md'
  full?: boolean
  loading?: boolean
  iconLeft?: ReactNode
  iconRight?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    appearance = 'primary',
    size = 'md',
    full,
    loading,
    iconLeft,
    iconRight,
    className,
    children,
    disabled,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn('btn', `btn--${appearance}`, size === 'sm' && 'btn--sm', full && 'btn--full', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={14} /> : iconLeft}
      {children}
      {!loading && iconRight}
    </button>
  )
})

export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    icon: IconName
    label: string
    active?: boolean
    solid?: boolean
  }
>(function IconButton({ icon, label, active, solid, className, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={cn('icon-btn', active && 'icon-btn--active', solid && 'icon-btn--solid', className)}
      aria-label={label}
      title={label}
      aria-pressed={active || undefined}
      {...rest}
    >
      <Icon name={icon} size={20} />
    </button>
  )
})
