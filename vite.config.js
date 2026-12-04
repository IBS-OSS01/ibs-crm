import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

// Writes public/version.json from the number in src/version.js, so the deployed site always serves the
// version it was actually built with — the running app polls this file to notice when a newer build has
// shipped (see src/lib/versionCheck.js) without having to keep a second number in sync by hand.
function versionJsonPlugin() {
  return {
    name: 'write-version-json',
    config() {
      const src = fs.readFileSync(path.resolve(process.cwd(), 'src/version.js'), 'utf-8')
      const m = /APP_VERSION\s*=\s*(\d+)/.exec(src)
      const version = m ? Number(m[1]) : 0
      fs.mkdirSync(path.resolve(process.cwd(), 'public'), { recursive: true })
      fs.writeFileSync(path.resolve(process.cwd(), 'public/version.json'), JSON.stringify({ version }))
    },
  }
}

export default defineConfig({
  plugins: [react(), versionJsonPlugin()],
  server: {
    port: 5173,
  },
  build: {
    outDir: 'dist',
  },
})
