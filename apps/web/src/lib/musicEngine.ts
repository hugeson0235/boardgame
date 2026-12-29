export type MusicMood = 'title' | 'canal' | 'rail';

// Original parts in MIDI pitches. Each treble entry gives the beat, pitch and length in beats.
type Bar = [bass: number, violas: [number, number, number], treble: [number, number, number][]];

// D minor, 3/4. The descending bass returns under the answering phrase in bar nine.
const BARCAROLLE: Bar[] = [
  [38, [50, 53, 57], [[1, 69, 1.4], [2.5, 67, 0.45]]],
  [36, [50, 53, 57], [[0, 65, 1.5], [1.5, 64, 0.5], [2, 62, 0.9]]],
  [34, [50, 53, 58], [[0.5, 65, 1], [1.5, 69, 1.35]]],
  [33, [49, 52, 55], [[0, 67, 0.9], [1, 64, 1.35]]],
  [41, [50, 53, 57], [[0, 62, 1.8], [2, 65, 0.8]]],
  [43, [50, 55, 58], [[0, 70, 1.4], [1.5, 69, 0.45], [2, 67, 0.9]]],
  [36, [52, 55, 58], [[0.5, 64, 0.9], [1.5, 67, 1.4]]],
  [41, [48, 53, 57], [[0, 65, 1.9]]],
  [38, [50, 53, 57], [[0.5, 69, 1], [1.5, 72, 0.5], [2, 74, 0.95]]],
  [36, [48, 53, 57], [[0, 72, 1.4], [1.5, 69, 0.5], [2, 65, 0.85]]],
  [34, [50, 53, 58], [[0, 62, 0.85], [1, 65, 0.85], [2, 70, 0.95]]],
  [33, [49, 52, 57], [[0, 69, 1.55], [2, 64, 0.8]]],
  [43, [50, 55, 58], [[0, 67, 1.45], [1.5, 65, 0.45], [2, 62, 0.8]]],
  [40, [50, 55, 58], [[0.5, 64, 1.8]]],
  [33, [49, 52, 55], [[0, 67, 0.9], [1, 64, 0.95], [2, 61, 0.95]]],
  [38, [50, 53, 57], [[0, 62, 2.2]]],
];

// G minor, 4/4. A brief turn towards D minor at the halfway cadence.
const RAIL: Bar[] = [
  [43, [50, 55, 58], [[1, 62, 1.45], [2.5, 67, 0.45], [3, 70, 0.9]]],
  [41, [50, 55, 58], [[0, 69, 0.9], [1, 67, 1.8]]],
  [39, [51, 55, 58], [[0, 63, 0.9], [1, 67, 0.9], [2, 70, 1.45]]],
  [38, [50, 54, 60], [[0, 69, 1.5], [1.5, 66, 0.5], [2, 62, 1.15]]],
  [36, [48, 51, 55], [[1, 63, 0.9], [2, 67, 1.9]]],
  [34, [50, 55, 58], [[0, 70, 1.4], [1.5, 69, 0.45], [2, 67, 1.8]]],
  [33, [49, 52, 55], [[0.5, 64, 0.9], [1.5, 67, 1], [2.5, 69, 1.45]]],
  [38, [50, 53, 57], [[0, 65, 1.5], [1.5, 62, 1.3]]],
  [34, [50, 53, 58], [[0, 65, 1], [1, 70, 1.5], [2.5, 74, 1.4]]],
  [33, [48, 53, 57], [[0, 72, 1.4], [1.5, 69, 0.45], [2, 65, 1.45]]],
  [36, [51, 55, 60], [[0, 67, 1.45], [1.5, 72, 0.5], [2, 75, 1.45]]],
  [39, [51, 55, 58], [[0, 74, 0.95], [1, 70, 0.95], [2, 67, 1.75]]],
  [38, [50, 55, 58], [[0.5, 62, 1.4], [2, 67, 0.9], [3, 70, 0.95]]],
  [39, [51, 55, 60], [[0, 72, 1.5], [1.5, 70, 0.5], [2, 67, 1.35]]],
  [38, [50, 54, 60], [[0, 69, 1.5], [1.5, 67, 0.5], [2, 66, 1.85]]],
  [43, [50, 55, 58], [[0, 67, 2.6]]],
];

const FADE = 0.9;
const TEMPO = { title: 60, canal: 66, rail: 84 };

/** Each section has its own harmonic spectrum, low-pass filter and stereo position. */
function instrument(
  context: AudioContext, output: GainNode, partials: number[], cutoff: number, pan: number, vibratoCents: number,
) {
  const wave = context.createPeriodicWave?.(new Float32Array(partials.length), new Float32Array(partials));
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const seat = context.createStereoPanner?.();
  if (seat) {
    seat.pan.value = pan;
    seat.connect(output);
  }
  filter.connect(seat ?? output);

  return (pitch: number, start: number, duration: number, peak: number, attack: number, cents = 0) => {
    const tone = context.createOscillator();
    if (wave) tone.setPeriodicWave(wave);
    else tone.type = 'triangle';
    tone.frequency.value = 440 * 2 ** ((pitch - 69 + cents / 100) / 12);
    // Let a bowed note settle before the vibrato enters. Vary the rate across the section.
    if (vibratoCents && duration > 0.55 && tone.detune?.setValueCurveAtTime) {
      const rate = 4.3 + (pitch - 38) * 0.025;
      const curve = new Float32Array(Math.ceil(duration * 60));
      for (let i = 0; i < curve.length; i++) {
        const t = i * duration / (curve.length - 1);
        const depth = Math.min(1, t / 0.5, (duration - t) / 0.18);
        curve[i] = vibratoCents * depth * Math.sin(2 * Math.PI * rate * t);
      }
      tone.detune.setValueCurveAtTime(curve, start, duration);
    }
    const voice = context.createGain();
    const end = start + duration;
    const gain = voice.gain;
    gain.setValueAtTime(0, start);
    gain.linearRampToValueAtTime(peak, start + attack);
    if (attack < 0.01) {
      // A struck string has a quick hammer transient and a long, much quieter tail.
      gain.exponentialRampToValueAtTime(peak * 0.32, start + duration * 0.18);
      gain.exponentialRampToValueAtTime(peak * 0.012, end - 0.02);
    } else {
      gain.linearRampToValueAtTime(peak * 0.74, start + duration * 0.68);
    }
    gain.linearRampToValueAtTime(0, end);
    tone.connect(voice);
    voice.connect(filter);
    tone.start(start);
    tone.stop(end);
  };
}

function createTrack(context: AudioContext, mood: MusicMood) {
  const output = context.createGain();
  output.gain.value = 0;
  output.connect(context.destination);
  const cello = instrument(context, output, [0, 1, 0.54, 0.32, 0.16, 0.09, 0.05], 680, 0.12, 5);
  const strings = instrument(context, output, [0, 1, 0.36, 0.24, 0.13, 0.1, 0.07], 940, 0.26, 3);
  const piano = instrument(context, output, [0, 1, 0.45, 0.14, 0.08, 0.06, 0, 0.025], 2250, -0.28, 0);
  const solo = instrument(context, output, [0, 1, 0.18, 0.13, 0.04, 0.03], 1600, -0.09, 8);
  const rail = mood === 'rail';
  const score = rail ? RAIL : BARCAROLLE;
  const beat = 60 / TEMPO[mood];
  const length = (rail ? 4 : 3) * beat;
  let index = 0;
  let next = context.currentTime + 0.03;

  // Queue whole bars on the device clock. If a tab stalls, never rush through missed notes.
  function schedule() {
    if (context.state !== 'running' || next > context.currentTime + 0.3) return;
    const t = Math.max(next, context.currentTime + 0.015);
    const [bass, chord, melody] = score[index % score.length]!;
    const at = (offset: number) => t + offset * beat;
    if (rail) {
      for (const pulse of [0, 2]) {
        cello(bass, at(pulse), beat * 0.95, pulse ? 0.0068 : 0.008, 0.054);
        cello(pulse ? chord[0] : bass + 12, at(pulse + 1), beat * 0.69, 0.0047, 0.046);
      }
      if (index % 4 !== 3) cello(bass + 12, at(3.56), beat * 0.37, 0.003, 0.035);
    } else {
      cello(bass, t, length + 0.25, 0.0068, 0.24);
    }
    chord.forEach((note, i) => {
      strings(note, t + i * 0.028, length + 0.44, rail ? 0.0035 : 0.0028, beat * 1.1, (i - 1) * 4);
    });

    const pattern = rail ? [0, 2, 1, 2] : index % 2 ? [0, 2, 1, 2, 0] : [0, 1, 2, 1, 0];
    pattern.forEach((part, i) => {
      if (index % 4 === 3 && i >= 3) return;
      const pitch = chord[part]! + (mood === 'title' || (rail && i % 2) ? 12 : 0);
      const offset = rail ? i + 0.5 : (i + 1) / 2;
      piano(pitch, at(offset) + (i % 2 ? 0 : 0.018), beat * 1.8, i === 2 ? 0.006 : 0.0045, 0.006);
    });
    for (const [offset, note, held] of melody) {
      solo(note, at(offset), beat * held + 0.16, mood === 'title' ? 0.0042 : 0.0036, 0.12, 2);
    }
    index++;
    next = t + length;
  }

  let level: number | undefined;
  function fade(to: number, seconds = FADE) {
    if (level === to) return;
    const now = context.currentTime;
    const gain = output.gain;
    if (level !== undefined && gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else {
      const held = gain.value;
      if (level !== undefined) gain.cancelScheduledValues(now);
      gain.setValueAtTime(held, now);
    }
    gain.linearRampToValueAtTime(to, now + seconds);
    level = to;
  }
  return { mood, schedule, fade, output };
}

interface Player {
  mood: MusicMood;
  volume: number;
  context?: AudioContext;
  track?: ReturnType<typeof createTrack>;
  tick?: ReturnType<typeof setInterval>;
  sleep?: ReturnType<typeof setTimeout>;
  teardown?: ReturnType<typeof setTimeout>;
  revision: number;
}

let current: Player | undefined;

function dispose(player: Player) {
  if (current !== player) return;
  current = undefined;
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibilityChanged);
  clearInterval(player.tick);
  clearTimeout(player.sleep);
  clearTimeout(player.teardown);
  player.track?.output.disconnect();
  const context = player.context;
  if (context && context.state !== 'closed') void context.close().catch(() => {});
}

function visibilityChanged() {
  const player = current;
  if (!player || player.teardown !== undefined) return;
  if (!document.hidden) return void play(player);
  player.revision++;
  clearInterval(player.tick);
  player.tick = undefined;
  player.track?.fade(0, 0.12);
  // Suspend the device after the short release, preserving the exact place in the score.
  const { context } = player;
  if (!context || context.state !== 'running' || !context.suspend) return;
  clearTimeout(player.sleep);
  player.sleep = setTimeout(() => {
    void context.suspend().then(() => {
      // A rapid tab switch may have raced the asynchronous suspend.
      if (current === player && !document.hidden && player.teardown === undefined) void play(player);
    }).catch(() => {});
  }, 120);
}

async function play(player: Player) {
  const revision = ++player.revision;
  clearTimeout(player.sleep);
  try {
    if (!player.context || player.context.state === 'closed') {
      const Device = window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Device) return dispose(player);
      player.context = new Device();
      player.track = undefined;
    }
    const { context, mood, volume } = player;
    if (context.state !== 'running') {
      await context.resume();
      if (current !== player || player.revision !== revision) return;
      if (player.context.state !== 'running') return dispose(player);
    }
    if (player.track?.mood !== mood) {
      // Only the incoming part schedules more bars. The old voices have finite release times.
      player.track?.fade(0);
      player.track = createTrack(context, mood);
      clearInterval(player.tick);
      player.tick = undefined;
    }
    player.track.fade(volume);
    if (player.tick === undefined) {
      player.track.schedule();
      player.tick = setInterval(player.track.schedule, 100);
    }
  } catch {
    // A failed device or autoplay rejection must not affect the game or a newer request.
    if (player.revision === revision) dispose(player);
  }
}

export function stopMusic(): void {
  const player = current;
  if (!player || player.teardown !== undefined) return;
  player.revision++;
  clearInterval(player.tick);
  player.tick = undefined;
  clearTimeout(player.sleep);
  if (!player.track || player.context?.state !== 'running') return dispose(player);
  player.track.fade(0);
  player.teardown = setTimeout(() => dispose(player), FADE * 1000);
}

export function syncMusic(enabled: boolean, mood: MusicMood, volume = 0.75): void {
  const level = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.75;
  if (!enabled || !level) return stopMusic();
  if (typeof window === 'undefined') return;
  if (!current) {
    current = { mood, volume: level, revision: 0 };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibilityChanged);
  }
  clearTimeout(current.teardown);
  current.teardown = undefined;
  current.mood = mood;
  current.volume = level;
  if (typeof document === 'undefined' || !document.hidden) void play(current);
}
