let isMuted = false;
let bgmAudio = null;

function playFile(url, volume = 0.7) {
  if (isMuted || !url) return;
  const audio = new Audio(url);
  audio.volume = volume;
  audio.play().catch(() => {}); // Safely ignore if blocked before first click/key
}

const SFX = {
  punch:      () => playFile(GAME_CONFIG.audio?.punch, 0.7),
  kick:       () => playFile(GAME_CONFIG.audio?.kick, 0.8),
  block:      () => playFile(GAME_CONFIG.audio?.block, 0.65),
  super:      () => playFile(GAME_CONFIG.audio?.superMove, 0.9),
  roundStart: () => playFile(GAME_CONFIG.audio?.roundStart, 0.8),
  ko:         () => playFile(GAME_CONFIG.audio?.ko, 0.95),
  toggleMute: () => {
    isMuted = !isMuted;
    if (bgmAudio) bgmAudio.muted = isMuted;
    return isMuted;
  }
};

const BGM = {
  start: () => {
    if (bgmAudio || !GAME_CONFIG.audio?.bgm) return;
    bgmAudio = new Audio(GAME_CONFIG.audio.bgm);
    bgmAudio.loop = true;
    bgmAudio.volume = 0.35;
    bgmAudio.muted = isMuted;
    bgmAudio.play().catch(() => {});
  },
  stop: () => {
    if (bgmAudio) {
      bgmAudio.pause();
      bgmAudio.currentTime = 0;
    }
  }
};