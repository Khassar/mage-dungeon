import { defineConfig } from 'vite'
export default defineConfig({
  // Пути от самой страницы: на GitHub Pages игра лежит в подпапке с именем репозитория.
  base: './',
  server: { host: true, port: 5173, strictPort: true, allowedHosts: ['.orb.local'] },
  build: { chunkSizeWarningLimit: 1500 },
})
