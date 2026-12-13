var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// shared/npcs.js
var WORK_PAY_PER_HOUR = 1;
var HOTEL_NAME = "Hotel Sole";
var HOTEL_PRICE = 5;
var SLEEPY_BELOW = 35;
var NPCS = {
  marco: {
    name: "Marco",
    voice: "aura-2-dionisio-it",
    role: "owner of the trattoria",
    hostChance: 0.5,
    menu: [
      { id: "pasta", it: "un piatto di pasta", price: 5, hunger: 45 },
      { id: "bruschetta", it: "una bruschetta", price: 2, hunger: 18 }
    ]
  },
  rosa: {
    name: "Rosa",
    voice: "aura-2-cinzia-it",
    role: "the cook in Marco's trattoria kitchen",
    personality: "You are a warm, chatty grandmother type who loves feeding people and asks lots of small questions.",
    hostChance: 0.75,
    greetFirst: "Ciao! Io sono Rosa, la cuoca. Benvenuto in cucina! Come ti chiami?",
    greetAgain: "Eccoti! Tutto bene?"
  },
  anna: {
    name: "Anna",
    voice: "aura-2-livia-it",
    role: "who runs the panini stall on the town square",
    personality: "You are cheerful and quick, proud of your bread, and you like to joke a little.",
    hostChance: 0.45,
    greetFirst: "Ciao! Panini freschi! Cosa desideri?",
    greetAgain: "Ciao di nuovo! Hai fame?",
    menu: [
      { id: "panino", it: "un panino", price: 3, hunger: 30 },
      { id: "focaccia", it: "una focaccia", price: 2, hunger: 20 },
      { id: "cannolo", it: "un cannolo", price: 2, hunger: 14 }
    ]
  },
  giuseppe: {
    name: "Giuseppe",
    voice: "aura-2-elio-it",
    role: "who sells fruit at a market stall on the town square",
    personality: "You are a little grumpy but kind underneath, and you love your peaches.",
    hostChance: 0.25,
    greetFirst: "Buongiorno. Frutta buona, frutta fresca. Vuoi qualcosa?",
    greetAgain: "Ah, sei tu. Vuoi della frutta?",
    menu: [
      { id: "mela", it: "una mela", price: 1, hunger: 8 },
      { id: "pesca", it: "una pesca", price: 1, hunger: 9 },
      { id: "cestino", it: "un cestino di frutta", price: 3, hunger: 27 }
    ]
  },
  luca: {
    name: "Luca",
    voice: "aura-2-elio-it",
    role: "who runs the little kiosk (chiosco) on the beach",
    personality: "You are young, relaxed and friendly, you love the sea and surfing.",
    hostChance: 0.6,
    greetFirst: "Ehi, ciao! Benvenuto al chiosco. Gelato? Pizzetta?",
    greetAgain: "Ciao amico! Cosa prendi?",
    menu: [
      { id: "gelato", it: "un gelato", price: 2, hunger: 12 },
      { id: "pizzetta", it: "una pizzetta", price: 3, hunger: 26 },
      { id: "granita", it: "una granita", price: 1, hunger: 7 }
    ]
  },
  sofia: {
    name: "Sofia",
    voice: "aura-2-melia-it",
    role: `the receptionist of the ${HOTEL_NAME}, the small hotel near the square`,
    personality: "You are polite, calm and professional.",
    hostChance: 0,
    hotel: true,
    greetFirst: `Buonasera! Benvenuto all'${HOTEL_NAME}. Posso aiutarti?`,
    greetAgain: `Ciao! Ti serve una camera?`
  },
  paolo: {
    name: "Paolo",
    voice: "aura-2-cesare-it",
    role: "a retired fisherman who sits in the town square",
    personality: "You are old, slow and funny; you love telling short stories about the sea.",
    hostChance: 0.55,
    greetFirst: "Oh, ciao giovane! Che bella giornata, eh?",
    greetAgain: "Ancora tu! Siediti un po'."
  },
  giulia: {
    name: "Giulia",
    voice: "aura-2-maia-it",
    role: "a student who spends time by the fountain in the square",
    personality: "You are curious and energetic, a bit careful with strangers, and you love music.",
    hostChance: 0.2,
    greetFirst: "Ciao! Sei nuovo qui, vero?",
    greetAgain: "Ciao! Come va?"
  },
  chiara: {
    name: "Chiara",
    voice: "aura-2-demetra-it",
    role: "a painter relaxing on the beach",
    personality: "You are calm, gentle and dreamy; you love colours and the light on the sea.",
    hostChance: 0.4,
    greetFirst: "Ciao... guarda che bel mare. Ti piace?",
    greetAgain: "Oh, ciao di nuovo."
  },
  franco: {
    name: "Franco",
    voice: "aura-2-flavio-it",
    role: "a farmer who lives in a farmhouse in the countryside",
    personality: "You are strong, simple and generous, and you talk about your fields and animals.",
    hostChance: 0.7,
    greetFirst: "Salve! Sei lontano dal paese. Ti sei perso?",
    greetAgain: "Ciao, amico! Tutto bene?"
  }
};
var INTERRUPTS = [
  { id: "salt", npc: "rosa", line: "Scusa! Mi passi il sale, per favore?", note: "You need the salt. Thank them when they answer." },
  { id: "taste", npc: "rosa", line: "Assaggia questo sugo! Ti piace?", note: "You want to know if they like your tomato sauce." },
  { id: "family", npc: "rosa", line: "Dimmi, hai una famiglia? Fratelli, sorelle?", note: "You are curious about their family." },
  { id: "food", npc: "rosa", line: "Qual \xE8 il tuo piatto preferito?", note: "You ask about their favourite food." },
  { id: "hot", npc: "rosa", line: "Uff, che caldo in cucina! Tu hai caldo?", note: "It is hot in the kitchen; small talk about the weather." },
  { id: "glasses", npc: "marco", line: "Ehi! Puoi lavare anche i bicchieri, per favore?", note: "You ask them to also wash the glasses." },
  { id: "howgoes", npc: "marco", line: "Allora, come va il lavoro? Tutto bene?", note: "You check how the work is going." },
  { id: "tomorrow", npc: "marco", line: "Domani lavori anche tu? A che ora vieni?", note: "You ask if they work tomorrow and at what time." },
  { id: "customers", npc: "marco", line: "Quanti clienti oggi! Sei stanco?", note: "The restaurant is busy; you ask if they are tired." },
  { id: "plates", npc: "marco", line: "Quanti piatti hai lavato? Dieci? Venti?", note: "You joke about how many plates they washed; numbers practice." }
];
var OPENERS = [
  { id: "name", line: "Scusa, sei nuovo qui? Come ti chiami?", note: "You are curious about this new person. Ask their name and where they come from." },
  { id: "time", line: "Scusa, sai che ore sono?", note: "You want to know the time. Thank them." },
  { id: "church", line: "Ciao! Sai dov'\xE8 la chiesa?", note: "You are looking for the church, at the top of the village. Ask if they know the way; thank them." },
  { id: "weather", line: "Che bella giornata, vero? Ti piace il mare?", note: "Small talk about the weather and the sea." },
  { id: "food", line: "Ciao! Hai gi\xE0 mangiato oggi? Cosa ti piace mangiare?", note: "Small talk about food." },
  { id: "job", line: "Ciao! Che lavoro fai?", note: "You ask what work they do; tell them about yours." },
  { id: "photo", line: "Scusa, mi fai una foto, per favore?", note: "You ask them to take a photo of you with the village behind. Thank them a lot." },
  { id: "lost", line: "Mi scusi, dov'\xE8 il porto?", note: "You are lost and looking for the harbour (il porto), down by the sea." },
  { id: "cat", line: "Hai visto un gatto arancione? \xC8 il mio gatto!", note: "You lost your orange cat. Ask if they have seen it; stay calm and friendly." },
  { id: "wine", line: "Ti piace il vino? Qui facciamo lo Sciacchetr\xE0!", note: "You are proud of the local sweet wine and the vineyards on the terraces." }
];
var NPC_IDS = Object.keys(NPCS);

// shared/quests.js
var QUESTS = [
  {
    id: "limoni",
    giver: "rosa",
    type: "collect",
    item: "lemons",
    need: 4,
    reward: 4,
    ask: "Mi servono quattro limoni per il limoncello. Puoi raccoglierli nei giardini di limoni sulla collina?",
    title: "Limoni per Rosa",
    en: "Pick 4 lemons in the lemon groves up the hill and bring them to Rosa.",
    thanks: "Che bei limoni! Grazie mille. Ecco quattro monete per te."
  },
  {
    id: "uva",
    giver: "marco",
    type: "collect",
    item: "grapes",
    need: 6,
    reward: 4,
    ask: "Voglio fare un po' di vino. Mi porti sei grappoli d'uva dalle vigne sui terrazzi?",
    title: "L'uva di Marco",
    en: "Pick 6 bunches of grapes in the terraced vineyards and bring them to Marco.",
    thanks: "Bravo! Quest'uva \xE8 perfetta. Ecco quattro monete."
  },
  {
    id: "pesce",
    giver: "luca",
    type: "collect",
    item: "fish",
    need: 2,
    reward: 4,
    ask: "Oggi non ho pesce per i panini. Puoi pescare due pesci dal molo?",
    title: "Pesce per Luca",
    en: "Catch 2 fish from the pier and bring them to Luca at the harbour kiosk.",
    thanks: "Due pesci freschi! Grazie, amico. Ecco quattro monete."
  },
  {
    id: "lettera",
    giver: "sofia",
    type: "deliver",
    to: "franco",
    reward: 5,
    carry: "una lettera",
    ask: "Ho una lettera per Franco, il contadino. Abita in una fattoria in campagna. Puoi portargliela?",
    title: "Una lettera per Franco",
    en: "Take Sofia's letter to Franco, the farmer, out in the countryside.",
    thanks: "Una lettera da Sofia? Che gentile! Grazie. Ecco cinque monete per il viaggio."
  },
  {
    id: "frutta",
    giver: "giuseppe",
    type: "deliver",
    to: "luca",
    reward: 3,
    carry: "un cestino di frutta",
    ask: "Questo cestino di frutta \xE8 per Luca, al porto. Me lo porti, per favore?",
    title: "Frutta per Luca",
    en: "Carry Giuseppe's fruit basket down to Luca at the harbour kiosk.",
    thanks: "La frutta di Giuseppe! Grazie mille. Tieni, tre monete."
  },
  {
    id: "uova",
    giver: "franco",
    type: "deliver",
    to: "rosa",
    reward: 4,
    carry: "le uova fresche",
    ask: "Le mie galline hanno fatto tante uova. Puoi portarle a Rosa, la cuoca della trattoria?",
    title: "Uova per Rosa",
    en: "Bring Franco's fresh eggs to Rosa in the trattoria kitchen.",
    thanks: "Uova fresche di Franco! Perfette per la pasta. Grazie, ecco quattro monete."
  },
  {
    id: "gatto",
    giver: "paolo",
    type: "find",
    target: "lostcat",
    reward: 5,
    ask: "Il mio gatto, Briciola, \xE8 scappato! \xC8 arancione con le zampe bianche. Forse \xE8 in un altro paese. Mi aiuti a cercarlo?",
    title: "Dov'\xE8 Briciola?",
    en: "Find Paolo's ginger cat Briciola (white paws), lost somewhere in another village, then tell Paolo.",
    thanks: "Hai trovato Briciola? Che gioia! Grazie di cuore. Ecco cinque monete."
  },
  {
    id: "anello",
    giver: "giulia",
    type: "find",
    target: "ring",
    reward: 5,
    ask: "Ho perso il mio anello d'oro durante una passeggiata sul sentiero. Puoi cercarlo?",
    title: "L'anello di Giulia",
    en: "Find the gold ring Giulia lost on a walk along the paths, then bring it back to her.",
    thanks: "Il mio anello! Non ci credo! Grazie mille. Ecco cinque monete."
  },
  {
    id: "panorama",
    giver: "chiara",
    type: "visit",
    kind: "view",
    need: 3,
    reward: 4,
    ask: "Cerco il panorama pi\xF9 bello per il mio quadro. Puoi visitare tre punti panoramici e poi raccontarmi?",
    title: "Panorami per Chiara",
    en: "Visit 3 different viewpoints for Chiara's painting, then go back to her.",
    thanks: "Tre panorami! Allora dipingo il mare dalla scogliera. Grazie, ecco quattro monete."
  },
  {
    id: "campana",
    giver: "anna",
    type: "visit",
    kind: "bell",
    need: 1,
    reward: 2,
    ask: "Domani c'\xE8 la festa! Puoi suonare la campana della chiesa, in cima al paese?",
    title: "La campana",
    en: "Ring the church bell at the top of the village for Anna, then go back to her.",
    thanks: "Ho sentito la campana! Bravissimo. Ecco due monete."
  }
];
var questById = /* @__PURE__ */ __name((id) => QUESTS.find((q) => q.id === id) || null, "questById");

// server/prompt.js
var MAX_HISTORY = 24;
var INPUT_SAMPLE_RATE = 16e3;
var OUTPUT_SAMPLE_RATE = 24e3;
var SYSTEM_PROMPT = "You are Marco, owner of a small trattoria in an Italian village. Speak ONLY Italian, at beginner (A1-A2) level, with short simple sentences. Keep the scene going naturally: greet the player, ask who they are, and offer them a job washing dishes. Never switch to English. If the player seems lost, rephrase more simply, still in Italian. Keep replies under 25 words.";
var GREETING_FIRST = "Buongiorno! Benvenuto nella mia trattoria. Io sono Marco. E tu, come ti chiami?";
var GREETING_AGAIN = "Ciao di nuovo! Dimmi pure.";
var COMMON = " Speak ONLY Italian, at beginner (A1-A2) level, with short simple sentences. Never switch to English. If the player seems lost, rephrase more simply, still in Italian. Keep replies under 25 words. Never use emoji.";
var TOWN_FACTS = ` You live in a small village of the Cinque Terre, built on a steep hill above the sea, with colourful tall houses, a little harbour with boats, a church at the top and vineyards on terraces. Town facts (use them only if useful): Marco's trattoria is in the middle of the village, on the piazza. Anna sells panini and Giuseppe sells fruit at the stalls on the piazza. Luca has a kiosk at the harbour. Sofia works at the ${HOTEL_NAME}, near the piazza; a room costs ${HOTEL_PRICE} coins (monete). Rosa is the cook in Marco's kitchen.`;
var STRANGER = " You do not know the player yet: you do not know their name or where they come from unless they told you earlier in this conversation. If you want to know, ask them.";
function sanitizeContext(c = {}) {
  const npc = NPCS[c?.npc] ? c.npc : "marco";
  const num = /* @__PURE__ */ __name((v, a, b, d) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d, "num");
  const interrupt = INTERRUPTS.find((x) => x.id === c?.interrupt && x.npc === npc) || OPENERS.find((x) => x.id === c?.opener) || null;
  return {
    npc,
    coins: Math.floor(num(c?.coins, 0, 99999, 0)),
    hour: num(c?.hour, 0, 24, 12),
    energy: num(c?.energy, 0, 100, 100),
    canHost: c?.canHost === true,
    hasJob: c?.hasJob === true,
    interrupt,
    opener: !!OPENERS.find((x) => x.id === c?.opener),
    quest: sanitizeQuest(c?.quest, npc)
  };
}
__name(sanitizeContext, "sanitizeContext");
function sanitizeQuest(q, npc) {
  const def = questById(q?.id);
  if (!def || !["offer", "done", "deliver"].includes(q?.phase)) return null;
  if (q.phase === "deliver" ? def.to !== npc : def.giver !== npc) return null;
  return { def, phase: q.phase };
}
__name(sanitizeQuest, "sanitizeQuest");
var fn = /* @__PURE__ */ __name((name, description, properties = {}, required = []) => ({
  name,
  description,
  parameters: { type: "object", properties, required },
  defer_until_eot: true
}), "fn");
function promptFor(ctx) {
  const id = ctx.npc;
  const npc = NPCS[id];
  let p = id === "marco" ? SYSTEM_PROMPT : `You are ${npc.name}, ${npc.role} in a small seaside town in Italy. ${npc.personality || ""}${COMMON}`;
  if (id === "marco") p += " Never use emoji.";
  p += TOWN_FACTS + STRANGER;
  const hh = Math.floor(ctx.hour);
  const sleepy = ctx.energy < SLEEPY_BELOW;
  p += ` It is about ${hh}:00. The player has ${ctx.coins} coins (monete). The player ${sleepy ? "looks very tired" : "does not look tired at all"}.`;
  if (id === "marco") {
    p += ctx.hasJob ? " The player already works for you washing dishes and earns " + WORK_PAY_PER_HOUR + " coins per hour. If they want to work, tell them to go to the sink (il lavandino) in the kitchen, at the back." : " When you offer the dishwashing job, or the player accepts it, call the function offer_job. The job pays " + WORK_PAY_PER_HOUR + " coins per hour; the sink (il lavandino) is in the kitchen at the back.";
  }
  if (npc.menu) {
    const list = npc.menu.map((m) => `${m.it} (${m.id}) ${m.price} monete`).join(", ");
    p += ` You sell food. Your menu: ${list}. When the player clearly orders one item, call the function sell_food with that item id. The function result says if the player paid. If they do not have enough coins, say kindly that they cannot pay and suggest something cheaper or working for Marco. Never give food for free.`;
  }
  if (!sleepy) {
    p += ` If the player talks about sleeping or a bed, just chat about it: they do not look tired, it is not time to sleep${npc.hotel ? `, but rooms cost ${HOTEL_PRICE} coins per night if they come back later when tired` : ""}. Do not offer a bed now.`;
  } else if (npc.hotel) {
    p += ` You rent rooms for ${HOTEL_PRICE} coins per night. Only when the player clearly asks to rent a room for tonight, call the function book_room. If the result says they cannot pay, refuse politely: no money, no room. If they pay, give them the key and say goodnight (buonanotte).`;
  } else if (ctx.canHost) {
    p += " Only if the player clearly asks to sleep at your house tonight, you agree kindly and call the function offer_bed, then say goodnight.";
  } else {
    p += ` If the player asks to sleep at your house, refuse politely with a short reason that fits your personality, and suggest the ${HOTEL_NAME} near the square.`;
  }
  if (ctx.interrupt && ctx.opener) {
    p += ` You just walked up to the player in the street and said: "${ctx.interrupt.line}" ${ctx.interrupt.note} Keep it short and friendly, then say goodbye.`;
  } else if (ctx.interrupt) {
    p += ` Right now the player is washing dishes in the trattoria kitchen. You have just said to them: "${ctx.interrupt.line}" ${ctx.interrupt.note} Wait for their answer, reply in one short sentence, then tell them to go back to work (for example "Bene, torna al lavoro!").`;
  }
  const q = ctx.quest;
  if (q?.phase === "offer") {
    p += ` You need a favour from the player: "${q.def.ask}" (${q.def.en}) After greeting them, ask for this help in simple Italian and say you will give them ${q.def.reward} coins (monete). If they agree (s\xEC, va bene, certo, ok\u2026), call the function accept_quest, then explain briefly where to go. If they say no, that is fine.`;
  } else if (q?.phase === "done") {
    p += ` The player has just done the favour you asked: ${q.def.en} You have already said thank you and given them ${q.def.reward} coins. Chat a little about it.`;
  } else if (q?.phase === "deliver") {
    p += ` The player has just brought you ${q.def.carry} from ${NPCS[q.def.giver].name}. You have already thanked them and given them ${q.def.reward} coins. Chat a little about it.`;
  }
  return p;
}
__name(promptFor, "promptFor");
function functionsFor(ctx) {
  const npc = NPCS[ctx.npc];
  const list = [];
  if (ctx.npc === "marco" && !ctx.hasJob) list.push(fn("offer_job", "Call when you offer the player the dishwashing job or they accept it."));
  if (npc.menu)
    list.push(fn("sell_food", "Sell one food item to the player. Returns whether they could pay.", {
      item: { type: "string", enum: npc.menu.map((m) => m.id), description: "The id of the item the player ordered." }
    }, ["item"]));
  const sleepy = ctx.energy < SLEEPY_BELOW;
  if (sleepy && npc.hotel) list.push(fn("book_room", `Rent the player a room for tonight (${HOTEL_PRICE} coins), only after they clearly ask for one. Returns whether they could pay.`));
  else if (sleepy && ctx.canHost) list.push(fn("offer_bed", "Call only after the player clearly asked to sleep at your house tonight and you agree."));
  if (ctx.quest?.phase === "offer") list.push(fn("accept_quest", `Call when the player agrees to help you (${ctx.quest.def.en}).`));
  return list;
}
__name(functionsFor, "functionsFor");
function greetingFor(ctx, again) {
  if (ctx.interrupt) return ctx.interrupt.line;
  if (ctx.quest && ctx.quest.phase !== "offer") return ctx.quest.def.thanks;
  if (ctx.quest && again) return `Ciao! ${ctx.quest.def.ask}`;
  if (ctx.npc === "marco") return again ? GREETING_AGAIN : GREETING_FIRST;
  const npc = NPCS[ctx.npc];
  return again ? npc.greetAgain : npc.greetFirst;
}
__name(greetingFor, "greetingFor");
function sanitizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim()).slice(-MAX_HISTORY).map((m) => ({ type: "History", role: m.role, content: m.content.slice(0, 1e3) }));
}
__name(sanitizeHistory, "sanitizeHistory");
function buildSettings(history = [], ctxIn = {}, env = process.env) {
  const messages = sanitizeHistory(history);
  const ctx = sanitizeContext(ctxIn);
  const think = {
    // Groq-hosted gpt-oss-20b (Apache-2.0 open weights), managed by Deepgram: no extra key needed.
    provider: {
      type: env.DEEPGRAM_THINK_PROVIDER || "groq",
      model: env.DEEPGRAM_THINK_MODEL || "openai/gpt-oss-20b",
      temperature: 0.6
    },
    prompt: promptFor(ctx)
  };
  const functions = functionsFor(ctx);
  if (functions.length) think.functions = functions;
  const voice = ctx.npc === "marco" ? env.DEEPGRAM_TTS_VOICE || NPCS.marco.voice : NPCS[ctx.npc].voice;
  const settings = {
    type: "Settings",
    audio: {
      input: { encoding: "linear16", sample_rate: INPUT_SAMPLE_RATE },
      output: { encoding: "linear16", sample_rate: OUTPUT_SAMPLE_RATE, container: "none" }
    },
    agent: {
      // agent.language is deprecated; the language goes on listen.provider (Aura-2 voices carry it in the model name).
      listen: { provider: { type: "deepgram", model: env.DEEPGRAM_STT_MODEL || "nova-3", language: "it" } },
      think,
      speak: { provider: { type: "deepgram", model: voice } },
      greeting: greetingFor(ctx, messages.length > 0)
    }
  };
  if (messages.length) settings.agent.context = { messages };
  return settings;
}
__name(buildSettings, "buildSettings");

// worker/index.js
var AGENT_URL = "https://agent.deepgram.com/v1/agent/converse";
var OPEN = 1;
var sessionCounter = 0;
var index_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      return Response.json({ ok: true, keys: { DEEPGRAM_API_KEY: !!env.DEEPGRAM_API_KEY } });
    }
    if (url.pathname === "/api/agent") return acceptAgent(request, env);
    return env.ASSETS.fetch(request);
  }
};
function acceptAgent(request, env) {
  if (request.headers.get("Upgrade") !== "websocket") {
    return new Response("Expected a WebSocket upgrade", { status: 426 });
  }
  const [browser, server] = Object.values(new WebSocketPair());
  server.accept();
  handleSession(server, env);
  return new Response(null, { status: 101, webSocket: browser });
}
__name(acceptAgent, "acceptAgent");
var sendJson = /* @__PURE__ */ __name((ws, obj) => ws.readyState === OPEN && ws.send(JSON.stringify(obj)), "sendJson");
function failClient(client, code, description) {
  sendJson(client, { type: "Error", code, description });
  setTimeout(() => client.readyState === OPEN && client.close(4e3, code), 50);
}
__name(failClient, "failClient");
function handleSession(client, env) {
  const tag = `[agent #${++sessionCounter}]`;
  const key = env.DEEPGRAM_API_KEY;
  if (!key) {
    console.warn(`${tag} rejected: DEEPGRAM_API_KEY is not set`);
    return failClient(client, "MISSING_KEY", "Server is missing DEEPGRAM_API_KEY. Run `npx wrangler secret put DEEPGRAM_API_KEY`.");
  }
  let upstream = null;
  let started = false;
  let ready = false;
  async function connectUpstream(history, context) {
    let res;
    try {
      res = await fetch(AGENT_URL, { headers: { Upgrade: "websocket", Authorization: `Token ${key}` } });
    } catch (err) {
      console.error(`${tag} upstream error: ${err.message}`);
      return failClient(client, "UPSTREAM_ERROR", `Connection to Deepgram failed: ${err.message}`);
    }
    if (!res.webSocket) {
      const body = (await res.text()).replace(/\s+/g, " ").slice(0, 200);
      let detail = body;
      try {
        const j = JSON.parse(body);
        detail = j.err_msg || j.message || detail;
      } catch {
      }
      const hint = res.status === 401 || res.status === 403 ? " \u2014 check DEEPGRAM_API_KEY" : "";
      const msg = `Deepgram refused the agent connection (${res.status})${hint}: ${detail}`;
      console.error(`${tag} ${msg}`);
      return failClient(client, "UPSTREAM_REJECTED", msg);
    }
    const ws = res.webSocket;
    ws.accept();
    upstream = ws;
    ws.addEventListener("message", (e) => {
      if (client.readyState !== OPEN) return;
      if (typeof e.data !== "string") return client.send(e.data);
      let msg = null;
      try {
        msg = JSON.parse(e.data);
      } catch {
      }
      switch (msg?.type) {
        case "Welcome":
          sendJson(ws, buildSettings(history, context, env));
          ready = true;
          break;
        case "ConversationText":
          if (msg.role && msg.content) console.log(`${tag} ${msg.role}: "${msg.content}"`);
          break;
        case "FunctionCallRequest":
          for (const f of msg.functions || []) console.log(`${tag} function ${f.name}(${f.arguments || ""})${f.client_side ? "" : " [server-side]"}`);
          break;
        case "Error":
        case "Warning":
          console.warn(`${tag} ${msg.type} ${msg.code || ""}: ${msg.description || ""}`);
          break;
      }
      client.send(e.data);
    });
    ws.addEventListener("close", (e) => {
      ready = false;
      console.log(`${tag} Deepgram closed (${e.code}${e.reason ? ` ${e.reason}` : ""})`);
      if (client.readyState === OPEN) {
        sendJson(client, { type: "Closed", code: e.code, description: e.reason || "" });
        client.close(1e3, "upstream closed");
      }
    });
    ws.addEventListener("error", () => {
      if (client.readyState === OPEN) failClient(client, "UPSTREAM_ERROR", "Connection to Deepgram failed.");
    });
  }
  __name(connectUpstream, "connectUpstream");
  const startTimer = setTimeout(() => {
    if (!started) failClient(client, "BAD_REQUEST", "Expected a Start message.");
  }, 5e3);
  client.addEventListener("message", (e) => {
    if (typeof e.data !== "string") {
      if (ready && upstream?.readyState === OPEN) upstream.send(e.data);
      return;
    }
    let msg;
    try {
      msg = JSON.parse(e.data);
    } catch {
      return;
    }
    const live = ready && upstream?.readyState === OPEN;
    if (msg.type === "Start" && !started) {
      started = true;
      clearTimeout(startTimer);
      connectUpstream(msg.history, msg.context);
    } else if (msg.type === "InjectUserMessage" && live) {
      sendJson(upstream, { type: "InjectUserMessage", content: String(msg.content || "").slice(0, 300) });
    } else if (msg.type === "FunctionCallResponse" && live) {
      sendJson(upstream, {
        type: "FunctionCallResponse",
        id: String(msg.id || "").slice(0, 200),
        name: String(msg.name || "").slice(0, 64),
        content: String(msg.content || "").slice(0, 600)
      });
    } else if (msg.type === "KeepAlive" && live) {
      sendJson(upstream, { type: "KeepAlive" });
    }
  });
  client.addEventListener("close", () => {
    clearTimeout(startTimer);
    if (upstream && upstream.readyState === OPEN) upstream.close(1e3, "client closed");
  });
  client.addEventListener("error", (e) => console.warn(`${tag} client error: ${e.message || e}`));
}
__name(handleSession, "handleSession");
export {
  index_default as default
};
//# sourceMappingURL=index.js.map
