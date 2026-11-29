// dev-presets.ts - the ten bench presets as data the runtime can apply, shared by the dock and the
// reactivity panel. The copy stays in lib/preset-copy.ts: one source of truth with the Figma cards.
import { configFromPreset, type AudioPresetKey, type CellAudioConfig } from './audio'
import { PRESET_COPY, type ExtraKind } from './preset-copy'

export type DevPreset = {
  id: string
  engine: AudioPresetKey
  reactTo: CellAudioConfig['reactTo']
  extra?: ExtraKind
  verb: 'core' | 'add' | 'replace' | 'hide'
  wired: boolean
  hidden: boolean
  note?: string
}

// T67: the Reactivity rail shows all ten presets as in the Figma design. MIDI and Automation keep
// `hidden` so the UI can mark them `not wired`; they are no longer filtered out of the model.
export const devPresets: DevPreset[] = PRESET_COPY.map((p) => ({
  id: p.id,
  engine: p.engine,
  reactTo: p.reactTo,
  extra: p.kind as DevPreset['extra'],
  verb: p.verb,
  wired: p.wired,
  hidden: !!p.hidden,
  note: p.note,
}))

/** A fresh level: the preset's own calibration, not the one of the level you came from. */
/**
 * A level changes the SOURCE process (preset, detector, reactTo), not the user's work: modulations,
 * effects, range/force/curve, global and roam carry over. Levels stay independent after that: each
 * edit is stored on its own level.
 */
export const levelConfig = (id: string, base?: CellAudioConfig): CellAudioConfig => {
  const next = devPresets.find((p) => p.id === id)
  if (!next) return base ?? configFromPreset('bass')
  const fresh = configFromPreset(next.engine)
  return {
    ...fresh,
    devPreset: next.id,
    reactTo: next.reactTo,
    enabled: base?.enabled ?? fresh.enabled,
    // keep the user's work and calibration
    range: base?.range ?? fresh.range,
    force: base?.force ?? fresh.force,
    curve: base?.curve ?? fresh.curve,
    global: base?.global ?? fresh.global,
    roamSeed: base?.roamSeed,
    roamBand: base?.roamBand,
    roamSpeed: base?.roamSpeed,
    modulations: base?.modulations,
    effects: base?.effects,
  }
}
