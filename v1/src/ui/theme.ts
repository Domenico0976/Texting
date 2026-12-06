// theme.ts — single place that applies a theme setting to the document.
// Dark is the token default (no attribute needed); light flips the set.
export type ThemeSetting = 'Light' | 'Dark' | 'System'

export function resolveThemeSetting(choice: string): 'light' | 'dark' {
  if (choice === 'Light') return 'light'
  if (choice === 'System' && typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light'
  }
  return 'dark'
}

export function applyThemeSetting(choice: string): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = resolveThemeSetting(choice)
}
