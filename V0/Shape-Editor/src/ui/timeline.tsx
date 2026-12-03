// T74 — Timeline = dock only. React to and Reactivity are per-row panels opened from each
// preset row, never independent panels mounted under the table. No design system here.
import Dock from './dock'
import type { AudioEngine, CellAudioDebug, CellCoord } from '../lib/audio'
import type { PresetRow } from '../lib/preset-row'

type Props = {
  engine: AudioEngine
  debug: CellAudioDebug | null
  selected: CellCoord | null
  activeRowId: string | null
  onActivateRow: (id: string) => void
  onPickCells: (enabled: boolean) => void
  rows: PresetRow[]
  onRows: (rows: PresetRow[]) => void
  onAddRow: () => string
  onPreviewRange: (id: string, range: [number, number]) => void
  statusLine?: string
}

export default function Timeline(props: Props) {
  return (
    <section aria-label="Timeline" style={{ flex: 'none', maxHeight: 360, overflow: 'auto', borderTop: '1px solid #333' }}>
      <Dock
        engine={props.engine}
        rows={props.rows}
        onRows={props.onRows}
        onAdd={props.onAddRow}
        debug={props.debug}
        selected={props.selected}
        activeRowId={props.activeRowId}
        onActivateRow={props.onActivateRow}
        onPickCells={props.onPickCells}
        onPreviewRange={props.onPreviewRange}
        statusLine={props.statusLine}
      />
    </section>
  )
}
