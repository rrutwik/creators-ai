import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'
import { visualizer } from 'rollup-plugin-visualizer'
import { VitePWA } from 'vite-plugin-pwa'
import { sentryVitePlugin } from "@sentry/vite-plugin";

const YEAR_SECONDS = 60 * 60 * 24 * 365
const MONTH_SECONDS = 60 * 60 * 24 * 30
const MAX_CACHED_PAGES = 30
const MAX_CACHED_FILES = 100

// Source maps are made only to be uploaded to Sentry, so none are built without the token.
const sentryToken = process.env.SENTRY_AUTH_TOKEN

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Bundle report is opt-in: `ANALYZE=1 npm run build` (it used to rewrite a tracked file on every build).
    ...(process.env.ANALYZE
      ? [visualizer({
          template: 'treemap',
          gzipSize: true,
          brotliSize: true,
          filename: 'bundle-analysis.html',
        })]
      : []),
    ...(sentryToken
      ? [sentryVitePlugin({
          org: "test-company-1v",
          project: "creators-ai",
          authToken: sentryToken,
          telemetry: false,
          // Deleted once uploaded, so the source is never published.
          sourcemaps: { filesToDeleteAfterUpload: ['dist/**/*.map'] },
        })]
      : []),
    VitePWA({
      registerType: 'prompt',
      // The web manifest is the static public/manifest.json linked from index.html.
      manifest: false,
      workbox: {
        // Pages are not precached and there is no app-shell fallback: every page is asked from the
        // network, and the host decides which HTML a URL gets (public/_redirects).
        globPatterns: ['**/*.{js,css}'],
        // Only the admin ever needs this, and it is large.
        globIgnores: ['**/AdminChatBot-*'],
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        sourcemap: false,
        runtimeCaching: [
          {
            // HTML → NetworkFirst, so visitors (and crawlers) get fresh pages and only fall back to cache offline
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'html-cache',
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: MAX_CACHED_PAGES },
            },
          },
          {
            // JS, CSS, and workers → CacheFirst
            urlPattern: ({ request }) =>
              request.destination === 'script' ||
              request.destination === 'style' ||
              request.destination === 'worker',
            handler: 'CacheFirst',
            options: {
              cacheName: 'assets-cache',
              expiration: {
                maxEntries: MAX_CACHED_FILES,
                maxAgeSeconds: YEAR_SECONDS,
              },
            },
          },
          {
            // Images and fonts → CacheFirst
            urlPattern: ({ request }) =>
              request.destination === 'image' ||
              request.destination === 'font',
            handler: 'CacheFirst',
            options: {
              cacheName: 'static-cache',
              expiration: {
                maxEntries: MAX_CACHED_FILES,
                maxAgeSeconds: MONTH_SECONDS,
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    sourcemap: sentryToken ? 'hidden' : false,
  },
})
