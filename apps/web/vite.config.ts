import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  // Busts the persisted query cache on each deploy (see src/lib/cache.ts).
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(Date.now().toString(36)) },
  plugins: [react(), tailwindcss(), VitePWA({
    registerType: 'autoUpdate',
    // Registered from src/main.tsx so the page reloads when a new version deploys.
    injectRegister: false,
    includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.svg'],
    manifest: {
      name: 'TerpsEat',
      short_name: 'TerpsEat',
      description: 'Which UMD dining hall has your favorite food today.',
      theme_color: '#E21833',
      background_color: '#0f0f10',
      display: 'standalone',
      start_url: '/',
      scope: '/',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      navigateFallback: '/index.html',
      // Menu data must be fresh; never serve Supabase responses from the SW cache.
      navigateFallbackDenylist: [/^\/auth/],
      // Morning digest push + notification click handlers (public/push-sw.js).
      importScripts: ['push-sw.js'],
      // Dish photos (public/photos) are content-addressed: cache on first view, never refetch.
      runtimeCaching: [
        {
          urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/photos/'),
          handler: 'CacheFirst',
          options: {
            cacheName: 'dish-photos',
            expiration: { maxEntries: 400 },
            // A missing photo gets the SPA's index.html with a 200; never cache that as a photo.
            cacheableResponse: { statuses: [200], headers: { 'content-type': 'image/webp' } },
          },
        },
      ],
      // Take over as soon as a new version installs; otherwise it sits "waiting"
      // until every tab/app window is closed and users stay on old builds.
      skipWaiting: true,
      clientsClaim: true,
    },
  }), cloudflare()],
});