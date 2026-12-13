// In-game HUD: time of day (milestone 3), coins, hunger and energy (milestone 4).
import './hud.css';
import { clockText, LOW } from '../game/state.js';

const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><g stroke-width="2" stroke-linecap="round"><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></g></svg>';
const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>';

export function createHud(root) {
  const el = document.createElement('div');
  el.className = 'hud';
  el.hidden = true;
  el.innerHTML = `
    <div class="hud-row">
      <div class="hud-clock"><span class="hud-icon"></span><span class="hud-time">08:00</span><span class="hud-day">Day 1</span></div>
      <div class="hud-coins" title="Coins (monete)"><span class="hud-coin"></span><span class="hud-coins-n">0</span></div>
    </div>
    <div class="hud-meter hud-hunger" title="Hunger: drains over the day; eat to fill it">
      <span class="hud-label">Hunger <i>fame</i></span><span class="hud-bar"><span class="hud-fill"></span></span>
    </div>
    <div class="hud-meter hud-tired" title="Energy: drains over the day, faster while working; sleep (or rest on a bench) to fill it">
      <span class="hud-label">Energy <i>energia</i></span><span class="hud-bar"><span class="hud-fill"></span></span>
    </div>
    <div class="hud-hints" aria-live="polite"></div>
    <div class="hud-quests" hidden></div>`;
  root.appendChild(el);
  const toasts = document.createElement('div');
  toasts.className = 'hud-toasts';
  const floats = document.createElement('div');
  floats.className = 'hud-floats';
  root.append(toasts, floats);
  const icon = el.querySelector('.hud-icon');
  const time = el.querySelector('.hud-time');
  const day = el.querySelector('.hud-day');
  const coins = el.querySelector('.hud-coins-n');
  const hungerM = el.querySelector('.hud-hunger'), hungerF = hungerM.querySelector('.hud-fill');
  const tiredM = el.querySelector('.hud-tired'), tiredF = tiredM.querySelector('.hud-fill');
  const hints = el.querySelector('.hud-hints');
  const quests = el.querySelector('.hud-quests');
  let lastQuests = '';
  let lastNight = null, lastHints = '';
  let lastCoins = -1;

  return {
    el,
    show(v) { el.hidden = !v; toasts.hidden = !v; floats.hidden = !v; },
    update(state, night) {
      time.textContent = clockText(state);
      day.textContent = `Day ${state.day}`;
      if (night !== lastNight) { icon.innerHTML = night ? MOON : SUN; icon.classList.toggle('night', night); lastNight = night; }
      if (state.coins !== lastCoins) {
        if (lastCoins >= 0) { coins.parentElement.classList.remove('bump'); void coins.offsetWidth; coins.parentElement.classList.add('bump'); }
        coins.textContent = state.coins;
        lastCoins = state.coins;
      }
      hungerF.style.width = `${state.hunger}%`;
      tiredF.style.width = `${state.tiredness}%`;
      hungerM.classList.toggle('low', state.hunger < LOW);
      tiredM.classList.toggle('low', state.tiredness < LOW);
    },
    // Contextual hints: [{ html, kind: 'do' | 'need' | 'say' }] (see src/game/hints.js)
    setHints(list) {
      const html = list.map((h) => `<div class="hud-hint hint-${h.kind || 'do'}">${h.html}</div>`).join('');
      if (html !== lastHints) { hints.innerHTML = html; lastHints = html; }
    },
    // Quest log: [{ title, en, prog, ready }]
    setQuests(list) {
      const html = list.length
        ? `<div class="hq-head">Favori · quests</div>` + list.map((q) => `<div class="hq${q.ready ? ' ready' : ''}" title="${q.en.replace(/"/g, '&quot;')}"><b>${q.title}</b><span>${q.prog}</span></div>`).join('')
        : '';
      if (html !== lastQuests) { quests.innerHTML = html; quests.hidden = !html; lastQuests = html; }
    },
    toast(html, ms = 2600) {
      const t = document.createElement('div');
      t.className = 'hud-toast';
      t.innerHTML = html;
      toasts.appendChild(t);
      while (toasts.children.length > 3) toasts.firstChild.remove();
      setTimeout(() => t.classList.add('out'), ms);
      setTimeout(() => t.remove(), ms + 500);
    },
    // Small rising label at a screen position (e.g. "+1" coin over the player's head).
    float(x, y, text) {
      const f = document.createElement('div');
      f.className = 'hud-float';
      f.textContent = text;
      f.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      floats.appendChild(f);
      setTimeout(() => f.remove(), 1100);
    },
  };
}
export { LOW };
