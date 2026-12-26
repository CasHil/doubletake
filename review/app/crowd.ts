export interface Scene {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  x: number;
  y: number;
  seconds: number;
  grown: number;
}

interface Eyes {
  x: number;
  y: number;
  size: number;
  look: { x: number; y: number };
  lid: number;
  fill: string;
}

const TURN = Math.PI * 2;
const WAVE_SECONDS = 2.4;
const GAZE_SECONDS = 2 * WAVE_SECONDS;
const ICON = 72;
const COLUMN = 58;
const ROW = 51;
const ROWS = 7;
const DARK = [29, 79, 145];
const LIGHT = [70, 140, 228];

export const clamp = (n: number): number => Math.max(0, Math.min(1, n));
export const mix = (from: number, to: number, part: number): number => from + (to - from) * part;
export const smooth = (n: number): number => clamp(n) ** 2 * (3 - 2 * clamp(n));
const overshoot = (n: number): number => 1 + 2.4 * (clamp(n) - 1) ** 3 + 1.4 * (clamp(n) - 1) ** 2;
const wave = (turns: number): number => 0.5 - 0.5 * Math.cos(turns * TURN);
const blue = (part: number): string => `rgb(${DARK.map((from, i) => Math.round(mix(from, LIGHT[i] ?? from, part))).join(' ')})`;

function lidAt(turns: number): number {
  const fromBlink = turns - Math.floor(turns) - 0.5;
  return 1 - 0.95 * Math.exp(-((fromBlink / 0.021) ** 2));
}

function drawEyes(ctx: CanvasRenderingContext2D, { x, y, size, look, lid, fill }: Eyes): void {
  const unit = size / 100;
  const tall = Math.max(2, 48 * lid) * unit;
  const shape = (colour: string, draw: () => void): void => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    draw();
    ctx.fill();
  };
  shape(fill, () => ctx.roundRect(x - size / 2, y - size / 2, size, size, size * 0.24));
  shape('#fff', () => {
    for (const side of [-34, 2]) ctx.roundRect(x + side * unit, y - tall / 2, 32 * unit, tall, Math.min(12 * unit, tall / 2));
  });
  if (lid < 0.3) return;
  shape(fill, () => {
    for (const side of [-18, 18]) {
      ctx.moveTo(x + (side + look.x) * unit, y + look.y * unit * lid);
      ctx.arc(x + (side + look.x) * unit, y + look.y * unit * lid, 7 * unit, 0, TURN);
    }
  });
}

function drawMiddle({ ctx, x, y, seconds, grown }: Scene): void {
  const ring = wave(seconds / WAVE_SECONDS);
  const gaze = (seconds / GAZE_SECONDS) * TURN;
  const look = { x: mix(5, Math.cos(gaze) * 9.5, grown), y: Math.sin(gaze) * 13 * grown };
  drawEyes(ctx, { x, y, size: mix(ICON, 40 + 14 * ring, grown), look, lid: mix(1, lidAt(seconds / GAZE_SECONDS), grown), fill: blue(ring * grown) });
}

function drawOther({ ctx, x, y, height, seconds }: Scene, at: { x: number; y: number }, born: number): void {
  const away = Math.hypot(at.x - x, at.y - y);
  const near = 1 - smooth((Math.abs(at.y - y) - height * 0.25) / (height * 0.12));
  if (born < 0.02 || near < 0.01) return;
  const ring = wave(seconds / WAVE_SECONDS - away / 210);
  const gaze = (seconds / GAZE_SECONDS) * TURN - away * 0.011;
  ctx.globalAlpha = near * mix(0.35, 1, ring);
  drawEyes(ctx, { ...at, size: (24 + 22 * ring) * born, look: { x: Math.cos(gaze) * 9.5, y: Math.sin(gaze) * 13 }, lid: lidAt(seconds / GAZE_SECONDS - away / 900), fill: blue(ring) });
  ctx.globalAlpha = 1;
}

export function drawCrowd(scene: Scene): void {
  const { x, y, width, height } = scene;
  const grown = smooth(scene.grown);
  const columns = Math.ceil(width / 2 / COLUMN) + 1;
  const farthest = Math.hypot(width / 2, height * 0.36);
  for (let row = -ROWS; row <= ROWS; row += 1) {
    for (let column = -columns; column <= columns; column += 1) {
      if (row === 0 && column === 0) continue;
      const at = { x: x + (column + Math.abs(row % 2) / 2) * COLUMN, y: y + row * ROW };
      const turn = Math.hypot(at.x - x, at.y - y) / farthest;
      drawOther(scene, at, overshoot(smooth((scene.grown * 1.5 - turn * 0.9) / 0.6)));
    }
  }
  drawMiddle({ ...scene, grown });
}
