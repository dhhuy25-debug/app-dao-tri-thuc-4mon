// Gentle Web Audio API music & sound effects (never auto-plays before user gesture)
let audioCtx: AudioContext | null = null;
let soundEnabled = true;
let bgmTimer: number | null = null;
let bgmStep = 0;

// Soft pentatonic adventure melody (C5, D5, E5, G5, A5)
const BGM_NOTES = [523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 880.0, 783.99];

function getCtx(): AudioContext | null {
  if (!soundEnabled || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
  if (!enabled) {
    stopMapMusic();
  }
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  delay = 0,
  gainVal = 0.06
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0008, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.03);
}

export function startMapMusic(): void {
  if (!soundEnabled || typeof window === 'undefined' || bgmTimer !== null) return;
  bgmTimer = window.setInterval(() => {
    if (!soundEnabled) return;
    const freq = BGM_NOTES[bgmStep % BGM_NOTES.length];
    bgmStep += 1;
    playTone(freq, 0.45, 'sine', 0, 0.018);
  }, 950);
}

export function stopMapMusic(): void {
  if (bgmTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(bgmTimer);
    bgmTimer = null;
  }
}

export function playOpenIslandSound(): void {
  playTone(440, 0.14, 'triangle', 0, 0.06);
  playTone(554.37, 0.16, 'triangle', 0.07, 0.06);
  playTone(659.25, 0.22, 'triangle', 0.14, 0.07);
}

export function playSelectOptionSound(): void {
  playTone(587.33, 0.09, 'sine', 0, 0.045);
}

export function playCorrectFirstTrySound(): void {
  playTone(523.25, 0.12, 'triangle', 0, 0.07);
  playTone(659.25, 0.14, 'triangle', 0.08, 0.075);
  playTone(783.99, 0.16, 'triangle', 0.16, 0.08);
  playTone(1046.5, 0.28, 'sine', 0.24, 0.085);
}

export function playCorrectSecondTrySound(): void {
  playTone(523.25, 0.12, 'sine', 0, 0.06);
  playTone(659.25, 0.2, 'sine', 0.09, 0.065);
}

// Gentle encouraging sound (no harsh negative buzzer)
export function playGentleEncourageSound(): void {
  playTone(440, 0.16, 'sine', 0, 0.04);
  playTone(392, 0.22, 'sine', 0.12, 0.035);
}

export function playVictoryFanfare(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
  notes.forEach((n, idx) => {
    playTone(n, 0.28, 'triangle', idx * 0.09, 0.075);
  });
}

export function playCertificateSound(): void {
  playTone(659.25, 0.18, 'sine', 0, 0.065);
  playTone(783.99, 0.2, 'sine', 0.1, 0.065);
  playTone(1046.5, 0.36, 'triangle', 0.2, 0.08);
}

export function playHookLaunchSound(): void {
  playTone(340, 0.12, 'triangle', 0, 0.055);
  playTone(260, 0.16, 'sine', 0.06, 0.045);
}

export function playTargetCatchSound(): void {
  playTone(587.33, 0.09, 'triangle', 0, 0.06);
  playTone(783.99, 0.12, 'triangle', 0.06, 0.065);
  playTone(1046.5, 0.18, 'sine', 0.12, 0.07);
}

export function playShootPopSound(): void {
  playTone(480, 0.08, 'sine', 0, 0.05);
  playTone(920, 0.11, 'triangle', 0.04, 0.06);
}

export function playWaterSplashSound(): void {
  playTone(392, 0.09, 'sine', 0, 0.05);
  playTone(523.25, 0.12, 'sine', 0.05, 0.055);
  playTone(698.46, 0.16, 'triangle', 0.1, 0.06);
}

export function playLuckBonusSound(): void {
  playTone(659.25, 0.08, 'triangle', 0, 0.065);
  playTone(880, 0.1, 'triangle', 0.07, 0.07);
  playTone(1174.66, 0.14, 'triangle', 0.14, 0.075);
  playTone(1567.98, 0.24, 'sine', 0.21, 0.08);
}

export function playTrapAlertSound(): void {
  playTone(311.13, 0.11, 'sawtooth', 0, 0.035);
  playTone(277.18, 0.14, 'triangle', 0.08, 0.045);
  playTone(440, 0.16, 'sine', 0.17, 0.05);
}
