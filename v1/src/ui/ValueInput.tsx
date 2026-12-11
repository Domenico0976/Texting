import { useEffect, useRef, useState } from 'react'
import { cn } from '../lib/cn'

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function format(value: number, step: number) {
  const decimals = step < 1 ? String(step).split('.')[1]?.length ?? 2 : 0
  return value.toFixed(decimals)
}

export function ValueInput({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  label,
  unit,
  className,
  width,
  disabled,
}: {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  label: string
  unit?: string
  className?: string
  /** Fixed px, or 'fill' to take all the space the row offers (DS rule). */
  width?: number | 'fill'
  disabled?: boolean
}) {
  const [text, setText] = useState(format(value, step))
  const focused = useRef(false)

  useEffect(() => {
    if (!focused.current) setText(format(value, step))
  }, [value, step])

  const commit = (raw: string) => {
    const parsed = Number(raw.replace(',', '.'))
    if (!Number.isFinite(parsed)) {
      setText(format(value, step))
      return
    }
    const snapped = Math.round(clamp(parsed, min, max) / step) * step
    onChange(Number(snapped.toFixed(step < 1 ? 2 : 0)))
    setText(format(snapped, step))
  }

  return (
    <input
      className={cn('value-input', unit && 'value-input--unit', width === 'fill' && 'value-input--fill', className)}
      style={typeof width === 'number' ? { width } : undefined}
      inputMode="decimal"
      aria-label={label}
      value={text}
      disabled={disabled}
      onFocus={(event) => {
        focused.current = true
        event.currentTarget.select()
      }}
      onChange={(event) => setText(event.target.value)}
      onBlur={(event) => {
        focused.current = false
        commit(event.target.value)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit(event.currentTarget.value)
          event.currentTarget.blur()
        } else if (event.key === 'Escape') {
          setText(format(value, step))
          event.currentTarget.blur()
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          const next = value + (event.key === 'ArrowUp' ? step : -step) * (event.shiftKey ? 10 : 1)
          const snapped = Math.round(clamp(next, min, max) / step) * step
          onChange(Number(snapped.toFixed(step < 1 ? 2 : 0)))
          setText(format(snapped, step))
        }
      }}
    />
  )
}
