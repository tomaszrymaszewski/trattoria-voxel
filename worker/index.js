// Cloudflare Worker: serves the built game (dist/) and proxies the /api/agent WebSocket to the
// Deepgram Voice Agent. Same protocol as server/agent.js (the Node server); the Settings message and
// its prompts come from server/prompt.js, shared by both. DEEPGRAM_API_KEY is a Worker secret.
import { buildSettings } from '../server/prompt.js';

const AGENT_URL = 'https://agent.deepgram.com/v1/agent/converse'; // wss:// upgrade, fetch-style URL
const OPEN = 1;

let sessionCounter = 0;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') {
      return Response.json({ ok: true, keys: { DEEPGRAM_API_KEY: !!env.DEEPGRAM_API_KEY } });
    }
    if (url.pathname === '/api/agent') return acceptAgent(request, env);
    return env.ASSETS.fetch(request);
  },
};

function acceptAgent(request, env) {
  if (request.headers.get('Upgrade') !== 'websocket') {
    return new Response('Expected a WebSocket upgrade', { status: 426 });
  }
  const [browser, server] = Object.values(new WebSocketPair());
  server.accept();
  handleSession(server, env);
  return new Response(null, { status: 101, webSocket: browser });
}

const sendJson = (ws, obj) => ws.readyState === OPEN && ws.send(JSON.stringify(obj));

function failClient(client, code, description) {
  sendJson(client, { type: 'Error', code, description });
  // Give the frame a moment to flush before closing.
  setTimeout(() => client.readyState === OPEN && client.close(4000, code), 50);
}

function handleSession(client, env) {
  const tag = `[agent #${++sessionCounter}]`;
  const key = env.DEEPGRAM_API_KEY;
  if (!key) {
    console.warn(`${tag} rejected: DEEPGRAM_API_KEY is not set`);
    return failClient(client, 'MISSING_KEY', 'Server is missing DEEPGRAM_API_KEY. Run `npx wrangler secret put DEEPGRAM_API_KEY`.');
  }

  let upstream = null;
  let started = false;
  let ready = false; // Settings sent: audio may flow upstream

  async function connectUpstream(history, context) {
    let res;
    try {
      res = await fetch(AGENT_URL, { headers: { Upgrade: 'websocket', Authorization: `Token ${key}` } });
    } catch (err) {
      console.error(`${tag} upstream error: ${err.message}`);
      return failClient(client, 'UPSTREAM_ERROR', `Connection to Deepgram failed: ${err.message}`);
    }
    if (!res.webSocket) {
      const body = (await res.text()).replace(/\s+/g, ' ').slice(0, 200);
      let detail = body;
      try { const j = JSON.parse(body); detail = j.err_msg || j.message || detail; } catch { /* not JSON */ }
      const hint = res.status === 401 || res.status === 403 ? ' — check DEEPGRAM_API_KEY' : '';
      const msg = `Deepgram refused the agent connection (${res.status})${hint}: ${detail}`;
      console.error(`${tag} ${msg}`);
      return failClient(client, 'UPSTREAM_REJECTED', msg);
    }

    const ws = res.webSocket;
    ws.accept();
    upstream = ws;
    ws.addEventListener('message', (e) => {
      if (client.readyState !== OPEN) return;
      if (typeof e.data !== 'string') return client.send(e.data); // audio
      let msg = null;
      try { msg = JSON.parse(e.data); } catch { /* forward as-is */ }
      switch (msg?.type) {
        case 'Welcome':
          sendJson(ws, buildSettings(history, context, env));
          ready = true;
          break;
        case 'ConversationText':
          if (msg.role && msg.content) console.log(`${tag} ${msg.role}: "${msg.content}"`);
          break;
        case 'FunctionCallRequest':
          for (const f of msg.functions || []) console.log(`${tag} function ${f.name}(${f.arguments || ''})${f.client_side ? '' : ' [server-side]'}`);
          break;
        case 'Error':
        case 'Warning':
          console.warn(`${tag} ${msg.type} ${msg.code || ''}: ${msg.description || ''}`);
          break;
      }
      client.send(e.data);
    });
    ws.addEventListener('close', (e) => {
      ready = false;
      console.log(`${tag} Deepgram closed (${e.code}${e.reason ? ` ${e.reason}` : ''})`);
      if (client.readyState === OPEN) {
        sendJson(client, { type: 'Closed', code: e.code, description: e.reason || '' });
        client.close(1000, 'upstream closed');
      }
    });
    ws.addEventListener('error', () => {
      if (client.readyState === OPEN) failClient(client, 'UPSTREAM_ERROR', 'Connection to Deepgram failed.');
    });
  }

  // Browser -> Worker. The first JSON message must be {type:"Start", history:[...]}.
  const startTimer = setTimeout(() => {
    if (!started) failClient(client, 'BAD_REQUEST', 'Expected a Start message.');
  }, 5000);

  client.addEventListener('message', (e) => {
    if (typeof e.data !== 'string') { // mic audio (binary linear16)
      if (ready && upstream?.readyState === OPEN) upstream.send(e.data);
      return;
    }
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    const live = ready && upstream?.readyState === OPEN;
    if (msg.type === 'Start' && !started) {
      started = true;
      clearTimeout(startTimer);
      connectUpstream(msg.history, msg.context);
    } else if (msg.type === 'InjectUserMessage' && live) {
      // typed player turn (used by the debug handle / tests)
      sendJson(upstream, { type: 'InjectUserMessage', content: String(msg.content || '').slice(0, 300) });
    } else if (msg.type === 'FunctionCallResponse' && live) {
      sendJson(upstream, {
        type: 'FunctionCallResponse',
        id: String(msg.id || '').slice(0, 200),
        name: String(msg.name || '').slice(0, 64),
        content: String(msg.content || '').slice(0, 600),
      });
    } else if (msg.type === 'KeepAlive' && live) {
      sendJson(upstream, { type: 'KeepAlive' });
    }
  });

  client.addEventListener('close', () => {
    clearTimeout(startTimer);
    if (upstream && upstream.readyState === OPEN) upstream.close(1000, 'client closed');
  });
  client.addEventListener('error', (e) => console.warn(`${tag} client error: ${e.message || e}`));
}
