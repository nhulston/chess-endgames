import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { validatePositions } from './scripts/validatePositions'

export default defineConfig({
  plugins: [
    {
      name: 'position-library',
      resolveId(id) {
        if (id === 'virtual:exercises') return '\0' + id
      },
      handleHotUpdate({ file, server, modules }) {
        if (!file.startsWith(server.config.root + '/library/')) return
        const module = server.moduleGraph.getModuleById('\0virtual:exercises')
        if (module) return [...modules, module]
      },
      load(id) {
        if (id !== '\0virtual:exercises') return
        const library = validatePositions()
        if (!this.meta.watchMode) {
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
        }
        return 'export default ' + JSON.stringify(library)
      },
    },
  ],
  build: {
    rollupOptions: {
      output: { manualChunks: { exercises: ['virtual:exercises'] } },
    },
  },
})
