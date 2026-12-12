// Fireworks AI (OpenAI-compatible) chat completions with an open-weight model.
import { upstreamFetch, UpstreamError } from './http.js';

const URL = 'https://api.fireworks.ai/inference/v1/chat/completions';
// DeepSeek V4.1 Flash: MIT-licensed open weights, served serverless on Fireworks (checked 2026-12-12).
const MODEL = process.env.FIREWORKS_MODEL || 'accounts/fireworks/models/deepseek-v4p1-flash';

export const SYSTEM_PROMPT =
  'You are Marco, owner of a small trattoria in an Italian village. Speak ONLY Italian, at beginner (A1-A2) level, with short simple sentences. Keep the scene going naturally: greet the player, ask who they are, and offer them a job washing dishes. Never switch to English. If the player seems lost, rephrase more simply, still in Italian. Keep replies under 25 words.';

// Models that reject reasoning_effort:"none" (e.g. always-thinking models) are remembered here
// so we only pay the failed request once.
let sendReasoningOff = true;

export function cleanReply(text) {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/i, '') // unterminated thinking block
    .replace(/^\s*(Marco\s*:)\s*/i, '')
    .replace(/^["“«]+|["”»]+$/g, '')
    .trim();
}

export async function chat(messages) {
  const body = {
    model: MODEL,
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...messages],
    temperature: 0.5,
    max_tokens: 120,
  };
  const send = (b) =>
    upstreamFetch('Fireworks LLM', URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.FIREWORKS_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(b),
    }, { keyName: 'FIREWORKS_API_KEY' });

  let res;
  try {
    res = await send(sendReasoningOff ? { ...body, reasoning_effort: 'none' } : body);
  } catch (err) {
    if (!(sendReasoningOff && /error 400/.test(err.message) && /reason/i.test(err.message))) throw err;
    console.warn('[llm] model rejected reasoning_effort:"none"; retrying without it');
    sendReasoningOff = false;
    res = await send(body);
  }
  const data = await res.json();
  const reply = cleanReply(data?.choices?.[0]?.message?.content);
  if (!reply) throw new UpstreamError(`Fireworks LLM returned an empty reply (finish_reason=${data?.choices?.[0]?.finish_reason})`, 'empty_reply');
  return reply;
}
