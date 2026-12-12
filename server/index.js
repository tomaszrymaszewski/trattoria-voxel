// Owned by task T2 (voice). Stateless Express API: audio -> Deepgram STT -> Fireworks LLM -> Deepgram TTS.
import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import { transcribe, synthesize } from './deepgram.js';
import { chat } from './fireworks.js';
import { UpstreamError } from './http.js';

const PORT = Number(process.env.PORT) || 3001;
const MAX_HISTORY = 24;

// Shown to the LLM (never stored client-side) when the conversation has no user turn yet,
// so the model produces the opening greeting and chat templates always start with a user message.
const SCENE_START = '(Il giocatore entra nella trattoria e si avvicina a Marco.)';

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, keys: { DEEPGRAM_API_KEY: !!process.env.DEEPGRAM_API_KEY, FIREWORKS_API_KEY: !!process.env.FIREWORKS_API_KEY } });
});

function parseHistory(raw) {
  if (!raw) return [];
  let data;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(data)) return null;
  return data
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) }))
    .slice(-MAX_HISTORY);
}

app.post('/api/turn', upload.single('audio'), async (req, res) => {
  const t0 = Date.now();
  const timing = {};
  const audio = req.file && req.file.size > 0 ? req.file : null;

  const history = parseHistory(req.body?.history);
  if (history === null) return res.status(400).json({ error: 'Invalid "history" field: expected a JSON array.', code: 'bad_request' });

  const missing = [];
  if (!process.env.FIREWORKS_API_KEY) missing.push('FIREWORKS_API_KEY');
  if (audio && !process.env.DEEPGRAM_API_KEY) missing.push('DEEPGRAM_API_KEY');
  if (missing.length) {
    return res.status(503).json({
      error: `Server is missing ${missing.join(' and ')}. Add ${missing.length > 1 ? 'them' : 'it'} to .env (see .env.example) and restart the server.`,
      code: 'missing_key',
      missing,
    });
  }

  try {
    // 1) Speech to text
    let transcript = '';
    if (audio) {
      const t = Date.now();
      transcript = await transcribe(audio.buffer, audio.mimetype);
      timing.stt = Date.now() - t;
      if (!transcript) {
        console.log(`[turn] empty transcript (${audio.size} B ${audio.mimetype}) stt=${timing.stt}ms`);
        return res.status(422).json({ error: 'Non ho capito… Riprova!', code: 'empty_transcript', transcript: '' });
      }
    }

    // 2) LLM reply
    const messages = [...history];
    if (transcript) messages.push({ role: 'user', content: transcript });
    if (!messages.length || messages[0].role !== 'user') messages.unshift({ role: 'user', content: SCENE_START });
    let t = Date.now();
    const reply = await chat(messages);
    timing.llm = Date.now() - t;

    // 3) Text to speech (falls back to browser speechSynthesis on any failure)
    let audioB64 = null;
    let audioMime = null;
    let ttsFallback = true;
    if (process.env.DEEPGRAM_API_KEY) {
      t = Date.now();
      try {
        const out = await synthesize(reply);
        audioB64 = out.buffer.toString('base64');
        audioMime = out.mime;
        ttsFallback = false;
      } catch (err) {
        console.warn(`[turn] TTS failed, browser fallback: ${err.message}`);
      }
      timing.tts = Date.now() - t;
    }

    timing.total = Date.now() - t0;
    console.log(
      `[turn] ${audio ? `audio ${(audio.size / 1024).toFixed(0)}KB` : 'greeting'} | ` +
        Object.entries(timing).map(([k, v]) => `${k}=${v}ms`).join(' ') +
        ` | "${transcript}" -> "${reply}"${ttsFallback ? ' [tts fallback]' : ''}`
    );
    res.json({ transcript, reply, audio: audioB64, audioMime, ttsFallback });
  } catch (err) {
    const status = err instanceof UpstreamError ? 502 : 500;
    console.error(`[turn] failed after ${Date.now() - t0}ms: ${err.message}`);
    res.status(status).json({ error: err.message, code: err.code || 'server_error' });
  }
});

// Multer errors (e.g. file too large) and anything else -> JSON, never an HTML page.
app.use((err, _req, res, _next) => {
  console.error('[server]', err.message);
  res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.message, code: err.code || 'bad_request' });
});

app.listen(PORT, () => {
  console.log(`server listening on http://localhost:${PORT}`);
  for (const k of ['DEEPGRAM_API_KEY', 'FIREWORKS_API_KEY']) {
    if (!process.env[k]) console.warn(`  ! ${k} is not set — /api/turn will return an error until it is (see .env.example)`);
  }
});
