import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { flightPwa } from './scripts/pwa.ts'
export default defineConfig(({ command, isPreview, mode }) => ({
  define: { __FLIGHT_DEV_SERVER__: command === 'serve' && !isPreview },
  plugins: [react(), flightPwa(loadEnv(mode, process.cwd(), 'VITE_').VITE_ASSET_BASE_URL)],
  server: { watch: { ignored: ['**/.cache/**', '**/.venv/**'] } },
}))
