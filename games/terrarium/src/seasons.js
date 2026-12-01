// Seasons turn every real week. Each season repaints the view from the window and brings
// one rare visitor variant that can only be born then. The Moonlit Glowbell can appear any time.
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const EPOCH = new Date(2026, 0, 5); // a Monday

export function seasonOf(date = new Date()) {
  const week = Math.floor((date - EPOCH) / (7 * 864e5));
  return SEASONS[((week % 4) + 4) % 4];
}

export const SEASON_NAMES = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };

// Journal entries: the 7 species, then the 5 rare variants.
export const JOURNAL = [
  { id: 'grass', kind: 'grass', name: 'Moss & fern', text: 'Patient and soft. Spreads on its own when it is happy.' },
  { id: 'flower', kind: 'flower', name: 'Glowbell', text: 'Blooms, then drops seeds. Glows when someone is waiting.' },
  { id: 'mushroom', kind: 'mushroom', name: 'Night mushroom', text: 'Pops up on rich, littered soil after dark.' },
  { id: 'nibbler', kind: 'nibbler', name: 'Nibbler', text: 'Small, hungry, and always multiplying.' },
  { id: 'hunter', kind: 'hunter', name: 'Dotbeetle', text: 'Keeps the nibblers in check. Tomas named them all Gerald.' },
  { id: 'snail', kind: 'snail', name: 'Snail', text: 'Turns what has fallen back into soil.' },
  { id: 'firefly', kind: 'firefly', name: 'Firefly', text: 'Carries light from bell to bell at night.' },
  { id: 'v:moon', kind: 'flower', v: 'moon', name: 'Moonlit Glowbell', text: 'A pale bell that opens only at night.', hint: 'Sometimes blooms at night, any season' },
  { id: 'v:blossom', kind: 'nibbler', v: 'blossom', name: 'Blossom Nibbler', text: 'Pink as cherry petals. Smells faintly of spring.', hint: 'Born only in spring' },
  { id: 'v:twospot', kind: 'hunter', v: 'twospot', name: 'Two-spot Beetle', text: 'An orange beetle with exactly two spots. Very proud of them.', hint: 'Born only in summer' },
  { id: 'v:golden', kind: 'snail', v: 'golden', name: 'Golden Snail', text: 'A shell like a dropped wedding ring.', hint: 'Born only in autumn' },
  { id: 'v:frost', kind: 'firefly', v: 'frost', name: 'Frost Firefly', text: 'Its light is blue, like a cold, clear star.', hint: 'Born only in winter' },
];
