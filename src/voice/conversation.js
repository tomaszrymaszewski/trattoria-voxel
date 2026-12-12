// Owned by task T2 (voice). CONTRACT — keep this exact API:
//
// export function createConversation({ uiRoot, getProfile?, onHistory? }) -> {
//   open(): void            // enter conversation mode (called when player presses E near Marco)
//   close(): void           // leave conversation mode (Esc also closes it internally)
//   isOpen(): boolean       // main loop freezes player movement while true
//   isSpeaking(): boolean   // true while Marco's reply audio is playing (for a talking animation)
//   setAnchor(x, y, visible): void // called every frame with Marco's head position in CSS pixels; subtitles render there
//   getHistory() / setHistory(list)  // transcript, for saving and loading
// }
//
// Talks to the Deepgram Voice Agent through our server's /api/agent WebSocket proxy.
// Push-to-talk: real mic audio is streamed only while Space is held; otherwise silence is
// streamed so the agent's end-of-speech detection fires right after release.
import './voice.css';
import { createMic, micErrorMessage } from './mic.js';
import { createPlayer } from './player.js';
import { connectAgent } from './agent.js';
import { applyOutputDevice } from '../game/audio.js';

// Must match server/agent.js (INPUT_SAMPLE_RATE / OUTPUT_SAMPLE_RATE).
const INPUT_RATE = 16000;
const OUTPUT_RATE = 24000;
const CHUNK_SAMPLES = 640; // 40 ms at 16 kHz

const MIN_HOLD_MS = 300;
const NO_TRANSCRIPT_MS = 6000; // release -> no user transcript => "Non ho capito…"
const NO_REPLY_MS = 15000; // user transcript -> no audio => error
const KEEPALIVE_MS = 5000; // only when no audio is flowing (e.g. mic unavailable)
const MAX_HISTORY = 24;

const HINT = 'Hold SPACE to speak · Esc to leave';
const OFFLINE_HINT = 'Press SPACE to reconnect · Esc to leave';
const STATUS = {
  connecting: 'Connecting to Marco…',
  ready: 'Your turn',
  listening: 'Listening…',
  thinking: 'Marco is thinking…',
  speaking: 'Marco is speaking',
  offline: 'Disconnected',
};

const DOTS = '<span class="vc-dots"><i></i><i></i><i></i></span>';
const MIC_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" fill="none" stroke-width="2" stroke-linecap="round"/></svg>';

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

// Optional hooks: getProfile() -> {name, country} for the NPC prompt; onHistory(history) is called
// whenever the transcript changes so the game can save it.
export function createConversation({ uiRoot, getProfile = () => ({}), onHistory = () => {} }) {
  // ---------- DOM ----------
  const root = el('div', 'vc-root');
  root.hidden = true;

  const bubbles = el('div', 'vc-bubbles');
  const you = el('div', 'vc-bubble vc-you', '<span class="vc-label">Tu</span><p></p>');
  const marco = el('div', 'vc-bubble vc-marco', '<span class="vc-label">Marco</span><p></p>');
  bubbles.append(you, marco);

  const panel = el('div', 'vc-panel');
  const indicator = el('div', 'vc-indicator', `<span class="vc-mic">${MIC_SVG}</span>${DOTS}<span class="vc-wave"><i></i><i></i><i></i><i></i></span>`);
  const text = el('div', 'vc-text');
  const statusEl = el('div', 'vc-status');
  const hintEl = el('div', 'vc-hint', HINT);
  text.append(statusEl, hintEl);
  const closeBtn = el('button', 'vc-close', 'Esc');
  closeBtn.type = 'button';
  closeBtn.title = 'Leave conversation';
  closeBtn.tabIndex = -1;
  closeBtn.addEventListener('mousedown', (e) => e.preventDefault()); // never take focus, so Space can't "click" it
  closeBtn.addEventListener('click', () => close());
  panel.append(indicator, text, closeBtn);

  const errorEl = el('div', 'vc-error');
  errorEl.setAttribute('role', 'alert');

  root.append(bubbles, panel, errorEl);
  uiRoot.appendChild(root);

  // ---------- state ----------
  let isOpenFlag = false;
  let state = 'ready';
  const history = []; // [{role, content}] in browser memory; replayed as agent context on reconnect
  let ctx = null; // AudioContext (created on first open, inside the E key gesture)
  let player = null;
  let conn = null;
  let pressing = false;
  let pressStart = 0;
  let live = false; // streaming real mic audio (held >= MIN_HOLD_MS)
  let preBuffer = [];
  let bargedIn = false;
  let dropAgentAudio = false; // after barge-in: ignore the interrupted reply's remaining audio
  let lastRole = null;
  let lastSend = 0;
  let tickTimer = 0;
  let waitTimer = 0;
  let errorTimer = 0;
  let hintTimer = 0;
  const silence = new Int16Array(CHUNK_SAMPLES);

  const mic = createMic({ targetRate: INPUT_RATE, chunkSamples: CHUNK_SAMPLES, onChunk });

  function setState(s) {
    state = s;
    panel.dataset.state = s;
    statusEl.textContent = STATUS[s] || '';
    hintEl.textContent = s === 'offline' ? OFFLINE_HINT : HINT;
    marco.classList.toggle('vc-speaking', s === 'speaking');
  }

  function setBubble(b, content, { pending = false } = {}) {
    const p = b.querySelector('p');
    if (pending) p.innerHTML = DOTS;
    else p.textContent = content || '';
    b.hidden = !pending && !content;
  }

  function restoreLastExchange() {
    let a = -1;
    for (let i = history.length - 1; i >= 0; i--) if (history[i].role === 'assistant') { a = i; break; }
    const u = a > 0 && history[a - 1].role === 'user' ? history[a - 1].content : '';
    setBubble(you, u);
    setBubble(marco, a >= 0 ? history[a].content : '');
  }

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.classList.add('vc-show');
    clearTimeout(errorTimer);
    errorTimer = setTimeout(clearError, 7000);
  }
  function clearError() {
    clearTimeout(errorTimer);
    errorEl.classList.remove('vc-show');
  }

  function flashHint(msg) {
    hintEl.textContent = msg;
    hintEl.classList.add('vc-flash');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => {
      hintEl.textContent = state === 'offline' ? OFFLINE_HINT : HINT;
      hintEl.classList.remove('vc-flash');
    }, 1800);
  }

  function wait(ms, fn) {
    clearTimeout(waitTimer);
    waitTimer = ms ? setTimeout(fn, ms) : 0;
  }

  function pushHistory(role, content) {
    history.push({ role, content });
    if (history.length > MAX_HISTORY * 2) history.splice(0, history.length - MAX_HISTORY);
    onHistory(history);
  }

  // ---------- agent connection ----------
  function connect() {
    setState('connecting');
    lastRole = null;
    dropAgentAudio = false;
    conn = connectAgent({
      history: history.slice(-MAX_HISTORY),
      profile: getProfile(),
      onEvent,
      onAudio,
      onClose: ({ code, reason, everConnected }) => {
        conn = null;
        wait(0);
        if (!isOpenFlag) return;
        player?.stop();
        if (!errorEl.classList.contains('vc-show')) {
          showError(
            everConnected
              ? `Connection to Marco was closed${reason ? `: ${reason}` : ''}.`
              : `Cannot reach the voice server (code ${code}). Is \`npm run dev\` running?`
          );
        }
        pressing = live = false;
        setState('offline');
      },
    });
  }

  function onEvent(msg) {
    if (!isOpenFlag) return;
    switch (msg.type) {
      case 'SettingsApplied':
        setState('thinking'); // Marco's greeting is on its way
        wait(NO_REPLY_MS, () => state === 'thinking' && setState('ready'));
        break;
      case 'UserStartedSpeaking':
        player?.stop(); // agent detected speech and interrupts itself, so we stop too
        break;
      case 'ConversationText': {
        const content = (msg.content || '').trim();
        if (!content) break;
        if (msg.role === 'user') {
          const last = history[history.length - 1];
          if (lastRole === 'user' && last?.role === 'user') {
            last.content += ` ${content}`; // utterance split at a pause into several messages
            onHistory(history);
          } else {
            pushHistory('user', content);
          }
          setBubble(you, history[history.length - 1].content);
          setBubble(marco, '', { pending: true });
          dropAgentAudio = false;
          if (!pressing) setState('thinking');
          wait(NO_REPLY_MS, () => {
            if (state !== 'thinking') return;
            showError('Marco did not answer. Try again.');
            restoreLastExchange();
            setState('ready');
          });
        } else if (msg.role === 'assistant') {
          const last = history[history.length - 1];
          if (lastRole === 'assistant' && last?.role === 'assistant') {
            last.content += ` ${content}`; // reply split into several messages
            onHistory(history);
            setBubble(marco, last.content);
          } else {
            pushHistory('assistant', content);
            setBubble(marco, content);
          }
        }
        lastRole = msg.role;
        break;
      }
      case 'AgentThinking':
        if (!pressing && state !== 'speaking') setState('thinking');
        break;
      case 'Error':
        showError(msg.description || `Voice agent error${msg.code ? ` (${msg.code})` : ''}.`);
        if (state === 'thinking') { restoreLastExchange(); setState('ready'); }
        break;
      case 'Warning':
        console.warn('[voice] agent warning', msg);
        showError(`Warning: ${msg.description || msg.code}`);
        break;
      case 'Closed':
        if (msg.description) showError(`Voice agent closed: ${msg.description}`);
        break;
    }
  }

  function onAudio(buf) {
    if (!isOpenFlag || pressing || dropAgentAudio || !player) return;
    wait(0);
    player.enqueue(buf);
    if (state !== 'speaking') setState('speaking');
  }

  // ---------- mic -> agent ----------
  function onChunk(chunk) {
    if (!conn?.isReady()) return;
    if (pressing) {
      if (live) {
        conn.sendAudio(chunk);
      } else {
        // Hold the first MIN_HOLD_MS back so a quick tap never reaches the agent.
        preBuffer.push(chunk);
        if (performance.now() - pressStart >= MIN_HOLD_MS) {
          live = true;
          for (const c of preBuffer) conn.sendAudio(c);
          preBuffer = [];
        }
      }
    } else {
      conn.sendAudio(silence);
    }
    lastSend = performance.now();
  }

  // ---------- push-to-talk ----------
  function startPress() {
    if (pressing) return;
    if (!conn) { clearError(); connect(); return; } // offline -> reconnect
    if (!conn.isReady()) return; // still connecting
    if (!mic.isActive()) {
      startMic();
      showError('Microphone is not ready yet. Allow mic access, then hold SPACE again.');
      return;
    }
    clearError();
    bargedIn = !!player?.isPlaying();
    if (bargedIn) {
      player.stop();
      dropAgentAudio = true;
    }
    pressing = true;
    pressStart = performance.now();
    live = false;
    preBuffer = [];
    wait(0);
    setState('listening');
  }

  function endPress() {
    if (!pressing) return;
    pressing = false;
    const wasLive = live;
    live = false;
    preBuffer = [];
    if (!wasLive) {
      flashHint('Keep holding SPACE while you speak');
      if (!bargedIn) dropAgentAudio = false;
      setState('ready');
      return;
    }
    conn?.sendJson({ type: 'PttEnd' }); // server-side timing log only
    setBubble(you, '', { pending: true });
    setBubble(marco, '');
    setState('thinking');
    wait(NO_TRANSCRIPT_MS, () => {
      if (state !== 'thinking') return;
      showError('Non ho capito… Riprova!');
      restoreLastExchange();
      setState('ready');
    });
  }

  function startMic() {
    if (!ctx) return;
    mic.start(ctx).catch((err) => {
      if (isOpenFlag && err.name !== 'AbortError') showError(micErrorMessage(err));
    });
  }

  // ---------- keys (only while open) ----------
  function onKeyDown(e) {
    if (!isOpenFlag) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) startPress();
    }
  }
  function onKeyUp(e) {
    if (!isOpenFlag || e.code !== 'Space') return;
    e.preventDefault();
    endPress();
  }
  const onBlur = () => endPress();

  // Speaking -> ready when playback drains; KeepAlive if no audio is flowing.
  function tick() {
    if (!isOpenFlag) return;
    if (state === 'speaking' && !player?.isPlaying()) setState('ready');
    if (conn?.isReady() && performance.now() - lastSend > KEEPALIVE_MS) {
      conn.sendJson({ type: 'KeepAlive' });
      lastSend = performance.now();
    }
  }

  // ---------- public API ----------
  function open() {
    if (isOpenFlag) return;
    isOpenFlag = true;
    root.hidden = false;
    clearError();
    restoreLastExchange();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    try {
      ctx ||= new AudioContext();
      ctx.resume().catch(() => {});
      player ||= createPlayer(ctx, OUTPUT_RATE);
      applyOutputDevice(ctx); // route Marco's voice to the speaker chosen in Settings (if supported)
    } catch (err) {
      showError(`Audio is not available in this browser: ${err.message}`);
    }
    startMic(); // asks for permission now (E press is a user gesture), not mid push-to-talk
    lastSend = performance.now();
    tickTimer = setInterval(tick, 100);
    connect(); // Marco greets first (agent greeting)
  }

  function close() {
    if (!isOpenFlag) return;
    isOpenFlag = false;
    conn?.close();
    conn = null;
    pressing = live = false;
    preBuffer = [];
    player?.stop();
    mic.stop();
    clearInterval(tickTimer);
    wait(0);
    clearError();
    ctx?.suspend().catch(() => {});
    root.hidden = true;
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  }

  // Subtitles follow Marco's head; dock to the top of the screen when he is off-screen.
  const MARGIN = 12;
  function setAnchor(x, y, visible) {
    if (!isOpenFlag) return;
    const w = bubbles.offsetWidth;
    const h = bubbles.offsetHeight;
    const vw = window.innerWidth;
    let left;
    let top;
    if (visible && Number.isFinite(x) && Number.isFinite(y)) {
      left = Math.min(Math.max(x, MARGIN + w / 2), vw - MARGIN - w / 2);
      top = Math.max(y - 14, h + MARGIN);
      top = Math.min(top, window.innerHeight - 110); // stay above the panel
    } else {
      left = vw / 2;
      top = h + MARGIN;
    }
    bubbles.classList.toggle('vc-docked', !visible);
    bubbles.style.transform = `translate(${Math.round(left - w / 2)}px, ${Math.round(top - h)}px)`;
  }

  setState('ready');
  setBubble(you, '');
  setBubble(marco, '');

  return {
    open,
    close,
    isOpen: () => isOpenFlag,
    isSpeaking: () => !!player?.isPlaying(),
    setAnchor,
    getHistory: () => history,
    setHistory(list) {
      history.length = 0;
      for (const m of Array.isArray(list) ? list : [])
        if (m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string') history.push({ role: m.role, content: m.content });
      setBubble(you, '');
      setBubble(marco, '');
    },
  };
}
