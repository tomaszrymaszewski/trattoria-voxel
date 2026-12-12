import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    // ws: true also proxies the /api/agent WebSocket (voice agent) to the Express server.
    proxy: { '/api': { target: 'http://localhost:3001', ws: true } },
  },
});
