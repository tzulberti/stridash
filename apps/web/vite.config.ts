import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { renderHeadersFile } from './src/lib/security-headers';

// Dev-only proxy: the app calls same-origin /api; requests are forwarded to
// the Hono server. In production the dashboard is served/sidecarred next to
// the API, so no proxy is involved. Compose sets this to http://server:3000
// because localhost inside the web container is not the API container.
const apiProxy = process.env.STRIDASH_API_PROXY ?? 'http://localhost:3000';

export default defineConfig({
  // The web workspace's node_modules is hidden by an empty container volume in
  // Docker dev; put the optimizer cache in the writable root workspace volume.
  cacheDir: '../../node_modules/.vite',
  plugins: [
    react(),
    {
      name: 'stridash-security-headers',
      apply: 'build',
      // Netlify/Cloudflare Pages read `dist/_headers`; nginx/Caddy equivalents
      // live in docs/deployment.md. Emitting it from the same constants keeps
      // the CSP from drifting.
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: '_headers',
          source: renderHeadersFile(),
        });
      },
    },
  ],
  server: {
    port: 5173,
    proxy: {
      // Keep the browser-facing Host (localhost:5173) so the API's Origin
      // check sees the same origin the browser used. The API does not need
      // virtual-host routing.
      '/api': { target: apiProxy, changeOrigin: false },
    },
  },
});
