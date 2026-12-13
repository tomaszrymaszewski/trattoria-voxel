// Side quests: small favours townspeople ask for, spread across the map so the player explores.
// Shared by the browser (progress, markers) and the server (what the NPC says about them).
//   type 'collect': gather `need` items (lemons / grapes / fish) and bring them back to the giver
//   type 'deliver': carry something from the giver to `to` (completes when you talk to them)
//   type 'find':    find a lost thing / animal hidden somewhere far away, then go back to the giver
//   type 'visit':   go and do something at `need` places of a kind (viewpoints, the church bell)
export const MAX_ACTIVE_QUESTS = 3;

export const QUESTS = [
  {
    id: 'limoni', giver: 'rosa', type: 'collect', item: 'lemons', need: 4, reward: 4,
    ask: 'Mi servono quattro limoni per il limoncello. Puoi raccoglierli nei giardini di limoni sulla collina?',
    title: 'Limoni per Rosa', en: 'Pick 4 lemons in the lemon groves up the hill and bring them to Rosa.',
    thanks: 'Che bei limoni! Grazie mille. Ecco quattro monete per te.',
  },
  {
    id: 'uva', giver: 'marco', type: 'collect', item: 'grapes', need: 6, reward: 4,
    ask: 'Voglio fare un po\' di vino. Mi porti sei grappoli d\'uva dalle vigne sui terrazzi?',
    title: 'L\'uva di Marco', en: 'Pick 6 bunches of grapes in the terraced vineyards and bring them to Marco.',
    thanks: 'Bravo! Quest\'uva è perfetta. Ecco quattro monete.',
  },
  {
    id: 'pesce', giver: 'luca', type: 'collect', item: 'fish', need: 2, reward: 4,
    ask: 'Oggi non ho pesce per i panini. Puoi pescare due pesci dal molo?',
    title: 'Pesce per Luca', en: 'Catch 2 fish from the pier and bring them to Luca at the harbour kiosk.',
    thanks: 'Due pesci freschi! Grazie, amico. Ecco quattro monete.',
  },
  {
    id: 'lettera', giver: 'sofia', type: 'deliver', to: 'franco', reward: 5, carry: 'una lettera',
    ask: 'Ho una lettera per Franco, il contadino. Abita in una fattoria in campagna. Puoi portargliela?',
    title: 'Una lettera per Franco', en: 'Take Sofia\'s letter to Franco, the farmer, out in the countryside.',
    thanks: 'Una lettera da Sofia? Che gentile! Grazie. Ecco cinque monete per il viaggio.',
  },
  {
    id: 'frutta', giver: 'giuseppe', type: 'deliver', to: 'luca', reward: 3, carry: 'un cestino di frutta',
    ask: 'Questo cestino di frutta è per Luca, al porto. Me lo porti, per favore?',
    title: 'Frutta per Luca', en: 'Carry Giuseppe\'s fruit basket down to Luca at the harbour kiosk.',
    thanks: 'La frutta di Giuseppe! Grazie mille. Tieni, tre monete.',
  },
  {
    id: 'uova', giver: 'franco', type: 'deliver', to: 'rosa', reward: 4, carry: 'le uova fresche',
    ask: 'Le mie galline hanno fatto tante uova. Puoi portarle a Rosa, la cuoca della trattoria?',
    title: 'Uova per Rosa', en: 'Bring Franco\'s fresh eggs to Rosa in the trattoria kitchen.',
    thanks: 'Uova fresche di Franco! Perfette per la pasta. Grazie, ecco quattro monete.',
  },
  {
    id: 'gatto', giver: 'paolo', type: 'find', target: 'lostcat', reward: 5,
    ask: 'Il mio gatto, Briciola, è scappato! È arancione con le zampe bianche. Forse è in un altro paese. Mi aiuti a cercarlo?',
    title: 'Dov\'è Briciola?', en: 'Find Paolo\'s ginger cat Briciola (white paws), lost somewhere in another village, then tell Paolo.',
    thanks: 'Hai trovato Briciola? Che gioia! Grazie di cuore. Ecco cinque monete.',
  },
  {
    id: 'anello', giver: 'giulia', type: 'find', target: 'ring', reward: 5,
    ask: 'Ho perso il mio anello d\'oro durante una passeggiata sul sentiero. Puoi cercarlo?',
    title: 'L\'anello di Giulia', en: 'Find the gold ring Giulia lost on a walk along the paths, then bring it back to her.',
    thanks: 'Il mio anello! Non ci credo! Grazie mille. Ecco cinque monete.',
  },
  {
    id: 'panorama', giver: 'chiara', type: 'visit', kind: 'view', need: 3, reward: 4,
    ask: 'Cerco il panorama più bello per il mio quadro. Puoi visitare tre punti panoramici e poi raccontarmi?',
    title: 'Panorami per Chiara', en: 'Visit 3 different viewpoints for Chiara\'s painting, then go back to her.',
    thanks: 'Tre panorami! Allora dipingo il mare dalla scogliera. Grazie, ecco quattro monete.',
  },
  {
    id: 'campana', giver: 'anna', type: 'visit', kind: 'bell', need: 1, reward: 2,
    ask: 'Domani c\'è la festa! Puoi suonare la campana della chiesa, in cima al paese?',
    title: 'La campana', en: 'Ring the church bell at the top of the village for Anna, then go back to her.',
    thanks: 'Ho sentito la campana! Bravissimo. Ecco due monete.',
  },
];

export const questById = (id) => QUESTS.find((q) => q.id === id) || null;
