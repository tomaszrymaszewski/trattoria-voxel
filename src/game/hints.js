// Contextual hints (milestone 5): a small panel that says what to do next in the current situation.
// Pure function of the game situation -> [{ html, kind }], kind: 'do' (action), 'say' (an Italian
// phrase to try), 'need' (hunger / low energy warning).
import { NPCS, HOTEL_NAME, HOTEL_PRICE, WORK_PAY_PER_HOUR, SLEEPY_BELOW } from '../../shared/npcs.js';
import { LOW } from './state.js';

const K = (k) => `<kbd>${k}</kbd>`;

export function computeHints(g) {
  const { state, talkingTo, forced, working, nearSink, nearNpc, nearBed, nearThing, talkedToMarco, questOffer, nearMark } = g;
  const out = [];
  const hungry = state.hunger < LOW, tired = state.tiredness < LOW;
  const cheapest = Math.min(...Object.values(NPCS).flatMap((n) => (n.menu || []).map((m) => m.price)));

  if (talkingTo) {
    const npc = NPCS[talkingTo];
    if (forced) {
      out.push({ kind: 'do', html: `<b>Rispondi!</b> ${npc.name} is talking to you. Hold ${K('Space')} to answer, then you go back to work.` });
      return out;
    }
    out.push({ kind: 'do', html: `Hold ${K('Space')} to speak · ${K('Esc')} to leave` });
    if (questOffer) out.push({ kind: 'say', html: `${npc.name} needs a favour. To help: <i>“Sì, ti aiuto!”</i> · Not now: <i>“No, mi dispiace.”</i>` });
    if (talkingTo === 'marco' && !state.jobOffered) out.push({ kind: 'say', html: `Ask for work: <i>“Hai un lavoro per me?”</i>` });
    if (talkingTo === 'marco' && state.jobOffered && !state.everWorked)
      out.push({ kind: 'do', html: `<b>You got the job!</b> Press ${K('Esc')} to end the conversation, then go to the sink in the kitchen.` });
    if (npc.menu) {
      const list = npc.menu.map((m) => `${m.it.replace(/^(un|una|uno) /, '')} <b>${m.price}</b>`).join(' · ');
      out.push({ kind: 'say', html: `Order: <i>“Vorrei ${npc.menu[0].it}, per favore.”</i><br>${list} monete` });
    }
    const sleepy = state.tiredness < SLEEPY_BELOW;
    if (npc.hotel && !sleepy) out.push({ kind: 'do', html: `You still have energy: rooms are for when you're tired.` });
    else if (npc.hotel) out.push({ kind: 'say', html: `Ask: <i>“Vorrei una camera per stanotte.”</i> (${HOTEL_PRICE} monete)` });
    else if (tired && npc.hostChance > 0) out.push({ kind: 'say', html: `Ask: <i>“Posso dormire a casa tua stanotte?”</i>` });
    return out;
  }

  if (nearBed) {
    out.push({ kind: 'do', html: `Press ${K('E')} to go to bed · <i>Buonanotte!</i>` });
  } else if (working) {
    out.push({ kind: 'do', html: `<b>Washing dishes</b> · time runs fast · ${WORK_PAY_PER_HOUR} coin${WORK_PAY_PER_HOUR === 1 ? "" : "s"} per hour · ${K('E')} to stop` });
  } else if (nearSink && state.jobOffered) {
    out.push({ kind: 'do', html: `Press ${K('E')} to wash dishes (${WORK_PAY_PER_HOUR} coin${WORK_PAY_PER_HOUR === 1 ? "" : "s"} per hour)` });
  } else if (nearSink) {
    out.push({ kind: 'do', html: `This is the dishwashing station. Ask Marco for the job first.` });
  } else if (nearNpc) {
    out.push({ kind: 'do', html: `Press ${K('E')} to talk to <b>${nearNpc.name}</b>${nearMark === '!' ? ': they need a favour' : nearMark === '?' ? ': they are waiting for you' : ''}` });
  } else if (nearThing) {
    out.push({ kind: 'do', html: `Press ${K('E')} to ${nearThing.label}` });
  } else if (state.jobOffered && !state.everWorked) {
    out.push({ kind: 'do', html: `<b>Go to the kitchen</b> and wash dishes: the sink is at the back of the trattoria, left of the bar.` });
  } else if (!state.jobOffered && !talkedToMarco) {
    out.push({ kind: 'do', html: `Go into the trattoria and talk to <b>Marco</b> behind the counter.` });
  } else if (!state.jobOffered) {
    out.push({ kind: 'do', html: `You need coins. Ask <b>Marco</b> in the trattoria for a job.` });
  } else if (!hungry && !tired) {
    out.push({ kind: 'do', html: `Explore the village and the hills. People with a <b>!</b> over their head need a favour (it pays). Drink at the fountain, ring the church bell, fish from the pier, pick grapes and lemons. Wash dishes when you need coins.` });
  }

  if (hungry) {
    const broke = state.coins < cheapest ? ' You need coins first: wash dishes at the trattoria.' : '';
    out.push({
      kind: 'need',
      html: `<b>${state.hunger <= 0 ? 'Ho fame!' : 'Ho fame…'}</b> You're hungry: buy food from Anna or Giuseppe (market stalls on the square), Luca (harbour kiosk) or Marco.${broke}`,
    });
  }
  if (tired) {
    out.push({
      kind: 'need',
      html: `<b>${state.tiredness < LOW * 0.2 ? 'Sono stanchissimo…' : 'Sono stanco…'}</b> Low energy: go to the ${HOTEL_NAME} near the square (${HOTEL_PRICE} coins), or ask someone if you can sleep at their house.`,
    });
  }
  return out;
}
