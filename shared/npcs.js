// NPC definitions shared by the server (prompts, greetings, functions) and the browser (names,
// menus, prices, seeded "will they host you?" chances). Appearance and placement live in
// src/world/villagers.js. Prompts are built only on the server.

export const WORK_PAY_PER_HOUR = 5; // coins per game hour of dishwashing
export const HOTEL_NAME = 'Hotel Sole';
export const HOTEL_PRICE = 10; // coins per night

// Food: hunger points restored per item. Prices in coins (monete).
export const NPCS = {
  marco: {
    name: 'Marco',
    voice: 'aura-2-dionisio-it',
    role: 'owner of the trattoria',
    hostChance: 0.5,
    menu: [
      { id: 'pasta', it: 'un piatto di pasta', price: 6, hunger: 45 },
      { id: 'bruschetta', it: 'una bruschetta', price: 3, hunger: 18 },
    ],
  },
  rosa: {
    name: 'Rosa',
    voice: 'aura-2-cinzia-it',
    role: 'the cook in Marco\'s trattoria kitchen',
    personality: 'You are a warm, chatty grandmother type who loves feeding people and asks lots of small questions.',
    hostChance: 0.75,
    greetFirst: 'Ciao! Io sono Rosa, la cuoca. Benvenuto in cucina!',
    greetAgain: 'Eccoti! Tutto bene?',
  },
  anna: {
    name: 'Anna',
    voice: 'aura-2-livia-it',
    role: 'who runs the panini stall on the town square',
    personality: 'You are cheerful and quick, proud of your bread, and you like to joke a little.',
    hostChance: 0.45,
    greetFirst: 'Ciao! Panini freschi! Cosa desideri?',
    greetAgain: 'Ciao di nuovo! Hai fame?',
    menu: [
      { id: 'panino', it: 'un panino', price: 4, hunger: 30 },
      { id: 'focaccia', it: 'una focaccia', price: 3, hunger: 22 },
      { id: 'cannolo', it: 'un cannolo', price: 3, hunger: 14 },
    ],
  },
  giuseppe: {
    name: 'Giuseppe',
    voice: 'aura-2-elio-it',
    role: 'who sells fruit at a market stall on the town square',
    personality: 'You are a little grumpy but kind underneath, and you love your peaches.',
    hostChance: 0.25,
    greetFirst: 'Buongiorno. Frutta buona, frutta fresca. Vuoi qualcosa?',
    greetAgain: 'Ah, sei tu. Vuoi della frutta?',
    menu: [
      { id: 'mela', it: 'una mela', price: 1, hunger: 8 },
      { id: 'pesca', it: 'una pesca', price: 2, hunger: 10 },
      { id: 'cestino', it: 'un cestino di frutta', price: 5, hunger: 28 },
    ],
  },
  luca: {
    name: 'Luca',
    voice: 'aura-2-elio-it',
    role: 'who runs the little kiosk (chiosco) on the beach',
    personality: 'You are young, relaxed and friendly, you love the sea and surfing.',
    hostChance: 0.6,
    greetFirst: 'Ehi, ciao! Benvenuto al chiosco. Gelato? Pizzetta?',
    greetAgain: 'Ciao amico! Cosa prendi?',
    menu: [
      { id: 'gelato', it: 'un gelato', price: 3, hunger: 12 },
      { id: 'pizzetta', it: 'una pizzetta', price: 4, hunger: 26 },
      { id: 'granita', it: 'una granita', price: 2, hunger: 8 },
    ],
  },
  sofia: {
    name: 'Sofia',
    voice: 'aura-2-melia-it',
    role: `the receptionist of the ${HOTEL_NAME}, the small hotel near the square`,
    personality: 'You are polite, calm and professional.',
    hostChance: 0,
    hotel: true,
    greetFirst: `Buonasera! Benvenuto all'${HOTEL_NAME}. Posso aiutarti?`,
    greetAgain: `Ciao! Ti serve una camera?`,
  },
  paolo: {
    name: 'Paolo',
    voice: 'aura-2-cesare-it',
    role: 'a retired fisherman who sits in the town square',
    personality: 'You are old, slow and funny; you love telling short stories about the sea.',
    hostChance: 0.55,
    greetFirst: 'Oh, ciao giovane! Che bella giornata, eh?',
    greetAgain: 'Ancora tu! Siediti un po\'.',
  },
  giulia: {
    name: 'Giulia',
    voice: 'aura-2-maia-it',
    role: 'a student who spends time by the fountain in the square',
    personality: 'You are curious and energetic, a bit careful with strangers, and you love music.',
    hostChance: 0.2,
    greetFirst: 'Ciao! Sei nuovo qui, vero?',
    greetAgain: 'Ciao! Come va?',
  },
  chiara: {
    name: 'Chiara',
    voice: 'aura-2-demetra-it',
    role: 'a painter relaxing on the beach',
    personality: 'You are calm, gentle and dreamy; you love colours and the light on the sea.',
    hostChance: 0.4,
    greetFirst: 'Ciao... guarda che bel mare. Ti piace?',
    greetAgain: 'Oh, ciao di nuovo.',
  },
  franco: {
    name: 'Franco',
    voice: 'aura-2-flavio-it',
    role: 'a farmer who lives in a farmhouse in the countryside',
    personality: 'You are strong, simple and generous, and you talk about your fields and animals.',
    hostChance: 0.7,
    greetFirst: 'Salve! Sei lontano dal paese. Ti sei perso?',
    greetAgain: 'Ciao, amico! Tutto bene?',
  },
};

// Seeded interruptions while washing dishes: someone in the trattoria speaks first and the player
// has to answer. `line` is said first (agent greeting); `note` steers the rest.
export const INTERRUPTS = [
  { id: 'salt', npc: 'rosa', line: 'Scusa! Mi passi il sale, per favore?', note: 'You need the salt. Thank them when they answer.' },
  { id: 'taste', npc: 'rosa', line: 'Assaggia questo sugo! Ti piace?', note: 'You want to know if they like your tomato sauce.' },
  { id: 'family', npc: 'rosa', line: 'Dimmi, hai una famiglia? Fratelli, sorelle?', note: 'You are curious about their family.' },
  { id: 'food', npc: 'rosa', line: 'Qual è il tuo piatto preferito?', note: 'You ask about their favourite food.' },
  { id: 'hot', npc: 'rosa', line: 'Uff, che caldo in cucina! Tu hai caldo?', note: 'It is hot in the kitchen; small talk about the weather.' },
  { id: 'glasses', npc: 'marco', line: 'Ehi! Puoi lavare anche i bicchieri, per favore?', note: 'You ask them to also wash the glasses.' },
  { id: 'howgoes', npc: 'marco', line: 'Allora, come va il lavoro? Tutto bene?', note: 'You check how the work is going.' },
  { id: 'tomorrow', npc: 'marco', line: 'Domani lavori anche tu? A che ora vieni?', note: 'You ask if they work tomorrow and at what time.' },
  { id: 'customers', npc: 'marco', line: 'Quanti clienti oggi! Sei stanco?', note: 'The restaurant is busy; you ask if they are tired.' },
  { id: 'plates', npc: 'marco', line: 'Quanti piatti hai lavato? Dieci? Venti?', note: 'You joke about how many plates they washed; numbers practice.' },
];

export const NPC_IDS = Object.keys(NPCS);
