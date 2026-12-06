import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Icon } from './Icon'
import { Kbd } from './atoms'

export function Input({
  invalid,
  iconLeft,
  suffix,
  className,
  id,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  invalid?: boolean
  iconLeft?: ReactNode
  suffix?: ReactNode
}) {
  const autoId = useId()
  const inputId = id ?? autoId
  return (
    <div className={cn('field', invalid && 'field--invalid', className)}>
      {iconLeft ? <span className="field__suffix">{iconLeft}</span> : null}
      <input id={inputId} aria-invalid={invalid || undefined} {...rest} />
      {suffix ? <span className="field__suffix">{suffix}</span> : null}
    </div>
  )
}

export function SearchField({
  className,
  kbd,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  kbd?: string
}) {
  return (
    <Input
      className={className}
      iconLeft={<Icon name="search" size={16} />}
      suffix={kbd ? <Kbd>{kbd}</Kbd> : undefined}
      type="search"
      {...rest}
    />
  )
}
