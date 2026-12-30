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
interface Job {
  shown: string;
  width: number;
  height: number;
  /** The file type to keep it in. Large pictures are far quicker to store as WebP. */
  type?: string;
  paint(context: CanvasRenderingContext2D): Promise<void> | void;
}
const queue: Job[] = [];
let working = false;

export const loadImage = async (src: string) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

async function bake({ shown, width, height, type, paint }: Job) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  // Kept in memory rather than on the graphics card, which would stall the page to hand the finished picture back.
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;
  await paint(context);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.94));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  decoded.push(await loadImage(url));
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

const canBake = () =>
  typeof document !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && typeof URL.createObjectURL === 'function';

/** Registers a picture that is composed on a canvas. `shown` is its key for `useBakedArt`, and what stands in for it until it is ready. */
export function bakePicture(job: Job): string {
  if (canBake()) {
    queue.push(job);
    if (!working) {
      working = true;
      schedule();
    }
  }
  return job.shown;
}

/** Registers an SVG painting and returns its key for `useBakedArt`. Safe to call while modules load. */
export function bakeArt(shown: string, size: number): string {
  return bakePicture({
    shown, width: size, height: size,
    async paint(context) { context.drawImage(await loadImage(shown), 0, 0, size, size); },
  });
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
};
export const useBakedArt = (source: string) => useSyncExternalStore(subscribe, () => bitmaps.get(source) ?? source);
