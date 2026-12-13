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
import { NPCS, INTERRUPTS, HOTEL_NAME, HOTEL_PRICE, WORK_PAY_PER_HOUR } from '../shared/npcs.js';

const AGENT_URL = process.env.DEEPGRAM_AGENT_URL || 'wss://agent.deepgram.com/v1/agent/converse';
const MAX_HISTORY = 24;

// Must match src/voice/conversation.js (INPUT_RATE / OUTPUT_RATE).
export const INPUT_SAMPLE_RATE = 16000;
export const OUTPUT_SAMPLE_RATE = 24000;

export const SYSTEM_PROMPT =
  'You are Marco, owner of a small trattoria in an Italian village. Speak ONLY Italian, at beginner (A1-A2) level, with short simple sentences. Keep the scene going naturally: greet the player, ask who they are, and offer them a job washing dishes. Never switch to English. If the player seems lost, rephrase more simply, still in Italian. Keep replies under 25 words.';

const GREETING_FIRST = 'Buongiorno! Benvenuto nella mia trattoria. Io sono Marco. E tu, come ti chiami?';
const GREETING_AGAIN = 'Ciao di nuovo! Dimmi pure.';

const COMMON =
  ' Speak ONLY Italian, at beginner (A1-A2) level, with short simple sentences. Never switch to English. If the player seems lost, rephrase more simply, still in Italian. Keep replies under 25 words. Never use emoji.';

const TOWN_FACTS =
  ` Town facts (use them only if useful): Marco's trattoria is in the centre of town, on the square. Anna sells panini and Giuseppe sells fruit at the market stalls on the square. Luca has a kiosk on the beach. Sofia works at the ${HOTEL_NAME}, a small hotel near the square; a room costs ${HOTEL_PRICE} coins (monete). Rosa is the cook in Marco's kitchen.`;

// The browser sends the player's name/country (kept in memory only). Keep it short and harmless.
const clean = (s) => String(s || '').replace(/[\u0000-\u001f<>{}"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
function sanitizeProfile(p) {
  return { name: clean(p?.name), country: clean(p?.country) };
}
// Game context from the browser: only known ids, numbers and booleans get through.
function sanitizeContext(c = {}) {
  const npc = NPCS[c?.npc] ? c.npc : 'marco';
  const num = (v, a, b, d) => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
  const interrupt = INTERRUPTS.find((x) => x.id === c?.interrupt && x.npc === npc) || null;
  return {
    npc,
    coins: Math.floor(num(c?.coins, 0, 99999, 0)),
    hour: num(c?.hour, 0, 24, 12),
    canHost: c?.canHost === true,
    hasJob: c?.hasJob === true,
    interrupt,
  };
}

const fn = (name, description, properties = {}, required = []) => ({
  name, description, parameters: { type: 'object', properties, required }, defer_until_eot: true,
});

function promptFor(profile, ctx) {
  const id = ctx.npc;
  const npc = NPCS[id];
  let p = id === 'marco' ? SYSTEM_PROMPT : `You are ${npc.name}, ${npc.role} in a small seaside town in Italy. ${npc.personality || ''}${COMMON}`;
  if (id === 'marco') p += ' Never use emoji.';
  p += TOWN_FACTS;
  if (profile.name) p += ` The player's name is ${profile.name}; use it when you address them and do not ask for it again.`;
  if (profile.country) p += ` The player comes from ${profile.country}; you may ask about it in simple Italian.`;
  const hh = Math.floor(ctx.hour);
  p += ` It is about ${hh}:00. The player has ${ctx.coins} coins (monete).`;

  if (id === 'marco') {
    p += ctx.hasJob
      ? ' The player already works for you washing dishes and earns ' + WORK_PAY_PER_HOUR + ' coins per hour. If they want to work, tell them to go to the sink (il lavandino) in the kitchen, at the back.'
      : ' When you offer the dishwashing job, or the player accepts it, call the function offer_job. The job pays ' + WORK_PAY_PER_HOUR + ' coins per hour; the sink (il lavandino) is in the kitchen at the back.';
  }
  if (npc.menu) {
    const list = npc.menu.map((m) => `${m.it} (${m.id}) ${m.price} monete`).join(', ');
    p += ` You sell food. Your menu: ${list}. When the player clearly orders one item, call the function sell_food with that item id. The function result says if the player paid. If they do not have enough coins, say kindly that they cannot pay and suggest something cheaper or working for Marco. Never give food for free.`;
  }
  if (npc.hotel) {
    p += ` You rent rooms for ${HOTEL_PRICE} coins per night. When the player asks for a room or a bed, call the function book_room. If the result says they cannot pay, refuse politely: no money, no room. If they pay, say goodnight (buonanotte).`;
  } else if (ctx.canHost) {
    p += ' If the player asks to sleep at your house tonight, you agree kindly and call the function offer_bed, then say goodnight.';
  } else {
    p += ` If the player asks to sleep at your house, refuse politely with a short reason that fits your personality, and suggest the ${HOTEL_NAME} near the square.`;
  }
  if (ctx.interrupt) {
    p += ` Right now the player is washing dishes in the trattoria kitchen. You have just said to them: "${ctx.interrupt.line}" ${ctx.interrupt.note} Wait for their answer, reply in one short sentence, then tell them to go back to work (for example "Bene, torna al lavoro!").`;
  }
  return p;
}

function functionsFor(ctx) {
  const npc = NPCS[ctx.npc];
  const list = [];
  if (ctx.npc === 'marco' && !ctx.hasJob) list.push(fn('offer_job', 'Call when you offer the player the dishwashing job or they accept it.'));
  if (npc.menu)
    list.push(fn('sell_food', 'Sell one food item to the player. Returns whether they could pay.', {
      item: { type: 'string', enum: npc.menu.map((m) => m.id), description: 'The id of the item the player ordered.' },
    }, ['item']));
  if (npc.hotel) list.push(fn('book_room', `Rent the player a room for tonight (${HOTEL_PRICE} coins). Returns whether they could pay.`));
  else if (ctx.canHost) list.push(fn('offer_bed', 'Call when you agree that the player can sleep at your house tonight.'));
  return list;
}

function greetingFor(profile, ctx, again) {
  if (ctx.interrupt) return ctx.interrupt.line;
  if (ctx.npc === 'marco') return again ? GREETING_AGAIN : profile.name ? `Buongiorno, ${profile.name}! Benvenuto nella mia trattoria. Io sono Marco. Come stai?` : GREETING_FIRST;
  const npc = NPCS[ctx.npc];
  if (again) return npc.greetAgain;
  return profile.name ? npc.greetFirst.replace(/^(\S+?)([!.,])/, `$1, ${profile.name}$2`) : npc.greetFirst;
}

function sanitizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_HISTORY)
    .map((m) => ({ type: 'History', role: m.role, content: m.content.slice(0, 1000) }));
}

export function buildSettings(history = [], profileIn = {}, ctxIn = {}) {
  const messages = sanitizeHistory(history);
  const profile = sanitizeProfile(profileIn);
  const ctx = sanitizeContext(ctxIn);
  const think = {
    // Groq-hosted gpt-oss-20b (Apache-2.0 open weights), managed by Deepgram: no extra key needed.
    provider: {
      type: process.env.DEEPGRAM_THINK_PROVIDER || 'groq',
      model: process.env.DEEPGRAM_THINK_MODEL || 'openai/gpt-oss-20b',
      temperature: 0.6,
    },
    prompt: promptFor(profile, ctx),
  };
  const functions = functionsFor(ctx);
  if (functions.length) think.functions = functions;
  const voice = ctx.npc === 'marco' ? process.env.DEEPGRAM_TTS_VOICE || NPCS.marco.voice : NPCS[ctx.npc].voice;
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
      speak: { provider: { type: 'deepgram', model: voice } },
      greeting: greetingFor(profile, ctx, messages.length > 0),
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

  function connectUpstream(history, profile, context) {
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
          sendJson(upstream, buildSettings(history, profile, context));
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
        case 'FunctionCallRequest':
          for (const f of msg.functions || []) console.log(`${tag} function ${f.name}(${f.arguments || ''})${f.client_side ? '' : ' [server-side]'}`);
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
      connectUpstream(msg.history, msg.profile, msg.context);
    } else if (msg.type === 'InjectUserMessage' && ready && upstream?.readyState === WebSocket.OPEN) {
      // typed player turn (used by the debug handle / tests)
      sendJson(upstream, { type: 'InjectUserMessage', content: String(msg.content || '').slice(0, 300) });
    } else if (msg.type === 'FunctionCallResponse' && ready && upstream?.readyState === WebSocket.OPEN) {
      sendJson(upstream, {
        type: 'FunctionCallResponse',
        id: String(msg.id || '').slice(0, 200),
        name: String(msg.name || '').slice(0, 64),
        content: String(msg.content || '').slice(0, 600),
      });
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
