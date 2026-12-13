import { WebSocket } from 'ws';
const ws = new WebSocket('ws://localhost:8787/api/agent');
const seen = {};
let bytes = 0;
ws.on('open', () => ws.send(JSON.stringify({ type: 'Start', history: [], context: { npc: 'marco', energy: 80, coins: 20, hour: 12 } })));
ws.on('message', (data, isBinary) => {
  if (isBinary) { bytes += data.length; return; }
  const m = JSON.parse(data.toString());
  seen[m.type] = (seen[m.type] || 0) + 1;
  if (m.type === 'SettingsApplied' || m.type === 'Error') console.log('event', m.type, m.description || '');
});
ws.on('close', (code, reason) => console.log('closed', code, reason.toString()));
setTimeout(() => {
  console.log('event counts', JSON.stringify(seen), 'audio bytes', bytes);
  ws.close();
}, 12000);
