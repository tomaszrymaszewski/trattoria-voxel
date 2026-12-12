// Owned by task T2 (voice). CONTRACT — keep this exact API:
//
// export function createConversation({ uiRoot }) -> {
//   open(): void            // enter conversation mode (called when player presses E near Marco)
//   close(): void           // leave conversation mode (Esc also closes it internally)
//   isOpen(): boolean       // main loop freezes player movement while true
//   isSpeaking(): boolean   // true while Marco's reply audio is playing (for a talking animation)
//   setAnchor(x, y, visible): void // called every frame with Marco's head position in CSS pixels; subtitles render there
// }
import './voice.css';
import { createRecorder, micErrorMessage } from './recorder.js';
import { postTurn } from './api.js';
import * as tts from './tts.js';

const MIN_HOLD_MS = 300;
const HINT = 'Hold SPACE to speak · Esc to leave';
const STATUS = {
  ready: 'Your turn',
  listening: 'Listening…',
  thinking: 'Marco is thinking…',
  speaking: 'Marco is speaking',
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

export function createConversation({ uiRoot }) {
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
  const history = []; // [{role:'user'|'assistant', content}] — in memory only, sent each turn
  const recorder = createRecorder();
  let pressing = false;
  let pressStart = 0;
  let startPromise = null;
  let turnId = 0;
  let abort = null;
  let errorTimer = 0;
  let hintTimer = 0;

  function setState(s) {
    state = s;
    panel.dataset.state = s;
    statusEl.textContent = STATUS[s] || '';
    marco.classList.toggle('vc-speaking', s === 'speaking');
  }

  function setBubble(b, content, { pending = false } = {}) {
    const p = b.querySelector('p');
    if (pending) p.innerHTML = DOTS;
    else p.textContent = content || '';
    b.hidden = !pending && !content;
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
      hintEl.textContent = HINT;
      hintEl.classList.remove('vc-flash');
    }, 1800);
  }

  // ---------- turns ----------
  async function sendTurn(audio) {
    const id = ++turnId;
    abort?.abort();
    abort = new AbortController();
    setState('thinking');
    if (audio) setBubble(you, '', { pending: true });
    else setBubble(you, '');
    setBubble(marco, '', { pending: !audio });

    try {
      const data = await postTurn({ audio, history, signal: abort.signal });
      if (id !== turnId || !isOpenFlag) return;
      if (data.transcript) history.push({ role: 'user', content: data.transcript });
      history.push({ role: 'assistant', content: data.reply });
      setBubble(you, data.transcript);
      setBubble(marco, data.reply);
      setState('speaking');
      await tts.speak({ text: data.reply, audio: data.ttsFallback ? null : data.audio, audioMime: data.audioMime });
      if (id === turnId && isOpenFlag) setState('ready');
    } catch (err) {
      if (err.name === 'AbortError' || id !== turnId || !isOpenFlag) return;
      console.warn('[voice] turn failed:', err);
      restoreLastExchange();
      showError(err.message || 'Something went wrong. Try again.');
      setState('ready');
    }
  }

  function restoreLastExchange() {
    const lastA = [...history].reverse().find((m) => m.role === 'assistant');
    const idx = lastA ? history.lastIndexOf(lastA) : -1;
    const prevU = idx > 0 && history[idx - 1].role === 'user' ? history[idx - 1] : null;
    setBubble(you, prevU?.content || '');
    setBubble(marco, lastA?.content || '');
  }

  // ---------- push-to-talk ----------
  function startPress() {
    if (state === 'thinking' || pressing) return;
    if (state === 'speaking') { turnId++; tts.stop(); } // barge-in: interrupt Marco
    clearError();
    pressing = true;
    pressStart = performance.now();
    setState('listening');
    startPromise = recorder.start().then(
      () => true,
      (err) => {
        pressing = false;
        if (isOpenFlag && err.name !== 'AbortError') {
          showError(micErrorMessage(err));
          setState('ready');
        }
        return false;
      }
    );
  }

  async function endPress({ discard = false } = {}) {
    if (!pressing) return;
    pressing = false;
    const held = performance.now() - pressStart;
    const started = await startPromise;
    if (!started) return;
    const blob = await recorder.stop();
    if (!isOpenFlag || state !== 'listening') return;
    if (discard) return setState('ready');
    if (held < MIN_HOLD_MS || !blob || blob.size === 0) {
      setState('ready');
      flashHint('Keep holding SPACE while you speak');
      return;
    }
    sendTurn(blob);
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
  function onBlur() {
    if (pressing) endPress({ discard: true });
  }

  // ---------- public API ----------
  function open() {
    if (isOpenFlag) return;
    isOpenFlag = true;
    root.hidden = false;
    clearError();
    setState('ready');
    restoreLastExchange();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    // Ask for mic permission up front (the E press is a user gesture), so the
    // prompt doesn't appear mid push-to-talk.
    recorder.warmUp().catch((err) => isOpenFlag && err.name !== 'AbortError' && showError(micErrorMessage(err)));
    if (history.length === 0) sendTurn(null); // Marco greets first
  }

  function close() {
    if (!isOpenFlag) return;
    isOpenFlag = false;
    turnId++;
    abort?.abort();
    abort = null;
    pressing = false;
    tts.stop();
    recorder.release();
    clearError();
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
    isSpeaking: () => tts.isSpeaking(),
    setAnchor,
  };
}
