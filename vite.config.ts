import { defineConfig } from 'vite'
import { validatePositions } from './scripts/validatePositions'

export default defineConfig({
  plugins: [{ name: 'validate-positions', buildStart: validatePositions }],
})
