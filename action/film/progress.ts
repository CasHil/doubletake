import type { Drawn, Script } from './captions.ts';
import { FPS } from './screencast.ts';

export const LINE = { room: 24, margin: 20, gap: 4 };

interface Playing {
  opening: number;
  seconds: number;
}

export interface Line extends Playing {
  name: string;
  turn: 0 | 1;
}

const TURNS = 2;

const exact = (value: number): string => value.toFixed(4);

export function partsOf({ lines }: Pick<Script, 'lines'>, { opening, seconds }: Playing): { from: number; to: number }[] {
  const starts = lines.filter(({ tone }) => tone === 'step').map(({ at }, n) => (n === 0 ? 0 : at + opening));
  return starts.map((from, n) => ({ from, to: starts[n + 1] ?? seconds }));
}

const inTurns = (turn: Line['turn']): string => `(${TURNS}*floor((N+${turn})/${TURNS})-${turn})/${FPS}`;

const filled = (parts: { from: number; to: number }[], now: string): string => ['0', ...parts.map(({ from, to }) => `clip((${now}-${exact(from)})/${exact(to - from)},0,1)`)].join('+');

function edgeOf({ scripts, width, gap }: Drawn, { turn, ...playing }: Line): string {
  const whole = scripts.length * (width + gap) - gap;
  const edges = scripts.map((script, side) => {
    const pitch = (width - 2 * LINE.margin + LINE.gap) / script.steps;
    return `W*(${exact(side * (width + gap) + LINE.margin)}+${exact(pitch)}*(${filled(partsOf(script, playing), inTurns(turn))}))/${exact(whole)}`;
  });
  return edges.reduceRight((later, edge, side) => `if(lt(X,W*${exact((side + 1) * (width + gap))}/${exact(whole)}),${edge},${later})`);
}

export function fillLine(captions: Drawn, line: Line): string {
  const { name } = line;
  const tall = 2 * Math.round((LINE.room * captions.scale) / 2);
  const room = `crop=iw:${tall}:0:ih-oh`;
  return [
    `[drawn${name}]split[words${name}][under${name}]`,
    `[under${name}]${room},split[empty${name}][clock${name}]`,
    `[full${name}]${room}[white${name}]`,
    `[clock${name}]crop=iw:2:0:0,format=gray,geq=lum='255*clip(${edgeOf(captions, line)}-X,0,1)',scale=iw:${tall}:flags=neighbor,format=gbrp[reached${name}]`,
    `[empty${name}][white${name}][reached${name}]maskedmerge[line${name}]`,
    `[words${name}][line${name}]overlay=0:H-h:format=gbrp[bar${name}]`,
  ].join(';');
}
