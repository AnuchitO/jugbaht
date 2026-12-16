import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Lets a Cloudflare quick tunnel reach the dev and preview servers (preview inherits this).
  server: { allowedHosts: ['.trycloudflare.com'] },
  plugins: [
    vue(),
    VitePWA({
      registerType: 'prompt',
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'JugBaht',
        short_name: 'JugBaht',
        description: 'Split trip costs and settle up.',
        id: '/',
        start_url: '/',
        display: 'standalone',
        theme_color: '#f4ebe0',
        background_color: '#f4ebe0',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
