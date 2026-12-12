// Plays Marco's reply: server audio (Deepgram Aura-2) or browser speechSynthesis (it-IT) as fallback.

let speaking = false;
let currentAudio = null;
let finishCurrent = null;
let generation = 0;

export const isSpeaking = () => speaking;

// ---- speechSynthesis voice selection (voices load asynchronously in Chrome) ----
let voicePromise = null;
function loadVoices() {
  if (!('speechSynthesis' in window)) return Promise.resolve([]);
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500);
  });
}

function scoreVoice(v) {
  const lang = (v.lang || '').toLowerCase().replace('_', '-');
  if (!lang.startsWith('it')) return -1;
  let s = lang === 'it-it' ? 10 : 5;
  if (/natural|neural|premium|enhanced|online/i.test(v.name)) s += 4;
  if (/google/i.test(v.name)) s += 3;
  if (/luca|diego|cosimo|giorgio|benigno|male|uomo/i.test(v.name)) s += 2; // male fits Marco
  if (v.localService === false) s += 1;
  return s;
}

function bestItalianVoice() {
  voicePromise ||= loadVoices().then((voices) => {
    const ranked = voices.map((v) => [scoreVoice(v), v]).filter(([s]) => s >= 0).sort((a, b) => b[0] - a[0]);
    return ranked[0]?.[1] || null;
  });
  return voicePromise;
}

if (typeof window !== 'undefined') bestItalianVoice(); // warm up

// ---- playback ----
function track(promiseFactory) {
  stop();
  speaking = true;
  const gen = ++generation;
  return new Promise((resolve) => {
    let finished = false;
    finishCurrent = () => {
      if (finished) return;
      finished = true;
      speaking = false;
      currentAudio = null;
      finishCurrent = null;
      resolve();
    };
    promiseFactory(finishCurrent, () => gen === generation && !finished);
  });
}

function speakWithBrowser(text, done, isCurrent) {
  if (!('speechSynthesis' in window)) return done();
  bestItalianVoice().then((voice) => {
    if (!isCurrent()) return; // stopped while voices were loading
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang || 'it-IT';
    if (voice) u.voice = voice;
    u.rate = 0.92; // a bit slower for learners
    u.onend = done;
    u.onerror = done;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    // Safety net: some browsers never fire onend.
    setTimeout(done, 3000 + text.length * 120);
  });
}

/** Speak a reply. Resolves when finished (or failed). Never rejects. */
export function speak({ text, audio, audioMime }) {
  return track((done, isCurrent) => {
    if (!audio) return speakWithBrowser(text, done, isCurrent);
    const el = new Audio(`data:${audioMime || 'audio/mpeg'};base64,${audio}`);
    currentAudio = el;
    el.onended = done;
    el.onerror = () => { if (currentAudio === el) { currentAudio = null; speakWithBrowser(text, done, isCurrent); } };
    el.play().catch((err) => {
      console.warn('[voice] audio playback failed, using speechSynthesis', err);
      if (currentAudio === el) { currentAudio = null; speakWithBrowser(text, done, isCurrent); }
    });
  });
}

export function stop() {
  if (currentAudio) {
    currentAudio.onended = currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio = null;
  }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  finishCurrent?.();
}
