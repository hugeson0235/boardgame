import { useSyncExternalStore } from 'react';

/*
 * Paintings that are modelled as SVG cost the browser a full vector redraw at every new size. Each is
 * therefore drawn once into a canvas and kept as a bitmap, which hovering, dragging and zooming can
 * reuse as it is. Until then, or where a canvas is unavailable, the SVG itself is shown.
 */
const bitmaps = new Map<string, string>();
const listeners = new Set<() => void>();
/** Holding the decoded images keeps the swap from showing an empty frame. */
const decoded: HTMLImageElement[] = [];
const queue: { shown: string; painted: string; size: number }[] = [];
let working = false;

const load = async (src: string) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

async function bake({ shown, painted, size }: typeof queue[number]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.drawImage(await load(painted), 0, 0, size, size);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  decoded.push(await load(url));
  bitmaps.set(shown, url);
  for (const notify of listeners) notify();
}

function next() {
  const job = queue.shift();
  working = job !== undefined;
  // A failed bake is no loss: that painting simply stays an SVG.
  if (job) bake(job).catch(() => undefined).finally(schedule);
}
/** One painting per idle moment, so that baking never holds up the screen being opened. */
function schedule() {
  if (window.requestIdleCallback) window.requestIdleCallback(next, { timeout: 300 });
  else window.setTimeout(next, 16);
}

/**
 * Registers a painting and returns its key for `useBakedArt`. `painted` is the version to bake, for
 * when it uses filters that are too expensive to show live. Safe to call while modules load.
 */
export function bakeArt(shown: string, size: number, painted = shown): string {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined' || typeof URL.createObjectURL !== 'function') return shown;
  queue.push({ shown, painted, size });
  if (!working) {
    working = true;
    schedule();
  }
  return shown;
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
};
export const useBakedArt = (source: string) => useSyncExternalStore(subscribe, () => bitmaps.get(source) ?? source);
