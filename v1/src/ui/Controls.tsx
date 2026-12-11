import { cn } from '../lib/cn'
import { Icon } from './Icon'
import { ModulationDiamond } from './atoms'
import { ValueInput } from './ValueInput'
import { clampSpan, fillBand, spanBand, stepParam } from '../canvas/lib/param-range.ts'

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

/**
 * T198: the parameter slider - a thick rounded track, a tall pill knob with a grab pointer,
 * the fill drawn from the range origin (the centre of a bipolar range, the left of a 0..n one).
 */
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
  showValue?: boolean
  /** several cells hold different values: the value slot reads "Mix" and a move overwrites them all. */
  mixed?: boolean
}) {
  const band = fillBand(value, min, max)
  const fill = width === 'fill'
  return (
    <div
      className={cn('slider', fill && 'slider--fill')}
      style={typeof width === 'number' ? { width } : undefined}
    >
      <div className="slider__rail">
        <span className="slider__track" aria-hidden="true" />
        <span className="slider__fill" style={{ left: `${band[0]}%`, right: `${100 - band[1]}%` }} aria-hidden="true" />
        <input
          className="slider__input"
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange?.(Number(event.target.value))}
        />
      </div>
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

/**
 * T198: the dual-knob variant for a range parameter: two deterministic knobs, the band between
 * them is the effective value interval. The knobs may cross while dragging; the output is ordered.
 */
export function RangeSlider({
  lo,
  hi,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  label,
  disabled,
  width = 'fill',
  showValue = true,
}: {
  lo: number
  hi: number
  onChange?: (range: [number, number]) => void
  min?: number
  max?: number
  step?: number
  label: string
  disabled?: boolean
  width?: number | 'fill'
  showValue?: boolean
}) {
  const band = spanBand(lo, hi, min, max)
  const fill = width === 'fill'
  return (
    <div
      className={cn('slider slider--range', fill && 'slider--fill')}
      style={typeof width === 'number' ? { width } : undefined}
      role="group"
      aria-label={label}
    >
      <div className="slider__rail">
        <span className="slider__track" aria-hidden="true" />
        <span className="slider__fill" style={{ left: `${band[0]}%`, right: `${100 - band[1]}%` }} aria-hidden="true" />
        <input
          className="slider__input slider__input--lo"
          type="range"
          aria-label={`${label} low`}
          min={min}
          max={max}
          step={step}
          value={lo}
          disabled={disabled}
          onChange={(event) => onChange?.(clampSpan(Number(event.target.value), hi, min, max))}
        />
        <input
          className="slider__input slider__input--hi"
          type="range"
          aria-label={`${label} high`}
          min={min}
          max={max}
          step={step}
          value={hi}
          disabled={disabled}
          onChange={(event) => onChange?.(clampSpan(lo, Number(event.target.value), min, max))}
        />
      </div>
      {showValue ? (
        <span className="slider__range-values">
          <ValueInput
            value={lo}
            min={min}
            max={hi}
            step={step}
            label={`${label} low value`}
            onChange={(next) => onChange?.(clampSpan(next, hi, min, max))}
          />
          <span className="slider__range-dash" aria-hidden="true">–</span>
          <ValueInput
            value={hi}
            min={lo}
            max={max}
            step={step}
            label={`${label} high value`}
            onChange={(next) => onChange?.(clampSpan(lo, next, min, max))}
          />
        </span>
      ) : null}
    </div>
  )
}

/**
 * T198: a number field with its stepper (value box + - | +). The value is typed or stepped;
 * the range variant of the logic keeps it snapped and clamped.
 */
export function NumberInput({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  label,
  disabled,
  width,
}: {
  value: number
  onChange?: (value: number) => void
  min?: number
  max?: number
  step?: number
  label: string
  disabled?: boolean
  width?: number | 'fill'
}) {
  return (
    <div className={cn('number-input', width === 'fill' && 'number-input--fill')} role="group" aria-label={label}>
      <ValueInput
        value={value}
        min={min}
        max={max}
        step={step}
        label={label}
        onChange={(next) => onChange?.(next)}
        className="number-input__value"
      />
      <div className="number-input__stepper">
        <button
          type="button"
          className="number-input__btn"
          aria-label={`Decrease ${label}`}
          disabled={disabled}
          onClick={() => onChange?.(stepParam(value, min, max, step, -1))}
        >
          <Icon name="minus" size={14} />
        </button>
        <span className="number-input__sep" aria-hidden="true" />
        <button
          type="button"
          className="number-input__btn"
          aria-label={`Increase ${label}`}
          disabled={disabled}
          onClick={() => onChange?.(stepParam(value, min, max, step, 1))}
        >
          <Icon name="plus" size={14} />
        </button>
      </div>
    </div>
  )
}

/**
 * T198: the degree input - a value box with its unit and a compact slider: for angles
 * (rotation, hue) and for 0..1 weights (opacity), the decimals follow the step.
 */
export function DegreeInput({
  value,
  onChange,
  min = -180,
  max = 180,
  step = 1,
  unit = '°',
  label,
  disabled,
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
  /** several cells hold different values: the value box reads Mix */
  mixed?: boolean
}) {
  const band = fillBand(value, min, max)
  return (
    <div className="degree-input" role="group" aria-label={label}>
      <span className="degree-input__box">
        {mixed ? (
          <span className="slider__mix" title="Mix of settings in this cells selection: moving the control sets the same value on every selected cell">
            Mix
          </span>
        ) : (
          <>
            <ValueInput
              value={value}
              min={min}
              max={max}
              step={step}
              label={label}
              onChange={(next) => onChange?.(next)}
              className="degree-input__value"
            />
            {unit ? <span className="degree-input__unit" aria-hidden="true">{unit}</span> : null}
          </>
        )}
      </span>
      <div className="degree-input__rail">
        <span className="degree-input__track" aria-hidden="true" />
        <span className="degree-input__fill" style={{ left: `${band[0]}%`, right: `${100 - band[1]}%` }} aria-hidden="true" />
        <input
          className="degree-input__range"
          type="range"
          aria-label={`${label} slider`}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange?.(Number(event.target.value))}
        />
      </div>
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
  onChange?: (item: string) => void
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
