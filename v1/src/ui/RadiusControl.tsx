// RadiusControl.tsx - T198: the four-corner radius control.
// Four value boxes around one anchor: the glyph draws each corner's actual radius and lights the
// corner being edited; the chain toggles whether an edit moves one corner or all of them. The pure
// rule lives in canvas/lib/corner-radius.ts.
import { cn } from '../lib/cn'
import { Icon } from './Icon'
import { ValueInput } from './ValueInput'
import {
  CORNER_LABELS, anchorCorners, cornerValue, setCorner, type CornerIndex, type CornerValues,
} from '../canvas/lib/corner-radius.ts'

const GLYPH = 22
const PAD = 2
const MAX_R = 8

/**
 * The whole rounded square as one closed path: the outer bounds never change, only each
 * corner's curvature follows its value (a per-corner arc alone read as a shrinking icon).
 */
const outline = (radii: readonly number[]): string => {
  const lo = PAD
  const hi = GLYPH - PAD
  const [tl, tr, br, bl] = radii
  return [
    `M ${lo + tl} ${lo}`,
    `L ${hi - tr} ${lo}`, `A ${tr} ${tr} 0 0 1 ${hi} ${lo + tr}`,
    `L ${hi} ${hi - br}`, `A ${br} ${br} 0 0 1 ${hi - br} ${hi}`,
    `L ${lo + bl} ${hi}`, `A ${bl} ${bl} 0 0 1 ${lo} ${hi - bl}`,
    `L ${lo} ${lo + tl}`, `A ${tl} ${tl} 0 0 1 ${lo + tl} ${lo}`,
    'Z',
  ].join(' ')
}

/** One corner arc, drawn over the outline to light the edited corner. */
const cornerArc = (index: CornerIndex, r: number): string => {
  const lo = PAD
  const hi = GLYPH - PAD
  const radius = Math.max(0.5, r)
  switch (index) {
    case 0: return `M ${lo} ${lo + radius} A ${radius} ${radius} 0 0 1 ${lo + radius} ${lo}`
    case 1: return `M ${hi - radius} ${lo} A ${radius} ${radius} 0 0 1 ${hi} ${lo + radius}`
    case 2: return `M ${hi} ${hi - radius} A ${radius} ${radius} 0 0 1 ${hi - radius} ${hi}`
    default: return `M ${lo + radius} ${hi} A ${radius} ${radius} 0 0 1 ${lo} ${hi - radius}`
  }
}

const CORNERS: readonly CornerIndex[] = [0, 1, 3, 2]

export function RadiusControl({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  label = 'Radius',
  showLabel = true,
  anchored = true,
  onAnchoredChange,
  active = 0,
  onActiveChange,
}: {
  value: CornerValues
  onChange?: (values: CornerValues) => void
  min?: number
  max?: number
  step?: number
  label?: string
  /** false when the surrounding row already shows the label */
  showLabel?: boolean
  /** T198: linked corners - one edit moves them all (on by default) */
  anchored?: boolean
  onAnchoredChange?: (anchored: boolean) => void
  /** the corner being edited (its arc is lit) */
  active?: CornerIndex
  onActiveChange?: (index: CornerIndex) => void
}) {
  const span = Math.max(1, max)
  const set = (index: CornerIndex, next: number) => {
    onActiveChange?.(index)
    onChange?.(setCorner(value, index, next, anchored))
  }
  const box = (index: CornerIndex) => (
    <ValueInput
      value={cornerValue(value, index)}
      min={min}
      max={max}
      step={step}
      label={`${CORNER_LABELS[index]} radius`}
      onChange={(next) => set(index, next)}
      className={cn('radius-control__value', active === index && 'radius-control__value--active')}
      width="fill"
    />
  )
  return (
    <div className="radius-control" role="group" aria-label={label}>
      {showLabel ? <span className="radius-control__label">{label}</span> : null}
      <div
        className="radius-control__grid"
        onFocusCapture={(event) => {
          const corner = (event.target as HTMLElement).closest?.('[data-corner]')?.getAttribute('data-corner')
          if (corner !== null && corner !== undefined) onActiveChange?.(Number(corner) as CornerIndex)
        }}
      >
        {CORNERS.map((index) => (
          <span
            key={index}
            data-corner={index}
            className={cn(
              'radius-control__cell',
              index === 0 && 'radius-control__cell--tl',
              index === 1 && 'radius-control__cell--tr',
              index === 2 && 'radius-control__cell--br',
              index === 3 && 'radius-control__cell--bl',
            )}
          >
            {box(index)}
          </span>
        ))}
        <span className="radius-control__anchor">
          <svg className="radius-control__glyph" width={GLYPH} height={GLYPH} viewBox={`0 0 ${GLYPH} ${GLYPH}`} aria-hidden="true">
            <path
              className="radius-control__outline"
              d={outline([0, 1, 2, 3].map((index) => PAD + (MAX_R - PAD) * Math.max(0, Math.min(1, cornerValue(value, index) / span))))}
            />
            {CORNERS.map((index) => (
              <path
                key={index}
                d={cornerArc(index, PAD + (MAX_R - PAD) * Math.max(0, Math.min(1, cornerValue(value, index) / span)))}
                className={cn('radius-control__corner', (anchored || active === index) && 'radius-control__corner--on')}
              />
            ))}
          </svg>
          <button
            type="button"
            className="radius-control__link"
            aria-pressed={anchored}
            disabled={!onAnchoredChange}
            aria-label={anchored ? 'Corners linked: unlink them' : 'Corners independent: link them'}
            title={onAnchoredChange
              ? (anchored ? 'Corners linked' : 'Corners independent')
              : 'Corners linked: per-corner radius is not in the engine yet'}
            onClick={() => {
              if (!anchored) onChange?.(anchorCorners(value, active))
              onAnchoredChange?.(!anchored)
            }}
          >
            <Icon name={anchored ? 'link' : 'unlink'} size={14} />
          </button>
        </span>
      </div>
    </div>
  )
}
