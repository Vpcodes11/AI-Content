// Platform adapter. The game talks only to this interface, so the same build can
// target YouTube Playables, plain web, and later other stores (CrazyGames, Poki,
// Telegram, Discord...) by adding a branch here instead of touching game code.

const SAVE_KEY = 'terrarium.save.v1';

function detect() {
  const yt = typeof window !== 'undefined' ? window.ytgame : undefined;
  if (yt && yt.IN_PLAYABLES_ENV) return { name: 'youtube', yt };
  return { name: 'web', yt: null };
}

const env = detect();
const yt = env.yt;

function safe(fn, fallback) {
  try {
    return fn();
  } catch (e) {
    console.warn('[platform]', e);
    return fallback;
  }
}

export const platform = {
  name: env.name,

  // Call once the first frame has been drawn (Playables loading requirement).
  firstFrameReady() {
    if (yt) safe(() => yt.game.firstFrameReady());
  },

  // Call once the player can interact.
  gameReady() {
    if (yt) safe(() => yt.game.gameReady());
  },

  async load() {
    if (yt) {
      try {
        return (await yt.game.loadData()) || '';
      } catch (e) {
        this.logError();
        return '';
      }
    }
    return safe(() => localStorage.getItem(SAVE_KEY) || '', '');
  },

  async save(data) {
    if (yt) {
      try {
        await yt.game.saveData(data);
      } catch (e) {
        this.logWarning();
      }
      return;
    }
    safe(() => localStorage.setItem(SAVE_KEY, data));
  },

  onPause(cb) {
    if (yt) safe(() => yt.system.onPause(cb));
    document.addEventListener('visibilitychange', () => { if (document.hidden) cb(); });
  },

  onResume(cb) {
    if (yt) safe(() => yt.system.onResume(cb));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) cb(); });
  },

  audioEnabled() {
    return yt ? safe(() => yt.system.isAudioEnabled(), true) : true;
  },

  onAudioChange(cb) {
    if (yt) safe(() => yt.system.onAudioEnabledChange(cb));
  },

  sendScore(value) {
    if (yt) safe(() => yt.engagement.sendScore({ value: Math.max(0, Math.floor(value)) }));
  },

  logError() {
    if (yt) safe(() => yt.health.logError());
  },

  logWarning() {
    if (yt) safe(() => yt.health.logWarning());
  },
};
