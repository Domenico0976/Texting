# V1 — Plan

## Goal
Build the working V1 of Fragment (the Shape Editor) in `v1/`, with the accepted design system implemented in code: foundations, components, organisms, screens, then audio modulation.

## Decisions
- **Platform**: React 18 + TypeScript + Vite 5 + Tailwind 4, client-only, local storage. No backend, no account (limits 08_LIMITS).
- **Canvas = code gallery**: the Figma MCP is no longer available; the accepted baseline 0.87.1 is the source. A dev gallery route is the review surface for each layer.
- **Tokens reconstructed from the baseline**: colors/type/space/radius match the documented dumps (dark `#0A0A0A` bg, `#171717` card, `#262626` muted, `#A3A3A3` muted-fg, `#FAFAFA` fg; light `#FFFFFF`, `#F5F5F5`, `#525252`, `#0A0A0A`; violet `#8B5CF6`; project ink `#202020` / paper `#E8E5E8`). Every pair is already in `CONTRAST-MATRIX.md`.
- **Font & scale**: Inter Variable bundled via `@fontsource-variable/inter`; **paragraph base 16/24**, line-heights on the 8px grid, 12px floor for labels/captions; weights 400/500/600; placement on the 8px scale.
- **Inspector controls**: `Slider` (selection fill + 14px foreground knob + value chip) and rotary `Knob` (28 dial, drag + arrows), plus the `ModulationDiamond` marker.
- **Canvas**: the V0 canvas is ported as-is into `src/canvas` (three/webgpu, ink, goop, grain, grid); it is the only V0 element carried into V1.
- **Icons**: one registry, lucide geometry, label/icon pair checked (`Library` = library, `Community` = users, `Settings` = gear, `Shortcuts` = keyboard).
- **Dependencies**: root `node_modules` already has react/vite/tailwind/three; `v1/package.json` pins the same versions so `npm install` works standalone later.
- **Audio comes last**: sources/presets/modulation are designed now (AUDIO-MAP) but implemented only after Check gate C.

## Phases

| Phase | Scope | Done when |
|---|---|---|
| P0 | Folder, scaffold, tokens, type/space/radius/elevation | done |
| P1 | Atoms + components batch | done; Check A approved 2026-12-04 |
| P2 | Organisms: NavRail, Panel, Panels, Toolbar, Inspector, GlyphGrid, AudioDock | built; Check B/C review |
| P3 | Editor / Library / Settings screens | built; Check C review |
| P4 | Audio: analyser, sources, modulation, ReactTo picker, dock expanded | done (AS-01…AS-11) — one `presetRuntime` path; `AnalysisFrame` with BPM/Pulse/Snap; signed depth; element/cell transforms non-destructive; per-source Reactivity panel; legacy `#0` and `shape.size` retired; probe `npm run probe:as11` at 60 fps. Next: Scenes/timeline |
| P5 | Persistence, export, QA, build | typecheck + tests + build green |

## Check gates (what "controllo" means here)
- Screenshot of the gallery in dark and light.
- Keyboard: every control reachable in DOM order; focus ring visible; Esc closes overlays.
- Targets: 32 for controls, 44 for toolbar/rail, 24 for dock rows.
- No text overflow at 1440; no horizontal scroll.
- Component list vs `COMPONENTS.md`: built / missing.

## Constraints
- No commits unless requested.
- No audio before Check C.
- The design system is the constraint: a new value is a token (C3), not an inline style.
- Editor `Atom/Text` legacy widths (B1) are not reproduced; text uses the new type scale.
