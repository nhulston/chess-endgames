import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { validatePositions } from './scripts/validatePositions'

export default defineConfig({
  plugins: [
    {
      name: 'validate-positions',
      buildStart() {
        const library = validatePositions()
        if (this.meta.watchMode) return
        this.emitFile({
          type: 'asset',
          fileName: 'endgames-source.json',
          source: JSON.stringify(
            library.filter((p) => p.id.startsWith('cet-')),
            null,
            2,
          ),
        })
        this.emitFile({
          type: 'asset',
          fileName: 'import_endgames.py',
          source: readFileSync('scripts/import_endgames.py'),
        })
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          return id.match(/\/src\/positions\/([^/]+)\.json$/)?.[1]
        },
      },
    },
  },
})
