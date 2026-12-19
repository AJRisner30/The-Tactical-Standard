import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        selfDestroying: true,
        manifestFilename: 'manifest.json',
        includeAssets: [
          'favicon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'app-store-icon-1024x1024.png',
          'assets/aistudio/Gemini_Generated_Image_cc4d6aa13841777c_9bb6981d.png',
        ],
        manifest: {
          id: '/?android_app=1',
          name: 'The Tactical Standard',
          short_name: 'TacStandard',
          description:
            'The Tactical Standard — Military physical fitness & combat readiness. Elite warfighter strength, combat chassis durability, ruck endurance, sprint speed, and tactical load carriage.',
          theme_color: '#0e1217',
          background_color: '#090b0d',
          display: 'standalone',
          display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
          orientation: 'portrait-primary',
          start_url: '/?source=android_app',
          scope: '/',
          categories: ['fitness', 'health', 'sports', 'productivity'],
          dir: 'ltr',
          lang: 'en-US',
          prefer_related_applications: false,
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/app-store-icon-1024x1024.png',
              sizes: '1024x1024',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: "Today's Mission Workout",
              short_name: 'Workouts',
              description: "Launch today's combat readiness training session",
              url: '/?tab=workouts',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'Command Portal',
              short_name: 'Command',
              description: 'Access your confidential unit & mission protocol',
              url: '/?tab=officer_portal',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
            },
            {
              name: 'PT Readiness Test',
              short_name: 'Readiness',
              description: 'Calculate PT readiness scoring & combat ratings',
              url: '/?tab=calculator',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192' }],
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: false,
      watch: null,
    },
  };
});
