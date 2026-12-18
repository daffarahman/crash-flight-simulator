import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { flightPwa } from './scripts/pwa.ts'
export default defineConfig({
  plugins: [react(), flightPwa()],
  server: { watch: { ignored: ['**/.cache/**', '**/.venv/**'] } },
})
