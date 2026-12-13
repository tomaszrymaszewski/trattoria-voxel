# Trattoria — learn Italian by talking (voxel game)

A small voxel town by the sea (Vite + Three.js) where you talk **out loud in Italian** with the
people you meet. Everyone answers in simple A1–A2 Italian, with subtitles above their head and a
spoken voice. You work for coins, spend them on food, and find a bed for the night.

## The game so far

- **Start screen:** enter your name and country, then Play (or Continue / New game when there is a
  save) and Settings. Name and country stay in memory for this session only and are passed to the
  NPC prompt, so Marco can greet you by name. They are not saved.
- **Saving:** progress goes to `localStorage`: seed, position, clock, coins, hunger, tiredness, job
  progress and the conversation with each person. It saves every 10 s, on pause and quit, and when the tab is hidden.
- **Settings:** microphone and speaker dropdowns built from `navigator.mediaDevices.enumerateDevices`.
  The chosen mic is used for recording. The chosen speaker is applied with `AudioContext.setSinkId`
  in browsers that support it (Chrome, Edge); elsewhere the menu says so and audio uses the default
  speaker. "Test speaker" plays a short chime.
- **Town:** a seeded 128 × 128 m town. The trattoria sits at the centre with a piazza (fountain,
  benches, market stalls) in front of it. One edge of the map is sea and beach, with a pier.
  Cobbled streets connect the areas, houses face the streets, and the outskirts have fields,
  farmhouses and hills. `?seed=123` picks a world; a different seed gives a different town and
  coast side.
- **Day and night:** one game clock (a day lasts 10 real minutes) drives the sun and moon, sky,
  fog and ambient light. Street lamps, windows and the trattoria lamps glow at night.
- **HUD:** time, coins, a hunger bar and a tiredness meter. Both drain over the day, and tiredness
  drains 1.5× faster while working. Below 30 % a hint appears; when tired you also walk up to 30 %
  slower and the screen edges darken.
- **Hints:** a small panel under the meters always says what to do next ("Press E to talk to Anna",
  "Hold Space to speak", "Go to the kitchen to wash dishes", "You're hungry: buy food", …), with an
  Italian phrase to try when it helps. A marker on screen points at the current goal (Marco, the
  sink, the nearest food, the hotel).
- **Work:** Marco offers you a job washing dishes. When he does, a hint tells you to end the
  conversation and go to the sink in the kitchen; it disappears once you start. Press E at the sink
  to work. Time runs 6× faster while you wash, you earn 5 coins per game hour (the coin counter
  ticks up), and tiredness drains faster. Now and then Rosa (the cook) or Marco talks to you; time
  slows back down and you have to answer before you can get back to work. When and what they ask is
  seeded per day and shift, so it varies but replays the same for the same save. Press E or walk
  away to stop. You stop automatically when too hungry or too tired.
- **Food:** Anna (panini) and Giuseppe (fruit) at the market stalls, Luca at the beach kiosk and
  Marco in the trattoria sell food. Order in Italian; a successful order spends coins and fills the
  hunger bar. Without enough coins they refuse.
- **Sleep:** ask Sofia at the **Hotel Sole** near the square for a room (10 coins; no coins, no
  room), or ask anyone if you can sleep at their house. Each person decides from their personality
  and a seeded roll per day, so some say yes and some refuse. Sleeping fades to black, moves the
  clock to 07:00 the next morning, fills tiredness and lowers hunger a little.
- **People:** Marco and Rosa (trattoria), Anna and Giuseppe (market), Sofia (hotel), Paolo and
  Giulia (square), Luca and Chiara (beach), Franco (farmhouse). Each has a short personality, a job
  and their own Italian voice. They all use the same conversation module and voice pipeline.

## How the voice works

Everything runs on the **Deepgram Voice Agent API**, so **one Deepgram key** is all you need:

```
browser ──(WebSocket /api/agent: mic PCM in, agent events + PCM out)──► Express server
        ◄──────────────────────────────────────────────────────────────  │  adds DEEPGRAM_API_KEY,
                                                                          ▼  builds the Settings message
                                          wss://agent.deepgram.com/v1/agent/converse
                                          listen: nova-3 (it) → think: managed LLM → speak: Aura-2 (it)
```

- **Listen:** Deepgram `nova-3` with `language: "it"`.
- **Think:** `openai/gpt-oss-20b` via the `groq` provider, an **open-weight** model (Apache-2.0)
  that **Deepgram manages** for the agent, so no OpenAI, Groq or Anthropic key is needed. *Not
  Claude.* Override with `DEEPGRAM_THINK_PROVIDER` / `DEEPGRAM_THINK_MODEL`.
- **Speak:** each person has an Aura-2 Italian voice (Marco: `aura-2-dionisio-it`; override his with
  `DEEPGRAM_TTS_VOICE`).
- **People:** `shared/npcs.js` lists every NPC (name, role, personality, voice, menu, how likely
  they are to host you) and the work interruptions. The server builds each prompt from it in
  `server/agent.js`; the browser only sends the NPC id and a little game context (coins, hour,
  whether this NPC will host you today, the interruption id), which the server checks.
- **Game actions** use the agent's client-side function calls: `offer_job` (Marco), `sell_food`,
  `book_room` (hotel) and `offer_bed`. The browser checks coins, applies the effect and answers
  with the result, so the NPC can only hand over food or a room the player actually paid for.
- The NPC speaks first: an Italian `greeting` in the Settings message.
- Audio: the browser captures the mic as 16 kHz linear16 (AudioWorklet) and plays the agent's
  24 kHz linear16 output with gapless Web Audio scheduling. The agent produces all of Marco's audio,
  so there is **no browser `speechSynthesis` fallback** any more.
- Push-to-talk: real mic audio is sent only while Space is held. The rest of the time the browser
  streams silence, which keeps the session alive and lets the agent detect end of speech right after
  you release.
- Each person's conversation history is kept (and saved). If you leave and talk to them again, it
  is replayed to the new agent session as `agent.context`.

## Prerequisites

- Node.js 18+
- A microphone, and a modern browser with AudioWorklet (Chrome, Edge, Firefox, Safari 14.1+)
- A Deepgram API key

## Setup

```bash
npm install
cp .env.example .env
```

Set `DEEPGRAM_API_KEY` in `.env`. Get it from the [Deepgram console](https://console.deepgram.com)
→ API Keys. It is used for every step: listen, think and speak. The server starts without a key;
the game then shows a clear error ("Server is missing DEEPGRAM_API_KEY…") when you talk to someone.
`GET /api/health` shows whether the key is set.

## Run

```bash
npm run dev
```

This starts the API server on port 3001 and Vite on 5173. Vite proxies `/api`, including the
`/api/agent` WebSocket, to the server. Open <http://localhost:5173>; add `?seed=123` for a specific world.
An explicit `?seed=` starts that world; without it, Continue resumes your saved world.

## Controls

| Key | Action |
|---|---|
| W A S D | move |
| E | talk to the person next to you; at the kitchen sink, start or stop washing dishes |
| hold Space | speak (release when done; taps under 300 ms are ignored) |
| Esc | leave the conversation; otherwise open the pause menu (Resume, Settings, Quit to start screen) |

Holding Space while someone is talking interrupts them. When someone talks to you while you work,
Esc only works after you have answered (or after 45 s, or if the mic or connection fails).

## Italian support (verified in Deepgram docs, 2026-12-12)

- **Listen (STT):** Nova-3 supports Italian (`it`), both monolingual and in its multilingual set.
  In the Voice Agent the language goes on `agent.listen.provider.language`, since `agent.language`
  is deprecated. Sources: <https://developers.deepgram.com/docs/models-languages-overview>,
  <https://developers.deepgram.com/docs/configure-voice-agent>
- **Think (LLM):** the Deepgram-managed models need no external credentials and include the
  open-weight `groq` / `openai/gpt-oss-20b` and `nvidia` / `nvidia/nemotron-3.5-lightning-30b-a3b`.
  Italian comes from the prompt; the model is multilingual.
  Source: <https://developers.deepgram.com/docs/voice-agent-llm-models>
- **Speak (TTS):** Aura-2 has 9 Italian voices: masculine `aura-2-dionisio-it`, `aura-2-cesare-it`,
  `aura-2-flavio-it`, `aura-2-elio-it`; feminine `aura-2-livia-it`, `aura-2-melia-it`, `aura-2-maia-it`,
  `aura-2-cinzia-it`, `aura-2-demetra-it`. Source: <https://developers.deepgram.com/docs/tts-models>
- Protocol and events: <https://developers.deepgram.com/reference/voice-agent/voice-agent>

## Troubleshooting

- **Microphone permission denied / never asked:** browsers only allow the mic on secure origins.
  Use `http://localhost:5173` (not your LAN IP) or https, and re-allow the mic in the address-bar
  site settings.
- **"No microphone found":** check the OS input device and that no other app holds it exclusively.
- **"Non ho capito…":** nothing was transcribed. Hold Space a bit longer and speak closer to the mic.
- **"Cannot reach the voice server" / "Disconnected":** make sure `npm run dev` is running, then
  press Space to reconnect.
- **"Deepgram refused the agent connection (401)":** check `DEEPGRAM_API_KEY` in `.env`, then
  restart `npm run dev`.
- **Agent `Error` / `Warning` messages** (e.g. `INVALID_SETTINGS`) are shown on screen and logged
  by the server. If a think model is not enabled for your account, try another managed one with
  `DEEPGRAM_THINK_PROVIDER` / `DEEPGRAM_THINK_MODEL`.
- The server logs per-turn timing: release → user transcript → reply text → first audio.
