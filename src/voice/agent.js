// Browser side of the /api/agent WebSocket (our server proxies it to the Deepgram Voice Agent).

export function connectAgent({ history, profile, context, onEvent, onAudio, onClose }) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/api/agent`);
  ws.binaryType = 'arraybuffer';
  let settingsApplied = false;
  let closed = false;

  ws.onopen = () => ws.send(JSON.stringify({ type: 'Start', history, profile, context }));
  ws.onmessage = (e) => {
    if (typeof e.data !== 'string') return onAudio(e.data);
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    if (msg.type === 'SettingsApplied') settingsApplied = true;
    onEvent(msg);
  };
  ws.onerror = () => {}; // details arrive via onclose
  ws.onclose = (e) => {
    if (closed) return;
    closed = true;
    onClose({ code: e.code, reason: e.reason, everConnected: settingsApplied });
  };

  return {
    isReady: () => settingsApplied && ws.readyState === WebSocket.OPEN,
    sendAudio(int16) {
      if (settingsApplied && ws.readyState === WebSocket.OPEN) ws.send(int16.buffer);
    },
    sendJson(obj) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
    },
    close() {
      closed = true;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close(1000, 'bye');
    },
  };
}
