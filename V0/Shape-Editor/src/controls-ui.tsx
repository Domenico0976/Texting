import { useState, useMemo } from 'react'
import type { CSSProperties } from 'react'
import { baseFromLive, liveValue } from './lib/modulated-row'

export type Control = {
  prop: string
  control: string
  label?: string
  default?: any
  min?: number
  max?: number
  step?: number
  options?: string[]
  optionLabels?: Record<string, string>
  visibleWhen?: { prop: string; equals: any }
  collapsible?: boolean
  advanced?: boolean
}
export type Section = { title?: string | null; collapsible?: boolean; controls: Control[] }
export type Schema = { sections: Section[]; values?: Record<string, any>; canvas?: any }

export function visible(c: Control, values: Record<string, any>) {
  if (!c.visibleWhen) return true
  return values[c.visibleWhen.prop] === c.visibleWhen.equals
}

export function useControls(schema: Schema, initial?: Record<string, any>) {
  const defaults = useMemo(() => {
    const d: Record<string, any> = {}
    for (const s of schema.sections) for (const c of s.controls) {
      if (c.default !== undefined) d[c.prop] = c.default
    }
    return d
  }, [schema])
  const [values, setValues] = useState<Record<string, any>>({ ...defaults, ...(schema.values || {}), ...(initial || {}) })
  const set = (prop: string, v: any) => setValues(prev => ({ ...prev, [prop]: v }))
  const reset = () => setValues({ ...defaults, ...(schema.values || {}), ...(initial || {}) })
  return { values, set, reset }
}

export type ModulatedProp = { delta: number; source: string }

/** Figma Atom/ModulationDot: 8px violet diamond in a 12px box. Indicator only, never text. */
export function ModulationDiamond({ title = 'Modulated' }: { title?: string }) {
  return (
    <span title={title} role="img" aria-label={title}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 12, height: 12, flex: 'none' }}>
      <span style={{ width: 8, height: 8, transform: 'rotate(45deg)', background: '#8b5cf6', borderRadius: 1.5 }} />
    </span>
  )
}

export function ControlsPanel({ schema, values, set, onReset, modulated = {} }: { schema: Schema; values: Record<string, any>; set: (p: string, v: any) => void; onReset: () => void; modulated?: Record<string, ModulatedProp> }) {
  return (
    <div style={{ width: 320, maxHeight: '100vh', overflow: 'auto', padding: 12, background: '#111', color: '#eee', fontSize: 12, fontFamily: 'system-ui' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <strong>Controls</strong>
        <button onClick={onReset} style={{ background: '#333', color: '#eee', border: 'none', padding: '2px 8px', cursor: 'pointer' }}>Reset</button>
      </div>
      {schema.sections.map((s, i) => (
        <details key={i} open={!s.collapsible} style={{ marginBottom: 10, border: '1px solid #333', borderRadius: 6, padding: 8 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{s.title || 'Section'}</summary>
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {s.controls.filter(c => visible(c, values)).map(c => (
              <div key={c.prop}>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 2 }}>
                  <span>{c.label || c.prop}</span>
                  {modulated[c.prop] && <span style={audioBadge}>audio</span>}
                </label>
                {renderControl(c, values[c.prop], (v) => set(c.prop, v), modulated[c.prop])}
              </div>
            ))}
          </div>
        </details>
      ))}
    </div>
  )
}

const audioBadge: CSSProperties = {
  fontSize: 8, letterSpacing: 0.6, textTransform: 'uppercase', padding: '1px 4px', borderRadius: 3,
  background: 'rgba(139,92,246,0.22)', color: '#c9b8ff', border: '1px solid rgba(139,92,246,0.35)',
}

export function renderControl(c: Control, val: any, onChange: (v: any) => void, mod?: ModulatedProp) {
  const v = val ?? c.default
  if (c.control === 'switch') {
    return <input type="checkbox" checked={!!v} onChange={e => onChange(e.target.checked)} />
  }
  if (c.control === 'slider') {
    // Figma ModulatedRow: the knob tracks the live (base + delta) value clamped
    // to the range, the chip prints the exact base. The engine never writes the base.
    const base = typeof v === 'number' ? v : 0
    const delta = mod && typeof v === 'number' ? mod.delta : 0
    return (
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input type="range" min={c.min} max={c.max} step={c.step}
          value={liveValue(base, delta, c.min, c.max)}
          onChange={e => onChange(baseFromLive(Number(e.target.value), delta, c.min, c.max))}
          style={{ flex: 1 }} />
        <span style={{ width: 44, textAlign: 'right' }}>{typeof v === 'number' ? v.toFixed(2) : v}</span>
      </div>
    )
  }
  if (c.control === 'segmented' || c.control === 'select') {
    return (
      <select value={v} onChange={e => onChange(e.target.value)} style={{ width: '100%' }}>
        {(c.options || []).map(o => <option key={o} value={o}>{c.optionLabels?.[o] ?? o}</option>)}
      </select>
    )
  }
  if (c.control === 'color') {
    return <input type="color" value={v || '#000000'} onChange={e => onChange(e.target.value)} />
  }
  if (c.control === 'text') {
    return <input type="text" value={v ?? ''} onChange={e => onChange(e.target.value)} style={{ width: '100%' }} />
  }
  if (c.control === 'number') {
    return <input type="number" value={v ?? 0} onChange={e => onChange(Number(e.target.value))} style={{ width: '100%' }} />
  }
  return <span style={{ color: '#888' }}>({c.control})</span>
}