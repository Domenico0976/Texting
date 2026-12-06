import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { cn } from '../lib/cn'

const C = 50
const R = 36

function polar(r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180
  return { x: C + Math.cos(rad) * r, y: C + Math.sin(rad) * r }
}

function arcPath(r: number, start: number, end: number) {
  const a = polar(r, start)
  const b = polar(r, end)
  const large = Math.abs(end - start) > 180 ? 1 : 0
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`
}

export function Knob({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  label,
  size = 'md',
  className,
}: {
  value: number
  onChange?: (value: number) => void
  min?: number
  max?: number
  step?: number
  label: string
  size?: 'sm' | 'md'
  className?: string
}) {
  const drag = useRef<{ y: number; value: number } | null>(null)
  const clamped = Math.min(max, Math.max(min, value))
  const pct = max > min ? (clamped - min) / (max - min) : 0
  const angle = -135 + pct * 270
  const tip = polar(R - 9, angle)

  const set = (next: number) => {
    const snapped = Math.round(next / step) * step
    onChange?.(Number(Math.min(max, Math.max(min, snapped)).toFixed(step < 1 ? 2 : 0)))
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { y: event.clientY, value: clamped }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    const delta = (drag.current.y - event.clientY) / 140
    set(drag.current.value + delta * (max - min))
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      aria-valuetext={`${clamped}`}
      className={cn('knob', size === 'sm' && 'knob--sm', className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
          event.preventDefault()
          set(clamped + step)
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
          event.preventDefault()
          set(clamped - step)
        } else if (event.key === 'Home') {
          event.preventDefault()
          set(min)
        } else if (event.key === 'End') {
          event.preventDefault()
          set(max)
        } else if (event.key === 'PageUp') {
          event.preventDefault()
          set(clamped + step * 10)
        } else if (event.key === 'PageDown') {
          event.preventDefault()
          set(clamped - step * 10)
        }
      }}
    >
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle cx={C} cy={C} r={R} fill="none" stroke="var(--secondary)" strokeWidth="9" />
        <path d={arcPath(R, -135, angle)} fill="none" stroke="var(--selection-solid)" strokeWidth="9" strokeLinecap="round" />
        <circle cx={tip.x} cy={tip.y} r="6" fill="var(--fg)" />
      </svg>
    </div>
  )
}
