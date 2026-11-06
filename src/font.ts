import { C } from './palette';
import { emptyGrid, hash, gridToSprite, outline, type Grid, type Sprite } from './pixel';

// Pikselasti font 5x7 (sve je pixel art, bez sistemskih fontova na platnu).
const G: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['.#.', '##.', '.#.', '.#.', '.#.', '.#.', '###'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  '-': ['...', '...', '...', '###', '...', '...', '...'],
  ':': ['.', '#', '#', '.', '#', '#', '.'],
  '!': ['#', '#', '#', '#', '#', '.', '#'],
  '.': ['.', '.', '.', '.', '.', '.', '#'],
  ',': ['..', '..', '..', '..', '..', '.#', '#.'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  "'": ['#', '#', '.', '.', '.', '.', '.'],
  ' ': ['...', '...', '...', '...', '...', '...', '...'],
};
// Đ: D sa crtom
G['Đ'] = ['####.', '#...#', '#...#', '##..#', '#...#', '#...#', '####.'];

// Kvacice za srpska slova (crtaju se iznad osnovnog slova).
const ACCENT: Record<string, { base: string; mark: string[] }> = {
  Č: { base: 'C', mark: ['.#.#.', '..#..'] },
  Ć: { base: 'C', mark: ['...#.', '..#..'] },
  Š: { base: 'S', mark: ['.#.#.', '..#..'] },
  Ž: { base: 'Z', mark: ['.#.#.', '..#..'] },
};

export const FONT_H = 7;
const ASCENT = 3; // mesta za kvacice iznad slova

function glyph(ch: string): { rows: string[]; mark?: string[] } {
  const a = ACCENT[ch];
  if (a) return { rows: G[a.base], mark: a.mark };
  return { rows: G[ch] ?? G['?'] };
}

export function textWidth(text: string, scale = 1, bold = false): number {
  let w = 0;
  for (const ch of text.toUpperCase()) w += glyph(ch).rows[0].length + 1 + (bold && ch !== ' ' ? 1 : 0);
  return Math.max(0, w - 1) * scale;
}

/** Mapa piksela teksta (true/false) sa prostorom za kvacice gore. */
function textMask(text: string, bold = false): { mask: boolean[][]; w: number; h: number } {
  const w = textWidth(text, 1, bold);
  const h = FONT_H + ASCENT;
  const mask = Array.from({ length: h }, () => Array<boolean>(w).fill(false));
  let x = 0;
  for (const ch of text.toUpperCase()) {
    const { rows, mark } = glyph(ch);
    const gw = rows[0].length;
    rows.forEach((r, y) => {
      for (let i = 0; i < gw; i++)
        if (r[i] === '#') {
          mask[y + ASCENT][x + i] = true;
          // podebljano: udvostruci potez, ali ne zatvaraj razmak od 1 piksela (M, W, N...)
          if (bold && r[i + 2] !== '#') mask[y + ASCENT][x + i + 1] = true;
        }
    });
    if (mark) {
      mark.forEach((r, y) => {
        for (let i = 0; i < r.length; i++) if (r[i] === '#') mask[y][x + i] = true;
      });
    }
    x += gw + 1 + (bold && ch !== ' ' ? 1 : 0);
  }
  return { mask, w, h };
}

export interface TextStyle {
  fill?: string;
  shade?: string; // donji red slova
  shine?: string; // gornji red slova
  outline?: string | null;
  bold?: boolean;
  lowerShade?: boolean; // donja dva reda slova u boji senke (kao naslov na sajtu)
  drips?: boolean; // sluzave kapljice ispod slova (kao naslov na sajtu)
  seed?: number;
}

const cache = new Map<string, Sprite>();

/** Pravi sprajt teksta. Velicina piksela = scale. Rezultat se kesira. */
export function textSprite(text: string, scale = 1, style: TextStyle = {}): Sprite {
  const key = `${text}|${scale}|${style.fill}|${style.shade}|${style.shine}|${style.outline}|${style.bold}|${style.lowerShade}|${style.drips}|${style.seed}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const { mask, w, h } = textMask(text, style.bold);
  const dripMax = style.drips ? 4 : 0;
  const pad = style.outline === null ? 0 : 1;
  const W = w * scale + pad * 2;
  const H = (h + dripMax) * scale + pad * 2;
  let grid: Grid = emptyGrid(W, H);
  const fill = style.fill ?? C.white;

  const set = (gx: number, gy: number, col: string) => {
    for (let yy = 0; yy < scale; yy++)
      for (let xx = 0; xx < scale; xx++) grid[pad + gy * scale + yy][pad + gx * scale + xx] = col;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y][x]) continue;
      const above = y > 0 && mask[y - 1][x];
      const below = y < h - 1 && mask[y + 1][x];
      let col = fill;
      if (style.shine && !above && (!style.lowerShade || y === ASCENT)) col = style.shine;
      if (style.shade && !below) col = style.shade;
      if (style.lowerShade && style.shade && y >= ASCENT + 5) col = style.shade;
      set(x, y, col);
      // Kapljica ispod donjeg piksela slova
      if (style.drips && !below && y === ASCENT + FONT_H - 1) {
        const r = hash(x, y, style.seed ?? 1);
        const len = r < 0.45 ? 0 : r < 0.7 ? 1 : r < 0.88 ? 2 : r < 0.96 ? 3 : 4;
        for (let d = 1; d <= len; d++) set(x, y + d, style.shade ?? fill);
      }
    }
  }

  if (style.outline !== null) grid = outline(grid, style.outline ?? C.black);
  const spr = gridToSprite(grid);
  cache.set(key, spr);
  return spr;
}

/** Crta tekst; align: 'left' | 'center' | 'right' u odnosu na x. y je vrh teksta. */
export function drawText(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  scale = 1,
  style: TextStyle = {},
  align: 'left' | 'center' | 'right' = 'left',
): Sprite {
  const s = textSprite(text, scale, style);
  let dx = x;
  if (align === 'center') dx = x - Math.floor(s.width / 2);
  if (align === 'right') dx = x - s.width;
  // ASCENT red je rezervisan za kvacice; pomeri gore da y bude vrh velikog slova.
  const pad = style.outline === null ? 0 : 1;
  g.drawImage(s, Math.round(dx), Math.round(y - ASCENT * scale - pad));
  return s;
}
