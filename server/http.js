// Small fetch helper: timeout + readable upstream errors (status + body excerpt).
export class UpstreamError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function excerpt(body) {
  try {
    const j = JSON.parse(body);
    const msg = j?.error?.message || j?.err_msg || j?.message || (typeof j?.error === 'string' && j.error);
    if (msg) return String(msg).slice(0, 300);
  } catch { /* not JSON */ }
  return body.replace(/\s+/g, ' ').slice(0, 300);
}

export async function upstreamFetch(service, url, options, { keyName, timeoutMs = 20000 } = {}) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const why = err.name === 'TimeoutError' ? `timed out after ${timeoutMs / 1000}s` : err.message;
    throw new UpstreamError(`${service} request failed: ${why}`, 'upstream_unreachable');
  }
  if (!res.ok) {
    const body = excerpt(await res.text().catch(() => ''));
    const hint = (res.status === 401 || res.status === 403) && keyName ? ` (check ${keyName} in .env)` : '';
    throw new UpstreamError(`${service} error ${res.status}${hint}: ${body || res.statusText}`, 'upstream_error');
  }
  return res;
}
