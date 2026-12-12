// Owned by task T2 (voice). Express server on port 3001 + WebSocket proxy to the Deepgram Voice Agent.
import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import { attachAgentProxy } from './agent.js';

const PORT = Number(process.env.PORT) || 3001;

const app = express();
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, keys: { DEEPGRAM_API_KEY: !!process.env.DEEPGRAM_API_KEY } });
});

const server = http.createServer(app);
attachAgentProxy(server);

server.listen(PORT, () => {
  console.log(`server listening on http://localhost:${PORT} (agent proxy: ws://localhost:${PORT}/api/agent)`);
  if (!process.env.DEEPGRAM_API_KEY) {
    console.warn('  ! DEEPGRAM_API_KEY is not set — /api/agent will refuse connections until it is (see .env.example)');
  }
});
