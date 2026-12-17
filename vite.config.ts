import { defineConfig, loadEnv, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Tells the browser what this page may load or contact, so an injected script cannot run or
 * send data anywhere. Only added to the built app: the dev server needs inline scripts.
 */
function policy(syncUrl: string): Plugin {
  const origin = syncUrl ? new URL(syncUrl).origin : '';
  const rules = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${origin}`.trim(),
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return {
    name: 'jugbaht-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: rules }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
    ],
  };
}

export default defineConfig(({ mode }) => ({
  // Lets a Cloudflare quick tunnel reach the dev and preview servers (preview inherits this).
  server: { allowedHosts: ['.trycloudflare.com'] },
  plugins: [
    vue(),
    policy(loadEnv(mode, process.cwd(), 'VITE_').VITE_SYNC_URL ?? ''),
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
}));
