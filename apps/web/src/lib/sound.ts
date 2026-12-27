import { useUiStore } from '../store/uiStore';

let context: AudioContext | null = null;

/** Two short synthesized cues, so the bundle needs no audio files. */
export function playCue(cue: 'place' | 'turn'): void {
  if (!useUiStore.getState().soundEnabled) return;
  context ??= new AudioContext();
  const start = context.currentTime;
  const notes = cue === 'place' ? [[196, 0, 0.09]] : [[523, 0, 0.16], [784, 0.11, 0.24]];
  for (const [frequency, delay, length] of notes as [number, number, number][]) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.12, start + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, start + delay + length);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start + delay);
    oscillator.stop(start + delay + length);
  }
}
