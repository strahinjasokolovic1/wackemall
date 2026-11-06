import { C } from './palette';

export type Sprite = HTMLCanvasElement;

/** Mapa piksela: null = providno, inace boja. */
export type Grid = (string | null)[][];

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  // Platna su mala (pixel art), pa je crtanje na procesoru brze od GPU-a:
  // bez ovoga browser svaki drawImage malog sprajta salje na grafiku i nazad (koci na telefonu).
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('2d context nije dostupan');
  g.imageSmoothingEnabled = false;
  return g;
}

export function emptyGrid(w: number, h: number): Grid {
  return Array.from({ length: h }, () => Array<string | null>(w).fill(null));
}

export function gridToSprite(grid: Grid): Sprite {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const c = makeCanvas(w, h);
  const g = ctx2d(c);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = grid[y][x];
      if (col) {
        g.fillStyle = col;
        g.fillRect(x, y, 1, 1);
      }
    }
  }
  return c;
}

/** Dodaje tamnu ivicu (4-susedstvo) oko svih obojenih piksela. */
export function outline(grid: Grid, color: string = C.black, skipBottom = false): Grid {
  const h = grid.length;
  const w = grid[0].length;
  const out = grid.map((r) => r.slice());
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (grid[y][x]) continue;
      const n =
        (y > 0 && grid[y - 1][x]) ||
        (!skipBottom && y < h - 1 && grid[y + 1][x]) ||
        (x > 0 && grid[y][x - 1]) ||
        (x < w - 1 && grid[y][x + 1]);
      if (n) out[y][x] = color;
    }
  }
  return out;
}

/** Deterministicki "random" za proceduralne sprajtove (isti izgled pri svakom ucitavanju). */
export function hash(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Bayer 4x4 dither prag, za pikselasti prelaz izmedju dve boje. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function dither(x: number, y: number): number {
  return (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
}

/** Glatki "value noise" (0..1) za nepravilne mrlje sluzi. */
export function noise(x: number, y: number, scale: number, seed = 0): number {
  const fx = x / scale;
  const fy = y / scale;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash(x0, y0, seed);
  const b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed);
  const d = hash(x0 + 1, y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
