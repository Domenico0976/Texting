// AdvancedTarget.tsx — advanced panels for the audio→shape contract
// (`.omo/wayfinder/MAP-AUDIO-SHAPE.md`, AS-01/04/06/08/09).
//
// One registry, two contexts:
// - inspector: target behaviour only (the base knob stays in the property
//   row), no audio link, no depth control.
// - reactivity: the same behaviour plus the real audio link. The diamond on
//   each editable advanced param toggles whether that param is linked to the
//   row (custom value) or parked at its default; the top "Audio link"
//   diamond is the row's audio gate. Depth is the signed control in
//   Reactivity and is not duplicated here (AS-07).
//
// Targets covered: element/cell offset (stepped movement: motion, direction,
// edge), element/cell rotation (orbit centre, axis, sign), element/cell
// scale (anchor, composition, sign), opacity (multiplicative) and the plain
// property fallback. Behaviour that the runtime fixes is shown read-only —
// no invented knobs; every editable row is wired to the runtime.
import type { CSSProperties } from 'react'
import type { Modulation } from '../canvas/lib/modulation'
import { Badge, Divider, ModulationDiamond, Text } from './atoms'
import { Button, IconButton } from './Button'
import { Segmented, Slider, Switch } from './Controls'
import { ValueInput } from './ValueInput'

export type LinkKey = 'band' | 'motion' | 'direction' | 'edge'
export type LinkState = Record<LinkKey, boolean>

export type AdvMotion = 'fade' | 'fade+scale' | 'whole'
export type AdvDirection = 'left' | 'right' | 'up' | 'down'
export type AdvEdge = 'stop' | 'loop' | 'pingpong'

/** The audio-side patch (reactivity context): movement params only; depth lives in Reactivity. */
export type ModPatch = {
  motion?: AdvMotion
  direction?: AdvDirection
  edge?: AdvEdge
  addPingPong?: boolean
}

/** Base advanced values (inspector context): the target's own settings. */
export type BaseAdv = {
  range: number
  motion: AdvMotion
  direction: AdvDirection
  edge: AdvEdge
  addPingPong: boolean
}

export const DEFAULT_BASE_ADV: BaseAdv = {
  range: 12,
  motion: 'whole',
  direction: 'right',
  edge: 'loop',
  addPingPong: false,
}

export function DiamondToggle({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      className={`dock-diamond${checked ? ' dock-diamond--on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <ModulationDiamond />
    </button>
  )
}

export const TARGET_LABEL: Record<string, string> = {
  'element.offsetX': 'Element offset X',
  'element.offsetY': 'Element offset Y',
  'element.rotation': 'Element rotation',
  'element.scale': 'Element scale',
  'element.opacity': 'Element opacity',
  'cell.offsetX': 'Cell offset X',
  'cell.offsetY': 'Cell offset Y',
  'cell.offset': 'Cell offset',
  'cell.scale': 'Cell scale',
  'cell.rotation': 'Cell rotation',
  'cell.opacity': 'Cell opacity',
  'cell.padding': 'Cell padding',
  'cell.cornerRadius': 'Corner radius',
  'cell.innerRadius': 'Inner radius',
  'cell.size': 'Cell size',
  'shape.goop': 'Goop Force',
  'shape.cornerRadius': 'Corner Radius',
  'grid.lineWidth': 'Line width',
}

export const targetLabel = (target: string | null): string =>
  (target && TARGET_LABEL[target]) ?? target ?? 'No target'

export const isMovementTarget = (target: string | null) =>
  target === 'element.offsetX' || target === 'element.offsetY' ||
  target === 'cell.offsetX' || target === 'cell.offsetY' || target === 'cell.offset'
export const isXTarget = (target: string | null) =>
  target === 'element.offsetX' || target === 'cell.offsetX' || target === 'cell.offset'
export const isRotationTarget = (target: string | null) =>
  target === 'element.rotation' || target === 'cell.rotation'
export const isScaleTarget = (target: string | null) =>
  target === 'element.scale' || target === 'cell.scale' || target === 'cell.size'
export const isOpacityTarget = (target: string | null) =>
  target === 'element.opacity' || target === 'cell.opacity'
export const isElementTarget = (target: string | null) => target?.startsWith('element.') ?? false

type Family = 'movement' | 'rotation' | 'scale' | 'opacity' | 'property'

type BehaviorRow = { label: string; value: string; hint?: string }

type TargetSpec = {
  family: Family
  /** element = whole shape (non-destructive frame); cell = per-cell resolver */
  layer: 'element' | 'cell' | 'other'
  axis: 'x' | 'y' | null
  /** editable behaviour rows and whether they carry a diamond in Reactivity */
  motion: boolean
  direction: boolean
  edge: boolean
  linkable: LinkKey[]
  behavior: BehaviorRow[]
}

function specFor(target: string | null, depth = 0): TargetSpec {
  const element = isElementTarget(target)
  const layer: TargetSpec['layer'] = element ? 'element' : target?.startsWith('cell.') ? 'cell' : 'other'
  const axis: 'x' | 'y' | null = isMovementTarget(target)
    ? isXTarget(target) ? 'x' : 'y'
    : isRotationTarget(target) ? 'x' : null
  const sign = depth > 0 ? 'positive' : depth < 0 ? 'negative' : 'zero'

  if (isMovementTarget(target)) {
    // Element offsets are the whole element by definition (AS-08); only the
    // cells layer exposes the motion style. Direction/edge live in both.
    const element = layer === 'element'
    return {
      family: 'movement',
      layer,
      axis,
      motion: layer === 'cell',
      direction: true,
      edge: true,
      linkable: layer === 'cell' ? ['motion', 'direction', 'edge'] : ['direction', 'edge'],
      behavior: layer === 'cell'
        ? [
            { label: 'Composition', value: 'Absolute override', hint: 'The selected cells replace the element offset; 0 keeps them at base (AS-01).' },
          ]
        : [
            {
              label: 'Layer',
              value: 'Ink + grid in Loop',
              hint: element
                ? 'Default/Ping Pong move the ink only; Loop also moves/wraps the grid. Add Ping Pong bounces the ink, never the grid.'
                : '',
            },
          ],
    }
  }
  if (isRotationTarget(target)) {
    return {
      family: 'rotation',
      layer,
      axis: 'x',
      motion: false,
      direction: false,
      edge: false,
      linkable: [],
      behavior: [
        { label: 'Axis', value: 'X', hint: 'Rotation is locked on X in V1.' },
        layer === 'cell'
          ? { label: 'Composition', value: 'Additive', hint: 'Cell rotation adds to the element rotation (AS-01).' }
          : { label: 'Orbit', value: 'Grid centre', hint: 'The element orbits the grid centre; the signed depth picks CW/CCW (AS-08).' },
        { label: 'Direction', value: sign === 'positive' ? 'Clockwise' : sign === 'negative' ? 'Counter-clockwise' : 'At rest', hint: 'The sign of the depth is the orbit direction; there is no second sign control.' },
      ],
    }
  }
  if (isScaleTarget(target)) {
    return {
      family: 'scale',
      layer,
      axis: null,
      motion: false,
      direction: false,
      edge: false,
      linkable: [],
      behavior: [
        layer === 'cell'
          ? { label: 'Anchor', value: 'Cell centre', hint: 'The cell scales inside its own quadrant.' }
          : { label: 'Anchor', value: 'Grid centre', hint: 'The whole element scales around the grid centre (AS-08).' },
        layer === 'cell'
          ? { label: 'Composition', value: 'Additive', hint: 'Cell scale adds to the element scale; it never replaces it (AS-01).' }
          : { label: 'Composition', value: 'Element frame', hint: 'The element frame is separate from the ink; the grid stays intact.' },
        { label: 'Sign', value: sign === 'positive' ? 'Grow' : sign === 'negative' ? 'Shrink' : 'At rest', hint: 'Positive depth grows, negative shrinks.' },
      ],
    }
  }
  if (isOpacityTarget(target)) {
    return {
      family: 'opacity',
      layer,
      axis: null,
      motion: false,
      direction: false,
      edge: false,
      linkable: [],
      behavior: [
        layer === 'cell'
          ? { label: 'Composition', value: 'Multiply', hint: 'Cell opacity multiplies the element opacity (AS-03).' }
          : { label: 'Composition', value: 'Multiplier', hint: 'The element opacity is a multiplier on the whole shape.' },
        { label: 'Sign', value: sign === 'positive' ? 'More opaque' : sign === 'negative' ? 'More transparent' : 'At rest', hint: 'Positive depth raises opacity, negative lowers it.' },
      ],
    }
  }
  return {
    family: 'property',
    layer,
    axis: null,
    motion: false,
    direction: false,
    edge: false,
    linkable: [],
    behavior: [
      { label: 'Composition', value: 'base + depth × s', hint: 'The audio delta is added to the base and clamped in the target unit; pause returns to base.' },
    ],
  }
}

const asMotion = (v: string, fallback: AdvMotion): AdvMotion =>
  v === 'fade' || v === 'fade+scale' || v === 'whole' ? v : fallback
const asDirection = (v: string, fallback: AdvDirection): AdvDirection =>
  v === 'left' || v === 'right' || v === 'up' || v === 'down' ? v : fallback
const asEdge = (v: string): AdvEdge =>
  v === 'loop' || v === 'pingpong' ? v : 'stop'

/** Depth in the target's own unit, for the read-only modulation readout. */
export function formatDepth(target: string | null, depth: number): string {
  const n = Number.isFinite(depth) ? depth : 0
  const signed = `${n > 0 ? '+' : ''}${n.toFixed(2)}`
  if (isMovementTarget(target)) return `${signed} cells`
  if (isRotationTarget(target)) return `${signed}°`
  if (isScaleTarget(target)) return `${n > 0 ? '+' : ''}${Math.round(n * 100)}% size`
  if (isOpacityTarget(target)) return `${n > 0 ? '+' : ''}${Math.round(n * 100)}% opacity`
  return signed
}

function BehaviorReadout({ rows }: { rows: BehaviorRow[] }) {
  return (
    <>
      {rows.map((row) => (
        <div className="dock-pop__advrow" key={row.label}>
          <span className="dock-pop__advspacer" aria-hidden="true" />
          <div className="dock-pop__advmain">
            <div className="flex items-center justify-between gap-2">
              <Text variant="label" tone="muted">{row.label}</Text>
              <span className="value-chip">{row.value}</span>
            </div>
            {row.hint ? <Text variant="caption" tone="muted">{row.hint}</Text> : null}
          </div>
        </div>
      ))}
    </>
  )
}

/** The rows. Diamonds render only with an effect modulation + link handler. */
export function AdvancedTargetFields({ target, modulation, base, link, defaults, enabled = true, source, depth = 0, onPatchModulation, onBaseChange, onToggleLink, onToggleEnabled }: {
  target: string | null
  modulation?: Modulation
  base?: BaseAdv
  link: LinkState
  defaults: { motion: string; direction: string }
  /** reactivity only: the row's audio gate */
  enabled?: boolean
  source?: string
  depth?: number
  onPatchModulation?: (patch: ModPatch) => void
  onBaseChange?: (patch: Partial<BaseAdv>) => void
  onToggleLink?: (key: LinkKey) => void
  onToggleEnabled?: (enabled: boolean) => void
}) {
  const reactive = modulation !== undefined && onPatchModulation !== undefined
  const spec = specFor(target, depth)
  const label = targetLabel(target)
  const motion = asMotion(modulation?.motion ?? base?.motion ?? defaults.motion, 'fade')
  const direction = asDirection(modulation?.direction ?? base?.direction ?? defaults.direction, 'right')
  const edge = asEdge(modulation?.edge ?? base?.edge ?? 'stop')
  const addPingPong = modulation?.addPingPong ?? base?.addPingPong ?? false
  const elementEdge = spec.layer === 'element'
  const edgeLabel = elementEdge
    ? ({ stop: 'Default', loop: 'Loop', pingpong: 'Ping Pong' } as const)[edge]
    : edge
  const edgeFromLabel = (value: string): AdvEdge =>
    value === 'Default' ? 'stop' : value === 'Loop' ? 'loop' : value === 'Ping Pong' ? 'pingpong' : (value as AdvEdge)
  const range = base?.range ?? DEFAULT_BASE_ADV.range
  const linked = enabled ?? true

  const diamond = (key: LinkKey, what: string) =>
    spec.linkable.includes(key) && reactive && onToggleLink ? (
      <DiamondToggle checked={link[key]} onChange={() => onToggleLink(key)} label={link[key] ? `Unlink ${what} from audio` : `Link ${what} to audio`} />
    ) : null

  const behaviorRows = spec.family === 'movement' && elementEdge
    ? [{
        label: 'Movement',
        value: edge === 'stop' ? 'Ink only (Pac-Man)' : edge === 'loop' ? (addPingPong ? 'Grid loop + ink bounce' : 'Grid loop') : 'Ink ping pong',
        hint: edge === 'stop'
          ? 'Only the ink advances and wraps; the grid stays intact.'
          : edge === 'loop'
            ? (addPingPong ? 'The grid keeps looping; the pingpong bounce animates the ink only.' : 'The grid advances one cell per trigger and wraps; the ink follows.')
            : 'The ink bounces on the still grid; each trigger restarts it from base in the advanced direction, up to depth or the grid edge.',
      }, ...spec.behavior]
    : spec.behavior

  return (
    <>
      {reactive ? (
        <>
          <div className="dock-pop__advrow">
            {onToggleEnabled ? (
              <DiamondToggle
                checked={linked}
                onChange={() => onToggleEnabled(!linked)}
                label={linked ? `Unlink ${label} from audio` : `Link ${label} to audio`}
              />
            ) : (
              <span className="dock-pop__advspacer" aria-hidden="true" />
            )}
            <div className="dock-pop__advmain">
              <div className="flex items-center justify-between gap-2">
                <Text variant="label" tone="muted">Audio link</Text>
                <Text variant="caption" tone="muted">{linked ? 'LINKED' : 'PARKED'}</Text>
              </div>
              <Text variant="caption" tone="muted">
                {linked
                  ? `${source ?? 'Audio'} drives this target. Depth ${formatDepth(target, depth)} lives in Reactivity.`
                  : 'No audio drives this target; the base stays exactly put.'}
              </Text>
            </div>
          </div>
          <div className="dock-pop__advrow">
            <span className="dock-pop__advspacer" aria-hidden="true" />
            <div className="dock-pop__advmain">
              <div className="flex items-center justify-between gap-2">
                <Text variant="label" tone="muted">Depth · Reactivity</Text>
                <span className="value-chip">{formatDepth(target, depth)}</span>
              </div>
            </div>
          </div>
        </>
      ) : (
        <Text variant="caption" tone="muted">
          The knob stays in the property row: this panel does not repeat it.
        </Text>
      )}

      {spec.motion ? (
        <div className="dock-pop__advrow">
          {diamond('motion', 'motion')}
          <div className="dock-pop__advmain">
            <Text variant="label" tone="muted">Motion</Text>
            <Segmented
              value={motion}
              options={['fade', 'fade+scale', 'whole']}
              label="Motion"
              onChange={(value) => (reactive ? onPatchModulation?.({ motion: value as AdvMotion }) : onBaseChange?.({ motion: value as AdvMotion }))}
            />
            <Text variant="caption" tone="muted">How the ink travels while the audio drives it.</Text>
          </div>
        </div>
      ) : null}

      {spec.direction ? (
        <div className="dock-pop__advrow">
          {diamond('direction', 'direction')}
          <div className="dock-pop__advmain">
            <Text variant="label" tone="muted">Direction</Text>
            <Segmented
              value={direction}
              options={spec.axis === 'x' ? ['left', 'right'] : ['up', 'down']}
              label="Direction"
              onChange={(value) => (reactive ? onPatchModulation?.({ direction: value as AdvDirection }) : onBaseChange?.({ direction: value as AdvDirection }))}
            />
            <Text variant="caption" tone="muted">Sign of the movement on its axis.</Text>
          </div>
        </div>
      ) : null}

      {spec.edge ? (
        <>
          <div className="dock-pop__advrow">
            {diamond('edge', 'edge')}
            <div className="dock-pop__advmain">
              <Text variant="label" tone="muted">At the edge</Text>
              <Segmented
                value={edgeLabel}
                options={elementEdge ? ['Default', 'Loop', 'Ping Pong'] : ['stop', 'loop', 'pingpong']}
                label="At the edge"
                onChange={(value) => (reactive ? onPatchModulation?.({ edge: edgeFromLabel(value) }) : onBaseChange?.({ edge: edgeFromLabel(value) }))}
              />
              <Text variant="caption" tone="muted">
                {elementEdge
                  ? 'Default: the ink moves inside the intact grid. Loop: the grid wraps and moves. Ping Pong: the ink bounces while the grid stays still.'
                  : 'What happens when the shape hits the grid side.'}
              </Text>
            </div>
          </div>
          {elementEdge && edge === 'loop' ? (
            <div className="dock-pop__advrow">
              <span className="dock-pop__advspacer" aria-hidden="true" />
              <div className="dock-pop__advmain">
                <div className="flex items-center justify-between gap-2">
                  <Text variant="label" tone="muted">Add Ping Pong</Text>
                  <Switch
                    checked={addPingPong}
                    onChange={(value) => (reactive ? onPatchModulation?.({ addPingPong: value }) : onBaseChange?.({ addPingPong: value }))}
                    label="Add Ping Pong"
                  />
                </div>
                <Text variant="caption" tone="muted">Adds the pingpong bounce to the ink; the grid keeps looping.</Text>
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      <BehaviorReadout rows={behaviorRows} />

      {spec.family === 'movement' && !reactive ? (
        <div className="dock-pop__advrow">
          <span className="dock-pop__advspacer" aria-hidden="true" />
          <div className="dock-pop__advmain">
            <Text variant="label" tone="muted">Range</Text>
            <div className="param-control">
              <Slider value={range} min={0} max={12} step={0.5} showValue={false} width="fill" label={`${label} range`} onChange={(v) => onBaseChange?.({ range: v })} />
              <ValueInput value={range} min={0} max={12} step={0.5} label={`${label} range value`} onChange={(v) => onBaseChange?.({ range: v })} />
            </div>
            <Text variant="caption" tone="muted">Cells of travel at full signal.</Text>
          </div>
        </div>
      ) : null}
    </>
  )
}

/** Full panel: head (Advanced + target chip + badge + close), fields, footer. */
export function AdvancedTargetPanel({ target, context, modulation, base, link, defaults, enabled, source, depth, width = 320, style, className, onPatchModulation, onBaseChange, onToggleLink, onToggleEnabled, onReset, onClose }: {
  target: string | null
  context: 'inspector' | 'reactivity'
  modulation?: Modulation
  base?: BaseAdv
  link: LinkState
  defaults: { motion: string; direction: string }
  enabled?: boolean
  source?: string
  depth?: number
  width?: number | string
  style?: CSSProperties
  className?: string
  onPatchModulation?: (patch: ModPatch) => void
  onBaseChange?: (patch: Partial<BaseAdv>) => void
  onToggleLink?: (key: LinkKey) => void
  onToggleEnabled?: (enabled: boolean) => void
  onReset?: () => void
  onClose?: () => void
}) {
  const label = targetLabel(target)
  return (
    <div
      className={`panel dock-pop${className ? ` ${className}` : ''}`}
      role="dialog"
      aria-modal="false"
      aria-label={`Advanced, ${label}`}
      style={{ width, ...style }}
    >
      <div className="panel__head">
        <Text variant="subtitle" className="panel__title">
          Advanced
        </Text>
        <span className="value-chip" aria-label={label}>{label}</span>
        {context === 'reactivity' ? <Badge tone="accent">Reactivity</Badge> : <span className="dock-head__spacer" aria-hidden="true" />}
        {onClose ? (
          <IconButton icon="x" label={`Close advanced ${label}`} onClick={onClose} />
        ) : (
          <span className="dock-head__spacer" aria-hidden="true" />
        )}
      </div>
      <Divider />
      <div className="dock-pop__body">
        <AdvancedTargetFields
          target={target}
          modulation={context === 'reactivity' ? modulation : undefined}
          base={base}
          link={link}
          defaults={defaults}
          enabled={enabled}
          source={source}
          depth={depth}
          onPatchModulation={context === 'reactivity' ? onPatchModulation : undefined}
          onBaseChange={context === 'inspector' ? onBaseChange : undefined}
          onToggleLink={context === 'reactivity' ? onToggleLink : undefined}
          onToggleEnabled={context === 'reactivity' ? onToggleEnabled : undefined}
        />
        {onReset ? (
          <div className="dock-pop__foot">
            <span />
            <Button appearance="ghost" size="sm" onClick={onReset}>
              Reset
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
