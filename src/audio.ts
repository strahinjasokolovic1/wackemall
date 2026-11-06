// Mali 8-bit zvuci preko WebAudio (bez fajlova). Pokrecu se tek posle prvog dodira.
let ac: AudioContext | null = null;
let muted = false;

export function unlockAudio(): void {
  if (!ac) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ac = new Ctor();
  }
  if (ac.state === 'suspended') void ac.resume();
}

export function setMuted(m: boolean): void {
  muted = m;
}
export function isMuted(): boolean {
  return muted;
}

function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol = 0.12, delay = 0): void {
  if (!ac || muted) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

// Sum se pravi jednom i koristi za svaki udarac (ranije se pravio novi bafer na svaki klik).
let noiseBuf: AudioBuffer | null = null;
let noiseDur = 0;
function getNoise(dur: number): AudioBuffer | null {
  if (!ac) return null;
  if (!noiseBuf || noiseDur !== dur) {
    const len = Math.floor(ac.sampleRate * dur);
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    noiseDur = dur;
  }
  return noiseBuf;
}

function noiseBurst(dur: number, freq: number, vol = 0.25): void {
  if (!ac || muted) return;
  const t = ac.currentTime;
  const buf = getNoise(dur);
  if (!buf) return;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(200, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(t);
}

let lastSplat = -1;
let lastMiss = -1;

export const sfx = {
  /** Mljac! (udarac + rasprskavanje sluzi) */
  splat(combo: number): void {
    // kad se udara jako brzo, ne pravi gomilu zvukova u istom trenutku
    if (!ac || muted) return;
    if (ac.currentTime - lastSplat < 0.06) return;
    lastSplat = ac.currentTime;
    noiseBurst(0.22, 2400, 0.3);
    tone('square', 180, 60, 0.12, 0.1);
    tone('square', 520 + Math.min(combo, 20) * 30, 900 + Math.min(combo, 20) * 40, 0.07, 0.05, 0.03);
  },
  /** Blop kad zombi izlazi iz bare */
  rise(): void {
    tone('triangle', 140, 320, 0.12, 0.09);
  },
  /** Promasaj (tap na praznu baru) */
  miss(): void {
    if (!ac || muted || ac.currentTime - lastMiss < 0.06) return;
    lastMiss = ac.currentTime;
    tone('square', 110, 90, 0.05, 0.04);
  },
  gameOver(): void {
    tone('square', 392, 370, 0.18, 0.08, 0);
    tone('square', 330, 311, 0.18, 0.08, 0.2);
    tone('square', 262, 247, 0.18, 0.08, 0.4);
    tone('square', 196, 98, 0.5, 0.09, 0.6);
  },
  /** Otkucaj sata u poslednjih 10 sekundi */
  tick(urgent: boolean): void {
    tone('square', urgent ? 1320 : 990, urgent ? 1320 : 990, 0.04, 0.05);
  },
  record(): void {
    [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, 0.1, 0.06, 0.9 + i * 0.1));
  },
  click(): void {
    tone('square', 660, 880, 0.06, 0.05);
  },
};
