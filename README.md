# Grid Shaper

Modular grid glyph tool in Three.js TSL on WebGPU.

## Run locally

The app lives in `V0/Shape-Editor/` (versioned folder; `V0/_frozen-*` is the
untracked frozen reference — do not touch it):

```bash
cd V0/Shape-Editor
npm install
npm run dev
```

Then open `http://127.0.0.1:5177/` (append `?variant=Dense+Riso` or `?variant=Midnight+Minimal`).
The first WebGPU initialization can take several seconds; the page is ready when the canvas appears.
The shader caches the 3x3 cell/goop neighbourhood and skips idle warp and effect work, so full
resolution runs at 60 fps on the test machine. Lower Resolution scale in Controls → Frame only if
the local GPU is much slower.

## Controls

Control definitions and tuned values for each variant are in `controls/*.json`.
The baked values are applied as default props in `src/main.tsx` (local copy).

**Goop** is a global shape property shared by Main, Dense Riso, and Midnight Minimal. The main SDF
engine reads a per-cell field (goop, junction profile, union strength), so high goop keeps connected cells
joined even at high cell padding. **Junction profile** shapes the shared diamond and **Union strength**
scales the bridge.

Offset movement is committed to the grid data. The destination grid becomes the source for SDF, goop,
selection, and pointer hit testing; static ink is preserved when a moved group overlaps it.

With multiple Cells selected, size uses one bump centred on the group centroid. Its derived radius
covers every picked cell; a single cell keeps the original local behaviour.

Dancing radius, grain, speed, and response can each receive one audio modulation from the React to
panel. Scope remains manual, and the effect switch remains the visual gate.

## Preset audio

1. Add a preset row in the dock and bind **React to** to a Shape or Cells parameter.
2. For Cells, pick the row's own cell group. For Shape, choose the whole-shape parameter.
3. Choose the row's **Source**, sensitivity, signed range, frequency band and reactivity.
4. Load an audio file or start **Demo audio**, then use **Play/Pause**.

All enabled rows execute together. The active row only selects what you edit; it does not mute the other rows. Each row keeps its own envelope and cell group, and the runtime composes the results without a hidden scale fallback. Cells targets act on filled ink; empty picks are a no-op. Offset movement updates grid data and the row selection follows the moved cell.

The rail exposes ten voices. MIDI and Automation are visible but marked `not wired`.

## Verify

From `V0/Shape-Editor/`:

```bash
npm run typecheck
npm test
npm run build
```

The build stamp (`vite.config.ts` → `__BUILD_ID__`, shown in the audio dock)
tells which code a running page executes. After any shader change do a full
page reload: HMR does not recompile WebGPU programs.

## Components

- `src/components/main.tsx` — Main
- `src/components/dense-riso.tsx` — Dense Riso
- `src/components/midnight-minimal.tsx` — Midnight Minimal

Shared code: `src/lib/`.