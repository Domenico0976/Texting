# V1 — Audio modulation map (candidate, build after Check C)

Source model: `V0/Shape-Editor/controls/React-to-opt.json` v2.8 + `LOGIC-PAGES/01-editor.md`.
Rules: only inspector-manipulable params are targets; tools and structural grid are outside ReactTo; easing is audio-side; with audio paused the canvas returns to the default state.

## 1. Sources (emitted by the analyser)
| Source | Signal | Range | Notes |
|---|---|---|---|
| `level` | RMS of the selected band | 0–1 | default source |
| `kick` | low-band transient envelope | 0–1 | attack/release set audio-side |
| `bass` | 40–120 Hz energy | 0–1 | smoothed |
| `bpm` | detected tempo + confidence/phase | 40–200 | drives BPM division steps; manual override; no synthetic 82 fallback |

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

## 9. First V1 pass (2026-12-04, historical; superseded by §10)

Status at the time: **implemented, presets-only dock on the V0 chain**. The `#0` chain and the
ceiling/range semantics below are retired; §10 is the current contract.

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

Deferred: BPM as a modulation source switch, cell-level picking on canvas (A2), Scenes view (Animate timeline), persistence, PNG export, code-split for the three/webgpu bundle.

## 10. AS-11 — verified contract (2026-12-06)

This section supersedes the ceiling/range description in §9 for the row runtime. The V0 legacy
chain `#0` is retired: `presetRuntime` is the only audio path in `main.tsx`.

**Frame** (`src/canvas/lib/analysis.ts`): one `AnalysisFrame` per engine update with `level`,
`pulse.attack` per preset, `pulse.sustain`, and `bpm { value, confidence, phase, beat, source,
locked }`. BPM without a lock or manual value is inactive; there is no synthetic clock.

**Rows** (`src/canvas/lib/preset-row.ts`): `depth` is the only signed depth, in the target's own
unit. Positive raises, negative lowers, zero is a no-op. `analysis` owns `bpmDivision`, `pulsePreset`,
`pulseGate`, `snapMode`, `snapDivision`, `snapGate`, `snapHoldMs`; a row only trims depth and response.
The old `range/force/ceiling/attack/release/threshold` are no longer part of the row runtime.

**Composition** (`src/canvas/lib/preset-runtime.ts`):

- element: `element.offsetX/Y`, `element.rotation`, `element.scale`, `element.opacity` in a separate frame;
- cells: `resolveCellTransform` composes offset absolute, rotation/scale additive, opacity multiplicative;
- shape/effects: `properties` and `dancing` deltas, clamped per parameter;
- element offset movement: **Default** = ink-only Pac-Man inside the intact grid (depth sets the speed,
  the signal accelerates it, only the ink wraps); **Loop** = the grid itself moves and wraps (other
  grids) and the ink follows, with optional **Add Ping Pong** bounce applied to the ink only;
  **Ping Pong** = one continuous ink bounce per modulation trigger (restarts from base in the advanced
  direction, bounces at min(depth, grid edge), grid still);
- the shader keeps two coordinates: `cu` (ink: element offset/rotation/scale + ink wrap) and `cuGrid`
  (grid lines: grid offset/wrap only), so default/pingpong never move the grid layer;
- cell offset movement: stepped, triggered by onset, BPM division (only with lock), Pulse gate, Snap or dB gate;
- pause/disable/remove/unload: output returns to base in ~200 ms (`RETURN_TAU = 50 ms`); disable keeps
  the movement state for re-enable; remove/unload drops it.

**Verified surface**: 43 tests (AS-08/09/10/11; new A5/A5b/A5c cover continuous Pac-Man, ping-pong
restart and loop+Add Ping Pong); `npm run typecheck`; `npm run build`; `npm run probe:as11` (Chrome
headless CDP: editor panel BPM 1/4→1/8, `NO LOCK` without audio, 59–61 fps, 18.9–20.1 MB heap,
unchanged grid digest on `#as-08`/`#as-09`).

**Known limits**: the CPU hit-test reads the packed cell position but not the `motion` sample shift;
A3 with a fractional amount is covered by the pure resolver, the stepped runtime uses whole steps;
real-audio visual tuning remains manual; the movement dB trigger still uses a fixed 0.5 threshold.

## 11. Knob-first contract (2026-12-07, directive)

This section is the default rule for every audio modulation and animation in V1. It supersedes any
reading of §9–§10 in which audio moved the canvas without moving a parameter.

1. Audio never targets the canvas. A source emits a normalized field (0..1); the field writes one
   inspector parameter. The canvas is downstream only.
2. The parameter is the binding target: one exact `PropertyPath` per binding, one binding per path.
3. A bound parameter shows the violet diamond next to its label in two states: `assigned` (always, it
   marks the binding) and `active` (the field is non-zero).
4. The knob and its numeric field show the **resolved** value, never the stored base alone.
5. Tool, structural grid, export, panels, rail and dialogs stay outside ReactTo.
6. Reference model and per-parameter audit: `.omo/wayfinder/specs/140-modulazione-knob-first.md`.
   Binding shape: `range`, `calibration {floor, ceiling, curve}`, `inverted`, `band`, `envelope`.
7. Decisions closed 2026-12-07: value is non-destructive (knob shows the resolved value, the base is
   preserved), stop returns to base in ~200 ms, the binding's output is an absolute `range` with a
   one-time conversion from `depth`. Prerequisite: a test harness in `v1/` (T146).
8. Only controllable paths can be offered by the picker: `CONTROLLED_PATHS` in `modulation-catalog.ts`.
   A parameter with no knob in this build is not a legal target (T148 guard).

## 12. Ink-first invariant (2026-12-07, directive)

Every modulation and behavior setting acts on the **ink inside the cells**, never on the grid. The grid is
the frame the ink lives in: it does not scale, rotate, fade, gain or blur with audio.

- Ink surfaces: cell primitive (size, roundness, aspect, padding, corner, inner), junction (goop force,
  internal-corner profile), cell transform (offset, rotation, scale, opacity), element transform of the
  ink layer (offset, rotation, scale, opacity), look (hue, invert).
- Grid surfaces: none. T158 (spec 141): the loop edge no longer moves the grid either — the ink wraps on
  the axis, the grid lines stay at rest. The grid is never scaled, rotated, faded or re-spaced by the
  element.
- The behavioral logic is audited one element at a time against this rule in T150.
- `grid.lineWidth` stays a grid surface with no knob and no target (T148): it is the frame, not ink.
- T159 goop surface (2026-12-07): **Goop force** (`shape.goop`, the reach rides on it) + **Goop profile**
  (`shape.goopProfile`, roundness of the internal corners). External corners stay with the cell roundness.
  Reach/decay/joins are internal; per cell only `cell.goopForce` survives (0 opts the cell out).
- Field contract for the wrap (T151): the clip is **per axis**. The axis that wraps keeps reading and
  painting across the frame (the duplicate is the wrap margin); the other axis stays hard-clipped. CPU
  (`samplePackedCellField`) and GPU (`makeFieldNode`) share the rule; GPU takes `max(outsideWrap, wrapX/wrapY)`.
  Parity harness: `npm run probe:wrap` in `v1/` (dev server + Chrome CDP), 4096 samples per case, max |Δ| ≤ 1e-5.
- Span contract (T153): `PROPERTY_SPAN` is the single absolute span. Aliases share the canonical span
  (`cell.scale` = `cell.size`, `cell.cornerRadius` = `cell.roundness`); depth ranges derive from the span,
  except the movement offsets whose range is grid-derived. A binding's assignment range stays inside the
  span, and `validateModulations` accepts every range the inspector produces.
