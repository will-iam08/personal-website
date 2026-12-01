import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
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
})
