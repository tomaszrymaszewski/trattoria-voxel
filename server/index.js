// Owned by task T2 (voice). Placeholder Express server on port 3001.
import 'dotenv/config';
import express from 'express';
const app = express();
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.listen(3001, () => console.log('server listening on http://localhost:3001'));
