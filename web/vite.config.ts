import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Two modes are supported:
//  1. Direct (default): the browser calls http://localhost:8080 and
//     ws://localhost:8081 (override with VITE_API_URL / VITE_WS_URL).
//  2. Same-origin proxy: set VITE_API_URL= (empty) and VITE_WS_URL= (empty) —
//     the app then calls relative /api/... and /ws, and the Vite dev server
//     proxies them to the backends. The proxy targets can be
//     overridden with VITE_PROXY_API / VITE_PROXY_WS (defaults match the
//     docker-compose service names).
const apiTarget = process.env.VITE_PROXY_API || 'http://go-service:8080';
const wsTarget = process.env.VITE_PROXY_WS || 'http://cpp-service:8081';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/ws': {
        target: wsTarget,
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
