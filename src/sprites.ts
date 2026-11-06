import { C } from './palette';
import { ZOMBIE_ART } from './zombie-art';
import { emptyGrid, gridToSprite, hash, noise, outline, type Grid, type Sprite } from './pixel';

function ell(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (x + 0.5 - cx) / rx;
  const dy = (y + 0.5 - cy) / ry;
  return dx * dx + dy * dy;
}

// ---------------------------------------------------------------------------
// Sluzavi zombiji (podizu se iz bare): tri nacrtana lika (src/zombie-art.ts).
// Vidi se samo glava, ramena i ruke; telo se razliva u sluz na dnu pa se stapa sa barom.
// ---------------------------------------------------------------------------

/** Svaki piksel crteza je ovoliko piksela na platnu. */
const ZOMBIE_SCALE = 2;
/** Dodatni pikseli (u crtezu) sa svake strane za lokvu sluzi oko tela. */
const GOO_PAD = 2;
/** Redovi sluzi ispod izrezanog tela. */
const GOO_ROWS = 3;

const ART_COLORS: Record<string, string> = {
  k: C.black,
  g: C.green,
  d: C.darkGreen,
  l: C.lightGreen,
  s: C.gray,
  t: C.darkGray,
  p: C.purple,
  q: C.darkPurple,
  m: C.lightPurple,
};

const ART_W = ZOMBIE_ART[0][0].length;
const ART_H = ZOMBIE_ART[0].length;

export const ZOMBIE_KINDS = ZOMBIE_ART.length;
export const ZOMBIE_W = (ART_W + GOO_PAD * 2) * ZOMBIE_SCALE;
export const ZOMBIE_H = (ART_H + GOO_ROWS) * ZOMBIE_SCALE;
/** Red u sprajtu zombija koji stoji u ravni sa sredinom bare. */
export const ZOMBIE_BASE = ZOMBIE_H - 4;

/**
 * Tanja spoljna ivica: posle uvecanja 2x crna ivica je debela 2 piksela. Spoljni red crnih piksela
 * (dodiruju providno, a ne dodiruju boju) se brise, pa ostaje ivica od 1 piksela.
 * Crne linije unutar lika (oci, usta) dodiruju boju sa obe strane i ostaju iste.
 */
function thinOutline(grid: Grid): Grid {
  const h = grid.length;
  const w = grid[0].length;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? null : grid[y][x]);
  const out = grid.map((r) => r.slice());
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (grid[y][x] !== C.black) continue;
      const n = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
      const touchesEmpty = n.some((c) => c === null);
      const touchesColor = n.some((c) => c !== null && c !== C.black);
      if (touchesEmpty && !touchesColor) out[y][x] = null;
    }
  return out;
}

export function makeZombie(kind: number): Sprite {
  const art = ZOMBIE_ART[kind % ZOMBIE_ART.length];
  const gw = ART_W + GOO_PAD * 2;
  const gh = ART_H + GOO_ROWS;
  let grid: Grid = emptyGrid(gw, gh);

  // crtez
  for (let y = 0; y < ART_H; y++)
    for (let x = 0; x < ART_W; x++) {
      const ch = art[y][x];
      if (ch !== '.') grid[y][x + GOO_PAD] = ART_COLORS[ch];
    }

  // donja ivica majice se topi u sluz: najpre je obrisemo
  for (let x = 0; x < gw; x++) {
    if (grid[ART_H - 1][x] === C.black) grid[ART_H - 1][x] = null;
  }
  // sluz koja se siri ispod ramena (kao lokva): svaki red je sirok za piksel-dva
  const cx = gw / 2;
  const top = ART_H - 1;
  for (let r = 0; r < GOO_ROWS + 1; r++) {
    const y = top + r;
    const half = Math.min(gw / 2 - 0.5, 5.5 + r * 2.2) + Math.sin(r * 2.3) * 0.4;
    for (let x = 0; x < gw; x++) {
      if (Math.abs(x + 0.5 - cx) > half) continue;
      if (grid[y][x] && r < 1) continue; // majica ostaje gde je bila
      let col: string = C.green;
      const n = noise(x, y, 3, 17);
      if (n > 0.62) col = C.lightGreen;
      else if (n < 0.34) col = C.darkGreen;
      if (r >= GOO_ROWS) col = C.darkGreen;
      grid[y][x] = col;
    }
  }
  // kapljice sluzi koje se cede niz majicu
  for (const x of [GOO_PAD + 5, GOO_PAD + 12]) {
    grid[ART_H - 3][x] = C.green;
    grid[ART_H - 2][x] = C.darkGreen;
  }

  grid = outline(grid, C.black, true);

  // uvecaj piksele
  const out = emptyGrid(gw * ZOMBIE_SCALE, gh * ZOMBIE_SCALE);
  for (let y = 0; y < out.length; y++)
    for (let x = 0; x < out[0].length; x++) out[y][x] = grid[Math.floor(y / ZOMBIE_SCALE)][Math.floor(x / ZOMBIE_SCALE)];
  return gridToSprite(thinOutline(out));
}

// ---------------------------------------------------------------------------
// Bara (rupa): "slajm bez glave".
// ---------------------------------------------------------------------------

export const PUDDLE_W = 50;
export const PUDDLE_H = 20;
/** Red bare u kome je "povrsina": ispod njega pocinje prednja ivica. */
export const PUDDLE_SURFACE = 9;

function puddleShape(x: number, y: number, grow = 0): boolean {
  const cx = PUDDLE_W / 2;
  const cy = 10;
  const a = Math.atan2(y + 0.5 - cy, (x + 0.5 - cx) / 4.5);
  const lump = 1 + Math.sin(a * 5 + 1) * 0.06 + Math.sin(a * 9) * 0.04;
  const rx = (21 + grow) * lump;
  const ry = (5.5 + grow * 0.2) * lump;
  if (ell(x, y, cx, cy, rx, ry) <= 1) return true;
  // mali brezuljak u sredini (bez glave)
  if (ell(x, y, cx, cy - 1, 11, 7) <= 1 && y < cy) return true;
  return false;
}

export function makePuddle(): { full: Sprite; front: Sprite } {
  const W = PUDDLE_W;
  const H = PUDDLE_H;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && puddleShape(x, y);
  let grid: Grid = emptyGrid(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inside(x, y)) continue;
      const n = noise(x * 0.8, y * 1.6, 5, 21);
      const light = -(x - W / 2) * 0.03 - (y - 10) * 0.06;
      const v = (n - 0.5) * 2 + light;
      let col: string = C.green;
      if (v > 0.5) col = C.lightGreen;
      else if (v < -0.45) col = C.darkGreen;
      if (Math.abs(v + 0.05) < 0.06 && n < 0.5) col = C.darkPurple;
      if (!inside(x, y - 1) || !inside(x - 1, y - 1)) col = C.lightGreen;
      if (!inside(x, y + 1) || !inside(x + 1, y)) col = C.slime;
      else if (!inside(x, y + 2) || !inside(x + 2, y + 1)) col = C.darkGreen;
      grid[y][x] = col;
    }
  // par mehurica / odsjaja
  for (const [x, y] of [
    [8, 10], [9, 10], [40, 11], [19, 5], [20, 5], [19, 6],
  ]) if (grid[y]?.[x]) grid[y][x] = C.lightGreen;
  grid = outline(grid, C.black);

  const full = gridToSprite(grid);
  // prednja ivica: samo redovi ispod povrsine (crta se preko zombija)
  const frontGrid = grid.map((row, y) => (y > PUDDLE_SURFACE + 1 ? row.slice() : row.map(() => null)));
  const front = gridToSprite(frontGrid);
  return { full, front };
}

// ---------------------------------------------------------------------------
// Fleka posle udarca (rasprsnuta sluz na zemlji)
// ---------------------------------------------------------------------------

export function makeSplat(): Sprite {
  const W = 60;
  const H = 26;
  const cx = W / 2;
  const cy = 13;
  let grid: Grid = emptyGrid(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = Math.atan2((y + 0.5 - cy) * 3, x + 0.5 - cx);
      const r = 1 + Math.sin(a * 7) * 0.18 + Math.sin(a * 13 + 2) * 0.1;
      const d = ell(x, y, cx, cy, 27 * r, 8 * r);
      let on = d <= 1;
      // kapi oko fleke
      if (!on && d < 1.7 && hash(x >> 1, y >> 1, 7) > 0.86) on = true;
      if (!on) continue;
      let col: string = d < 0.5 ? C.green : C.darkGreen;
      if (d < 0.25) col = C.lightGreen;
      if (hash(x, y, 9) > 0.93) col = C.slime;
      grid[y][x] = col;
    }
  grid = outline(grid, C.black);
  return gridToSprite(grid);
}

// ---------------------------------------------------------------------------
// Zvezdica udarca
// ---------------------------------------------------------------------------

export function makeImpact(): Sprite {
  const S = 21;
  const c = 10;
  let grid: Grid = emptyGrid(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = Math.abs(x - c);
      const dy = Math.abs(y - c);
      const star = (dx <= 1 && dy <= 9) || (dy <= 1 && dx <= 9) || (dx === dy && dx <= 6) || (dx + dy <= 4);
      if (star) grid[y][x] = dx + dy <= 3 ? C.white : C.lightGreen;
    }
  grid = outline(grid, C.black);
  return gridToSprite(grid);
}

/** Kapljica za cesticni splash (3 velicine). */
export function makeDrop(size: 1 | 2 | 3, light = false): Sprite {
  const n = size + 2;
  let grid: Grid = emptyGrid(n, n);
  for (let y = 1; y <= size; y++)
    for (let x = 1; x <= size; x++)
      grid[y][x] = light ? C.lightGreen : x === 1 && y === 1 && size > 1 ? C.lightGreen : C.green;
  grid = outline(grid, C.black);
  return gridToSprite(grid);
}

// ---------------------------------------------------------------------------
// Sluzava platforma ispod rupa (da bare ne stoje na goloj pozadini).
// Crta se direktno u ImageData (velika je, pa bez fillRect po pikselu).
// ---------------------------------------------------------------------------

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Ploca w x h (bez kapljica); kapljice vise jos do DRIP_MAX piksela ispod. */
export const PLATFORM_DRIP_MAX = 12;

export function makePlatform(w: number, h: number): Sprite {
  const H = h + PLATFORM_DRIP_MAX + 2;
  const W = w;
  const R = 9; // zaobljeni uglovi
  // talasasta gornja ivica i kapljice na donjoj
  const topAt = (x: number) => 2 + Math.round(Math.sin(x * 0.21) * 1.2 + Math.sin(x * 0.09 + 1) * 1);
  const drip = (x: number) => {
    const col = Math.floor(x / 3);
    const r = hash(col, 7, 31);
    if (r < 0.55) return 0;
    const len = Math.round(2 + (r - 0.55) / 0.45 * (PLATFORM_DRIP_MAX - 2));
    // zaobljen vrh kapljice: ivice kolone su krace
    return x % 3 === 1 ? len : Math.max(0, len - 2);
  };
  const inside = (x: number, y: number): boolean => {
    if (x < 1 || x >= W - 1 || y < 0) return false;
    if (y < topAt(x)) return false;
    // uglovi
    const cx = x < R ? R : x > W - 1 - R ? W - 1 - R : x;
    const bottom = h - 1;
    if (y > bottom - R && cx !== x) {
      const dx = x - cx;
      const dy = y - (bottom - R);
      if (dx * dx + dy * dy > R * R) return false;
    }
    if (y < R + 2 && cx !== x) {
      const dx = x - cx;
      const dy = y - (R + 2);
      if (dx * dx + dy * dy > R * R) return false;
    }
    if (y <= bottom) return true;
    return x > R && x < W - 1 - R && y <= bottom + drip(x);
  };

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const img = g.createImageData(W, H);
  const put = (x: number, y: number, hex: string) => {
    const [rr, gg, bb] = hexRgb(hex);
    const i = (y * W + x) * 4;
    img.data[i] = rr;
    img.data[i + 1] = gg;
    img.data[i + 2] = bb;
    img.data[i + 3] = 255;
  };
  // Ista zelena sluz kao bare (zombiji izlaze iz nje), samo malo tamnija da se bare vide,
  // i puna mehurica.
  const BASE = C.darkGreen;
  const DEEP = '#16A052';
  const MID = '#4BD267'; // izmedju tamnozelene i zelene
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (inside(x, y)) {
        const n = noise(x, y * 1.4, 11, 41) * 0.8 + noise(x, y, 4, 47) * 0.2;
        let col: string = BASE;
        if (n < 0.34) col = DEEP;
        else if (n > 0.66) col = MID;
        if (n > 0.8) col = C.green;
        // osvetljena gornja ivica, senka dole
        if (!inside(x, y - 1)) col = C.lightGreen;
        else if (!inside(x, y - 2)) col = C.green;
        if (!inside(x, y + 1)) col = DEEP;
        if (!inside(x - 1, y)) col = MID;
        if (!inside(x + 1, y)) col = DEEP;
        if (y > h - 1 && inside(x, y + 1)) col = x % 3 === 1 ? C.green : BASE; // kapljica
        put(x, y, col);
      } else if (
        inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1)
      ) {
        put(x, y, C.black);
      }
    }

  // mehurici: prsten svetao gore-levo, taman dole-desno, beli odsjaj
  const CELL = 8;
  for (let cy = 0; cy * CELL < h; cy++)
    for (let cx = 0; cx * CELL < W; cx++) {
      const r0 = hash(cx, cy, 61);
      if (r0 < 0.58) continue;
      const rad = r0 > 0.9 ? 3 : r0 > 0.7 ? 2 : 1;
      const bx = cx * CELL + 2 + Math.floor(hash(cx, cy, 62) * (CELL - 4));
      const by = cy * CELL + 2 + Math.floor(hash(cx, cy, 63) * (CELL - 4));
      for (let dy = -rad - 1; dy <= rad + 1; dy++)
        for (let dx = -rad - 1; dx <= rad + 1; dx++) {
          const x = bx + dx;
          const y = by + dy;
          if (!inside(x, y) || !inside(x, y - 3) || y > h - 4) continue;
          const d = Math.hypot(dx, dy);
          if (d > rad + 0.5) continue;
          if (d > rad - 0.5) put(x, y, dx + dy <= 0 ? C.lightGreen : DEEP);
          else put(x, y, MID);
        }
      if (rad > 1 && inside(bx - 1, by - 1)) put(bx - 1, by - 1, C.white);
    }
  g.putImageData(img, 0, 0);
  return c;
}
