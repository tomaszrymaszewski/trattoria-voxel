// Client for POST /api/turn. Throws Error with a user-facing message and a `code`.

function fileExt(mime) {
  if (mime.includes('mp4')) return 'mp4';
  if (mime.includes('ogg')) return 'ogg';
  return 'webm';
}

export async function postTurn({ audio, history, signal }) {
  const form = new FormData();
  form.append('history', JSON.stringify(history));
  if (audio) form.append('audio', audio, `speech.${fileExt(audio.type || '')}`);

  let res;
  try {
    res = await fetch('/api/turn', { method: 'POST', body: form, signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw Object.assign(new Error('Cannot reach the game server. Is `npm run dev` running?'), { code: 'network' });
  }

  let data = null;
  try { data = await res.json(); } catch { /* non-JSON (e.g. proxy error page) */ }
  if (!res.ok || !data) {
    const msg = data?.error || (res.status === 502 || res.status === 504 ? 'Game server is not running (proxy error).' : `Server error ${res.status}.`);
    throw Object.assign(new Error(msg), { code: data?.code || 'server_error' });
  }
  return data;
}
