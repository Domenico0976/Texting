# V1 - Component inventory (foundations, components, organisms)

Source of truth: accepted design baseline 0.87.1 (`disegno/ACCEPTANCE.md`, hash `99694795...c5b38`).
The V1 design lives in code (`v1/src`); this file is the build list and the spec index.

Legend - **Status**: `build` = in V1, `next` = after the check gate, `later` = post-audio.
**Audio**: `none` - `target` = can be bound in ReactTo - `source` = emits a signal - `preset` = reactivity preset.
Rule: only inspector-manipulable parameters are ReactTo targets; Draw/Erase/Toggle and structural grid stay outside.

## 1. Foundations

| Token group | Values | Notes |
|---|---|---|
| Color semantic (dark/light) | background, card, popover, secondary, muted, muted-foreground, foreground, primary(+fg), accent(+fg), destructive(+fg), border, input, ring, selection, selection-solid(+fg), sidebar(+fg), canvas-backdrop | Figma values confirmed by the user; every pair in `CONTRAST-MATRIX.md` |
| Violet indicator | `#8B5CF6` for ring + selection; never body text | Selection text uses `selection-solid` + `selection-foreground` |
| Project content | ink `#202020`, paper `#E8E5E8`, empty cell `#FFFFFF`, line `#2C2C2C` | Content, not UI tokens; fixed in both themes |
| Type | Inter Variable (bundled): heading 28/40 SemiBold - title 22/32 SemiBold - subtitle 18/24 Medium - **body 16/24** - body-strong 16/24 Medium - value 14/20 Medium - label 12/16 Medium - caption 12/16 - mono 13/20 | Paragraph base **16px**; line-heights on the 8px grid; 12px floor |
| Weights | 400 body - 500 labels/controls - 600 headings | Variable font, no synthetic bold |
| Space | 8, 16, 24, 32, 40, 48, 64 (4 only for hairline offsets) | 8px placement scale |
| Radius | 4, 6, 8, 10, 12, 999 | control 10, field 8, panel 12, thumb 4 |
| Elevation | popover `0 8 24 / 45%` - dialog `0 16 48 / 55%` | floating surfaces only |
| Motion | 120 ms paint flash - 160 ms hover - 200 ms panel - reduced-motion setting | honor `prefers-reduced-motion` |
| Icons | lucide, 24 grid / 20 live, stroke 1.5, `currentColor` | one library, no emoji |

## 2. Atoms

| Name | Job | Props / axes | States | Audio |
|---|---|---|---|---|
| `Text` | type primitive | 9 variants, `as`, `tone` | - | none |
| `Icon` | 30-glyph registry | `name`, `size: 12/14/16/20/24`, `label?` | - | none |
| `Kbd` | key cap | `children` | - | none |
| `Badge` | status chip | `tone` | - | none |
| `Divider` | hairline | `orientation`, `inset?` | - | none |
| `Spinner` | indeterminate ring | `size` | - | none |
| `Dot` | status dot | `tone` | - | none |
| `ModulationDiamond` | ReactTo marker | 8px rotated square | - | none |
| `Skeleton` | loading block | `w`, `h`, `radius` | - | none |

## 3. Components (built)

| Name | Job | Axes / props | Geometry | States | Audio |
|---|---|---|---|---|---|
| `Button` | run an action | primary/secondary/outline/ghost/destructive, loading, full | h40, px16, gap8, r10, 16/24 Medium | default, hover, focus, disabled, loading | none |
| `IconButton` | icon action | ghost/solid, active | 40x40, r10, icon 20 | hover, focus, active, disabled | none |
| `Input` | free text | value, invalid, iconLeft, suffix | h40, px12, r8, 16/24 | default, focus, invalid, disabled | none |
| `SearchField` | filter | value, kbd | h40, r8, icon 20 | default, focus, filled | none |
| `Select` | one value | value, options, open, width | h36, px12/8, r8, 14/20 Medium | default, hover, focus, open, disabled | none |
| `Switch` | boolean | checked, label | hit 40x28, pill 40x24, knob 18 | off, on, focus, disabled | none |
| `Checkbox` | multi choice | checked, indeterminate | box 20, r4, hit 32 | unchecked, checked, mixed, focus, disabled | none |
| `Segmented` | 1 of 3 | value, options | h32, pad2, r10/8, 14/20 Medium | default, hover, active, focus, disabled | none |
| `Slider` | numeric param | value, min/max/step, unit | track 140x4, knob 14, hit 32; selection fill + value chip | default, hover, focus, dragging, disabled | **target** |
| `Knob` | rotary value | value, min/max/step, label | 28 dial, vertical drag + arrows (Home/End/Page) | default, hover, focus, dragging | **target** |
| `Tabs` | panel group | value, items | h40, underline 2 | default, hover, active | none |
| `InspectorRow` | label + control | kind, label, modulated | h40, label 16/24, value right | default, hover, modulated | **target** |
| `ProjectRow` | open project | name, meta, thumb seed | h64, thumb 40, r8 | default, hover, focus, current | none |
| `SettingRow` | label + control | control, label | h48 (panel) / 56 (page) | default, focus-within | none |
| `ShortcutRow` | label + keys | label, keys | h40 | - | none |
| `ProjectCard` | grid card | name, meta, thumb | 265 wide, thumb 160 | default, hover, focus | none |
| `Tooltip` | hover label | label, side | hug, r8, 13/20 | visible on hover/focus | none |
| `ToolButton` | toolbar tool | icon, label, active | 48x48 | default, hover, active, focus | none |

## 4. Organisms

| Name | Job | Parts | Geometry | Audio |
|---|---|---|---|---|
| `NavRail` | shell navigation | brand, nav, divider, recent 3, footer | compact 56 / expanded 248; item 40/44; Settings = gear | none |
| `Panel` | floating shell | head 48, body scroll, foot 64 (48 short) | Projects 300, Settings 320, Shortcuts 360 | none |
| `SettingsPanel` | fast settings | 3 sections, 5 rows, footer button | 320x520 | none |
| `ShortcutsPanel` | key reference | 3 sections x 4 rows | 360x760 | none |
| `ProjectsPanel` | open a project | recent 3, all 5, footer | 300x826 (full) | none |
| `Toolbar` | tool switching | head + Select/Draw/Erase/Toggle | 56 wide; 54 head, 48 items | none |
| `Inspector` | parameter surface | head 48, body scroll, foot, rail 48 | 264 + 48 = 312 | **target** rows |
| `GlyphGrid` | simple cell grid (fallback) | 5x5 buttons | 400x400 | target cells |
| `CanvasStage` | **the V0 shader canvas** | ported `V0/Shape-Editor` (three/webgpu, ink, goop, grain, grid) | 520x520 in Editor | targets from the model (P4) |
| `AudioDock` | audio transport | collapsed bar 56... now 64 | full width | **source** + **preset** rows |
| `ProjectCard` grid | library | 4 columns | 265 cards, gap 24 | none |

## 5. Screens

| Screen | Built | States |
|---|---|---|
| `Editor` | yes | Full (canvas + inspector + dock) |
| `Library` | yes | Full, Empty (search) |
| `Settings` | yes | Full |
| `Overlay` | next | Export, Command palette |

## 6. Audio modulation - candidate set (build after Check C)

Full table in `AUDIO-MAP.md`:

| Group | Targets | Source | Notes |
|---|---|---|---|
| Shape transform | offset X/Y, scale, rotation, opacity, cell padding | level/kick/bass/bpm | 0 = current state |
| Cell overrides | shift X/Y, scale, rotation, opacity, padding | same | one modulator per exact path |
| Look | invert, hue R/G/B | level | look is inspector-manipulable |
| Excluded | tools, grid columns/rows, export, panels, nav | - | structural or outside ReactTo |

## 7. Build order and check gates

1. Foundations + atoms + components -> Check A (approved 2026-12-04).
2. Organisms + panels -> Check B.
3. Real screens + calibrated panels -> Check C (current review).
4. Only after C: audio layer (expanded dock, analyser, modulation, ReactTo picker).

## 8. Current status (2026-12-06)

Built in code (`v1/src`):
- Foundations: tokens, Inter Variable bundled, type 16 base, 8px scale.
- Atoms: all of section 2, plus `ModulationDiamond` and `ValueInput` (typed value, Enter/blur commit, arrows, Esc reset).
- Components: all of section 3; `Slider` has horizontal + vertical orientations, track 6, knob 20, editable value; `Knob` is 40 (md) / 28 (sm).
- Organisms: `NavRail`, `Panel`, `SettingsPanel`, `ShortcutsPanel`, `ProjectsPanel`, `Toolbar`, `Inspector` (312 panel + 48 rail, Grid columns/rows), `CanvasStage` (V0 port, fills the canvas area via container query), `AudioDock` (collapsed + presets-only expanded), `ReactToPicker` (**4 columns**), `PickCells` (480×480 overlay), `CanvasCellPicker` (picks on the live canvas), `PreviewCanvas` (real render, seeded cells, live audio, linked-cell orange overlay, autoplay/hoverPlay).
- Molecules: `CellGroupCard` (170×72, State Default/Selected, Theme), `CellGroupMenu` (160×64, Modify/Delete).
- Screens: Editor, Library, Settings; dev switcher.
- Gallery: foundations, atoms, components, **panels batch** — CellGroupCard/Menu, PickCells, ReactToPicker 4 columns, Frequency (Figma head/plot/bands/footer), Range (head + chip, travel handles), Reactivity responsive split/stacked (rail/Sources + sections), Advanced shared per-target (element/cell movement, rotation, scale, opacity; inspector vs reactivity; audio link + depth readout + per-param diamonds), with live state. Editor-only: `CanvasCellPicker` (canvas pick mode) and `PreviewCanvas` (ReactTo hover preview).
- Audio: engine (level/low/high + onsets), `AnalysisFrame` (BPM confidence/lock/phase, Pulse presets,
  Snap & hold), signed `depth` rows, per-source Reactivity panel (BPM division, Pulse preset/gate,
  Snap BPM/dB), ReactTo picker + cell groups, dock presets. A single `presetRuntime` path; the legacy
  `#0` chain and the `shape.size` alias are retired. Pause/disable/remove return to base; element
  transform and cell overrides never write the grid.

Verified 2026-12-07: 26 pure tests in `v1/` (`npm test`, node --test) on `modulation`, `preset-row` and
`modulated-feed`; typecheck, build. The "18 pure + 23 runtime" numbers above belong to the V0 suite in
`V0/Shape-Editor/src/lib/`; they do not run against V1 code. Runtime coverage of `preset-runtime` lands with
T141 (absolute `range`).

Next: Scenes/timeline view, dock error/empty states, V1 cell-group persistence, full panel wiring, export.
