// Audio device helpers: list inputs/outputs and route playback to the chosen speaker.
import { settings } from './settings.js';

export const sinkSupported = typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;

export async function listDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return { inputs: [], outputs: [], labelled: false };
  const all = await navigator.mediaDevices.enumerateDevices();
  const pick = (kind) => all.filter((d) => d.kind === kind && d.deviceId !== '');
  const inputs = pick('audioinput');
  const outputs = pick('audiooutput');
  // Labels are blank until the page has had microphone permission once.
  return { inputs, outputs, labelled: all.some((d) => d.label) };
}

// Ask for mic permission once so devices get readable names (stream is released immediately).
export async function unlockDeviceLabels() {
  const s = await navigator.mediaDevices.getUserMedia({ audio: true });
  s.getTracks().forEach((t) => t.stop());
}

// Route an AudioContext to the saved speaker. Returns false when unsupported or the device is gone.
export async function applyOutputDevice(ctx) {
  if (!sinkSupported || !ctx) return false;
  try {
    await ctx.setSinkId(settings.speakerId || '');
    return true;
  } catch (err) {
    console.warn('[audio] setSinkId failed, using default speaker:', err.message);
    try { await ctx.setSinkId(''); } catch { /* ignore */ }
    return false;
  }
}

// Short two-note chime through the selected speaker, so the user can check the setting.
export async function playTestTone() {
  const ctx = new AudioContext();
  await applyOutputDevice(ctx);
  const t0 = ctx.currentTime + 0.02;
  [523.25, 659.25].forEach((f, n) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + n * 0.22);
    g.gain.exponentialRampToValueAtTime(0.25, t0 + n * 0.22 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + n * 0.22 + 0.4);
    o.connect(g).connect(ctx.destination);
    o.start(t0 + n * 0.22);
    o.stop(t0 + n * 0.22 + 0.45);
  });
  setTimeout(() => ctx.close().catch(() => {}), 1200);
}
