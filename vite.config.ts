import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { productionHeaders } from './src/security/headers'

export default defineConfig({
  plugins: [react()],
  preview: { headers: productionHeaders },
  build: {
    rollupOptions: {
      output: {
        // Preserve lazy world loading while allowing the renderer and schema
        // runtime to be independently cached by any portal deployment.
        manualChunks(id) {
          if (/[\\/]node_modules[\\/].*?[\\/]three[\\/]/.test(id) || /[\\/]node_modules[\\/]three[\\/]/.test(id)) return 'three'
          if (/[\\/]node_modules[\\/].*?[\\/]zod[\\/]/.test(id) || /[\\/]node_modules[\\/]zod[\\/]/.test(id)) return 'schema'
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
})
