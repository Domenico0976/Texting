import type { CSSProperties } from 'react'
import { cn } from '../lib/cn'
import { Icon } from './Icon'
import { ModulationDiamond } from './atoms'
import { ValueInput } from './ValueInput'

export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean
  onChange?: (checked: boolean) => void
  disabled?: boolean
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
    >
      <span className="switch__track">
        <span className="switch__knob" />
      </span>
    </button>
  )
}

export function Checkbox({
  checked,
  onChange,
  disabled,
  label,
  indeterminate,
}: {
  checked: boolean
  onChange?: (checked: boolean) => void
  disabled?: boolean
  label: string
  indeterminate?: boolean
}) {
  const state = indeterminate ? 'mixed' : checked
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state}
      aria-label={label}
      className="checkbox"
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
    >
      <span className="checkbox__box">
        {indeterminate ? <Icon name="minus" size={12} /> : checked ? <Icon name="check" size={12} /> : null}
      </span>
    </button>
  )
}

export function Segmented({
  value,
  options,
  onChange,
  disabled,
  label,
}: {
  value: string
  options: string[]
  onChange?: (value: string) => void
  disabled?: boolean
  label?: string
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className="seg__item"
          aria-pressed={option === value}
          disabled={disabled}
          onClick={() => onChange?.(option)}
        >
          {option}
        </button>
      ))}
    </div>
  )
}

export function Slider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  label,
  disabled,
  width = 160,
  modulated,
  orientation = 'horizontal',
  length = 160,
  showValue = true,
  mixed = false,
}: {
  value: number
  onChange?: (value: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
  label: string
  disabled?: boolean
  /** Fixed px, or 'fill' to take all the space the row offers (DS rule). */
  width?: number | 'fill'
  modulated?: boolean
  orientation?: 'horizontal' | 'vertical'
  length?: number
  showValue?: boolean
  /** T167: several cells hold different values; the value slot reads "Mix" and a move overwrites them all. */
  mixed?: boolean
}) {
  const pct = max > min ? Math.round(((value - min) / (max - min)) * 100) : 0
  const vertical = orientation === 'horizontal' ? false : orientation === 'vertical'
  const fill = width === 'fill' && !vertical
  return (
    <div
      className={cn('slider', vertical && 'slider--vertical', fill && 'slider--fill')}
      style={vertical ? ({ ['--slider-length' as string]: `${length}px` } as CSSProperties) : typeof width === 'number' ? { width } : undefined}
    >
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--fill': `${pct}%` } as CSSProperties}
        onChange={(event) => onChange?.(Number(event.target.value))}
      />
      {showValue ? (
        mixed ? (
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
        )
      ) : null}
      {modulated ? <ModulationDiamond /> : null}
      {unit ? <span className="sr-only">{unit}</span> : null}
    </div>
  )
}

export function Tabs({
  value,
  items,
  onChange,
  className,
}: {
  value: string
  items: string[]
  onChange?: (value: string) => void
  className?: string
}) {
  return (
    <div className={cn('tabs', className)} role="tablist">
      {items.map((item) => (
        <button
          key={item}
          type="button"
          role="tab"
          aria-selected={item === value}
          className="tabs__item"
          onClick={() => onChange?.(item)}
        >
          {item}
        </button>
      ))}
    </div>
  )
}
