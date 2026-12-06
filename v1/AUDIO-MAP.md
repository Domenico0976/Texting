# V1 — Audio modulation map (candidate, build after Check C)

Source model: `V0/Shape-Editor/controls/React-to-opt.json` v2.8 + `LOGIC-PAGES/01-editor.md`.
Rules: only inspector-manipulable params are targets; tools and structural grid are outside ReactTo; easing is audio-side; with audio paused the canvas returns to the default state.

## 1. Sources (emitted by the analyser)
| Source | Signal | Range | Notes |
|---|---|---|---|
| `level` | RMS of the selected band | 0–1 | default source |
| `kick` | low-band transient envelope | 0–1 | attack/release set audio-side |
| `bass` | 40–120 Hz energy | 0–1 | smoothed |
| `bpm` | detected tempo | 40–200 | drives loop timing, not a 0–1 signal |

## 2. Targets — Shape (Select)
| Path | Param | Range | Default | 0 means | Source |
|---|---|---|---|---|---|
| `glyph.shape.offset.x` | Shift X | -12–12 cells | 0 | no move | level/kick |
| `glyph.shape.offset.y` | Shift Y | -12–12 cells | 0 | no move | level/kick |
| `glyph.shape.scale` | Scale | 0–ratio | 0 | unchanged | level |
| `glyph.shape.rotation` | Rotation | -180–180 deg | 0 | unchanged | kick |
| `glyph.shape.opacity` | Opacity | 0–1 | 1 | invisible | level |
| `glyph.shape.padding` | Cell padding | 0–ratio | 0 | no padding | bass |

## 3. Targets — Cell (Select / Cells)
| Path | Param | Range | Default | Notes |
|---|---|---|---|---|
| `glyph.cell.{x}-{y}.shift.x` | Shift X | -1–1 | 0 | fraction of a cell |
| `glyph.cell.{x}-{y}.shift.y` | Shift Y | -1–1 | 0 | fraction of a cell |
| `glyph.cell.{x}-{y}.scale` | Scale | 0–1 | 0 | 0 = base cell |
| `glyph.cell.{x}-{y}.rotation` | Rotation | -180–180 | 0 | around cell center |
| `glyph.cell.{x}-{y}.opacity` | Opacity | 0–1 | 1 | per-cell fade |
| `glyph.cell.{x}-{y}.padding` | Padding | 0–1 | 0 | size, not shape scale |

## 4. Targets — Look
| Path | Param | Range | Default | Notes |
|---|---|---|---|---|
| `look.invert` | Invert | 0–1 | 0 | accepted Look panel |
| `look.hue.r` | Hue R | -180–180 | 0 | knob |
| `look.hue.g` | Hue G | -180–180 | 0 | knob |
| `look.hue.b` | Hue B | -180–180 | 0 | knob |

## 5. Excluded from ReactTo
- Tools (Select/Draw/Erase/Toggle): tool settings, not parameters.
- Grid columns/rows/corners: structural; changing them reflows the glyph.
- Export, panels, rail, nav, dialogs: chrome.
- Audio sensitivity/range/frequency: these belong to the preset/source, not to a target.

## 6. Reactivity presets
Rows are `preset -> target -> source -> sensitivity -> range -> frequency`.
Presets ship with stable `targetId` paths (e.g. `glyph.reference.cell.3-5.handle-x`), not labels.
`+ Add preset` adds a row; one modulator per exact path.

## 7. Default on pause
While audio is paused or not loaded, every modulated value resolves to its default; the canvas shows the untreated shape. No modulated value persists in the default state.

## 8. Implementation order (after Check C)
1. `AudioAnalyser` (file -> level/kick/bass/bpm).
2. `ModulationRuntime` (source x curve x range -> value; attack/release here).
3. Target resolver (path -> store setter).
4. ReactTo picker (3 levels: Element / Branch / Parameter).
5. Dock rows + presets.
6. Tests: default-on-pause, range clamp, path round-trip.

## 9. V1 implementation (2026-12-04, corrected)

Status: **implemented, presets-only dock on the V0 chain**.

The first pass used a toy engine plus a CSS-transformed canvas. That was
slop: invented sources, targets and behaviour. The corrected pass keeps the
toy files with a DEPRECATED header and reuses V0 from the render path:

- Analyser: `src/canvas/lib/audio.ts` AudioEngine (V0) — file decode,
  512 peaks, level/low/high, kick/snare/hihat/low onsets, BPM estimate,
  seek, loop.
- React binding: `src/audio/v0audio.ts` — load status
  idle/loading/ready/error, transport, ~10 Hz state tick; the waveform
  playhead reads the engine directly on its own rAF.
- Rows: `src/audio/presetRows.ts` + `src/canvas/lib/preset-row.ts` —
  PresetRow with path, scope, cells, presetId, sensitivity, range, band,
  reactivity, modulations. Defaults: Whole Shape/Size on dB, Whole
  Shape/Goop on Bass, Grid Cell 3x5/Size on Pulse.
- Runtime: `src/canvas/lib/preset-runtime.ts` — per-row chain
  (threshold, attack/release follower, sensitivity curve, steps, curve,
  auto-gain window, size/range, eased force, depth ceiling,
  glide/response); composition is base plus the sum of enabled deltas,
  clamped; one modulation per exact path enforced by
  duplicateTargets/targetTaken.
- Targets: `src/canvas/lib/modulation.ts` + `modulation-catalog.ts` —
  real PropertyPaths (`shape.size`, `shape.goop`, `cell.size`, ...); the
  picker rebuilds the row modulation with `modulationFromConfig`.
- Picker: `src/ui/ReactToPicker.tsx` — Grid / Whole Shape-Cells /
  Parameter over SHAPE_TARGETS + CELL_TARGETS; duplicates refused.
- Dock: `src/ui/AudioDock.tsx` — collapsed 56 bar-only; expanded 322
  (bar 56 + tabs 28 + waveform + scrolling rows); same bar both states;
  tabs Presets active / Scenes disabled (Scenes live in Animate); table
  PRESET (path) / REACT TO (target + duplicate warning) / SOURCE
  (preset id) / SENSITIVITY (slider + typed value) / RANGE peak (typed,
  silent fixed 1) / FREQUENCY top Hz (typed); enable switch, remove,
  Add preset; error/loading/idle waveform states.
- Waveform: `src/ui/Waveform.tsx` — spectrum from the 512 peaks,
  click/drag seek, zoom 1x/2x/4x, horizontal scroll, smooth playhead on
  its own rAF, keyboard seek, 2x retina canvas.
- Canvas: `src/ui/CanvasStage.tsx` — passes `audioEngine` + `presetRows`
  into Quoin; ink modulation (cell size, shape goop/size,
  dancing/kinetic) runs inside the V0 frame loop; no CSS transform.

Semantics (V0): the panel value is the ceiling; audio sweeps 0 to ceiling,
never above. Pause means no signal, not a frozen one: values glide back
to base. Bars left of the playhead use the accent, right use muted.

Deferred: BPM as a modulation source switch, cell-level picking on canvas
(A2), Scenes view (Animate timeline), persistence, PNG export, code-split
for the three/webgpu bundle.
