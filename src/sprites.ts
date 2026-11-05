import { C } from './palette';
import { emptyGrid, gridToSprite, hash, noise, outline, type Grid, type Sprite } from './pixel';

// ---------------------------------------------------------------------------
// Sluzavi zombi (podigne se iz bare). Sve je proceduralno, ali deterministicki,
// pa sprajt uvek izgleda isto.
// ---------------------------------------------------------------------------

export const ZOMBIE_W = 42;
export const ZOMBIE_H = 46;
/** Red u sprajtu zombija koji stoji u ravni sa sredinom bare. */
export const ZOMBIE_BASE = 42;

function ell(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (x + 0.5 - cx) / rx;
  const dy = (y + 0.5 - cy) / ry;
  return dx * dx + dy * dy;
}

function zombieShape(x: number, y: number): boolean {
  // glava (nagnuta udesno, kao na referenci)
  if (ell(x, y, 20, 12, 11.5, 10.5) <= 1) return true;
  // njuska / gornja vilica
  if (ell(x, y, 29, 14, 9, 5.5) <= 1) return true;
  // donja vilica (visi i kaplje)
  if (ell(x, y, 27, 24.5, 8, 4.5) <= 1) return true;
  // telo koje se razliva u baru
  if (y >= 16) {
    const t = y - 16;
    const cx = 20 - t * 0.06;
    const flare = Math.max(0, y - 30);
    let half = 10 + flare * flare * 0.055 + flare * 0.2 + Math.sin(y * 0.9) * 0.6;
    half = Math.min(half, 20.5);
    if (Math.abs(x + 0.5 - cx) <= half) return true;
  }
  // kapljice sa vilice i glave
  if (x === 30 && y >= 28 && y <= 32) return true;
  if (x === 31 && y >= 28 && y <= 30) return true;
  if (x === 24 && y >= 28 && y <= 30) return true;
  if (x === 10 && y >= 15 && y <= 21) return true;
  if (x === 9 && y >= 17 && y <= 19) return true;
  return false;
}

function mouth(x: number, y: number): boolean {
  // otvorena usta gledaju udesno: izmedju gornje i donje vilice
  return ell(x, y, 36, 19.5, 11, 4) <= 1 && x >= 24;
}

function eyeSocket(x: number, y: number): boolean {
  return ell(x, y, 24.5, 9.5, 3.4, 2.8) <= 1;
}

function brainPatch(x: number, y: number): boolean {
  // ljubicasti "mozak" kao kod zombija na HZS sajtu
  return ell(x, y, 14.5, 5, 6.5, 4.6) <= 1 && y <= 8;
}

export interface ZombieVariant {
  dead?: boolean; // X oci + plazi jezik (kad ga udaris)
}

export function makeZombie(v: ZombieVariant = {}): Sprite {
  const W = ZOMBIE_W;
  const H = ZOMBIE_H;
  const inside = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < W && y < H && zombieShape(x, y);
  let grid: Grid = emptyGrid(W, H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!inside(x, y)) continue;

      // --- osnova: zelena sluz sa talasastim trakama
      // nepravilne mrlje (kao na referenci) + svetlo sa gornje leve strane
      const n = noise(x + y * 0.3, y * 1.3, 7, 11) * 0.8 + noise(x, y, 4, 5) * 0.2;
      const light = -(x - 18) * 0.035 - (y - 20) * 0.012;
      const v = (n - 0.5) * 2 + light;
      let col: string = C.green;
      if (v > 0.55) col = C.lightGreen;
      else if (v < -0.4) col = C.darkGreen;
      if (v < -0.85) col = C.slime;
      // tanke tamne linije na ivicama mrlja (sluz se "preliva")
      if (Math.abs(v + 0.1) < 0.06 && n < 0.5) col = C.darkPurple;

      // ivice: odsjaj gore-levo, senka dole-desno
      if (!inside(x - 1, y - 1)) col = C.lightGreen;
      else if (!inside(x + 1, y + 1) || !inside(x + 1, y)) col = C.slime;
      else if (!inside(x + 2, y + 1)) col = C.darkGreen;

      // dno se stapa sa barom
      if (y >= ZOMBIE_BASE - 2) col = C.darkGreen;
      grid[y][x] = col;
    }
  }

  // mozak
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!inside(x, y) || !brainPatch(x, y)) continue;
      let col: string = C.lightPurple;
      if (!brainPatch(x + 1, y + 1)) col = C.purple;
      const crack = (x + y * 2) % 5 === 0 || (x * 3 - y) % 7 === 0;
      if (crack) col = C.darkPurple;
      if (!brainPatch(x - 1, y - 1) && !crack) col = '#B44AB8';
      grid[y][x] = col;
    }

  // usta
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!mouth(x, y)) continue;
      if (!inside(x, y)) continue;
      // dubina: levo tamnije
      grid[y][x] = x < 28 || (y < 18 && x < 33) ? C.darkPurple : x > 32 ? C.lightPurple : C.purple;
    }
  // usta seku siluetu: pikseli usta van tela ostaju prazni (otvorena vilica)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (mouth(x, y) && x >= 36) grid[y][x] = null;
    }

  // oko
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!eyeSocket(x, y)) continue;
      grid[y][x] = eyeSocket(x - 1, y - 1) ? C.darkPurple : C.slime;
    }
  if (v.dead) {
    // X oko
    for (const [dx, dy] of [
      [-1, -1], [0, 0], [1, 1], [1, -1], [-1, 1],
    ]) grid[10 + dy][24 + dx] = C.lightGreen;
    // jezik visi iz usta
    for (const [x, y] of [
      [29, 21], [30, 21], [31, 21], [29, 22], [30, 22], [31, 22], [30, 23], [31, 23], [30, 24],
    ]) grid[y][x] = '#B44AB8';
    grid[22][31] = C.lightPurple;
  } else {
    // zenica koja svetli
    grid[9][25] = C.lightGreen;
    grid[9][26] = C.lightGreen;
    grid[10][25] = C.white;
  }

  grid = outline(grid, C.black, true);
  return gridToSprite(grid);
}

// ---------------------------------------------------------------------------
// Bara (rupa): "slajm bez glave".
// ---------------------------------------------------------------------------

export const PUDDLE_W = 58;
export const PUDDLE_H = 20;
/** Red bare u kome je "povrsina": ispod njega pocinje prednja ivica. */
export const PUDDLE_SURFACE = 9;

function puddleShape(x: number, y: number, grow = 0): boolean {
  const cx = PUDDLE_W / 2;
  const cy = 10;
  const a = Math.atan2(y + 0.5 - cy, (x + 0.5 - cx) / 4.5);
  const lump = 1 + Math.sin(a * 5 + 1) * 0.06 + Math.sin(a * 9) * 0.04;
  const rx = (25 + grow) * lump;
  const ry = (5.5 + grow * 0.2) * lump;
  if (ell(x, y, cx, cy, rx, ry) <= 1) return true;
  // mali brezuljak u sredini (bez glave)
  if (ell(x, y, cx, cy - 1, 13, 7) <= 1 && y < cy) return true;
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
    [10, 10], [11, 10], [46, 11], [22, 5], [23, 5], [22, 6],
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
  const W = 72;
  const H = 26;
  const cx = W / 2;
  const cy = 13;
  let grid: Grid = emptyGrid(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const a = Math.atan2((y + 0.5 - cy) * 3, x + 0.5 - cx);
      const r = 1 + Math.sin(a * 7) * 0.18 + Math.sin(a * 13 + 2) * 0.1;
      const d = ell(x, y, cx, cy, 33 * r, 9 * r);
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
