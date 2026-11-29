// T62 — Gestione Livelli, UI basica in flusso (la canvas si ridimensiona).
// I livelli restano di proprieta` di App: qui si mostrano solo id, verbo, conteggio modulazioni
// e si ricevono le azioni. Nessun design system, nessun overlay sulla canvas.
import { devPresets } from '../lib/dev-presets'

type Props = {
  ids: string[]
  activeId: string
  modCounts: Record<string, number>
  onSelect: (id: string) => void
  onAdd: () => void
}

export default function Levels({ ids, activeId, modCounts, onSelect, onAdd }: Props) {
  return (
    <div role="tablist" aria-label="Levels" style={{ display: 'flex', gap: 4, padding: 6, background: '#111', borderTop: '1px solid #333', flex: 'none' }}>
      {ids.map((id) => {
        const preset = devPresets.find((p) => p.id === id)
        const count = modCounts[id] ?? 0
        const active = id === activeId
        return (
          <button key={id} role="tab" aria-selected={active} onClick={() => onSelect(id)}
            title={preset?.note ?? (preset ? `${preset.engine} · ${preset.verb}` : 'custom level')}
            style={{
              padding: '4px 8px', borderRadius: 4, cursor: 'pointer', font: '11px ui-monospace, Menlo, monospace',
              background: active ? '#8b5cf6' : '#222', color: active ? '#fff' : '#bbb', border: '1px solid #333',
            }}>
            {id}
            {preset && <span style={{ opacity: 0.6, marginLeft: 4 }}>{preset.verb}</span>}
            {count > 0 && <span style={{ marginLeft: 4 }}>·{count}</span>}
          </button>
        )
      })}
      <button onClick={onAdd} title="Add a level" style={{ padding: '4px 8px', borderRadius: 4, cursor: 'pointer', background: '#222', color: '#bbb', border: '1px dashed #555' }}>
        + level
      </button>
    </div>
  )
}
