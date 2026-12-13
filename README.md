# Trattoria — learn Italian by talking (voxel game)

A small voxel town by the sea (Vite + Three.js) where you talk **out loud in Italian** with the
people you meet. Marco, the owner of the trattoria in the middle of town, answers in simple A1–A2
Italian, with subtitles above his head and a spoken voice.

## The game so far

- **Start screen:** enter your name and country, then Play (or Continue / New game when there is a
  save) and Settings. Name and country stay in memory for this session only and are passed to the
  NPC prompt, so Marco can greet you by name. They are not saved.
- **Saving:** progress goes to `localStorage`: seed, position, clock, coins, hunger, tiredness and
  the conversation with Marco. It saves every 10 s, on pause and quit, and when the tab is hidden.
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
- **Coming next:** work (the only way to earn coins), and food and lodging to spend them on.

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
  that **Deepgram manages** for the agent, so no OpenAI, Groq or Anthropic key is needed. It uses the
  Marco system prompt in `server/agent.js`. *Not Claude.* Override with `DEEPGRAM_THINK_PROVIDER` /
  `DEEPGRAM_THINK_MODEL`.
- **Speak:** Aura-2 Italian voice `aura-2-dionisio-it` (male). Override with `DEEPGRAM_TTS_VOICE`.
- Marco speaks first: an Italian `greeting` in the Settings message.
- Audio: the browser captures the mic as 16 kHz linear16 (AudioWorklet) and plays the agent's
  24 kHz linear16 output with gapless Web Audio scheduling. The agent produces all of Marco's audio,
  so there is **no browser `speechSynthesis` fallback** any more.
- Push-to-talk: real mic audio is sent only while Space is held. The rest of the time the browser
  streams silence, which keeps the session alive and lets the agent detect end of speech right after
  you release.
- The conversation history lives in browser memory. If you leave and talk to Marco again, it is
  replayed to the new agent session as `agent.context`.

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
the game then shows a clear error ("Server is missing DEEPGRAM_API_KEY…") when you talk to Marco.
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
| E | talk to Marco (when near him) |
| hold Space | speak (release when done; taps under 300 ms are ignored) |
| Esc | leave the conversation; otherwise open the pause menu (Resume, Settings, Quit to start screen) |

Holding Space while Marco is talking interrupts him.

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
