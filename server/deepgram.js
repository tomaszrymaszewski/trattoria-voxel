// Deepgram pre-recorded STT (nova-3, Italian) and Aura-2 TTS (Italian voice).
// Docs checked 2026-12-12:
//   STT languages: https://developers.deepgram.com/docs/models-languages-overview  (nova-3: language=it)
//   TTS voices:    https://developers.deepgram.com/docs/tts-models                 (aura-2-*-it voices)
import { upstreamFetch, UpstreamError } from './http.js';

const API = 'https://api.deepgram.com/v1';
const STT_MODEL = process.env.DEEPGRAM_STT_MODEL || 'nova-3';
const TTS_VOICE = process.env.DEEPGRAM_TTS_VOICE || 'aura-2-dionisio-it';

const auth = () => ({ Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` });

export async function transcribe(buffer, mimetype) {
  const params = new URLSearchParams({ model: STT_MODEL, language: 'it', smart_format: 'true' });
  // Browser sends e.g. "audio/webm;codecs=opus" (Chrome/Firefox) or "audio/mp4" (Safari).
  const contentType = (mimetype || 'application/octet-stream').split(';')[0].trim();
  const res = await upstreamFetch('Deepgram STT', `${API}/listen?${params}`, {
    method: 'POST',
    headers: { ...auth(), 'Content-Type': contentType },
    body: buffer,
  }, { keyName: 'DEEPGRAM_API_KEY' });
  const data = await res.json();
  return (data?.results?.channels?.[0]?.alternatives?.[0]?.transcript || '').trim();
}

export async function synthesize(text) {
  const params = new URLSearchParams({ model: TTS_VOICE, encoding: 'mp3' });
  const res = await upstreamFetch('Deepgram TTS', `${API}/speak?${params}`, {
    method: 'POST',
    headers: { ...auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  }, { keyName: 'DEEPGRAM_API_KEY' });
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new UpstreamError('Deepgram TTS returned empty audio', 'upstream_error');
  return { buffer, mime: 'audio/mpeg' };
}
