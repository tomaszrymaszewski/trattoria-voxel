# Trattoria — learn Italian by talking (voxel game)

A small voxel town by the sea (Vite + Three.js) where you talk **out loud in Italian** with the
people you meet. Everyone answers in simple A1–A2 Italian, with subtitles above their head and a
spoken voice. You work for coins, spend them on food, and find a bed for the night.

## The game so far

- **Start screen:** Play (or Continue / New game when there is a save) and Settings. There is no
  name or country to fill in: nobody in town knows you, so introduce yourself in Italian. Each
  person only learns your name if you tell them.
- **Saving:** progress goes to `localStorage`: seed, position, clock, coins, hunger, energy, job
  progress and the conversation with each person. It saves every 10 s, on pause and quit, and when the tab is hidden.
- **Settings:** microphone and speaker dropdowns built from `navigator.mediaDevices.enumerateDevices`.
  The chosen mic is used for recording. The chosen speaker is applied with `AudioContext.setSinkId`
  in browsers that support it (Chrome, Edge); elsewhere the menu says so and audio uses the default
  speaker. "Test speaker" plays a short chime.
- **Town:** a seeded 256 × 256 m stretch of coast in the style of the Cinque Terre (Manarola). The sea
  is always to the south. Tall, narrow pastel houses are stacked on steep terraces around a ravine,
  with stairs and lanes stepping up from a tiny harbour with boats and a pier. The trattoria and the
  piazza (fountain, benches, market stalls) sit in the middle of the main village. A church sits
  higher up the slope. Two smaller hamlets lie further along the coast, linked by a cliff path and a
  ridge trail through terraced vineyards and lemon groves, with farmhouses in the hills. Crossing
  the map on foot takes a while. `?seed=123` picks a different village. A house or the church
  standing between the camera and you fades out as a whole (screen-door transparency), and terrace
  walls or trees in the way fade in a circle around you. When the town is generated, any pit you
  could drop into but not climb out of is filled in. If you ever get boxed in anyway, the game lifts
  you out after a moment.
- **Day and night:** one game clock (a day lasts 10 real minutes) drives the sun and moon, sky,
  fog and ambient light. Street lamps, windows and the trattoria lamps glow at night.
- **HUD:** time, coins, a hunger bar and an **energy** bar (*energia*). Both drain over the day, and
  energy drains 1.5× faster while working. Below 30 % a hint appears; on low energy you also walk up to
  30 % slower and the screen edges darken.
- **Hints:** a small panel under the meters always says what to do next ("Press E to talk to Anna",
  "Hold Space to speak", "Go to the kitchen to wash dishes", "You're hungry: buy food", …), with an
  Italian phrase to try when it helps. A marker on screen points at the current goal (Marco, the
  sink, the nearest food, the hotel).
- **Work:** Marco offers you a job washing dishes. Press E at the sink in the kitchen to work. Time
  runs 6× faster while you wash, you earn **1 coin per game hour**, and energy drains faster. While
  you work, customers walk into the trattoria, order at the bar from Marco, sit down to eat and leave
  again. Now and then Rosa (the cook) or Marco talks to you, and you have to answer before you can
  get back to work. Press E or walk away to stop. You stop automatically when too hungry or out of
  energy.
- **Food:** Anna (panini) and Giuseppe (fruit) at the market stalls, Luca at the harbour kiosk and
  Marco in the trattoria sell food. Order in Italian; a successful order spends coins and fills the
  hunger bar. Without enough coins they refuse. Food is priced so a long day at the sink only just
  feeds you (about 9–10 hunger per coin; a day of hunger costs about 8–9 coins). Favours (below),
  fishing, grapes and lemons make the difference.
- **Sleep:** only when your energy is low (below 35). Ask Sofia at the **Hotel Sole** for a room
  (5 coins), or ask someone if you can sleep at their house; each person decides from their
  personality and a seeded roll per day. Agreeing doesn't put you to sleep on the spot: press **E**
  next to your host when you're ready ("go to bed"). Walking away cancels it. While you still have
  energy, nobody offers a bed (just mentioning a bed does nothing). Sleeping moves the clock to 07:00,
  fills energy and lowers hunger a little.
- **Town life:** townspeople walk the streets with pathfinding on the town grid. They visit the
  fountain, benches, stalls, viewpoints, the harbour and the church, sit down for a while, and go home
  at night. Now and then one of them walks up to you and starts a conversation ("Scusa, sai che ore
  sono?", "Sei nuovo qui? Come ti chiami?", …).
- **Favours (side quests):** people with a **!** over their head need help, and pay coins for it.
  Rosa wants lemons from the groves, Marco grapes from the vineyards, Luca two fish. Sofia sends a
  letter to Franco's farm, Giuseppe sends fruit to Luca, and Franco sends eggs to Rosa. Paolo's
  ginger cat Briciola is lost in another village, Giulia lost a gold ring on a far-away path, Chiara
  wants you to visit three viewpoints, and Anna wants the church bell rung. The person asks in
  Italian when you talk to them; say yes ("Sì, ti aiuto!") to accept, and up to three can be active
  at once. A **?** marks someone waiting for you. The quest log sits under the hints, and the goal
  marker points at the next step (for lost things, only at a rough area). Progress is saved.
- **Things to do:** each teaches a word or two. Drink at the fountain (*l'acqua*, a bit of energy),
  sit on a bench to rest (you actually sit down, and townspeople do too), admire the viewpoints, ring the church bell, fish from the pier (sometimes
  you catch something to eat), pick grapes in the vineyards and lemons in the groves, look at the boats in the harbour and
  pet the cats.
- **People:** Marco and Rosa (trattoria), Anna and Giuseppe (market), Sofia (hotel), Luca (harbour
  kiosk), and Paolo, Giulia, Chiara and Franco, who wander around town. There are also nameless
  passers-by. Each named person has a short personality, a job and their own Italian voice, and
  they all use the same conversation module and voice pipeline.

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

## Deploy to Cloudflare

The same game also runs as a Cloudflare Worker (`worker/index.js`): the built game is served as static
assets and `/api/agent` is proxied to Deepgram from the Worker. The prompts are shared with the Node
server (`server/prompt.js`).

```bash
npx wrangler login                       # once
npx wrangler secret put DEEPGRAM_API_KEY # paste the key; it is stored as a Worker secret, not in the repo
npm run deploy                           # vite build + wrangler deploy
```

To try the Worker locally first, put the key in `.dev.vars` (`DEEPGRAM_API_KEY=...`, git-ignored) and run
`npm run dev_worker`, then open <http://localhost:8787>.

## Controls

| Key | Action |
|---|---|
| W A S D | move |
| E | talk to the person next to you; at the kitchen sink, start or stop washing dishes; use things around town (fountain, bench, bell, pier, vines, cats); go to bed once someone gave you one |
| Space | jump (gets you up a terrace step or two); in a conversation, hold to speak (taps under 300 ms are ignored) |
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
