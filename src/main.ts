import './style.css';
import tileUrl from './assets/pozadina-sara.png';
import graveUrl from './assets/spomenik.png';
import playUrl from './assets/dugme-igraj.png';
import titleUrl from './assets/naslov.png';
import tvUrl from './assets/televizor.png';
import { C } from './palette';
import { ctx2d, type Sprite } from './pixel';
import { drawText, textSprite, type TextStyle } from './font';
import {
  makeDrop,
  makeImpact,
  makePlatform,
  makePuddle,
  makeSplat,
  makeZombie,
  PLATFORM_DRIP_MAX,
  PLATFORM_FRAMES,
  PUDDLE_SURFACE,
  PUDDLE_W,
  ZOMBIE_BASE,
  ZOMBIE_H,
  ZOMBIE_KINDS,
  ZOMBIE_W,
} from './sprites';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';

// ---------------------------------------------------------------------------
// Platno: mala logicka rezolucija (pixel art), CSS je uvecava bez zamucenja.
// ---------------------------------------------------------------------------
// Portret (telefon): 128 px sirine. Siroki ekran (racunar): vece platno sa 3 reda x 2 bare.
let W = 128;
let H = 256;
let wide = false;
let scale = 1;

const canvas = document.getElementById('game') as HTMLCanvasElement;
const g = ctx2d(canvas);

// ---------------------------------------------------------------------------
// Sprajtovi
// ---------------------------------------------------------------------------
const SPR = {
  zombies: Array.from({ length: ZOMBIE_KINDS }, (_, i) => makeZombie(i)),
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

const playImg = new Image();
playImg.src = playUrl;

// Veliki televizor na vrhu: na ekranu su poeni, rekord i sat (linija koja tece).
// Slika je 70 x 61; da bi stao preko celog platna, razvlace se samo "prazni" stubovi i red
// (stub 20 levo, stub 49 desno, red 38), pa ivice, antene i dugmici ostaju nerastegnuti.
const tvImg = new Image();
tvImg.src = tvUrl;
tvImg.addEventListener('load', () => layout()); // raspored zavisi od visine televizora
const TV_SRC = { w: 70, h: 61, colL: 20, colR: 49, row: 38 };
const TV_HOLE_SRC = { x: 9, y: 23, w: 52, h: 27 }; // providan ekran u izvornoj slici
const TV_EXTRA_H = 28; // za koliko je televizor viši od slike (veći ekran)
const TV_TOP = 11;
let tvSprite: Sprite | null = null;
let tvX = 0;
const tvHole = { x: 0, y: 0, w: 0, h: 0 }; // ekran u koordinatama platna
let hudBottom = 0; // ispod televizora (odavde pocinje igralište)
let hudRight = 0;

function buildTv(): void {
  if (!tvImg.complete || !tvImg.naturalWidth || !W) return;
  const ex = Math.max(0, (Math.min(W - 44, 150) - TV_SRC.w) >> 1);
  const tw = TV_SRC.w + ex * 2;
  const th = TV_SRC.h + TV_EXTRA_H;
  const { colL, colR, row } = TV_SRC;
  // 1) vodoravno: levi deo + razvuceni stub + sredina + razvuceni stub + desni deo
  const mid = document.createElement('canvas');
  mid.width = tw;
  mid.height = TV_SRC.h;
  const m = ctx2d(mid);
  m.imageSmoothingEnabled = false;
  const midW = colR - (colL + 1);
  m.drawImage(tvImg, 0, 0, colL + 1, TV_SRC.h, 0, 0, colL + 1, TV_SRC.h);
  m.drawImage(tvImg, colL, 0, 1, TV_SRC.h, colL + 1, 0, ex, TV_SRC.h);
  m.drawImage(tvImg, colL + 1, 0, midW, TV_SRC.h, colL + 1 + ex, 0, midW, TV_SRC.h);
  m.drawImage(tvImg, colR, 0, 1, TV_SRC.h, colL + 1 + ex + midW, 0, ex, TV_SRC.h);
  m.drawImage(tvImg, colR, 0, TV_SRC.w - colR, TV_SRC.h, colL + 1 + ex + midW + ex, 0, TV_SRC.w - colR, TV_SRC.h);
  // 2) uspravno: gornji deo + razvuceni red + donji deo
  const out = document.createElement('canvas');
  out.width = tw;
  out.height = th;
  const o = ctx2d(out);
  o.imageSmoothingEnabled = false;
  o.drawImage(mid, 0, 0, tw, row + 1, 0, 0, tw, row + 1);
  o.drawImage(mid, 0, row, tw, 1, 0, row + 1, tw, TV_EXTRA_H);
  o.drawImage(mid, 0, row + 1, tw, TV_SRC.h - row - 1, 0, row + 1 + TV_EXTRA_H, tw, TV_SRC.h - row - 1);
  tvSprite = out;
  tvX = Math.round((W - tw) / 2);
  tvHole.x = tvX + TV_HOLE_SRC.x;
  tvHole.y = TV_TOP + TV_HOLE_SRC.y;
  tvHole.w = TV_HOLE_SRC.w + ex * 2;
  tvHole.h = TV_HOLE_SRC.h + TV_EXTRA_H;
  hudBottom = TV_TOP + th;
  hudRight = tvX + tw;
}

// Grob sa HZS sajta (pravilnik): na njemu se ispisu poeni kad istekne vreme.
const graveImg = new Image();
graveImg.src = graveUrl;
const GRAVE_SCALE = 2; // isti piksel kao zombiji

/** Broj rupa: 3 x 3. */
const COLS = 3;
const ROWS = 3;
const HOLE_COUNT = COLS * ROWS;

// Sluzava platforma ispod rupa: pravi se pri promeni rasporeda, a crta jednim drawImage.
let platform: Sprite | null = null;
let platformFrames: Sprite[] = [];
let platformX = 0;
let platformY = 0;

// Naslov WHACK-A-ZOMB je pravi <img> preko platna (crta se na ekranskoj, ne na logickoj rezoluciji),
// pa moze da se skalira do ivica ekrana i ostane oštar: uvek ceo broj ekranskih piksela po "pikselu" loga.
const TITLE_W = 88;
const TITLE_H = 11;
const titleEl = document.createElement('img');
titleEl.src = titleUrl;
titleEl.alt = 'Whack-a-zomb';
titleEl.draggable = false;
titleEl.id = 'title';
titleEl.style.display = 'none';
titleEl.addEventListener('load', () => placeTitle());
document.body.appendChild(titleEl);

// Zatamnjenje cele stranice (i van platna) kad se igra zavrsi; platno se samo zatamni iznutra.
const dimEl = document.createElement('div');
dimEl.id = 'dim';
dimEl.style.display = 'none';
document.body.insertBefore(dimEl, canvas);

function placeTitle(): void {
  const r = canvas.getBoundingClientRect();
  if (!r.width) return;
  const dpr = window.devicePixelRatio || 1;
  const margin = Math.max(12, r.width * 0.06);
  // na racunaru (siroko platno) naslov ne sme da naraste do zombija: visina najvise 28 logickih piksela
  const maxW = wide ? 28 * (TITLE_W / TITLE_H) * scale : Infinity;
  const mult = Math.max(1, Math.floor((Math.min(r.width - margin * 2, maxW) * dpr) / TITLE_W));
  const w = (mult * TITLE_W) / dpr;
  const h = (mult * TITLE_H) / dpr;
  const cy = r.top + (wide ? 26 : menuCy() / 2 - 2) * scale;
  titleEl.style.width = `${w}px`;
  titleEl.style.height = `${h}px`;
  titleEl.style.left = `${r.left + (r.width - w) / 2}px`;
  titleEl.style.top = `${cy - h / 2}px`;
}

let overlaysFor: Screen | null = null;
function syncOverlays(): void {
  if (overlaysFor === screen) return;
  overlaysFor = screen;
  titleEl.style.display = screen === 'menu' ? 'block' : 'none';
  dimEl.style.display = screen === 'over' ? 'block' : 'none';
}

// ---------------------------------------------------------------------------
// Stilovi teksta
// ---------------------------------------------------------------------------
const WHITE: TextStyle = { fill: C.white, shade: '#B9C0CC' };
const GREEN: TextStyle = { fill: C.lightGreen, shade: C.green };
const GRAY: TextStyle = { fill: C.gray };

// ---------------------------------------------------------------------------
// Stanje igre
// ---------------------------------------------------------------------------
type Screen = 'menu' | 'play' | 'over';
type Phase = 'idle' | 'warn' | 'rise' | 'up' | 'sink' | 'hit';

interface Hole {
  x: number; // centar
  y: number; // linija povrsine bare
  stain: number; // ms preostalo za fleku posle udarca
  // zombi u ovoj bari
  phase: Phase;
  kind: number; // koji od zombija je u bari
  t: number;
  warn: number;
  rise: number;
  up: number;
  hitX: number;
  hitY: number;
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

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Popup {
  x: number;
  y: number;
  t: number;
  text: string;
  small?: boolean;
  color?: string;
}

/** Zombi sa X ocima: pokazuje se kad ga udarimo. */
const ZOMBIE_DEAD = 2;
const MUTE_KEY = 'whack-a-zomb.mute';

/** Sat na pocetku: 30 sekundi. */
const START_TIME = 30_000;
/** Najvise vremena koje sat moze da ima (bonusi ne mogu beskonacno da ga pune). */
const MAX_TIME = 30_000;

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
    /* privatni rezim: podesavanje zvuka vazi samo do zatvaranja */
  }
}

let screen: Screen = 'menu';
let score = 0;
// rekord vazi samo dok je igra otvorena (ne cuva se nigde)
let best = 0;
let newBest = false;
setMuted(load(MUTE_KEY) === '1');

const holes: Hole[] = Array.from({ length: HOLE_COUNT }, () => ({
  x: 0,
  y: 0,
  stain: 0,
  phase: 'idle' as Phase,
  kind: 0,
  t: 0,
  warn: 0,
  rise: 0,
  up: 0,
  hitX: 0,
  hitY: 0,
}));

let timeLeft = START_TIME;
let elapsed = 0; // ms od pocetka partije
let spawnIn = 0; // ms do sledeceg zombija
let lastTickSec = 0;
let timeBonusFlash = 0;

let particles: Particle[] = [];
let popups: Popup[] = [];
let shake = 0;
let flash = 0;
let overT = 0; // ms od kraja igre
let clock = 0; // ukupno vreme (animacije menija, treptanje)
let lastVibrate = -1000;


// ---------------------------------------------------------------------------
// Raspored: telefon 2 kolone x 3 reda, racunar 3 kolone x 2 reda
// ---------------------------------------------------------------------------
function layout(): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  wide = vw / vh > 1.15;
  if (wide) {
    H = 280;
    W = Math.round(Math.min(440, Math.max(300, (H * vw) / vh)));
  } else {
    // 3 kolone bara: sire platno nego ranije (128), zato je sve malo sitnije
    W = 176;
    H = Math.round(Math.min(390, Math.max(310, W * (vh / vw))));
  }
  canvas.width = W;
  canvas.height = H;
  g.imageSmoothingEnabled = false;
  scale = Math.min(vw / W, vh / H);
  canvas.style.width = `${W * scale}px`;
  canvas.style.height = `${H * scale}px`;
  // pozadina oko platna: ista plocica, istog uvecanja
  document.body.style.backgroundSize = `${4 * scale}px ${8 * scale}px`;
  if (tileImg.complete) tile = g.createPattern(tileImg, 'repeat');
  placeTitle();
  buildTv();

  // 3 x 3 rupe
  const top = hudBottom + 8 + ZOMBIE_BASE; // ispod HUD-a ima mesta za glavu zombija
  const bottom = H - 22 - PLATFORM_DRIP_MAX;
  const gap = Math.min(66, (bottom - top) / (ROWS - 1)); // niza platforma
  const mid = (top + bottom) / 2;
  const colGap = Math.min(wide ? 96 : 58, (W - 16) / COLS);
  for (let i = 0; i < HOLE_COUNT; i++) {
    const c = i % COLS;
    const r = Math.floor(i / COLS);
    holes[i].x = Math.round(W / 2 + (c - 1) * colGap);
    holes[i].y = Math.round(mid + (r - (ROWS - 1) / 2) * gap);
  }

  // platforma: od malo iznad gornjeg reda bara do malo ispod donjeg
  const left = holes[0].x - PUDDLE_W / 2 - 6;
  const right = holes[COLS - 1].x + PUDDLE_W / 2 + 6;
  platformX = Math.max(0, Math.round(left));
  platformY = Math.round(holes[0].y - 26);
  const pw = Math.min(W, Math.round(right)) - platformX;
  const ph = Math.round(holes[HOLE_COUNT - 1].y + 16) - platformY;
  // kadrovi animacije tecnosti se iscrtaju jednom, u igri se samo smenjuju
  platformFrames = Array.from({ length: PLATFORM_FRAMES }, (_, f) => makePlatform(pw, ph, f));
  platform = platformFrames[0];
}

// ---------------------------------------------------------------------------
// Tezina: raste sa vremenom i poenima (0 = pocetak, 1 = najteze)
// ---------------------------------------------------------------------------
function difficulty(): number {
  // postepeno: do najtezeg dela (zombi napolju 0,62 s) stize se posle 60 s ili 75 poena
  return Math.min(1, Math.max(elapsed / 60_000, score / 75));
}
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Koliko zombija sme da bude napolju u isto vreme: 2 od starta, pa do 4. */
function maxActive(): number {
  return Math.min(4, 1 + Math.floor(difficulty() * 3.4 + 1.2));
}

/** Bonus vreme za pogodak: +0,2 s. */
function timeBonus(): number {
  return 200;
}

/** Kazna za zombija koji izadje i vrati se u baru neudaren: -0,5 s. */
const ESCAPE_PENALTY = 500;

function activeCount(): number {
  return holes.filter((h) => h.phase !== 'idle' && h.phase !== 'hit').length;
}

function spawnZombie(): void {
  const free = holes.map((h, i) => (h.phase === 'idle' ? i : -1)).filter((i) => i >= 0);
  if (free.length === 0) return;
  const h = holes[free[Math.floor(Math.random() * free.length)]];
  const d = difficulty();
  h.phase = 'warn';
  h.kind = Math.floor(Math.random() * ZOMBIE_KINDS);
  h.t = 0;
  h.warn = lerp(250, 190, d);
  h.rise = lerp(330, 290, d);
  h.up = lerp(965, 620, d) * (0.85 + Math.random() * 0.3);
}

function startGame(): void {
  screen = 'play';
  score = 0;
  newBest = false;
  timeLeft = START_TIME;
  elapsed = 0;
  spawnIn = 250;
  lastTickSec = 0;
  particles = [];
  popups = [];
  holes.forEach((h) => {
    h.stain = 0;
    h.phase = 'idle';
    h.t = 0;
  });
}

function gameOver(): void {
  screen = 'over';
  overT = 0;
  shake = 350;
  flash = 120;
  // zombiji koji su napolju se povuku u bare
  holes.forEach((h) => {
    if (h.phase === 'warn' || h.phase === 'hit') h.phase = 'idle';
    else if (h.phase === 'rise' || h.phase === 'up') {
      h.phase = 'sink';
      h.t = 0;
    }
  });
  sfx.gameOver();
  if (score > best) {
    best = score;
    newBest = true;
    sfx.record();
  }
  if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
}

/** Koliko je zombija izaslo iz bare (0..1). */
function zombieUp(h: Hole): number {
  switch (h.phase) {
    case 'rise': {
      const k = Math.min(1, h.t / h.rise);
      return 1 - (1 - k) * (1 - k);
    }
    case 'up':
      return 1;
    case 'sink': {
      const k = Math.min(1, h.t / h.rise);
      return 1 - k * k;
    }
    default:
      return 0;
  }
}

function isHittable(h: Hole): boolean {
  return (h.phase === 'rise' || h.phase === 'up' || h.phase === 'sink') && zombieUp(h) > 0.12;
}

function whack(h: Hole, px: number, py: number): void {
  const up = zombieUp(h);
  score++;
  h.phase = 'hit';
  h.t = 0;
  h.hitX = px;
  h.hitY = py;
  h.stain = 1400;
  sfx.splat(score);
  if (navigator.vibrate && clock - lastVibrate > 120) {
    lastVibrate = clock;
    navigator.vibrate(25);
  }

  // svaki pogodak vraca malo vremena na sat
  const bonus = timeBonus();
  timeLeft = Math.min(MAX_TIME, timeLeft + bonus);
  timeBonusFlash = 250;
  popups.push({
    x: hudRight - 14,
    y: hudBottom + 3,
    t: 0,
    text: `+${bonus / 1000}`, // bez slova S: u pikselastom fontu "+0.1S" izgleda kao "+0.15"
    small: true,
  });

  // splash: kapljice lete na sve strane i padaju nazad na zemlju
  const cy = h.y - ZOMBIE_BASE * up * 0.55;
  // manje kapljica, i ogranicen ukupan broj (brzo klikanje ih je gomilalo stotine)
  const n = Math.min(16, Math.max(0, 140 - particles.length));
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

/** Visina bare demo zombija na meniju. */
function menuCy(): number {
  return wide ? 96 : Math.round(H * 0.5);
}

/** Dugme IGRAJ na pocetnom ekranu (centar, ispod teksta). */
function playButtonRect(): Rect {
  const w = playImg.naturalWidth || 82;
  const h = playImg.naturalHeight || 27;
  return { x: Math.round((W - w) / 2), y: menuCy() + 24, w, h };
}

/** Grob na ekranu "kraj igre" (konacan polozaj, posle "izrastanja"). */
function graveRect(): { gw: number; gh: number; gx: number; gy: number } {
  const gw = (graveImg.naturalWidth || 56) * GRAVE_SCALE;
  const gh = (graveImg.naturalHeight || 85) * GRAVE_SCALE;
  return { gw, gh, gx: Math.round((W - gw) / 2), gy: Math.round((H - gh) / 2 - 6) };
}

/** Dugmad na ekranu "kraj igre": IGRAJ (nova igra) i MENI (pocetni ekran). */
function overButtons(): { play: Rect; menu: Rect } {
  const { gw, gh, gx, gy } = graveRect();
  const bw = 50;
  const bh = 15;
  if (wide) {
    // na racunaru nema mesta ispod groba: dugmad su jedno iznad drugog desno od njega
    const x = gx + gw + 14;
    const y = Math.round(gy + gh / 2 - bh - 3);
    return { play: { x, y, w: bw, h: bh }, menu: { x, y: y + bh + 6, w: bw, h: bh } };
  }
  const gap = 4;
  const x0 = Math.round((W - (bw * 2 + gap)) / 2);
  const y = gy + gh + 18;
  return { play: { x: x0, y, w: bw, h: bh }, menu: { x: x0 + bw + gap, y, w: bw, h: bh } };
}

function inRect(x: number, y: number, r: Rect, pad = 0): boolean {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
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
    const b = playButtonRect();
    // malo veca zona od crteza, da se lakse pogodi prstom
    if (x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6) {
      sfx.click();
      startGame();
    }
    return;
  }
  if (screen === 'over') {
    if (overT > 900) {
      sfx.click();
      if (inRect(x, y, overButtons().menu, 3)) screen = 'menu';
      else startGame();
    }
    return;
  }

  // igra: koja bara je pogodjena?
  // (ako se zone preklapaju, prednost ima bara u kojoj je zombi napolju)
  const inHole = (h: Hole) => Math.abs(x - h.x) <= 28 && y >= h.y - ZOMBIE_BASE - 8 && y <= h.y + 16;
  const target = holes.find((h) => inHole(h) && isHittable(h));
  if (target) {
    whack(target, x, y);
    return;
  }
  const empty = holes.find(inHole);
  if (empty) {
    sfx.miss();
  }
});

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------
function updateHole(h: Hole, dt: number): void {
  h.t += dt;
  switch (h.phase) {
    case 'warn':
      if (h.t >= h.warn) {
        h.phase = 'rise';
        h.t = 0;
        sfx.rise();
      }
      break;
    case 'rise':
      if (h.t >= h.rise) {
        h.phase = 'up';
        h.t = 0;
      }
      break;
    case 'up':
      if (h.t >= h.up) {
        h.phase = 'sink';
        h.t = 0;
      }
      break;
    case 'sink':
      // pobegao je nazad u baru neudaren: sat gubi pola sekunde
      if (h.t >= h.rise) {
        h.phase = 'idle';
        h.t = 0;
        if (screen === 'play') {
          timeLeft = Math.max(0, timeLeft - ESCAPE_PENALTY);
          popups.push({
            x: hudRight - 14,
            y: hudBottom + 3,
            t: 0,
            text: `-${ESCAPE_PENALTY / 1000}`,
            small: true,
            color: '#D46BD8', // svetlija ljubicasta, da se vidi na tamnoj pozadini
          });
          sfx.miss();
        }
      }
      break;
    case 'hit':
      if (h.t >= 160) {
        h.phase = 'idle';
        h.t = 0;
      }
      break;
  }
}

function update(dt: number): void {
  clock += dt;
  shake = Math.max(0, shake - dt);
  flash = Math.max(0, flash - dt);
  timeBonusFlash = Math.max(0, timeBonusFlash - dt);
  for (const h of holes) {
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
    for (const h of holes) if (h.phase === 'sink') updateHole(h, dt);
    return;
  }
  if (screen !== 'play') return;

  // sat otkucava
  elapsed += dt;
  timeLeft -= dt;
  const sec = Math.ceil(timeLeft / 1000);
  if (sec <= 3 && sec > 0 && sec !== lastTickSec) {
    lastTickSec = sec;
    sfx.tick(sec <= 3);
  }
  if (timeLeft <= 0) {
    timeLeft = 0;
    gameOver();
    return;
  }

  for (const h of holes) updateHole(h, dt);

  // novi zombiji: sve cesce i vise njih odjednom
  spawnIn -= dt;
  // prazno polje ne ceka: cim nema nijednog zombija, sledeci krece odmah
  if (activeCount() === 0) spawnIn = Math.min(spawnIn, 150);
  if (spawnIn <= 0 && activeCount() < maxActive()) {
    const d = difficulty();
    spawnZombie();
    // cesto izlaze po dvojica odjednom (od pocetka 45%, kasnije 80%)
    if (activeCount() < maxActive() && Math.random() < lerp(0.45, 0.8, d)) spawnZombie();
    spawnIn = lerp(695, 460, d) * (0.7 + Math.random() * 0.6);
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

function drawZombieInHole(h: { x: number; y: number }, up: number, spr: Sprite, sway = 0): void {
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
  const py = h.y - PUDDLE_SURFACE;

  // fleka posle udarca (ispod bare)
  if (h.stain > 0) {
    drawSteppedAlpha(Math.min(1, h.stain / 700), () =>
      g.drawImage(SPR.splat, Math.round(h.x - SPR.splat.width / 2), py - 3),
    );
  }

  // upozorenje: bara mehuri pre nego sto zombi izadje
  let bulge = 0;
  if (h.phase === 'warn') bulge = Math.floor(h.t / 60) % 2;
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
  if (h.phase !== 'idle' && h.phase !== 'warn') {
    const up = zombieUp(h);
    if (h.phase === 'hit') {
      // spljosti se pa nestane
      const k = h.t / 160;
      if (k < 1) {
        const sw = Math.round(ZOMBIE_W * (1 + k * 0.5));
        const sh = Math.round(ZOMBIE_H * (0.6 - k * 0.45));
        g.drawImage(SPR.zombies[ZOMBIE_DEAD], Math.round(h.x - sw / 2), h.y + 3 - sh, sw, sh);
      }
    } else if (up > 0) {
      const sway = h.phase === 'up' ? Math.round(Math.sin(h.t / 120)) : 0;
      // isteze se dok izlazi (sluz)
      if (h.phase === 'rise' && up < 0.9) {
        const sh = Math.round(ZOMBIE_H * (0.8 + up * 0.2));
        const sw = Math.round(ZOMBIE_W * (1.1 - up * 0.1));
        const hidden = (1 - up) * (ZOMBIE_BASE + 2);
        g.save();
        g.beginPath();
        g.rect(0, 0, W, h.y + 2);
        g.clip();
        g.drawImage(SPR.zombies[h.kind], Math.round(h.x - sw / 2 + 1), Math.round(h.y + 4 - sh + hidden), sw, sh);
        g.restore();
      } else {
        drawZombieInHole(h, up, SPR.zombies[h.kind], sway);
      }
    }
  }
  g.drawImage(SPR.puddle.front, px, py);
}

function drawHUD(): void {
  drawSpeaker(5, 3);
  if (!tvSprite) return;
  const { x, y, w, h } = tvHole;
  // ekran je providan u slici: iza njega tamna ljubicasta
  g.fillStyle = C.darkPurple;
  g.fillRect(x, y, w, h);
  g.drawImage(tvSprite, tvX, TV_TOP);
  const cx = x + Math.floor(w / 2);

  // poeni: veliki broj bez kapljica
  drawText(g, String(score), cx, y + 7, 3, { fill: C.green, shine: C.lightGreen, outline: null }, 'center');
  // rekord (sitniji, ispod) i preostalo vreme
  drawText(g, `REKORD ${best}`, x + 9, y + h - 22, 1, { fill: C.lightGreen, outline: null }, 'left');
  const sec = Math.ceil(timeLeft / 1000);
  const label = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const hurry = timeLeft <= 3_000;
  const timeStyle: TextStyle = hurry && blink(400) ? { fill: C.lightPurple, outline: null } : { fill: C.white, outline: null };
  drawText(g, label, x + w - 9, y + h - 22, 1, timeStyle, 'right');
  drawTimer(x + 9, y + h - 9, w - 18, 4, hurry);
}

/** Sat: linija sluzi na dnu ekrana koja se prazni. */
function drawTimer(x: number, y: number, w: number, h: number, hurry: boolean): void {
  const k = Math.max(0, Math.min(1, timeLeft / MAX_TIME));
  g.fillStyle = C.purple;
  g.fillRect(x, y, w, h);
  const fw = Math.round(w * k);
  if (fw <= 0) return;
  const flashing = hurry && blink(400);
  g.fillStyle = flashing ? C.lightPurple : timeBonusFlash > 0 ? C.lightGreen : C.green;
  g.fillRect(x, y, fw, h);
  g.fillStyle = flashing ? C.purple : C.darkGreen;
  g.fillRect(x, y + h - 1, fw, 1);
  g.fillStyle = C.lightGreen;
  g.fillRect(x, y, fw, 1);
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
  for (const h of holes) {
    if (h.phase === 'hit' && h.t < 90) {
      g.drawImage(SPR.impact, Math.round(h.hitX - 10), Math.round(h.hitY - 10));
    }
  }
  for (const p of popups) {
    if (p.small) {
      drawText(g, p.text, p.x, p.y + Math.floor(p.t / 60), 1, p.color ? { fill: p.color } : WHITE, 'center');
    } else {
      const yy = p.y - Math.floor(p.t / 40);
      drawText(g, p.text, p.x, yy, 2, { ...GREEN, bold: true }, 'center');
    }
  }
}

function blink(period = 900): boolean {
  return clock % period < period * 0.6;
}

function drawMenu(): void {
  // naslov je <img> preko platna (placeTitle)
  // demo zombi u bari na sredini
  const cx = W / 2;
  const cy = menuCy();
  const cycle = clock % 2400;
  let up = 0;
  if (cycle < 300) up = cycle / 300;
  else if (cycle < 1700) up = 1;
  else if (cycle < 2000) up = 1 - (cycle - 1700) / 300;
  const fake = { x: cx, y: cy };
  const px = Math.round(cx - PUDDLE_W / 2);
  g.drawImage(SPR.puddle.full, px, cy - PUDDLE_SURFACE);
  if (up > 0) drawZombieInHole(fake, up, SPR.zombies[Math.floor(clock / 2400) % ZOMBIE_KINDS], Math.round(Math.sin(clock / 150)));
  g.drawImage(SPR.puddle.front, px, cy - PUDDLE_SURFACE);

  if (playImg.complete && playImg.naturalWidth) {
    const b = playButtonRect();
    g.drawImage(playImg, b.x, b.y);
  }
  drawText(g, `REKORD: ${best}`, W / 2, cy + 60, 1, GREEN, 'center');
  drawText(g, 'HZS 2026', W / 2, H - 12, 1, GRAY, 'center');
  drawSpeaker(5, 6);
}

/** Mehurici koji nastaju i pucaju po platformi (par fillRect-ova po frejmu). */
function drawPlatformBubbles(): void {
  if (!platform) return;
  const pw = platform.width;
  const ph = platform.height - PLATFORM_DRIP_MAX - 8;
  const px = (x: number, y: number, w: number, hh: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, hh);
  };
  // sitni mehurici koji izranjaju iz tecnosti i pucaju (bez crne ivice, deo su sluzi)
  for (let i = 0; i < 14; i++) {
    const period = 1300 + i * 170;
    const t = (clock + i * 397) % period;
    const life = 700;
    if (t > life) continue;
    const cycle = Math.floor((clock + i * 397) / period);
    // novo mesto za svaki ciklus (deterministicki)
    const rx = Math.abs(Math.sin(cycle * 12.9898 + i * 78.233)) % 1;
    const ry = Math.abs(Math.sin(cycle * 39.346 + i * 11.135)) % 1;
    const bx = platformX + 5 + Math.floor(rx * (pw - 10));
    const by = platformY + 7 + Math.floor(ry * (ph - 6));
    const k = t / life;
    if (k > 0.88) {
      // puc: dve kapljice
      px(bx - 2, by - 1, 1, 1, C.lightGreen);
      px(bx + 2, by - 1, 1, 1, C.lightGreen);
      continue;
    }
    if (k < 0.45 || i % 3 === 0) {
      // mali: 2x2
      px(bx, by, 2, 2, C.green);
      px(bx, by, 1, 1, C.lightGreen);
      px(bx + 1, by + 1, 1, 1, C.darkGreen);
    } else {
      // veci: 3x3 prsten
      px(bx - 1, by - 1, 3, 3, C.lightGreen);
      px(bx, by, 1, 1, C.green);
      px(bx, by + 1, 2, 1, '#16A052');
      px(bx + 1, by, 1, 1, '#16A052');
      px(bx - 1, by - 1, 1, 1, C.white);
    }
  }
}

/** Urezan tekst na kamenu: svetla ivica dole-desno, tamno slovo. */
/** Bela slova na kamenu, sa tamnom senkom dole-desno (urezano). */
function carve(text: string, x: number, y: number, sc = 1): void {
  drawText(g, text, x + 1, y + 1, sc, { fill: C.darkGray, outline: null }, 'center');
  drawText(g, text, x, y, sc, { fill: C.white, outline: null }, 'center');
}

/** Dugme kao "PRIJAVA" na HZS naslovnoj: svetla ivica, crni okvir, ljubicasto, beli lukovi u uglovima. */
function drawHzsButton(x: number, y: number, w: number, h: number): void {
  const px = (dx: number, dy: number, ww: number, hh: number, c: string) => {
    g.fillStyle = c;
    g.fillRect(x + dx, y + dy, ww, hh);
  };
  px(-2, -2, w + 4, h + 4, C.black);
  px(-1, -1, w + 2, h + 2, C.lightGreen);
  px(0, 0, w, h, C.black);
  px(1, 1, w - 2, h - 2, C.lightPurple);
  // tamniji donji levi ugao
  for (let i = 0; i < 5; i++) px(1, h - 2 - i, 5 - i, 1, C.purple);
  px(1, h - 2, w - 2, 1, C.purple);
  // beli lukovi: gore levo i dole desno
  // cetvrtina prstena (poluprecnik 7, debljina 2), kao odsjaj na HZS dugmetu
  for (let ay = 0; ay < 9; ay++)
    for (let ax = 0; ax < 9; ax++) {
      const d = Math.hypot(ax - 9.5, ay - 9.5);
      if (d >= 5.5 && d <= 7.5 && ax + ay < 13) {
        px(2 + ax, 2 + ay, 1, 1, C.white);
        px(w - 3 - ax, h - 3 - ay, 1, 1, C.white);
      }
    }
}

function drawGameOver(): void {
  // zatamni igru
  g.fillStyle = 'rgba(28,22,13,0.65)';
  g.fillRect(0, 0, W, H);
  if (overT < 350) return;

  const { gw, gh, gx, gy: gy0 } = graveRect();
  // grob "izraste" iz zemlje za 300 ms
  const rise = Math.min(1, (overT - 350) / 300);
  const gy = Math.round(gy0 + (1 - rise) * 30);

  if (graveImg.complete && graveImg.naturalWidth) g.drawImage(graveImg, gx, gy, gw, gh);
  if (rise < 1) return;

  // natpis na kamenu (u ovalnom delu, iznad postolja)
  const cx = W / 2;
  carve('R.I.P.', cx, gy + 22, 2);
  carve('POENI', cx, gy + 50);
  // broj poena u dugmetu kao na HZS sajtu
  // samo broj, bez kapljica
  const NUM: TextStyle = { fill: C.green, shine: C.lightGreen, shade: C.darkGreen, lowerShade: true };
  const num = textSprite(String(score), 3, NUM);
  const bw = Math.max(50, num.width + 24);
  const bh = 42;
  const bx = Math.round(cx - bw / 2);
  const by = gy + 61;
  drawHzsButton(bx, by, bw, bh);
  drawText(g, String(score), cx, by + Math.round((bh - 7 * 3) / 2), 3, NUM, 'center');
  if (newBest) {
    if (blink(500)) carve('NOVI REKORD!', cx, gy + 112);
  } else {
    carve(`REKORD ${best}`, cx, gy + 112);
  }
  carve('HZS 2026', cx, gy + 127);

  drawText(g, 'VREME JE ISTEKLO!', W / 2, gy + gh + 6, 1, GREEN, 'center');
  if (overT > 900) {
    const b = overButtons();
    drawOverButton(b.play, 'IGRAJ');
    drawOverButton(b.menu, 'MENI');
  }
}

function drawOverButton(r: Rect, label: string): void {
  // kao dugme IGRAJ na meniju: zelena sluz, svetla ivica gore, tamnija dole, ljubicast tekst
  g.fillStyle = C.lightGreen;
  g.fillRect(r.x, r.y, r.w, r.h);
  g.fillStyle = C.green;
  g.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
  g.fillStyle = C.darkGreen;
  g.fillRect(r.x + 1, r.y + r.h - 4, r.w - 2, 3);
  drawText(g, label, r.x + r.w / 2, r.y + 3, 1, { fill: C.purple, outline: null }, 'center');
}

function render(): void {
  syncOverlays();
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
    if (platform) {
      const f = Math.floor(clock / 160) % PLATFORM_FRAMES;
      g.drawImage(platformFrames[f] ?? platform, platformX, platformY);
      drawPlatformBubbles();
    }
    for (let i = 0; i < HOLE_COUNT; i++) drawHole(i);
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
    return { screen, score, best, timeLeft, holes };
  },
};
