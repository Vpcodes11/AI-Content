# Terrarium

A cozy ecosystem sim in a jar, built for **YouTube Playables** first. It's one HTML5 codebase that can later ship to CrazyGames, Poki, Telegram and Discord through `src/platform.js`.

**Why this game:** in the Playables catalog, Simulation earns about 22% of plays from only about 12% of games. Brain & Puzzle, the most crowded genre, earns about 24% of plays from about 37% of games. Terrarium is a simulation with emergent behavior, not another tycoon or puzzle clone. It's built for people who keep a game open while they watch videos.

## How it plays
- Water the soil, plant Moss, and the jar comes alive. Living things earn **dew**, which you spend on new species.
- There are 7 species, unlocked by milestones: Moss → Glowbell → Nibbler (grazer) → Dotbeetle (hunts nibblers) → Snail (recycles leaf litter) → Firefly (pollinates at night). Mushrooms appear on their own on rich soil.
- The jar is a closed water cycle: water evaporates, condenses on the glass at night, and drips back. Plants that die become leaf litter, and the litter feeds the soil.
- **Harmony** rewards many species living together, not spamming one. It goes up with your thriving-day streak and is sent as the Playables score.
- **Daily goal:** one goal per calendar day, picked only from species you've unlocked, worth +60 dew.
- **While you were away:** when you come back, the jar catches up (capped at 20 minutes of sim time so a long absence can't wipe it) and you get dew for the time away.

## The story: "The Jar Keeper's Letters"
Your grandmother Wren left a bundle of letters with the village postman before she moved away. They arrive one at a time. Each letter tells part of her life through the jar's species and asks you to grow something. The mystery is why she left, and who keeps a lamp lit in the cottage across the valley.

- 14 letters. The first 4 come back to back in the first session; after that the postman comes each morning (one per real calendar day), and each letter's request must be done before the next can come. A full playthrough takes about 11 days.
- Arc: inheritance → her life (moss, Glowbells, Tomas) → the reveal (she is forgetting; she lives at Larkspur House, the cottage you see from the window) → a bad-day letter → the nurse's letters → the visit → a bittersweet, hopeful ending where you become the jar keeper.
- Notes "found in the soil" the first time each species appears.
- Content and rules live in `src/story.js`; `node tools/story-test.js` plays the whole story with a scripted player to prove every request can be completed.

## Seasons and the field journal
- The season turns every real week (spring, summer, autumn, winter). Each one repaints the window view and brings its own falling petals, seeds, leaves or snow, plus frost on the panes in winter.
- Each season can bring one rare visitor: Blossom Nibbler (spring), Two-spot Beetle (summer), Golden Snail (autumn), Frost Firefly (winter). The Moonlit Glowbell can bloom at night in any season.
- The field journal (book button) has entries for 7 species and 5 rare variants. Finding all of them takes at least a full four-week cycle.
- After Ada's letter, the lamp in the cottage across the valley blinks two short, one long at night.

## Run locally
```bash
cd games/terrarium
python3 -m http.server 8080   # or any static server; ES modules need http://, not file://
# open http://localhost:8080
```
Number keys 1–7 select tools.

## Test and build
```bash
node tools/sim-test.js            # sim invariants, save/load, offline, challenges
node tools/sim-test.js --report   # + per-day balance table from a scripted player
node tools/build.js               # dist/terrarium-playables.zip, checks Playables size/filename rules
```

## Files
| File | What it does |
|---|---|
| `src/sim.js` | All game rules. Pure and deterministic (seeded RNG), no DOM. Headless tests run against it. |
| `src/render.js` | Draws the jar, plants and critters each frame from cached watercolour sprites |
| `src/paint.js` | Watercolour toolkit (washes, light-aware ink, dry brush, soft blur) plus the art-direction rules |
| `src/scene.js` | The painted room (wallpaper, window view, curtains, sill, props), day and night versions |
| `src/game.js` | Loop, input, HUD, saving, daily goal, offline catch-up |
| `src/platform.js` | **Store adapter.** Saves, score, pause/resume, audio and load signals for YouTube Playables, falling back to localStorage on the plain web. Add a branch here for each new store. |
| `src/story.js` | The letters, their requests, daily pacing and the notes found in the soil |
| `src/seasons.js` | Weekly seasons, rare variants and the field journal entries |
| `src/challenges.js` | Daily goals |
| `src/audio.js` | Synthesized sound effects, a generative music-box tune and night crickets (no audio files) |

## Playables checklist
- [x] SDK loaded via `<script src="https://www.youtube.com/game_api/v1">` before game code
- [x] `firstFrameReady()` after the first draw, `gameReady()` once the player can interact
- [x] Saves through `ytgame.game.saveData/loadData` (about 10 KB, under the 500 KiB SHOULD limit)
- [x] `onPause`/`onResume` stop the loop and audio; respects `isAudioEnabled` and its change event
- [x] `engagement.sendScore` with best Harmony
- [x] Relative paths, filenames match `[A-Za-z0-9_.-]`, bundle far under 15 MiB
- [x] Portrait and landscape layouts
- [ ] Test inside the Playables test suite / SDK test harness before submitting
- [ ] Localization (`ytgame.system.getLanguage()`), currently English only
- [ ] Store art: icon and cover images for the submission form
