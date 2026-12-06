# Fragment V1

Working build of the Shape Editor, starting from the accepted design system (baseline 0.87.1).

## Run
From `v1/`:

```powershell
npm run dev
```

Open http://localhost:5199 — the gallery is the review surface for the design layer.
`npm run typecheck` and `npm run build` use the local install (`v1/node_modules`).
Inter Variable is bundled with the app; no runtime network is needed.

## What is here
| Path | Content |
|---|---|
| `PLAN.md` | phases, check gates, decisions |
| `COMPONENTS.md` | full inventory with specs, functions and audio hooks |
| `AUDIO-MAP.md` | modulation targets and sources (build after Check C) |
| `src/styles/tokens.css` | foundations (reconstructed from the accepted baseline) |
| `src/styles/index.css` | type, components, organisms CSS |
| `src/ui/*` | atoms, components, NavRail, Panel |
| `src/dev/Gallery.tsx` | dark/light gallery, all states |

## Rules
- No audio code before Check C.
- No inline hex in components; only tokens.
- One icon set (`Icon` registry, lucide geometry).
- Every control keeps a visible focus ring and a >= 24px target.
