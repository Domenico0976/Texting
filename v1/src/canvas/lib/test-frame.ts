// test-frame.ts — one AnalysisFrame for every runtime test. Test-only, no app import.
import { EMPTY_ANALYSIS, type AnalysisFrame } from './analysis.ts'

/**
 * A playing frame at `level`, with the three bands following the level so a dB row reads the same
 * value everywhere. Overrides win over the defaults, so a test can replace bands or onsets.
 */
export const makeAnalysisFrame = (overrides: Partial<AnalysisFrame> = {}): AnalysisFrame => {
  const level = overrides.level ?? 1
  return {
    ...EMPTY_ANALYSIS,
    time: 1,
    playing: true,
    level,
    bands: { low: level, mid: level, high: level },
    ...overrides,
  }
}
