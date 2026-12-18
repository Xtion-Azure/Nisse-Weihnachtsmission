import { defineConfig } from 'vite';

// Smart-TV-Browser (Tizen, webOS, Android TV) laufen oft auf älteren Chromium-Versionen.
// Daher wird konservativ auf ES2018 transpiliert und mit relativen Pfaden gebaut,
// sodass der dist-Ordner auf jedem statischen Webserver (oder GitHub Pages) läuft.
export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  build: {
    target: 'es2018',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4000,
    sourcemap: false,
  },
});
