import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ command }) => ({
  // `npm run build` compresses the models after vite (scripts/compress-models.mjs, skipped with MODELS_RAW=1); the world then
  // prefetches the Draco/KTX2 decoders early (src/world/gltfLoader.ts). `vite dev` serves the uncompressed public/models.
  define: { __MODELS_COMPRESSED__: JSON.stringify(command === 'build' && process.env.MODELS_RAW !== '1') },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // `npm run pages:dev` serves functions/ on 8788; proxy /api there during `npm run dev`.
    proxy: { '/api': 'http://localhost:8788' },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
}))
