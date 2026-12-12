// Push-to-talk recorder around getUserMedia + MediaRecorder.
// The mic stream is kept while the conversation is open (no re-prompt / warm-up per turn)
// and released by release().

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return '';
}

export function micErrorMessage(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Microphone permission denied. Allow mic access for this site (needs localhost or https) and try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No microphone found. Plug one in and try again.';
    case 'NotReadableError':
      return 'Microphone is busy or unavailable (used by another app?).';
    default:
      return err?.message || 'Could not start the microphone.';
  }
}

export function createRecorder() {
  let stream = null;
  let pending = null; // in-flight getUserMedia
  let epoch = 0; // bumped by release() so a late stream is discarded
  let recorder = null;
  let chunks = [];

  function ensureStream() {
    if (stream && stream.getAudioTracks().some((t) => t.readyState === 'live')) return Promise.resolve(stream);
    if (pending) return pending;
    if (!navigator.mediaDevices?.getUserMedia) {
      const e = new Error('Microphone needs a secure context: open the game on http://localhost or https.');
      e.name = 'SecurityError';
      return Promise.reject(e);
    }
    const my = epoch;
    pending = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(
      (s) => {
        if (my !== epoch) {
          s.getTracks().forEach((t) => t.stop());
          throw Object.assign(new Error('Conversation closed'), { name: 'AbortError' });
        }
        pending = null;
        stream = s;
        return s;
      },
      (err) => {
        if (my === epoch) pending = null;
        throw err;
      }
    );
    return pending;
  }

  return {
    warmUp: () => ensureStream(),
    async start() {
      const s = await ensureStream();
      if (typeof MediaRecorder === 'undefined') throw new Error('This browser does not support audio recording (MediaRecorder).');
      const mimeType = pickMimeType();
      recorder = new MediaRecorder(s, mimeType ? { mimeType } : undefined);
      chunks = [];
      recorder.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
      recorder.start();
    },
    /** Stops recording; resolves to a Blob (possibly empty). */
    stop() {
      return new Promise((resolve) => {
        const r = recorder;
        const parts = chunks;
        recorder = null;
        if (!r || r.state === 'inactive') return resolve(null);
        r.onstop = () => resolve(new Blob(parts, { type: r.mimeType || 'audio/webm' }));
        r.stop();
      });
    },
    isRecording: () => !!recorder && recorder.state === 'recording',
    release() {
      epoch++;
      pending = null;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      recorder = null;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    },
  };
}
