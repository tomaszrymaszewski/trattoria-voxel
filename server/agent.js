// WebSocket proxy: browser <-> this server <-> Deepgram Voice Agent API.
// The server builds the Settings message and injects DEEPGRAM_API_KEY; the browser only sends
// mic audio (binary linear16) plus a few control messages, and receives agent events + audio.
//
// Docs checked 2026-12-12:
//   Settings schema:  https://developers.deepgram.com/docs/configure-voice-agent
//   Protocol/events:  https://developers.deepgram.com/reference/voice-agent/voice-agent
//   Managed LLMs:     https://developers.deepgram.com/docs/voice-agent-llm-models
//   KeepAlive:        https://developers.deepgram.com/docs/agent-keep-alive
import { WebSocketServer, WebSocket } from 'ws';

const AGENT_URL = process.env.DEEPGRAM_AGENT_URL || 'wss://agent.deepgram.com/v1/agent/converse';
const MAX_HISTORY = 24;

// Must match src/voice/conversation.js (INPUT_RATE / OUTPUT_RATE).
export const INPUT_SAMPLE_RATE = 16000;
export const OUTPUT_SAMPLE_RATE = 24000;

export const SYSTEM_PROMPT =
  'You are Marco, owner of a small trattoria in an Italian village. Speak ONLY Italian, at beginner (A1-A2) level, with short simple sentences. Keep the scene going naturally: greet the player, ask who they are, and offer them a job washing dishes. Never switch to English. If the player seems lost, rephrase more simply, still in Italian. Keep replies under 25 words.';

const GREETING_FIRST = 'Buongiorno! Benvenuto nella mia trattoria. Io sono Marco. E tu, come ti chiami?';
const GREETING_AGAIN = 'Ciao di nuovo! Dimmi pure.';

// The browser sends the player's name/country (kept in memory only). Keep it short and harmless.
const clean = (s) => String(s || '').replace(/[\u0000-\u001f<>{}"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
function sanitizeProfile(p) {
  return { name: clean(p?.name), country: clean(p?.country) };
}
function promptFor({ name, country }) {
  let extra = '';
  if (name) extra += ` The player's name is ${name}; use it when you address them and do not ask for it again.`;
  if (country) extra += ` The player comes from ${country}; you may ask about it in simple Italian.`;
  return SYSTEM_PROMPT + extra;
}

function sanitizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_HISTORY)
    .map((m) => ({ type: 'History', role: m.role, content: m.content.slice(0, 1000) }));
}

export function buildSettings(history = [], profileIn = {}) {
  const messages = sanitizeHistory(history);
  const profile = sanitizeProfile(profileIn);
  const think = {
    // Groq-hosted gpt-oss-20b (Apache-2.0 open weights), managed by Deepgram: no extra key needed.
    provider: {
      type: process.env.DEEPGRAM_THINK_PROVIDER || 'groq',
      model: process.env.DEEPGRAM_THINK_MODEL || 'openai/gpt-oss-20b',
      temperature: 0.6,
    },
    prompt: promptFor(profile),
  };
  const settings = {
    type: 'Settings',
    audio: {
      input: { encoding: 'linear16', sample_rate: INPUT_SAMPLE_RATE },
      output: { encoding: 'linear16', sample_rate: OUTPUT_SAMPLE_RATE, container: 'none' },
    },
    agent: {
      // agent.language is deprecated; the language goes on listen.provider (Aura-2 voices carry it in the model name).
      listen: { provider: { type: 'deepgram', model: process.env.DEEPGRAM_STT_MODEL || 'nova-3', language: 'it' } },
      think,
      speak: { provider: { type: 'deepgram', model: process.env.DEEPGRAM_TTS_VOICE || 'aura-2-dionisio-it' } },
      greeting: messages.length ? GREETING_AGAIN : profile.name ? `Buongiorno, ${profile.name}! Benvenuto nella mia trattoria. Io sono Marco. Come stai?` : GREETING_FIRST,
    },
  };
  if (messages.length) settings.agent.context = { messages };
  return settings;
}

const sendJson = (ws, obj) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(obj));

function failClient(client, code, description) {
  sendJson(client, { type: 'Error', code, description });
  // Give the frame a moment to flush before closing.
  setTimeout(() => client.readyState === WebSocket.OPEN && client.close(4000, code), 50);
}

let sessionCounter = 0;

function handleSession(client) {
  const id = ++sessionCounter;
  const tag = `[agent #${id}]`;
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) {
    console.warn(`${tag} rejected: DEEPGRAM_API_KEY is not set`);
    return failClient(client, 'MISSING_KEY', 'Server is missing DEEPGRAM_API_KEY. Add it to .env (see .env.example) and restart the server.');
  }

  let upstream = null;
  let rejected = false; // handshake refused (already reported)
  let ready = false; // Settings sent: audio may flow upstream
  const t0 = Date.now();
  let turn = null; // per-turn timing { release, user, reply, userText, replyText }
  let firstAudioLogged = false;

  function connectUpstream(history, profile) {
    upstream = new WebSocket(AGENT_URL, { headers: { Authorization: `Token ${key}` } });

    upstream.on('unexpected-response', (_req, res) => {
      rejected = true;
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        const hint = res.statusCode === 401 || res.statusCode === 403 ? ' — check DEEPGRAM_API_KEY in .env' : '';
        let detail = body.replace(/\s+/g, ' ').slice(0, 200);
        try { const j = JSON.parse(body); detail = j.err_msg || j.message || detail; } catch { /* not JSON */ }
        const msg = `Deepgram refused the agent connection (${res.statusCode})${hint}: ${detail}`;
        console.error(`${tag} ${msg}`);
        failClient(client, 'UPSTREAM_REJECTED', msg);
      });
    });

    upstream.on('open', () => console.log(`${tag} connected to Deepgram (${Date.now() - t0}ms)`));

    upstream.on('message', (data, isBinary) => {
      if (client.readyState !== WebSocket.OPEN) return;
      if (isBinary) {
        if (turn && !turn.audio) {
          turn.audio = Date.now();
          const rel = (t) => (t ? `${t - turn.release}ms` : '–');
          console.log(`${tag} turn: user text ${rel(turn.user)}, reply text ${rel(turn.reply)}, first audio ${rel(turn.audio)} after release | "${turn.userText || ''}" -> "${turn.replyText || ''}"`);
        } else if (!turn && !firstAudioLogged) {
          firstAudioLogged = true;
          console.log(`${tag} greeting audio after ${Date.now() - t0}ms`);
        }
        client.send(data, { binary: true });
        return;
      }
      const text = data.toString();
      let msg = null;
      try { msg = JSON.parse(text); } catch { /* forward as-is */ }
      switch (msg?.type) {
        case 'Welcome':
          sendJson(upstream, buildSettings(history, profile));
          ready = true;
          break;
        case 'SettingsApplied':
          console.log(`${tag} settings applied (${Date.now() - t0}ms)`);
          break;
        case 'ConversationText':
          if (turn && msg.role === 'user' && !turn.user) { turn.user = Date.now(); turn.userText = msg.content; }
          if (turn && msg.role === 'assistant' && !turn.reply) { turn.reply = Date.now(); turn.replyText = msg.content; }
          if (!turn) console.log(`${tag} ${msg.role}: "${msg.content}"`);
          break;
        case 'Error':
        case 'Warning':
          console.warn(`${tag} ${msg.type} ${msg.code || ''}: ${msg.description || ''}`);
          break;
      }
      client.send(text);
    });

    upstream.on('error', (err) => {
      if (rejected) return;
      const why = err.message || err.code || err.errors?.[0]?.code || 'network error';
      console.error(`${tag} upstream error: ${why}`);
      failClient(client, 'UPSTREAM_ERROR', `Connection to Deepgram failed: ${why}`);
    });

    upstream.on('close', (code, reason) => {
      ready = false;
      console.log(`${tag} Deepgram closed (${code}${reason?.length ? ` ${reason}` : ''}) after ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      if (client.readyState === WebSocket.OPEN) {
        sendJson(client, { type: 'Closed', code, description: reason?.toString() || '' });
        client.close(1000, 'upstream closed');
      }
    });
  }

  // Browser -> server. The first JSON message must be {type:"Start", history:[...]}.
  const startTimer = setTimeout(() => {
    if (!upstream) failClient(client, 'BAD_REQUEST', 'Expected a Start message.');
  }, 5000);

  client.on('message', (data, isBinary) => {
    if (isBinary) {
      if (ready && upstream?.readyState === WebSocket.OPEN) upstream.send(data, { binary: true });
      return;
    }
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return; }
    if (msg.type === 'Start' && !upstream) {
      clearTimeout(startTimer);
      connectUpstream(msg.history, msg.profile);
    } else if (msg.type === 'PttEnd') {
      turn = { release: Date.now() }; // timing only, not forwarded
    } else if (msg.type === 'KeepAlive' && ready && upstream?.readyState === WebSocket.OPEN) {
      sendJson(upstream, { type: 'KeepAlive' });
    }
  });

  client.on('close', () => {
    clearTimeout(startTimer);
    if (upstream && (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING)) upstream.terminate();
  });
  client.on('error', (err) => console.warn(`${tag} client error: ${err.message}`));
}

export function attachAgentProxy(server) {
  const wss = new WebSocketServer({ server, path: '/api/agent' });
  wss.on('connection', handleSession);
  return wss;
}
