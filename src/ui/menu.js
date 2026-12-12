// Start screen, pause menu and settings (audio devices). Plain DOM, basic styling.
import './ui.css';
import { settings } from '../game/settings.js';
import { listDevices, unlockDeviceLabels, sinkSupported, playTestTone } from '../game/audio.js';

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createMenus({ root, onPlay, onNewGame, onResume, onQuit }) {
  const layer = el('div', 'menu-layer');
  root.appendChild(layer);

  // ---------- title ----------
  const title = el('div', 'menu-card menu-title');
  title.innerHTML = `
    <h1>Trattoria</h1>
    <p class="menu-sub">Impara l'italiano parlando &middot; learn Italian by talking</p>
    <label>Your name <input class="menu-name" type="text" maxlength="40" autocomplete="off" placeholder="e.g. Anna"></label>
    <label>Your country <input class="menu-country" type="text" maxlength="40" autocomplete="off" placeholder="e.g. Poland"></label>
    <p class="menu-note">Only used so the people you meet can talk to you. It is kept in memory for this session and not saved.</p>
    <div class="menu-buttons">
      <button class="menu-btn menu-primary" data-act="play">Play</button>
      <button class="menu-btn" data-act="new" hidden>New game</button>
      <button class="menu-btn" data-act="settings">Settings</button>
    </div>
    <p class="menu-save"></p>`;
  const nameIn = title.querySelector('.menu-name');
  const countryIn = title.querySelector('.menu-country');
  const playBtn = title.querySelector('[data-act=play]');
  const newBtn = title.querySelector('[data-act=new]');
  const saveNote = title.querySelector('.menu-save');

  // ---------- pause ----------
  const pause = el('div', 'menu-card menu-pause', `
    <h2>Paused</h2>
    <div class="menu-buttons menu-col">
      <button class="menu-btn menu-primary" data-act="resume">Resume</button>
      <button class="menu-btn" data-act="settings">Settings</button>
      <button class="menu-btn" data-act="quit">Quit to start screen</button>
    </div>`);

  // ---------- settings ----------
  const set = el('div', 'menu-card menu-settings', `
    <h2>Settings</h2>
    <label>Microphone (input) <select class="set-mic"></select></label>
    <label>Speaker (output) <select class="set-spk"></select></label>
    <p class="set-note" aria-live="polite"></p>
    <div class="menu-buttons">
      <button class="menu-btn" data-act="test">Test speaker</button>
      <button class="menu-btn" data-act="labels" hidden>Allow mic to show device names</button>
      <button class="menu-btn menu-primary" data-act="back">Back</button>
    </div>`);
  const micSel = set.querySelector('.set-mic');
  const spkSel = set.querySelector('.set-spk');
  const setNote = set.querySelector('.set-note');
  const labelsBtn = set.querySelector('[data-act=labels]');

  layer.append(title, pause, set);
  let current = null;
  let settingsFrom = 'title';

  function show(which) {
    current = which;
    layer.classList.toggle('open', !!which);
    title.hidden = which !== 'title';
    pause.hidden = which !== 'pause';
    set.hidden = which !== 'settings';
    if (which === 'settings') refreshDevices();
    if (which === 'title') nameIn.focus({ preventScroll: true });
  }

  function fill(select, devices, saved, fallbackName) {
    select.innerHTML = '';
    select.append(new Option('System default', ''));
    devices.forEach((d, n) => {
      if (d.deviceId === 'default' || d.deviceId === 'communications') return; // duplicates of the real default
      select.append(new Option(d.label || `${fallbackName} ${n + 1}`, d.deviceId));
    });
    select.value = [...select.options].some((o) => o.value === saved) ? saved : '';
  }

  async function refreshDevices() {
    const notes = [];
    try {
      const { inputs, outputs, labelled } = await listDevices();
      fill(micSel, inputs, settings.micId, 'Microphone');
      fill(spkSel, outputs, settings.speakerId, 'Speaker');
      labelsBtn.hidden = labelled || !navigator.mediaDevices?.getUserMedia;
      if (!inputs.length) notes.push('No microphone found.');
      if (!sinkSupported) {
        spkSel.disabled = true;
        notes.push('This browser cannot choose the speaker (setSinkId is not supported), so audio plays on the system default. Chrome and Edge support it.');
      } else if (!outputs.length) {
        notes.push('This browser does not list speakers; audio plays on the system default.');
      }
    } catch (err) {
      notes.push(`Could not list audio devices: ${err.message}`);
    }
    setNote.textContent = notes.join(' ');
  }

  micSel.addEventListener('change', () => settings.set({ micId: micSel.value }));
  spkSel.addEventListener('change', () => settings.set({ speakerId: spkSel.value }));
  navigator.mediaDevices?.addEventListener?.('devicechange', () => current === 'settings' && refreshDevices());

  layer.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'play') onPlay({ name: nameIn.value, country: countryIn.value });
    else if (act === 'new') onNewGame({ name: nameIn.value, country: countryIn.value });
    else if (act === 'resume') onResume();
    else if (act === 'quit') onQuit();
    else if (act === 'settings') { settingsFrom = current; show('settings'); }
    else if (act === 'back') show(settingsFrom);
    else if (act === 'test') {
      try { await playTestTone(); } catch (err) { setNote.textContent = `Could not play a test sound: ${err.message}`; }
    } else if (act === 'labels') {
      try { await unlockDeviceLabels(); } catch (err) { setNote.textContent = `Microphone access was not granted (${err.name}).`; }
      refreshDevices();
    }
  });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') onPlay({ name: nameIn.value, country: countryIn.value }); });
  // keep game keys (WASD, E, Space) out of the form fields
  layer.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); }); // Esc is handled by the game

  return {
    showTitle({ hasSave, saveInfo, urlSeedNote }) {
      newBtn.hidden = !hasSave;
      playBtn.textContent = hasSave ? 'Continue' : 'Play';
      saveNote.textContent = urlSeedNote || saveInfo || '';
      show('title');
    },
    showPause: () => show('pause'),
    showSettingsBack: () => show(settingsFrom),
    hide: () => show(null),
    current: () => current,
    setNameCountry(n, c) { nameIn.value = n || ''; countryIn.value = c || ''; },
  };
}
