# Trattoria — talk to Marco (Italian voice prototype)

A tiny voxel village (Vite + Three.js) where you walk up to **Marco**, the owner of a trattoria,
and talk to him **out loud in Italian**. Marco answers in simple A1–A2 Italian, with subtitles above
his head and a spoken voice.

Voice pipeline per turn (browser → `POST /api/turn` on the local Express server):

1. **Speech-to-text** — Deepgram pre-recorded API, model `nova-3`, `language=it`, `smart_format=true`.
2. **Reply** — Fireworks AI chat completions with an **open-weight** model
   (default `accounts/fireworks/models/deepseek-v4p1-flash`, MIT-licensed weights). *Not Claude.*
3. **Text-to-speech** — Deepgram Aura-2 Italian voice (default `aura-2-dionisio-it`, a male voice).
   If TTS fails, the browser speaks the reply with `speechSynthesis` using the best `it-IT` voice it has.

The server is stateless: the conversation history lives in browser memory and is sent with each turn.

## Prerequisites

- Node.js 18+ (uses built-in `fetch`)
- A microphone, and a browser with `MediaRecorder` (Chrome, Edge, Firefox, Safari 14.1+)
- API keys for Deepgram and Fireworks (below)

## Setup

```bash
npm install
cp .env.example .env
```

Fill in `.env`:

| Variable | Where to get it | Used for |
|---|---|---|
| `DEEPGRAM_API_KEY` | [Deepgram console](https://console.deepgram.com) → API Keys | Step 1 (STT) and step 3 (TTS) |
| `FIREWORKS_API_KEY` | [Fireworks console](https://fireworks.ai/account/api-keys) | Step 2 (Marco's reply) |
| `FIREWORKS_MODEL` *(optional)* | any Fireworks serverless chat model id | override the LLM |
| `DEEPGRAM_TTS_VOICE` *(optional)* | an `aura-2-*-it` voice | override Marco's voice |

The server starts without keys; `/api/turn` then answers with a JSON error that names the missing key,
and the game shows it on screen. `GET /api/health` shows which keys are set.

## Run

```bash
npm run dev
```

This starts the API server on port 3001 and Vite on 5173 (Vite proxies `/api` to the server).
Open <http://localhost:5173> — add `?seed=123` for a specific world.

## Controls

| Key | Action |
|---|---|
| W A S D | move |
| E | talk to Marco (when near him) |
| hold Space | speak (release to send; taps under 300 ms are ignored) |
| Esc | leave the conversation |

Marco greets you first. While he is speaking you can hold Space to interrupt him.

## Italian support (verified in Deepgram docs, 2026-12-12)

- **STT:** Italian (`it`) is supported for pre-recorded audio by `nova-3` (monolingual `language=it`;
  also in its multilingual code-switching set) and by `nova-2`.
  Source: <https://developers.deepgram.com/docs/models-languages-overview>
- **TTS:** Aura-2 has 9 Italian voices (`it-IT`): masculine `aura-2-dionisio-it`, `aura-2-cesare-it`,
  `aura-2-flavio-it`, `aura-2-elio-it`; feminine `aura-2-livia-it`, `aura-2-melia-it`, `aura-2-maia-it`,
  `aura-2-cinzia-it`, `aura-2-demetra-it`.
  Source: <https://developers.deepgram.com/docs/tts-models>

So Deepgram TTS is the primary voice. The browser `speechSynthesis` fallback (`it-IT`) is only used
when Deepgram TTS fails (e.g. no key, network or API error, or audio playback blocked). The response
field `ttsFallback: true` tells you when that happened.

## API

`POST /api/turn` — `multipart/form-data`:

- `audio` *(optional)* — recorded speech (`audio/webm` from Chrome/Firefox, `audio/mp4` from Safari).
  Omit it to get Marco's opening line.
- `history` — JSON array of `{ role: "user" | "assistant", content }`.

Response: `{ transcript, reply, audio /* base64 mp3 or null */, audioMime, ttsFallback }`.
Errors: `{ error, code }` with `code` one of `missing_key`, `empty_transcript` (422), `upstream_error`,
`upstream_unreachable`, `bad_request`. The server logs per-turn timings (`stt`, `llm`, `tts`, `total`).

## Troubleshooting

- **Microphone permission denied / not asked:** browsers only allow the mic on secure origins —
  use `http://localhost:5173` (not your LAN IP) or https. Re-allow it from the address-bar site settings.
- **"No microphone found":** check the OS input device and that no other app holds it exclusively.
- **"Non ho capito…":** the transcript was empty — hold Space a little longer and speak closer to the mic.
- **"Cannot reach the game server":** make sure `npm run dev` is running (it starts both processes).
- **401 errors:** the message says which key to check in `.env`; restart `npm run dev` after editing it.
- **Robotic voice:** you are on the browser fallback; check the server log for the TTS error.
