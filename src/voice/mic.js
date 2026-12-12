// Microphone capture -> mono linear16 PCM at a fixed rate, via an AudioWorklet.
import { settings } from '../game/settings.js';
// Emits fixed-size Int16Array chunks continuously (driven by the audio clock) while started.

const WORKLET = `
class PcmCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { targetRate, chunkSamples } = options.processorOptions;
    this.ratio = sampleRate / targetRate;  // e.g. 48000 / 16000 = 3
    this.size = chunkSamples;
    this.out = new Int16Array(this.size);
    this.n = 0; this.acc = 0; this.accN = 0; this.pos = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      // box-filter decimation: average the input samples that fall into each output sample
      this.acc += ch[i]; this.accN++; this.pos += 1;
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio;
        let v = this.acc / this.accN;
        this.acc = 0; this.accN = 0;
        v = v < -1 ? -1 : v > 1 ? 1 : v;
        this.out[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        if (this.n === this.size) {
          this.port.postMessage(this.out.buffer, [this.out.buffer]);
          this.out = new Int16Array(this.size);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('pcm-capture', PcmCapture);
`;

const workletLoaded = new WeakMap(); // AudioContext -> Promise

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
      return `Could not start the microphone${err?.message ? ` (${err.message})` : ''}. Check that mic access is allowed for this site.`;
  }
}

export function createMic({ targetRate, chunkSamples, onChunk }) {
  let stream = null;
  let source = null;
  let node = null;
  let sink = null;
  let pending = null;
  let epoch = 0;

  async function start(ctx) {
    if (node) return;
    if (pending) return pending;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw Object.assign(new Error('Microphone needs a secure context: open the game on http://localhost or https.'), { name: 'SecurityError' });
    }
    if (!ctx.audioWorklet) throw new Error('This browser does not support AudioWorklet (needed for the microphone).');
    const my = epoch;
    pending = (async () => {
      const base = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
      let s;
      try {
        s = await navigator.mediaDevices.getUserMedia({
          audio: settings.micId ? { ...base, deviceId: { exact: settings.micId } } : base,
        });
      } catch (err) {
        // The saved microphone is unplugged: fall back to the system default instead of failing.
        if (settings.micId && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
          console.warn('[mic] saved microphone not available, using default');
          s = await navigator.mediaDevices.getUserMedia({ audio: base });
        } else throw err;
      }
      try {
        if (!workletLoaded.has(ctx)) {
          const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
          workletLoaded.set(ctx, ctx.audioWorklet.addModule(url));
        }
        await workletLoaded.get(ctx);
      } catch (err) {
        s.getTracks().forEach((t) => t.stop());
        throw err;
      }
      if (my !== epoch) {
        s.getTracks().forEach((t) => t.stop());
        throw Object.assign(new Error('Microphone stopped'), { name: 'AbortError' });
      }
      stream = s;
      source = ctx.createMediaStreamSource(s);
      node = new AudioWorkletNode(ctx, 'pcm-capture', { processorOptions: { targetRate, chunkSamples } });
      node.port.onmessage = (e) => onChunk(new Int16Array(e.data));
      sink = ctx.createGain();
      sink.gain.value = 0; // keep the graph pulled without hearing yourself
      source.connect(node);
      node.connect(sink);
      sink.connect(ctx.destination);
    })();
    try {
      await pending;
    } finally {
      if (my === epoch) pending = null;
    }
  }

  function stop() {
    epoch++;
    pending = null;
    if (node) node.port.onmessage = null;
    source?.disconnect();
    node?.disconnect();
    sink?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    stream = source = node = sink = null;
  }

  return { start, stop, isActive: () => !!node };
}
