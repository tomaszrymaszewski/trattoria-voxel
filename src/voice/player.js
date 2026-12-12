// Gapless playback of streamed linear16 (mono, little-endian) PCM chunks through Web Audio.

export function createPlayer(ctx, sampleRate) {
  const sources = new Set();
  let nextTime = 0;
  let carry = null; // odd trailing byte from the previous chunk

  function enqueue(arrayBuffer) {
    let bytes = new Uint8Array(arrayBuffer);
    if (carry) {
      const merged = new Uint8Array(bytes.length + 1);
      merged[0] = carry;
      merged.set(bytes, 1);
      bytes = merged;
      carry = null;
    }
    if (bytes.length % 2) {
      carry = bytes[bytes.length - 1];
      bytes = bytes.subarray(0, bytes.length - 1);
    }
    const n = bytes.length / 2;
    if (!n) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const buf = ctx.createBuffer(1, n, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = view.getInt16(i * 2, true) / 32768;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const now = ctx.currentTime;
    // Small lead when (re)starting so network jitter doesn't cause gaps.
    if (nextTime < now + 0.02) nextTime = now + 0.08;
    src.start(nextTime);
    nextTime += buf.duration;
    sources.add(src);
    src.onended = () => sources.delete(src);
  }

  function stop() {
    for (const s of sources) {
      s.onended = null;
      try { s.stop(); } catch { /* not started */ }
    }
    sources.clear();
    nextTime = 0;
    carry = null;
  }

  return {
    enqueue,
    stop,
    isPlaying: () => sources.size > 0 && ctx.currentTime < nextTime,
  };
}
