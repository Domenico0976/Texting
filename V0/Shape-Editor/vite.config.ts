import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

import { execSync } from 'node:child_process'

const buildId = (() => {
  try {
    const hash = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
    const dirty = execSync('git status --porcelain', { encoding: 'utf8' }).trim() ? '-dirty' : ''
    return `${hash}${dirty}@${new Date().toISOString().slice(0, 16).replace('T', ' ')}`
  } catch { return `nogit@${new Date().toISOString().slice(0, 16).replace('T', ' ')}` }
})()

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { host: 'localhost', port: 5173 },
  define: { __BUILD_ID__: JSON.stringify(buildId) },
})