import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { staticSite } from './tools/static-site'
import { productionHeaders } from './src/security/headers'

export default defineConfig({
  plugins: [react(), staticSite()],
  preview: { headers: productionHeaders },
  build: {
    // /assets is the account inventory route. Keep immutable files under /static.
    assetsDir: 'static',
    rollupOptions: {
      output: {
        // Preserve lazy world loading while allowing the renderer and schema
        // runtime to be independently cached by any portal deployment.
        manualChunks(id) {
          if (/[\\/]node_modules[\\/].*?[\\/]three[\\/]/.test(id) || /[\\/]node_modules[\\/]three[\\/]/.test(id)) return id.endsWith('three.core.js') ? 'three-core' : 'three-renderer'
          if (/[\\/]node_modules[\\/].*?[\\/]zod[\\/]/.test(id) || /[\\/]node_modules[\\/]zod[\\/]/.test(id)) return 'schema'
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    // Concurrent Windows file readers can race while loading jsdom dependencies.
    maxWorkers: process.platform === 'win32' ? 1 : 2,
    setupFiles: './src/test-setup.ts',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
})
