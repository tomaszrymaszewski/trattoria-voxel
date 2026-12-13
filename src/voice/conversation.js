// One shared conversation module for every NPC.
//
// export function createConversation({ uiRoot, getProfile?, getContext?, onFunction?, onAssistantText?, onHistory? }) -> {
//   open(npc, { forced }?): void  // npc = { id, name }; forced = the NPC spoke first and the player must answer
//   close(): void                 // leave conversation mode (Esc also closes it internally)
//   isOpen(): boolean             // main loop freezes player movement while true
//   current(): npc | null
//   isSpeaking(): boolean         // true while the NPC's reply audio is playing (for a talking animation)
//   setAnchor(x, y, visible): void // called every frame with the NPC's head position in CSS pixels; subtitles render there
//   closeAfterReply(cb): void     // close once the NPC has finished its current reply, then call cb
//   getHistories() / setHistories(obj) // transcripts per NPC id, for saving and loading
// }
//
// The agent can call client-side functions (sell_food, book_room, offer_bed, offer_job); they are
// answered through onFunction(npcId, name, args) -> string, which the game uses to apply effects.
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
const FORCED_HINT = 'Hold SPACE to answer';
const OFFLINE_HINT = 'Press SPACE to reconnect · Esc to leave';
const FORCED_MAX_MS = 45000; // a forced conversation can always be left after this long
const STATUS = {
  connecting: (n) => `Connecting to ${n}…`,
  ready: () => 'Your turn',
  listening: () => 'Listening…',
  thinking: (n) => `${n} is thinking…`,
  speaking: (n) => `${n} is speaking`,
  offline: () => 'Disconnected',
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
export function createConversation({
  uiRoot,
  getProfile = () => ({}),
  getContext = () => ({}),
  onFunction = () => 'ok',
  onAssistantText = () => {},
  onHistory = () => {},
}) {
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
  const histories = {}; // npc id -> [{role, content}]; replayed as agent context on reconnect
  let npc = { id: 'marco', name: 'Marco' };
  let history = []; // the current NPC's transcript
  let forced = false; // the NPC spoke first (work interruption): the player has to answer
  let answered = false; // forced: the player answered and the NPC replied
  let userSinceOpen = false;
  let openedAt = 0;
  let hadTrouble = false; // an error/offline happened: never trap the player in a forced talk
  let pendingClose = null; // { cb, t, sawAudio, quietSince }
  let autoCloseAt = 0;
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
    statusEl.textContent = STATUS[s] ? STATUS[s](npc.name) : '';
    hintEl.textContent = baseHint();
    marco.classList.toggle('vc-speaking', s === 'speaking');
  }

  function baseHint() {
    return state === 'offline' ? OFFLINE_HINT : forced && !answered ? FORCED_HINT : HINT;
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
    hadTrouble = true;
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
      hintEl.textContent = baseHint();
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
      context: { ...getContext(npc.id), npc: npc.id },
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
              ? `Connection to ${npc.name} was closed${reason ? `: ${reason}` : ''}.`
              : `Cannot reach the voice server (code ${code}). Is \`npm run dev\` running?`
          );
        }
        pressing = live = false;
        hadTrouble = true;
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
          userSinceOpen = true;
          setBubble(you, history[history.length - 1].content);
          setBubble(marco, '', { pending: true });
          dropAgentAudio = false;
          if (!pressing) setState('thinking');
          wait(NO_REPLY_MS, () => {
            if (state !== 'thinking') return;
            showError(`${npc.name} did not answer. Try again.`);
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
          if (forced && userSinceOpen && !answered) { answered = true; hintEl.textContent = baseHint(); }
          onAssistantText(npc.id, content);
        }
        lastRole = msg.role;
        break;
      }
      case 'FunctionCallRequest':
        for (const f of msg.functions || []) {
          if (!f.client_side) continue;
          let args = {};
          try { args = f.arguments ? JSON.parse(f.arguments) : {}; } catch { /* keep {} */ }
          let content;
          try { content = onFunction(npc.id, f.name, args); } catch (err) { content = `error: ${err.message}`; }
          conn?.sendJson({ type: 'FunctionCallResponse', id: f.id, name: f.name, content: String(content ?? 'ok') });
        }
        break;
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
    if (pendingClose) pendingClose.sawAudio = true;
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
      if (forced && !answered && !hadTrouble && performance.now() - openedAt < FORCED_MAX_MS) {
        flashHint(`Rispondi! ${npc.name} is waiting: hold SPACE to answer`);
        return;
      }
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
    const now = performance.now();
    if (state === 'speaking' && !player?.isPlaying()) setState('ready');
    // a forced exchange closes itself once the NPC has answered (back to work)
    if (forced && answered && state === 'ready' && !pressing) {
      autoCloseAt ||= now + 1500;
      if (now >= autoCloseAt) return close();
    } else autoCloseAt = 0;
    if (pendingClose) {
      const quiet = !player?.isPlaying() && state !== 'thinking' && !pressing;
      if (!quiet) pendingClose.quietSince = 0;
      else pendingClose.quietSince ||= now;
      if ((pendingClose.sawAudio && quiet && now - pendingClose.quietSince > 1200) || now - pendingClose.t > 15000) return close();
    }
    if (conn?.isReady() && performance.now() - lastSend > KEEPALIVE_MS) {
      conn.sendJson({ type: 'KeepAlive' });
      lastSend = performance.now();
    }
  }

  // ---------- public API ----------
  function open(who = { id: 'marco', name: 'Marco' }, opts = {}) {
    if (isOpenFlag) return;
    isOpenFlag = true;
    npc = who;
    history = histories[npc.id] ||= [];
    forced = !!opts.forced;
    answered = false;
    userSinceOpen = false;
    hadTrouble = false;
    autoCloseAt = 0;
    pendingClose = null;
    openedAt = performance.now();
    marco.querySelector('.vc-label').textContent = npc.name;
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
    connect(); // the NPC greets first (agent greeting)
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
    if (pendingClose) {
      const { cb } = pendingClose;
      pendingClose = null;
      cb();
    }
  }

  // Subtitles follow the NPC's head; dock to the top of the screen when he is off-screen.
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
    current: () => (isOpenFlag ? npc : null),
    isForced: () => isOpenFlag && forced,
    isSpeaking: () => !!player?.isPlaying(),
    setAnchor,
    closeAfterReply(cb) {
      if (!isOpenFlag) return cb();
      pendingClose = { cb, t: performance.now(), sawAudio: false, quietSince: 0 };
    },
    debugSay(text) { conn?.sendJson({ type: 'InjectUserMessage', content: String(text) }); },
    getHistories: () => histories,
    setHistories(obj) {
      for (const k of Object.keys(histories)) delete histories[k];
      for (const [id, list] of Object.entries(obj && typeof obj === 'object' ? obj : {})) {
        if (!Array.isArray(list)) continue;
        histories[id] = list
          .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
          .map((m) => ({ role: m.role, content: m.content }));
      }
      history = histories[npc.id] ||= [];
      setBubble(you, '');
      setBubble(marco, '');
    },
  };
}
