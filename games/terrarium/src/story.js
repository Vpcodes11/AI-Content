// "The Jar Keeper's Letters"
// Wren, the player's grandmother, left a bundle of letters with the village postman before she
// moved away. They arrive one at a time. The first few come quickly to set the hook; after that
// "the postman comes each morning" (one letter per real calendar day), and each letter asks the
// player to grow something before the next one can come.
//
// Arc: inheritance and a mystery (why did she leave?) -> her life told through the jar's species
// -> the reveal (she is forgetting; she lives at Larkspur House, the white cottage across the
// valley whose lamp you can see at night) -> a bad day -> the nurse's letters -> the visit ->
// a bittersweet, hopeful ending where the player becomes the jar keeper.

import { census, dayNumber } from './sim.js';

// Each request: text shown in the ribbon, and a check against the world.
// `base` is a snapshot taken when the letter was read (so "since this letter" goals work).
export const CHAPTERS = [
  {
    id: 'prologue',
    title: 'A letter on the windowsill',
    from: 'Wren',
    date: 'Tucked under the jar',
    gate: 'now',
    body: [
      'My little sprout,',
      'If you are reading this, then the cottage is yours now, and so is this jar. I am sorry I left without saying goodbye properly. I tried three times. Each time I opened my mouth, I only managed to talk about the weather.',
      'The jar looks asleep, but it isn\'t. There is moss in there, waiting. Moss is very good at waiting. It waited for me through a whole winter once, and it will wait for you.',
      'Tap the soil to give it a drink. Then grow a little more moss. That is all I ask today.',
      'I have left more letters with Mr. Pell at the post office. He has promised to bring them one at a time, the way I would have told you things if I could have stayed.',
    ],
    sign: 'With all the love a small jar can hold,\nNana Wren',
    request: { text: 'Grow 6 Moss', check: (s, c) => c.grass >= 6, progress: (s, c) => `${Math.min(6, c.grass)}/6` },
    reward: 25,
  },
  {
    id: 'moss',
    title: 'Moss remembers',
    from: 'Wren',
    date: 'The second letter',
    gate: 'now',
    body: [
      'My little sprout,',
      'I planted the first moss in that jar on the day you were born. It was raining so hard the roads flooded, and I could not get to the hospital. So I sat at this very window and planted something, because I had to do something with my hands or I would have walked through the river.',
      'Your mother rang at four in the morning. I remember the moss was wet and bright, and I told it your name before I told anybody else.',
      'Moss does not shout. It just keeps going, a little at a time, until one day you look and the whole stone is green. That is how I hope you will be, too.',
      'Grow it thicker for me. Ten plants, if you can. Something will come to visit when there is enough to eat.',
    ],
    sign: 'Nana Wren\n(P.S. The jar is No. 1. There were others. I will tell you about them.)',
    request: { text: 'Have 10 plants growing', check: (s, c) => c.plants >= 10, progress: (s, c) => `${Math.min(10, c.plants)}/10` },
    reward: 30,
  },
  {
    id: 'bells',
    title: 'Why the bells glow',
    from: 'Wren',
    date: 'The third letter',
    gate: 'now',
    body: [
      'My little sprout,',
      'Your grandfather Tomas asked me to marry him by the river, under a bank of glowbells, and he was so nervous he asked the question twice. I said yes twice, to be fair.',
      'He told me glowbells only light up when someone is waiting for someone. I knew it was nonsense. I loved him for it anyway. When he died, I stopped growing them for a long time, because I could not bear to see them glow for nobody.',
      'But I think they should glow again now. I think someone is waiting.',
      'Plant some Glowbells, and let three of them bloom.',
    ],
    sign: 'Nana Wren',
    request: { text: 'Bloom 3 Glowbells', check: (s, c, b) => s.stats.bloomed - b.bloomed >= 3, progress: (s, c, b) => `${Math.min(3, s.stats.bloomed - b.bloomed)}/3` },
    reward: 40,
  },
  {
    id: 'nibblers',
    title: 'Small hungry things',
    from: 'Wren',
    date: 'The fourth letter',
    gate: 'now',
    body: [
      'My little sprout,',
      'By now the nibblers have found you. Don\'t be cross with them. My own mother used to say that nothing grows unless it is eaten a little, and she was usually right about things that sounded wrong.',
      'A garden with nothing hungry in it is not a garden. It is a painting.',
      'Keep them fed, but don\'t let them eat the whole jar. Welcome six nibblers into the world and keep fifteen plants standing. It is harder than it sounds. Most things are.',
      'I should tell you something. I wrote all of these letters in the same week, at the kitchen table, while I still could. I will explain. Not yet. Mr. Pell comes in the mornings now, so my next letter will come tomorrow.',
    ],
    sign: 'Nana Wren',
    request: { text: 'Welcome 6 Nibblers (born or placed) and keep 15 plants', check: (s, c, b) => (s.stats.nibBorn || 0) - b.nibBorn >= 6 && c.plants >= 15, progress: (s, c, b) => `${Math.min(6, (s.stats.nibBorn || 0) - b.nibBorn)}/6` },
    reward: 50,
  },
  {
    id: 'beetles',
    title: 'Hunters are not villains',
    from: 'Wren',
    date: 'Morning post',
    gate: 'day',
    body: [
      'My little sprout,',
      'I promised I would explain. I am going to break that promise for one more letter, because I am a coward about some things, and this is one of them.',
      'Instead, let me tell you about the Dotbeetles. People think hunters are the villains of a jar. They are not. They are the reason the jar does not eat itself. Every gentle place needs something that keeps it from tipping over.',
      'Your grandfather was the hunter in our house. He was the one who said "enough" when I wanted to plant forty more things. I miss being told "enough."',
      'Bring in two Dotbeetles, and keep the nibblers to ten or fewer. Balance, little sprout. That is the whole trick.',
    ],
    sign: 'Nana Wren',
    request: { text: 'Have 2 Dotbeetles while Nibblers are 10 or fewer', check: (s, c) => c.hunter >= 2 && c.nibbler <= 10 },
    reward: 60,
  },
  {
    id: 'cottage',
    title: 'The light across the valley',
    from: 'Wren',
    date: 'Morning post',
    gate: 'day',
    body: [
      'My little sprout,',
      'Look out of the window, past the jar. On the far hill, there is a white cottage with a red roof. Have you seen it? Have you seen whether its window is lit at night?',
      'When Tomas worked late at the mill, he would light the lamp in that window so I knew he was on his way home. Two short, one long. It meant: I am thinking of you.',
      'It is not his cottage anymore. Someone else lives there now. I hope they keep the lamp lit.',
      'Keep the jar thriving through a whole night and into the next day for me. Watch the window while you wait.',
    ],
    sign: 'Nana Wren',
    request: { text: 'Keep 3+ species alive through one full night', check: (s, c, b) => s.thriving >= 1 && dayNumber(s) > b.day },
    reward: 70,
  },
  {
    id: 'litter',
    title: 'What falls',
    from: 'Wren',
    date: 'Morning post',
    gate: 'day',
    body: [
      'My little sprout,',
      'After Tomas died, I let the jars go. All of them. I did not water them, did not open the curtains. The moss went brown. The bells fell over. I thought: let it all fall, then.',
      'And then one morning I saw a snail. One snail, in the dead leaves at the bottom of jar No. 3, slowly eating what had fallen and turning it back into soil. It did not know it was being brave. It was just being a snail.',
      'I opened the curtains that afternoon.',
      'Whatever falls in your life, and things will, let something slow and patient turn it into soil. Bring in two Snails and let them turn the fallen leaves back into earth, while fifteen plants keep growing.',
    ],
    sign: 'Nana Wren',
    request: { text: 'Let Snails turn 3 piles of leaf litter into soil (keep 15 plants)', check: (s, c, b) => c.plants >= 15 && (s.stats.recycled || 0) - b.recycled >= 3,
      progress: (s, c, b) => `${Math.min(3, Math.floor((s.stats.recycled || 0) - b.recycled))}/3` },
    reward: 80,
  },
  {
    id: 'forgetting',
    title: 'The fog',
    from: 'Wren',
    date: 'Morning post',
    gate: 'day',
    body: [
      'My little sprout,',
      'Here it is, then. The doctor has a long word for it. I have a short one: fog.',
      'Some mornings I do not know my own kitchen. Last week I put the kettle in the bread bin and stood there for a long time, wondering why the bread bin would not boil. I laughed about it. Then I cried about it. Then I sat down and wrote these letters, all of them, while the fog was thin.',
      'I have gone to live at Larkspur House. It is the white cottage across the valley, the one with the lamp. They are kind there. There is a nurse called Ada who sings badly and well at the same time.',
      'I did not tell you because I wanted you to remember me as the Nana who knew everything about moss. Make the bells glow for me. Eight of them. I would like to think I can see them from here.',
    ],
    sign: 'Nana Wren',
    request: { text: 'Bloom 8 Glowbells', check: (s, c, b) => s.stats.bloomed - b.bloomed >= 8, progress: (s, c, b) => `${Math.min(8, s.stats.bloomed - b.bloomed)}/8` },
    reward: 90,
  },
  {
    id: 'fireflies',
    title: 'Holding a light',
    from: 'Wren',
    date: 'Morning post',
    gate: 'day',
    body: [
      'My little sprout,',
      'Do you remember the summer you were six, when you caught a firefly in your hands and wouldn\'t let it go? You cried because its light went out. I told you: a light you hold too tightly stops shining. You opened your hands and it flew up into the dark and lit again, and you shouted "it forgave me!"',
      'I have thought about that every day since the doctor\'s office. I am trying very hard not to hold on too tightly. To my memories. To you.',
      'Bring fireflies to the jar. Three of them, and let them carry light from bell to bell twice.',
    ],
    sign: 'Nana Wren',
    request: { text: 'Have 3 Fireflies and 2 pollinations', check: (s, c, b) => c.firefly >= 3 && s.stats.pollinated - b.pollinated >= 2, progress: (s, c, b) => `${Math.min(3, c.firefly)}/3 fireflies, ${Math.min(2, s.stats.pollinated - b.pollinated)}/2 pollinated` },
    reward: 100,
  },
  {
    id: 'badday',
    title: 'A different hand',
    from: 'Wren',
    date: 'Morning post (the handwriting wobbles)',
    gate: 'day',
    body: [
      'Dear Marianne,',
      'The jar is on the windowsill. Is it watered. I can\'t remember if I watered it. Tomas says not to fuss but Tomas has gone to the mill and it is getting dark.',
      'Marianne you must tell the baby about the moss. The moss knows the baby\'s name. I told it first.',
      'Where is the lamp',
      '',
      'P.S. from Ada, the nurse at Larkspur: I am so sorry. Wren wrote this one on a hard day, and she asked me to post it anyway, because she said you deserved the true ones too. Marianne was your mother\'s name. Wren knows it is you. Somewhere under the fog, she always knows. Please keep the jar whole. It matters to her more than she can say.',
    ],
    sign: '(unsigned)',
    request: { text: 'Keep 5 species alive at the same time', check: (s, c) => c.species >= 5, progress: (s, c) => `${Math.min(5, c.species)}/5` },
    reward: 110,
  },
  {
    id: 'ada',
    title: 'From Larkspur House',
    from: 'Ada',
    date: 'Morning post (typed)',
    gate: 'day',
    body: [
      'Dear jar keeper,',
      'I hope you don\'t mind me writing. My name is Ada. I look after your grandmother.',
      'Every evening, around the time the lamps come on, Wren asks to sit by the window in the common room. She looks across the valley, at your cottage. At your window. She says, "Is the jar still green?" And I say yes, because I can see a little glow over there some nights, and I choose to believe it is yours.',
      'She has started keeping the lamp in her window lit. Two short, one long. She won\'t tell me why. I think you know.',
      'If you could make the jar shine its very brightest, I will make sure she is at the window to see it.',
    ],
    sign: 'Warmly,\nAda Okafor, Larkspur House',
    request: { text: 'Reach 350 Harmony', check: (s) => s.harmony >= 350, progress: (s) => `${Math.min(350, s.harmony)}/350` },
    reward: 120,
  },
  {
    id: 'last',
    title: 'The last letter from the kitchen table',
    from: 'Wren',
    date: 'Morning post (the last in the bundle)',
    gate: 'day',
    body: [
      'My little sprout,',
      'This is the last one I wrote at the kitchen table. If Mr. Pell has done his job, it means you have kept that jar alive for a long while now, and I am very probably further into the fog than I would like.',
      'Don\'t be sad for too long. Everything in that jar was once something else. The moss was rain. The soil was leaves. The leaves were sunlight. Nothing is ever really lost in a jar. It just changes into the next thing that needs it.',
      'I will be changing too. But you will have the moss, and the moss knows your name.',
      'One last thing. Keep it thriving for three days in a row. Then bring it to me. I want to see it with my own eyes, while they still know what they are looking at.',
    ],
    sign: 'All my love, every last drop of it,\nNana Wren',
    request: { text: 'Keep the jar thriving 3 days in a row', check: (s, c, b) => s.thriving >= 3 && dayNumber(s) - b.day >= 3, progress: (s) => `${Math.min(3, s.thriving)}/3 days` },
    reward: 150,
  },
  {
    id: 'visit',
    title: 'Fireflies at Larkspur',
    from: 'Ada',
    date: 'Morning post',
    gate: 'day',
    body: [
      'Dear jar keeper,',
      'I have been a nurse for nineteen years and I have never written a letter like this one.',
      'When you brought the jar in, Wren did not know you at first. I saw it in your face, and I am sorry. But you sat with her anyway, and you put the jar in her hands, and when the room went dim the fireflies came on.',
      'And she said your name. Not your mother\'s. Yours. She said, "My little sprout. You kept it green." Clear as morning. You talked for almost an hour about moss and your grandfather and a firefly that forgave you. I had to leave the room for a minute.',
      'She is foggy again today. But she asked me to write something down for you, in her own words, and I promised I would copy it exactly.',
      '"I remembered the fireflies. Keep the light on."',
    ],
    sign: 'With gratitude,\nAda',
    request: null,
    reward: 200,
  },
  {
    id: 'keeper',
    title: 'Two short, one long',
    from: 'Ada',
    date: 'Some mornings later',
    gate: 'day',
    body: [
      'Dear jar keeper,',
      'Wren is comfortable, and she is often happy, in the way of someone listening to music in another room.',
      'Most days she doesn\'t remember much. But every evening she asks for the lamp to be lit, and she sits by the window and looks across the valley at yours. Two short, one long.',
      'I have started telling her about the jar: what bloomed, who hatched, whether the snails are behaving. She smiles at all the right places.',
      'So keep growing it, would you? Every bloom, every firefly, every new green thing. I will carry the news across the valley. And at night, when you see the lamp in our window, you\'ll know she is thinking of you.',
    ],
    sign: 'Ada\n\n(The jar is yours now, keeper. It always was.)',
    request: null,
    reward: 100,
  },
];

// Small notes "found in the soil" the first time each species appears.
export const MEMORIES = {
  flower: 'A pressed glowbell falls out of the seed packet. On the back, in pencil: "River, June. He asked twice."',
  nibbler: 'A note in the seed tin: "Nibblers! Don\'t panic. Panic is bad for moss. W."',
  hunter: 'Scratched on the beetle box lid: "Tomas\'s favourites. He named every one Gerald."',
  snail: 'Written on the snail jar\'s label: "Jar No. 3. The brave one."',
  firefly: 'A child\'s drawing taped inside the firefly box: a yellow scribble and the words "IT FORGAVE ME".',
};

// ---------- state ----------
export function initStory(s) {
  if (!s.story) s.story = { next: 0, read: [], active: null, base: null, readyKey: '', memories: [] };
  return s.story;
}

function snapshot(s) {
  return { bloomed: s.stats.bloomed, pollinated: s.stats.pollinated, nibBorn: s.stats.nibBorn || 0, recycled: s.stats.recycled || 0, thriving: s.thriving, day: dayNumber(s) };
}

function tomorrowKey(todayKeyStr) {
  const [y, m, d] = todayKeyStr.split('-').map(Number);
  const t = new Date(y, m - 1, d + 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

// Is a new letter waiting in the letterbox (delivered but unread)?
export function letterWaiting(s, today) {
  const st = initStory(s);
  if (st.active || st.next >= CHAPTERS.length) return false;
  const ch = CHAPTERS[st.next];
  return ch.gate === 'now' || !st.readyKey || today >= st.readyKey;
}

// The player opens the waiting letter: it becomes the active request.
export function openLetter(s, today) {
  const st = initStory(s);
  const ch = CHAPTERS[st.next];
  st.read.push(ch.id);
  st.next++;
  st.base = snapshot(s);
  if (ch.request) st.active = ch.id;
  else {
    st.active = null;
    s.dew += ch.reward; // letters without a request give their gift on reading
    if (today) st.readyKey = tomorrowKey(today);
  }
  return ch;
}

// Call regularly: completes the active request. Returns the finished chapter or null.
export function checkStory(s, today) {
  const st = initStory(s);
  if (!st.active) return null;
  const ch = CHAPTERS.find((x) => x.id === st.active);
  if (!ch || !ch.request) { st.active = null; return null; }
  if (!ch.request.check(s, census(s), st.base || snapshot(s))) return null;
  st.active = null;
  s.dew += ch.reward;
  // the next letter comes tomorrow morning unless it is an "arrives now" letter
  st.readyKey = tomorrowKey(today);
  return ch;
}

export function requestProgress(s) {
  const ch = activeRequest(s);
  if (!ch || !ch.request.progress) return '';
  return ch.request.progress(s, census(s), s.story.base);
}

export function activeRequest(s) {
  const st = initStory(s);
  if (!st.active) return null;
  return CHAPTERS.find((x) => x.id === st.active) || null;
}

export function nextChapter(s) {
  const st = initStory(s);
  return st.next < CHAPTERS.length ? CHAPTERS[st.next] : null;
}

export function memoryFor(s, k) {
  const st = initStory(s);
  if (!MEMORIES[k] || st.memories.includes(k)) return null;
  st.memories.push(k);
  return MEMORIES[k];
}
