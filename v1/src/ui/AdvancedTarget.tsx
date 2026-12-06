// AdvancedTarget.tsx — shared advanced target panels (T92 §7, T130).
// One registry, two contexts, same rules in both:
// - inspector: base values, no ceiling knob (the knob stays in the property
//   row), no diamonds: without an effect modulation there is nothing to link.
// LINK RULE (binding): a violet-diamond audio link is allowed ONLY on a param
// whose value the audio alters through a controlled value input (slider +
// value field). Behaviour-logic params (Motion / Direction / At the edge:
// segmented selectors that define HOW the ink moves, not a value) NEVER take
// a diamond: e.g. Offset X advanced has no links at all. The registry encodes
// this per target in `linkable`; Figma decides what flips to true.
// - reactivity: knob = ceiling ("audio sweeps 0 → this value"), REACTIVITY
//   badge, violet-diamond links only on params that carry an effect
//   modulation through controlled value inputs.
// Both the dock sidecar (next to Reactivity) and the Inspector advanced
// section render this module.
import type { CSSProperties } from 'react'
import { defaultCeiling, type Modulation } from '../canvas/lib/modulation'
import { Badge, Divider, ModulationDiamond, Text } from './atoms'
import { Button, IconButton } from './Button'
import { Segmented, Slider } from './Controls'
import { ValueInput } from './ValueInput'

export type LinkKey = 'range' | 'band' | 'motion' | 'direction' | 'edge'
export type LinkState = Record<LinkKey, boolean>

export type AdvMotion = 'fade' | 'fade+scale' | 'whole'
export type AdvDirection = 'left' | 'right' | 'up' | 'down'
export type AdvEdge = 'stop' | 'loop' | 'pingpong'

/** The audio-side patch (reactivity context): ceiling + movement params. */
export type ModPatch = {
  ceiling?: number
  motion?: AdvMotion
  direction?: AdvDirection
  edge?: AdvEdge
}

/** Base advanced values (inspector context): the target's own settings. */
export type BaseAdv = {
  range: number
  motion: AdvMotion
  direction: AdvDirection
  edge: AdvEdge
}

export const DEFAULT_BASE_ADV: BaseAdv = {
  range: 12,
  motion: 'whole',
  direction: 'right',
  edge: 'loop',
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
  'cell.offsetX': 'Offset X',
  'cell.offsetY': 'Offset Y',
  'cell.offset': 'Offset',
  'cell.scale': 'Scale',
  'shape.size': 'Scale',
  'cell.rotation': 'Rotation',
  'cell.opacity': 'Opacity',
  'cell.padding': 'Cell padding',
  'cell.cornerRadius': 'Corner radius',
  'cell.innerRadius': 'Inner radius',
  'cell.size': 'Size',
  'shape.goop': 'Goop Force',
  'shape.cornerRadius': 'Corner Radius',
  'grid.lineWidth': 'Line width',
}

export const targetLabel = (target: string | null): string =>
  (target && TARGET_LABEL[target]) ?? target ?? 'No target'

export const isMovementTarget = (target: string | null) =>
  target === 'cell.offsetX' || target === 'cell.offsetY' || target === 'cell.offset'
export const isXTarget = (target: string | null) =>
  target === 'cell.offsetX' || target === 'cell.offset'

export type CeilingCfg = { label: string; min: number; max: number; step: number; hint: string }

export function ceilingCfg(target: string | null): CeilingCfg {
  if (target === 'cell.offsetX' || target === 'cell.offsetY' || target === 'cell.offset') {
    return { label: 'Range', min: 0, max: 12, step: 0.5, hint: 'Cells of travel at full signal.' }
  }
  if (target === 'cell.rotation') {
    return { label: 'Degrees', min: 0, max: 180, step: 1, hint: 'Rotation at full signal.' }
  }
  if (target === 'cell.opacity') {
    return { label: 'Ceiling', min: 0, max: 1, step: 0.01, hint: '0 transparent, 1 opaque at full signal.' }
  }
  if (target === 'cell.scale' || target === 'shape.size') {
    return { label: 'Ceiling', min: 0, max: 1, step: 0.01, hint: 'Uniform shrink fraction at full signal.' }
  }
  return { label: 'Ceiling', min: 0, max: 1, step: 0.01, hint: 'Audio sweeps 0 to ceiling in the target unit.' }
}

type TargetSpec = {
  range: boolean
  motion: boolean
  direction: 'x' | 'y' | null
  edge: boolean
  /** Params allowed to carry a violet-diamond audio link (value params only). */
  linkable: LinkKey[]
}

function specFor(target: string | null): TargetSpec {
  if (isMovementTarget(target)) {
    // Offset X/Y: every advanced param is behaviour logic (segmented
    // selectors + base range) — no value is audio-driven here, so no links.
    return { range: true, motion: true, direction: isXTarget(target) ? 'x' : 'y', edge: true, linkable: [] }
  }
  if (target === 'cell.rotation') {
    return { range: false, motion: false, direction: 'x', edge: false, linkable: [] }
  }
  return { range: false, motion: false, direction: null, edge: false, linkable: [] }
}

const asMotion = (v: string, fallback: AdvMotion): AdvMotion =>
  v === 'fade' || v === 'fade+scale' || v === 'whole' ? v : fallback
const asDirection = (v: string, fallback: AdvDirection): AdvDirection =>
  v === 'left' || v === 'right' || v === 'up' || v === 'down' ? v : fallback
const asEdge = (v: string): AdvEdge =>
  v === 'loop' || v === 'pingpong' ? v : 'stop'

/** The rows. Diamonds render only with an effect modulation + link handler. */
export function AdvancedTargetFields({ target, modulation, base, link, defaults, onPatchModulation, onBaseChange, onToggleLink }: {
  target: string | null
  modulation?: Modulation
  base?: BaseAdv
  link: LinkState
  defaults: { motion: string; direction: string }
  onPatchModulation?: (patch: ModPatch) => void
  onBaseChange?: (patch: Partial<BaseAdv>) => void
  onToggleLink?: (key: LinkKey) => void
}) {
  const reactive = modulation !== undefined && onPatchModulation !== undefined
  const spec = specFor(target)
  const label = targetLabel(target)
  const cfg = ceilingCfg(target)
  const ceiling = modulation?.ceiling ?? defaultCeiling((target ?? 'cell.opacity') as Parameters<typeof defaultCeiling>[0]) ?? cfg.max
  const motion = asMotion(modulation?.motion ?? base?.motion ?? defaults.motion, 'fade')
  const direction = asDirection(modulation?.direction ?? base?.direction ?? defaults.direction, 'right')
  const edge = asEdge(modulation?.edge ?? base?.edge ?? 'stop')
  const range = base?.range ?? DEFAULT_BASE_ADV.range

  const diamond = (key: LinkKey, what: string) =>
    spec.linkable.includes(key) && reactive && onToggleLink ? (
      <DiamondToggle checked={link[key]} onChange={() => onToggleLink(key)} label={link[key] ? `Unlink ${what} from audio` : `Link ${what} to audio`} />
    ) : null

  return (
    <>
      {reactive ? (
        <div className="dock-pop__advrow">
          <div className="dock-pop__advmain">
            <Text variant="label" tone="muted">{cfg.label}</Text>
            <div className="param-control">
              <Slider value={ceiling} min={cfg.min} max={cfg.max} step={cfg.step} showValue={false} width="fill" label={`${label} ${cfg.label}`} onChange={(v) => onPatchModulation?.({ ceiling: v })} />
              <ValueInput value={ceiling} min={cfg.min} max={cfg.max} step={cfg.step} label={`${label} ${cfg.label} value`} onChange={(v) => onPatchModulation?.({ ceiling: v })} />
            </div>
            <Text variant="caption" tone="muted">Audio sweeps 0 → this value.</Text>
          </div>
        </div>
      ) : (
        <Text variant="caption" tone="muted">
          The knob stays in the property row: this panel does not repeat it.
        </Text>
      )}
      {spec.range && !reactive ? (
        <div className="dock-pop__advrow">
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
              options={spec.direction === 'x' ? ['left', 'right'] : ['up', 'down']}
              label="Direction"
              onChange={(value) => (reactive ? onPatchModulation?.({ direction: value as AdvDirection }) : onBaseChange?.({ direction: value as AdvDirection }))}
            />
            <Text variant="caption" tone="muted">Sign of each onset step on its axis.</Text>
          </div>
        </div>
      ) : null}
      {spec.edge ? (
        <div className="dock-pop__advrow">
          {diamond('edge', 'edge')}
          <div className="dock-pop__advmain">
            <Text variant="label" tone="muted">At the edge</Text>
            <Segmented
              value={edge}
              options={['stop', 'loop', 'pingpong']}
              label="At the edge"
              onChange={(value) => (reactive ? onPatchModulation?.({ edge: value as AdvEdge }) : onBaseChange?.({ edge: value as AdvEdge }))}
            />
            <Text variant="caption" tone="muted">What happens when the shape hits the grid side.</Text>
          </div>
        </div>
      ) : null}
    </>
  )
}

/** Full panel: head (Advanced + target chip + badge + close), fields, footer. */
export function AdvancedTargetPanel({ target, context, modulation, base, link, defaults, width = 320, style, className, onPatchModulation, onBaseChange, onToggleLink, onReset, onClose }: {
  target: string | null
  context: 'inspector' | 'reactivity'
  modulation?: Modulation
  base?: BaseAdv
  link: LinkState
  defaults: { motion: string; direction: string }
  width?: number | string
  style?: CSSProperties
  className?: string
  onPatchModulation?: (patch: ModPatch) => void
  onBaseChange?: (patch: Partial<BaseAdv>) => void
  onToggleLink?: (key: LinkKey) => void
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
          onPatchModulation={context === 'reactivity' ? onPatchModulation : undefined}
          onBaseChange={context === 'inspector' ? onBaseChange : undefined}
          onToggleLink={context === 'reactivity' ? onToggleLink : undefined}
        />
        <div className="dock-pop__foot">
          <Text variant="caption" tone="muted" className="truncate">
            Target {label}
          </Text>
          {onReset ? (
            <Button appearance="ghost" size="sm" onClick={onReset}>
              Reset
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
