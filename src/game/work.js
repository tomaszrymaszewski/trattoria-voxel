// Milestone 5: washing dishes at the trattoria sink. While working, game time runs WORK_SPEED times
// faster and pay accrues per game hour. Every now and then (seeded per day + shift, so it differs
// between shifts but replays the same for the same save) Rosa or Marco talks to the player; time
// drops back to normal until the player has answered.
import { makeRng } from '../world/rng.js';
import { INTERRUPTS, WORK_PAY_PER_HOUR } from '../../shared/npcs.js';
import { REAL_SECONDS_PER_GAME_HOUR, addCoins } from './state.js';

export const WORK_SPEED = 6; // one game hour of dishwashing takes ~4 real seconds
const PLATES_PER_HOUR = 14;
export const STOP_HUNGER = 8; // too hungry / too tired to keep working below these
export const STOP_TIRED = 5;

export function createWork(state) {
  let rng = null;
  let untilInterrupt = 0; // game hours of washing until someone talks to the player
  let payAcc = 0, plateAcc = 0;
  let lastTopic = null;

  function nextGap() {
    return rng.range(1.4, 4.2);
  }

  return {
    start(seed) {
      state.working = true;
      state.everWorked = true;
      state.workSessions += 1;
      rng = makeRng(seed).fork(`work:${state.day}:${state.workSessions}`);
      untilInterrupt = rng.range(0.9, 3.0); // the first one comes a little sooner
    },
    stop() {
      state.working = false;
    },
    // Advance one frame. `talking`: a conversation is open (time runs at normal speed then).
    // Returns { gameDt, coins, interrupt, stop }.
    tick(dt, talking) {
      if (!state.working) return { gameDt: dt, coins: 0 };
      const gameDt = talking ? dt : dt * WORK_SPEED;
      const gh = gameDt / REAL_SECONDS_PER_GAME_HOUR;
      payAcc += gh * WORK_PAY_PER_HOUR;
      const coins = Math.floor(payAcc);
      if (coins) { payAcc -= coins; addCoins(state, coins); }
      if (!talking) {
        plateAcc += gh * PLATES_PER_HOUR;
        const p = Math.floor(plateAcc);
        if (p) { plateAcc -= p; state.plates += p; }
      }
      let interrupt = null;
      if (!talking) {
        untilInterrupt -= gh;
        if (untilInterrupt <= 0) {
          const options = INTERRUPTS.filter((x) => x.id !== lastTopic);
          interrupt = rng.pick(options);
          lastTopic = interrupt.id;
          untilInterrupt = nextGap();
        }
      }
      let stop = null;
      if (state.hunger < STOP_HUNGER) stop = 'hungry';
      else if (state.tiredness < STOP_TIRED) stop = 'tired';
      return { gameDt, coins, interrupt, stop };
    },
  };
}
