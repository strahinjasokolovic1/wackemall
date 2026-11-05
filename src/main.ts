import './style.css';
import tileUrl from './assets/pozadina-sara.png';
import { C } from './palette';
import { ctx2d, type Sprite } from './pixel';
import { drawText, type TextStyle } from './font';
import {
  makeDrop,
  makeImpact,
  makePuddle,
  makeSplat,
  makeZombie,
  PUDDLE_SURFACE,
  PUDDLE_W,
  ZOMBIE_BASE,
  ZOMBIE_H,
  ZOMBIE_W,
} from './sprites';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';

// ---------------------------------------------------------------------------
// Platno: mala logicka rezolucija (pixel art), CSS je uvecava bez zamucenja.
// ---------------------------------------------------------------------------
const W = 128;
let H = 256;
let scale = 1;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const g = ctx2d(canvas);

// ---------------------------------------------------------------------------
// Sprajtovi
// ---------------------------------------------------------------------------
const SPR = {
  zombie: makeZombie(),
  zombieDead: makeZombie({ dead: true }),
  puddle: makePuddle(),
  splat: makeSplat(),
  impact: makeImpact(),
  drops: [makeDrop(1), makeDrop(2), makeDrop(3), makeDrop(2, true), makeDrop(1, true)],
};

let tile: CanvasPattern | null = null;
const tileImg = new Image();
tileImg.src = tileUrl;
tileImg.onload = () => {
  tile = g.createPattern(tileImg, 'repeat');
};

// ---------------------------------------------------------------------------
// Stil teksta (kao naslovi na HZS sajtu: zelena sluz sa kapljicama)
// ---------------------------------------------------------------------------
const SLIME_TITLE: TextStyle = {
  fill: C.green,
  shine: C.lightGreen,
  shade: C.darkGreen,
  lowerShade: true,
  drips: true,
};
const WHITE: TextStyle = { fill: C.white, shade: '#B9C0CC' };
const GREEN: TextStyle = { fill: C.lightGreen, shade: C.green };
const GRAY: TextStyle = { fill: C.gray };

// ---------------------------------------------------------------------------
// Stanje igre
// ---------------------------------------------------------------------------
type Screen = 'menu' | 'play' | 'over';
type Phase = 'wait' | 'warn' | 'rise' | 'up' | 'sink' | 'hit';

interface Hole {
  x: number; // centar
  y: number; // linija povrsine bare
  wobble: number; // ms preostalo za "drmanje" bare posle promasaja
  stain: number; // ms preostalo za flekou posle udarca
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  floor: number;
  spr: Sprite;
  life: number;
  landed: boolean;
}

interface Popup {
  x: number;
  y: number;
  t: number;
  text: string;
}

const STORE_KEY = 'wackemall.rekord';
const MUTE_KEY = 'wackemall.mute';

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* privatni rezim: rekord vazi samo do zatvaranja */
  }
}

let screen: Screen = 'menu';
let score = 0;
let best = Number(load(STORE_KEY) ?? 0) || 0;
let newBest = false;
setMuted(load(MUTE_KEY) === '1');

const holes: Hole[] = Array.from({ length: 6 }, () => ({ x: 0, y: 0, wobble: 0, stain: 0 }));

const z = {
  hole: -1,
  phase: 'wait' as Phase,
  t: 0,
  warn: 0,
  rise: 0,
  up: 0,
  gap: 0,
  hitX: 0,
  hitY: 0,
};

let particles: Particle[] = [];
let popups: Popup[] = [];
let shake = 0;
let flash = 0;
let overT = 0; // ms od kraja igre
let clock = 0; // ukupno vreme (animacije menija, treptanje)

// ---------------------------------------------------------------------------
// Raspored: 2 kolone x 3 reda, prilagodjen visini ekrana
// ---------------------------------------------------------------------------
function layout(): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const aspect = vh / vw;
  H = Math.round(Math.min(290, Math.max(240, W * aspect)));
  canvas.width = W;
  canvas.height = H;
  g.imageSmoothingEnabled = false;
  scale = Math.min(vw / W, vh / H);
  canvas.style.width = `${W * scale}px`;
  canvas.style.height = `${H * scale}px`;
  // pozadina oko platna: ista plocica, istog uvecanja
  document.body.style.backgroundSize = `${4 * scale}px ${8 * scale}px`;
  if (tileImg.complete) tile = g.createPattern(tileImg, 'repeat');

  const top = 58 + ZOMBIE_BASE - 4; // ispod HUD-a ima mesta za glavu zombija
  const bottom = H - 14;
  const gap = Math.min(72, (bottom - top) / 2);
  const mid = (top + bottom) / 2;
  const cols = [32, W - 32];
  for (let i = 0; i < 6; i++) {
    const r = Math.floor(i / 2);
    holes[i].x = cols[i % 2];
    holes[i].y = Math.round(mid + (r - 1) * gap);
  }
}

// ---------------------------------------------------------------------------
// Tezina raste sa poenima
// ---------------------------------------------------------------------------
function nextZombie(): void {
  let h = Math.floor(Math.random() * 6);
  if (h === z.hole) h = (h + 1 + Math.floor(Math.random() * 5)) % 6;
  const s = score;
  z.hole = h;
  z.phase = 'warn';
  z.t = 0;
  z.warn = Math.max(90, 280 - s * 7);
  z.rise = Math.max(110, 250 - s * 4);
  z.up = Math.max(360, 1000 - s * 20);
}

function startGame(): void {
  screen = 'play';
  score = 0;
  newBest = false;
  particles = [];
  popups = [];
  holes.forEach((h) => {
    h.stain = 0;
    h.wobble = 0;
  });
  z.hole = -1;
  z.phase = 'wait';
  z.t = 0;
  z.gap = 500;
}

function gameOver(): void {
  screen = 'over';
  overT = 0;
  shake = 350;
  flash = 120;
  if (score > best) {
    best = score;
    newBest = true;
    save(STORE_KEY, String(best));
    sfx.gameOver();
    sfx.record();
  } else {
    sfx.gameOver();
  }
  if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
}

/** Koliko je zombija izaslo iz bare (0..1). */
function zombieUp(): number {
  switch (z.phase) {
    case 'rise': {
      const k = Math.min(1, z.t / z.rise);
      return 1 - (1 - k) * (1 - k);
    }
    case 'up':
      return 1;
    case 'sink': {
      const k = Math.min(1, z.t / z.rise);
      return 1 - k * k;
    }
    default:
      return 0;
  }
}

function whack(px: number, py: number): void {
  const h = holes[z.hole];
  score++;
  z.phase = 'hit';
  z.t = 0;
  z.hitX = px;
  z.hitY = py;
  z.gap = Math.max(70, 330 - score * 9);
  h.stain = 1400;
  shake = 90;
  sfx.splat(score);
  if (navigator.vibrate) navigator.vibrate(25);

  // splash: kapljice lete na sve strane i padaju nazad na zemlju
  const up = zombieUp();
  const cy = h.y - ZOMBIE_BASE * up * 0.55;
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.25;
    const sp = 0.06 + Math.random() * 0.13;
    particles.push({
      x: h.x + (Math.random() - 0.5) * 16,
      y: cy + (Math.random() - 0.5) * 14,
      vx: Math.cos(a) * sp * 1.2,
      vy: Math.sin(a) * sp - 0.04,
      floor: h.y + 2 + Math.random() * 12,
      spr: SPR.drops[Math.floor(Math.random() * SPR.drops.length)],
      life: 900 + Math.random() * 300,
      landed: false,
    });
  }
  popups.push({ x: h.x, y: h.y - ZOMBIE_H + 4, t: 0, text: '+1' });
}

// ---------------------------------------------------------------------------
// Unos (tap / klik)
// ---------------------------------------------------------------------------
function toLogical(e: PointerEvent): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}

function inMuteButton(x: number, y: number): boolean {
  return x < 24 && y < 22;
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockAudio();
  const { x, y } = toLogical(e);

  if (inMuteButton(x, y)) {
    setMuted(!isMuted());
    save(MUTE_KEY, isMuted() ? '1' : '0');
    sfx.click();
    return;
  }

  if (screen === 'menu') {
    sfx.click();
    startGame();
    return;
  }
  if (screen === 'over') {
    if (overT > 900) {
      sfx.click();
      startGame();
    }
    return;
  }

  // igra: koja bara je pogodjena?
  // (ako se zone preklapaju, prednost ima bara u kojoj je zombi)
  const inHole = (h: Hole) => Math.abs(x - h.x) <= 32 && y >= h.y - ZOMBIE_BASE - 8 && y <= h.y + 16;
  let idx = z.hole >= 0 && inHole(holes[z.hole]) ? z.hole : -1;
  if (idx < 0) idx = holes.findIndex(inHole);
  if (idx < 0) return;
  const hittable = (z.phase === 'rise' || z.phase === 'up' || z.phase === 'sink') && zombieUp() > 0.12;
  if (idx === z.hole && hittable) {
    whack(x, y);
  } else {
    holes[idx].wobble = 160;
    sfx.miss();
  }
});

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------
function update(dt: number): void {
  clock += dt;
  shake = Math.max(0, shake - dt);
  flash = Math.max(0, flash - dt);
  for (const h of holes) {
    h.wobble = Math.max(0, h.wobble - dt);
    h.stain = Math.max(0, h.stain - dt);
  }

  for (const p of particles) {
    p.life -= dt;
    if (p.landed) continue;
    p.vy += 0.00055 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.vy > 0 && p.y >= p.floor) {
      p.y = p.floor;
      p.landed = true;
      p.life = Math.min(p.life, 450);
    }
  }
  particles = particles.filter((p) => p.life > 0);
  for (const p of popups) p.t += dt;
  popups = popups.filter((p) => p.t < 700);

  if (screen === 'over') {
    overT += dt;
    return;
  }
  if (screen !== 'play') return;

  z.t += dt;
  switch (z.phase) {
    case 'wait':
      if (z.t >= z.gap) nextZombie();
      break;
    case 'warn':
      if (z.t >= z.warn) {
        z.phase = 'rise';
        z.t = 0;
        sfx.rise();
      }
      break;
    case 'rise':
      if (z.t >= z.rise) {
        z.phase = 'up';
        z.t = 0;
      }
      break;
    case 'up':
      if (z.t >= z.up) {
        z.phase = 'sink';
        z.t = 0;
      }
      break;
    case 'sink':
      if (z.t >= z.rise) {
        // zombi se vratio u baru, a nije udaren: kraj igre
        z.phase = 'up';
        z.t = 0;
        gameOver();
      }
      break;
    case 'hit':
      if (z.t >= 160) {
        z.phase = 'wait';
        z.t = 0;
      }
      break;
  }
}

// ---------------------------------------------------------------------------
// Crtanje
// ---------------------------------------------------------------------------
function drawBackground(): void {
  g.fillStyle = C.black;
  g.fillRect(0, 0, W, H);
  if (tile) {
    g.fillStyle = tile;
    g.fillRect(0, 0, W, H);
  }
}

function drawSteppedAlpha(a: number, fn: () => void): void {
  // pixel art: providnost u par koraka umesto glatko
  const stepped = Math.ceil(a * 3) / 3;
  if (stepped <= 0) return;
  g.globalAlpha = stepped;
  fn();
  g.globalAlpha = 1;
}

function drawZombieInHole(h: Hole, up: number, spr: Sprite, sway = 0): void {
  const zx = Math.round(h.x - ZOMBIE_W / 2 + 1 + sway);
  const hidden = (1 - up) * (ZOMBIE_BASE + 2);
  const zy = Math.round(h.y - ZOMBIE_BASE + hidden);
  g.save();
  g.beginPath();
  g.rect(0, 0, W, h.y + 2);
  g.clip();
  g.drawImage(spr, zx, zy);
  g.restore();
}

function drawHole(i: number): void {
  const h = holes[i];
  const px = Math.round(h.x - PUDDLE_W / 2);
  let py = h.y - PUDDLE_SURFACE;
  if (h.wobble > 0) py += Math.floor(h.wobble / 40) % 2;

  // senka ispod bare
  g.fillStyle = 'rgba(28,22,13,0.55)';
  g.fillRect(px + 4, py + 15, PUDDLE_W - 8, 3);

  // fleka posle udarca (ispod bare)
  if (h.stain > 0) {
    drawSteppedAlpha(Math.min(1, h.stain / 700), () =>
      g.drawImage(SPR.splat, Math.round(h.x - SPR.splat.width / 2), py - 3),
    );
  }

  // upozorenje: bara mehuri pre nego sto zombi izadje
  const active = screen !== 'menu' && z.hole === i;
  let bulge = 0;
  if (active && z.phase === 'warn') bulge = Math.floor(z.t / 60) % 2;
  g.drawImage(SPR.puddle.full, px, py - bulge);

  // mehurici u mirovanju
  const bt = (clock + i * 977) % 2600;
  if (bt < 500) {
    const r = bt < 350 ? 1 : 2;
    const bx = px + 14 + ((i * 13) % 28);
    const by = py + 7;
    g.fillStyle = C.black;
    g.fillRect(bx - r, by - r - 1, r * 2 + 1, r * 2 + 1);
    g.fillStyle = bt < 350 ? C.lightGreen : C.green;
    g.fillRect(bx - r + 1, by - r, r * 2 - 1, r * 2 - 1);
  }

  // zombi
  if (active) {
    const up = zombieUp();
    if (z.phase === 'hit') {
      // spljosti se pa nestane
      const k = z.t / 160;
      if (k < 1) {
        const sw = Math.round(ZOMBIE_W * (1 + k * 0.5));
        const sh = Math.round(ZOMBIE_H * (0.6 - k * 0.45));
        g.drawImage(SPR.zombieDead, Math.round(h.x - sw / 2), h.y + 3 - sh, sw, sh);
      }
    } else if (up > 0) {
      const sway = z.phase === 'up' ? Math.round(Math.sin(z.t / 120)) : 0;
      // isteze se dok izlazi (sluz)
      if (z.phase === 'rise' && up < 0.9) {
        const sh = Math.round(ZOMBIE_H * (0.8 + up * 0.2));
        const sw = Math.round(ZOMBIE_W * (1.1 - up * 0.1));
        const hidden = (1 - up) * (ZOMBIE_BASE + 2);
        g.save();
        g.beginPath();
        g.rect(0, 0, W, h.y + 2);
        g.clip();
        g.drawImage(SPR.zombie, Math.round(h.x - sw / 2 + 1), Math.round(h.y + 4 - sh + hidden), sw, sh);
        g.restore();
      } else {
        drawZombieInHole(h, up, SPR.zombie, sway);
      }
    }
  }
  g.drawImage(SPR.puddle.front, px, py);
}

function drawHUD(): void {
  // zvuk
  drawSpeaker(5, 6);
  // poeni (centar)
  drawText(g, 'POENI', W / 2, 5, 1, GRAY, 'center');
  drawText(g, String(score), W / 2, 15, 3, SLIME_TITLE, 'center');
  // rekord (desno)
  drawText(g, 'REKORD', W - 5, 6, 1, GRAY, 'right');
  drawText(g, String(best), W - 5, 16, 1, GREEN, 'right');
}

function drawSpeaker(x: number, y: number): void {
  const px = (dx: number, dy: number, w: number, h: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x + dx, y + dy, w, h);
  };
  px(-1, 1, 10, 9, C.black);
  px(0, 3, 3, 4, C.white);
  px(3, 2, 1, 6, C.white);
  px(4, 1, 1, 8, C.white);
  if (isMuted()) {
    for (let i = 0; i < 4; i++) {
      px(10 + i, 2 + i, 1, 1, C.lightPurple);
      px(13 - i, 2 + i, 1, 1, C.lightPurple);
    }
  } else {
    px(7, 3, 1, 4, C.lightGreen);
    px(9, 2, 1, 6, C.lightGreen);
    px(11, 1, 1, 8, C.green);
  }
}

function drawEffects(): void {
  for (const p of particles) {
    const a = p.landed ? Math.min(1, p.life / 450) : 1;
    drawSteppedAlpha(a, () => g.drawImage(p.spr, Math.round(p.x), Math.round(p.y)));
  }
  if (z.phase === 'hit' && z.t < 90) {
    g.drawImage(SPR.impact, Math.round(z.hitX - 10), Math.round(z.hitY - 10));
  }
  for (const p of popups) {
    const yy = p.y - Math.floor(p.t / 40);
    drawText(g, p.text, p.x, yy, 2, { ...GREEN, bold: true }, 'center');
  }
}

function blink(period = 900): boolean {
  return clock % period < period * 0.6;
}

function drawMenu(): void {
  drawText(g, 'WHACK-', W / 2, 22, 3, { ...SLIME_TITLE, seed: 2 }, 'center');
  drawText(g, 'EM-ALL', W / 2, 22 + 7 * 3 + 9, 3, { ...SLIME_TITLE, seed: 5 }, 'center');

  // demo zombi u bari na sredini
  const cx = W / 2;
  const cy = Math.round(H * 0.58);
  const cycle = clock % 2400;
  let up = 0;
  if (cycle < 300) up = cycle / 300;
  else if (cycle < 1700) up = 1;
  else if (cycle < 2000) up = 1 - (cycle - 1700) / 300;
  const fake: Hole = { x: cx, y: cy, wobble: 0, stain: 0 };
  const px = Math.round(cx - PUDDLE_W / 2);
  g.drawImage(SPR.puddle.full, px, cy - PUDDLE_SURFACE);
  if (up > 0) drawZombieInHole(fake, up, SPR.zombie, Math.round(Math.sin(clock / 150)));
  g.drawImage(SPR.puddle.front, px, cy - PUDDLE_SURFACE);

  if (blink()) drawText(g, 'TAPNI DA POČNEŠ', W / 2, cy + 22, 1, WHITE, 'center');
  drawText(g, `REKORD: ${best}`, W / 2, cy + 38, 1, GREEN, 'center');
  drawText(g, 'HZS 2026', W / 2, H - 12, 1, GRAY, 'center');
  drawSpeaker(5, 6);
}

function drawPanel(x: number, y: number, w: number, h: number): void {
  // okvir kao dugme "PRIJAVA" na sajtu: crna, bela/svetlozelena ivica, ljubicasto dugme
  g.fillStyle = C.black;
  g.fillRect(x - 2, y - 2, w + 4, h + 4);
  g.fillStyle = C.lightGreen;
  g.fillRect(x - 1, y - 1, w + 2, h + 2);
  g.fillStyle = C.black;
  g.fillRect(x, y, w, h);
  g.fillStyle = C.lightPurple;
  g.fillRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle = C.purple;
  g.fillRect(x + 1, y + h - 4, w - 2, 3);
  // odsjaji u uglovima
  g.fillStyle = C.white;
  g.fillRect(x + 3, y + 3, 4, 1);
  g.fillRect(x + 3, y + 4, 1, 2);
  g.fillRect(x + w - 7, y + h - 6, 4, 1);
  g.fillRect(x + w - 4, y + h - 8, 1, 2);
}

function drawGameOver(): void {
  // zatamni igru (dither preko pozadine)
  g.fillStyle = 'rgba(28,22,13,0.6)';
  g.fillRect(0, 0, W, H);
  if (overT < 350) return;

  const pw = 116;
  const ph = 108;
  const px = Math.round((W - pw) / 2);
  const py = Math.round((H - ph) / 2) - 8;
  drawPanel(px, py, pw, ph);
  drawText(g, 'KRAJ', W / 2, py + 10, 2, { ...SLIME_TITLE, bold: true, seed: 9 }, 'center');
  drawText(g, 'IGRE!', W / 2, py + 32, 2, { ...SLIME_TITLE, bold: true, seed: 4 }, 'center');
  drawText(g, `POENI: ${score}`, W / 2, py + 58, 1, WHITE, 'center');
  if (newBest) {
    if (blink(500)) drawText(g, 'NOVI REKORD!', W / 2, py + 72, 1, GREEN, 'center');
  } else {
    drawText(g, `REKORD: ${best}`, W / 2, py + 72, 1, GREEN, 'center');
  }
  if (overT > 900 && blink()) drawText(g, 'TAPNI ZA NOVU IGRU', W / 2, py + 90, 1, WHITE, 'center');
}

function render(): void {
  g.save();
  if (shake > 0) {
    const s = shake > 200 ? 2 : 1;
    g.translate(Math.round((Math.random() - 0.5) * 2 * s), Math.round((Math.random() - 0.5) * 2 * s));
  }
  drawBackground();

  if (screen === 'menu') {
    drawMenu();
  } else {
    // redosled po y: gornji red pa donji (zombi iz donjeg reda prekriva gornji)
    for (let i = 0; i < 6; i++) drawHole(i);
    drawEffects();
    drawHUD();
    if (screen === 'over') drawGameOver();
  }
  g.restore();

  if (flash > 0) {
    g.fillStyle = C.lightPurple;
    g.globalAlpha = 0.5;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------------
// Petlja
// ---------------------------------------------------------------------------
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(50, now - last);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

window.addEventListener('resize', layout);
document.addEventListener('visibilitychange', () => {
  last = performance.now();
});
layout();
requestAnimationFrame(frame);

// za testiranje u konzoli
(window as unknown as { __game: unknown }).__game = {
  get state() {
    return { screen, score, best, phase: z.phase, hole: z.hole, holes };
  },
};
