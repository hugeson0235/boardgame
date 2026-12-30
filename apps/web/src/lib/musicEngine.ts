export type MusicMood = 'title' | 'canal' | 'rail';

type Note = [beat: number, pitches: number[], held: number];
interface Bar {
  cello: Note[];
  viola: Note[];
  violin: Note[];
  /** Rising chords for the keyboard. A second chord takes over halfway through the bar. */
  piano: number[][];
}
interface Movement {
  /** Beats in a bar, and beats per minute. The barcarolle counts in quavers. */
  beats: number;
  tempo: number;
  /** Relative bar lengths over the 16 bars: the tempo leans into a phrase and eases at its cadence. */
  rubato: number[];
  bars: Bar[];
}

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** MIDI pitch of a note name such as `Bb3`. */
function pitchOf(name: string): number {
  const octave = Number(name.at(-1));
  return SEMITONES[name[0]!]! + (octave + 1) * 12 + (name[1] === 'b' ? -1 : name[1] === '#' ? 1 : 0);
}

/** Reads `D4 2 F4+A4 1` as a sequence of notes, double stops and lengths. `r` is a rest. */
function line(text: string): Note[] {
  const words = text.split(' ');
  const notes: Note[] = [];
  let beat = 0;
  for (let i = 0; i < words.length; i += 2) {
    const held = Number(words[i + 1]);
    if (words[i] !== 'r') notes.push([beat, words[i]!.split('+').map(pitchOf), held]);
    beat += held;
  }
  return notes;
}

function movement(
  beats: number, tempo: number, rubato: number[], ...bars: [cello: string, viola: string, violin: string, piano: string][]
): Movement {
  return {
    beats, tempo, rubato,
    bars: bars.map(([cello, viola, violin, piano]) => ({
      cello: line(cello), viola: line(viola), violin: line(violin),
      piano: piano.split(' | ').map((chord) => chord.split(' ').map(pitchOf)),
    })),
  };
}

// Three original movements of sixteen bars: an eight-bar phrase and its answer.
const SCORES: Record<MusicMood, Movement> = {
  // A stately parlour waltz in D minor over a cello pedal. The answer opens in F major.
  title: movement(3, 80, [1.02, 1, 0.98, 1, 0.98, 0.98, 1.02, 1.07, 1, 0.98, 0.97, 0.98, 0.98, 1.02, 1.06, 1.14],
    ['D2 3', 'A3+F4 3', 'A4 2 D5 1', 'D3 A3 D4 F4'],
    ['D2 3', 'A3+F4 3', 'F5 1.5 E5 0.5 D5 1', 'D3 A3 D4 F4'],
    ['Bb2 3', 'Bb3+F4 3', 'D5 1.5 C5 0.5 Bb4 1', 'Bb2 F3 Bb3 D4'],
    ['A2 3', 'A3+E4 2 G3+E4 1', 'A4 2 C#5 1', 'A2 E3 A3 C#4'],
    ['F2 3', 'A3+D4 3', 'D5 1.5 E5 0.5 F5 1', 'F3 A3 D4 F4'],
    ['G2 2 Bb2 1', 'Bb3+D4 3', 'Bb5 1.5 A5 0.5 G5 1', 'G2 D3 Bb3 D4'],
    ['A2 2 G2 1', 'A3+D4 1 A3+C#4 1 A3+E4 1', 'F5 1 E5 1 C#5 1', 'A2 E3 A3 C#4'],
    ['D2 2 E2 1', 'A3+F4 2 G3+Bb3 1', 'D5 2 C5 1', 'D3 A3 D4 F4'],
    ['F2 3', 'A3+C4 3', 'A5 1.5 G5 0.5 F5 1', 'F3 A3 C4 F4'],
    ['E2 3', 'G3+C4 3', 'G5 1.5 F5 0.5 E5 1', 'E3 G3 C4 E4'],
    ['D2 3', 'F3+Bb3 3', 'F5 1 D5 1 Bb4 1', 'D3 F3 Bb3 D4'],
    ['A2 3', 'F3+C4 3', 'C5 2 A4 1', 'A2 F3 A3 C4'],
    ['Bb2 2 G2 1', 'G3+D4 3', 'Bb4 1 D5 1 G5 1', 'Bb2 G3 Bb3 D4'],
    ['A2 3', 'F3+D4 3', 'F5 1.5 E5 0.5 D5 1', 'A2 F3 A3 D4'],
    ['A2 2 G2 1', 'G3+E4 3', 'E5 1.5 D5 0.5 C#5 1', 'A2 E3 G3 C#4'],
    ['D2 3', 'F3+A3 3', 'D5 3', 'D3 A3 D4 F4'],
  ),
  // A barcarolle in 6/8. The cello answers whenever the violin holds a note. The second phrase
  // glides into B-flat major before the lament bass brings it home to G minor.
  canal: movement(6, 146, [1.01, 1, 1, 1.01, 0.99, 0.98, 1, 1.04, 1, 0.99, 0.99, 0.98, 0.99, 1.01, 1.04, 1.08],
    ['G2 6', 'Bb3+D4 6', 'D5 2 Eb5 1 D5 2 Bb4 1', 'G2 D3 G3 Bb3'],
    ['G2 3 D3 3', 'Bb3+D4 6', 'G4 3 A4 1 Bb4 1 C5 1', 'G2 D3 G3 Bb3'],
    ['C3 3 Eb3 2 D3 1', 'G3+Eb4 6', 'Eb5 2 D5 1 C5 3', 'C3 G3 C4 Eb4'],
    ['D3 3 F#3 2 A3 1', 'A3+F#4 3 A3+C4 3', 'C5 2 Bb4 1 A4 3', 'D3 A3 C4 F#4'],
    ['G3 3 F3 3', 'Bb3+D4 6', 'Bb4 2 D5 1 G5 3', 'G2 D3 G3 Bb3'],
    ['Eb3 3 Bb2 3', 'Bb3+Eb4 6', 'G5 2 F5 1 Eb5 2 D5 1', 'Eb3 G3 Bb3 Eb4'],
    ['C3 3 D3 3', 'G3+Eb4 3 F#3+A3 3', 'C5 2 Eb5 1 D5 2 C5 1', 'C3 G3 C4 Eb4 | D3 F#3 A3 D4'],
    ['G2 3 G2 2 A2 1', 'G3+D4 6', 'Bb4 2 A4 1 G4 3', 'G2 D3 G3 Bb3'],
    ['Bb2 3 D3 2 Bb2 1', 'F3+D4 6', 'F5 3 D5 2 F5 1', 'Bb2 F3 Bb3 D4'],
    ['A2 3 F3 3', 'C4+Eb4 6', 'Eb5 2 D5 1 C5 3', 'A2 F3 A3 C4'],
    ['G3 3 D3 2 F3 1', 'Bb3+D4 6', 'D5 3 Bb4 2 D5 1', 'G2 D3 G3 Bb3'],
    ['Eb3 3 G3 2 Eb3 1', 'G3+Bb3 6', 'G5 2 F5 1 Eb5 3', 'Eb3 G3 Bb3 Eb4'],
    ['F3 3 D3 3', 'Bb3+D4 6', 'D5 2 F5 1 Bb5 3', 'F3 Bb3 D4 F4'],
    ['F2 3 C3 3', 'A3+C4 6', 'A5 2 G5 1 F5 2 Eb5 1', 'F2 C3 A3 Eb4'],
    ['Eb3 3 D3 3', 'G3+C4 3 F#3+C4 3', 'Eb5 2 C5 1 D5 1 C5 1 A4 1', 'Eb3 G3 C4 Eb4 | D3 F#3 C4 D4'],
    ['G2 3 D3 2 Bb2 1', 'G3+Bb3 6', 'G4 5 r 1', 'G2 D3 G3 Bb3'],
  ),
  // An allegro in C minor. The rods turn in the low strings while the theme climbs to E-flat
  // major, then a Neapolitan chord turns it back towards the dominant.
  rail: movement(4, 112, Array<number>(16).fill(1),
    ['C2 1 G2 1 C3 1 G2 1', 'G3 1 Eb4 1 G3 1 Eb4 1', 'G4 2 C5 1.5 D5 0.5', 'C3 G3 C4 Eb4'],
    ['C2 1 G2 1 C3 1 G2 1', 'G3 1 Eb4 1 G3 1 Eb4 1', 'Eb5 3 D5 0.5 C5 0.5', 'C3 G3 C4 Eb4'],
    ['Ab2 1 Eb3 1 Ab3 1 Eb3 1', 'Ab3 1 C4 1 Ab3 1 C4 1', 'Eb5 1.5 C5 0.5 Ab5 2', 'Ab2 Eb3 Ab3 C4'],
    ['Eb2 1 Bb2 1 Eb3 1 Bb2 1', 'G3 1 Bb3 1 G3 1 Bb3 1', 'G5 2.5 F5 0.5 Eb5 1', 'Eb3 G3 Bb3 Eb4'],
    ['F2 1 C3 1 F3 1 C3 1', 'Ab3 1 C4 1 Ab3 1 C4 1', 'F5 1.5 G5 0.5 Ab5 2', 'F2 C3 Ab3 C4'],
    ['Eb2 1 C3 1 G2 1 C3 1', 'G3 1 C4 1 G3 1 C4 1', 'G5 2 Eb5 1 C5 1', 'Eb3 G3 C4 Eb4'],
    ['D2 1 Ab2 1 D3 1 Ab2 1', 'F3 1 C4 1 F3 1 C4 1', 'D5 2 F5 1 Ab5 1', 'D3 F3 Ab3 C4'],
    ['G2 1 D3 1 G2 1 B2 1', 'F3 1 B3 1 F3 1 B3 1', 'G5 2 F5 1 D5 1', 'G2 D3 F3 B3'],
    ['Eb2 1 Bb2 1 Eb3 1 Bb2 1', 'G3 1 Eb4 1 G3 1 Eb4 1', 'G5+Bb5 3 Eb5+G5 1', 'Eb3 G3 Bb3 Eb4'],
    ['D2 1 Bb2 1 D3 1 Bb2 1', 'F3 1 D4 1 F3 1 D4 1', 'F5 2 G5 1 Ab5 1', 'D3 F3 Bb3 D4'],
    ['C2 1 G2 1 C3 1 G2 1', 'G3 1 Eb4 1 G3 1 Eb4 1', 'Eb5+G5 3 Eb5 1', 'C3 G3 C4 Eb4'],
    ['Ab2 1 Eb3 1 Ab3 1 Eb3 1', 'Ab3 1 Eb4 1 Ab3 1 Eb4 1', 'C5 2 Eb5 1.5 F5 0.5', 'Ab2 Eb3 Ab3 C4'],
    ['F2 1 C3 1 F3 1 C3 1', 'Ab3 1 C4 1 Ab3 1 C4 1', 'F5+Ab5 2 G5 1 F5 1', 'F2 C3 Ab3 C4'],
    ['Db2 1 Ab2 1 Db3 1 Ab2 1', 'Ab3 1 F4 1 Ab3 1 F4 1', 'Db5+F5 2 F5+Ab5 1 Db5+F5 1', 'Db3 F3 Ab3 Db4'],
    ['G2 1 D3 1 G3 1 F3 1', 'G3 1 B3 1 F3 1 B3 1', 'G5 1.5 F5 0.5 D5 1 B4 1', 'G2 D3 F3 B3'],
    ['C2 1 G2 1 C3 1 C2 1', 'G3 1 Eb4 1 G3 1 Eb4 1', 'C5 3 r 1', 'C3 G3 C4 Eb4'],
  ),
};

const FADE = 0.9;

/** One stereo hall per device. Low mids bloom late, while the air above them dies away early. */
function hallImpulse(context: BaseAudioContext): AudioBuffer | undefined {
  if (!context.createConvolver || !context.createBuffer) return;
  try {
    const rate = context.sampleRate;
    const impulse = context.createBuffer(2, Math.ceil(rate * 2.6), rate);
    let seed = 1851;
    for (let channel = 0; channel < 2; channel++) {
      const samples = impulse.getChannelData(channel);
      // The first wall reaches each ear at a different moment, which sets the width of the room.
      const first = Math.round(rate * (channel ? 0.023 : 0.019));
      let air = 0;
      let rumble = 0;
      for (let i = first; i < samples.length; i++) {
        const age = (i - first) / rate;
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
        air += (seed / 0x80000000 - air) * (0.06 + 0.4 * Math.exp(-3.2 * age));
        rumble += (air - rumble) * 0.012;
        const bloom = 1 - 0.55 * Math.exp(-age / 0.05);
        const tail = Math.min(1, (samples.length - i) / (rate * 0.2));
        samples[i] = (air - rumble) * bloom * tail * Math.exp(-2.9 * age);
      }
      for (const [delay, level] of [[0.011, 0.5], [0.027, -0.36], [0.043, 0.28], [0.061, -0.2]] as const) {
        samples[first + Math.round(rate * delay * (channel ? 1.13 : 1))]! += level;
      }
    }
    return impulse;
  } catch {
    // Some devices cannot allocate the impulse. The quartet then plays in a dry room.
    return undefined;
  }
}

interface Body {
  /** Seat on the stage, from -1 (left) to 1 (right). */
  pan: number;
  cutoff: number;
  /** Wooden resonances as [Hz, dB] pairs. */
  formants: [number, number][];
}

/** The instrument body: every string of a section speaks through the same resonances and seat. */
function body(context: AudioContext, output: AudioNode, { pan, cutoff, formants }: Body): AudioNode {
  let input = output;
  function insert(node: AudioNode) {
    node.connect(input);
    input = node;
  }
  const seat = context.createStereoPanner?.();
  if (seat) {
    seat.pan.value = pan;
    insert(seat);
  }
  for (const [hz, boost] of formants) {
    const wood = context.createBiquadFilter();
    wood.type = 'peaking';
    wood.frequency.value = hz;
    wood.Q.value = 1.3;
    wood.gain.value = boost;
    insert(wood);
  }
  const lid = context.createBiquadFilter();
  lid.type = 'lowpass';
  lid.frequency.value = cutoff;
  insert(lid);
  return input;
}

/** Partial amplitudes, starting with the fundamental. The scale is kept so that waves can be blended. */
function wave(context: AudioContext, partials: number[]): PeriodicWave | undefined {
  return context.createPeriodicWave?.(
    new Float32Array(partials.length + 1), new Float32Array([0, ...partials]), { disableNormalization: true });
}
const harmonics = (amplitude: (n: number) => number) => Array.from({ length: 32 }, (_, i) => amplitude(i + 1));

function oscillator(context: AudioContext, target: AudioNode, hz: number, shape: PeriodicWave | undefined, start: number, end: number) {
  const tone = context.createOscillator();
  if (shape) tone.setPeriodicWave(shape);
  else tone.type = 'triangle';
  tone.frequency.value = hz;
  tone.connect(target);
  tone.start(start);
  tone.stop(end);
  return tone;
}

/** Takes a finished note off the stage at once instead of leaving silent filters for the collector. */
function release(tone: OscillatorNode, ...nodes: AudioNode[]) {
  tone.onended = () => nodes.forEach((node) => node.disconnect());
}

/** A low-pass filter that moves with one note. Block-rate sweeps cost a fraction of per-sample ones. */
function mellow(context: AudioContext) {
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  if ('automationRate' in filter.frequency) filter.frequency.automationRate = 'k-rate';
  return filter;
}
const hertz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

/** Two strings a few cents apart. A longer bow swells, brightens and only then begins to vibrate. */
function bowed(context: AudioContext, output: AudioNode, place: Body, vibrato: number) {
  const input = body(context, output, place);
  const saw = wave(context, harmonics((n) => 0.64 / n));
  const halo = wave(context, harmonics((n) => n % 2 ? 0.26 / n ** 2 : 0));

  return (pitch: number, start: number, duration: number, peak: number, attack: number) => {
    const end = start + duration;
    const brightness = mellow(context);
    brightness.frequency.setValueAtTime(place.cutoff * 0.45, start);
    brightness.frequency.linearRampToValueAtTime(place.cutoff * 1.15, start + Math.max(attack, duration * 0.4));
    brightness.frequency.linearRampToValueAtTime(place.cutoff * 0.5, end);
    brightness.connect(input);

    const bow = context.createGain();
    bow.gain.setValueAtTime(0, start);
    bow.gain.linearRampToValueAtTime(peak * 0.8, start + attack);
    bow.gain.linearRampToValueAtTime(peak, start + Math.max(attack * 1.2, duration * 0.45));
    bow.gain.linearRampToValueAtTime(peak * 0.62, end - Math.min(0.16, duration * 0.4));
    bow.gain.linearRampToValueAtTime(0, end);
    bow.connect(brightness);

    const hz = hertz(pitch);
    const strings = [
      oscillator(context, bow, hz, saw, start, end),
      oscillator(context, bow, hz * 2 ** (5 / 1200), halo, start, end),
    ];
    release(strings[0]!, bow, brightness);
    if (duration < 0.55) return;
    // Higher notes vibrate a little faster. The left hand is still at both ends of the bow.
    const rate = 5.2 + (pitch - 62) * 0.012;
    const sway = new Float32Array(Math.ceil(duration * 60));
    for (let i = 0; i < sway.length; i++) {
      const t = i * duration / (sway.length - 1);
      const depth = Math.max(0, Math.min(1, (t - 0.18) / 0.45, (duration - t) / 0.15));
      sway[i] = vibrato * depth * Math.sin(2 * Math.PI * rate * t);
    }
    for (const { detune } of strings) {
      if (!detune?.setValueCurveAtTime) continue;
      if ('automationRate' in detune) detune.automationRate = 'k-rate';
      detune.setValueCurveAtTime(sway, start, duration);
    }
  };
}

/** A felt hammer, then a woody tone that loses its upper partials first. Low strings sit to the left. */
function struck(context: AudioContext, output: AudioNode) {
  const input = body(context, output, { pan: 0, cutoff: 3600, formants: [[190, 2.5], [620, 1.5]] });
  const string = wave(context, [0.72, 0.4, 0.2, 0.13, 0.08, 0.05, 0.015, 0.025, 0.015]);

  return (pitch: number, start: number, duration: number, peak: number) => {
    const end = start + duration;
    const hz = hertz(pitch);
    let target = input;
    const seat = context.createStereoPanner?.();
    if (seat) {
      seat.pan.value = Math.max(-0.55, Math.min(0.55, (pitch - 58) / 32));
      seat.connect(input);
      target = seat;
    }
    const felt = mellow(context);
    felt.frequency.setValueAtTime(900 + hz * 3.5, start);
    felt.frequency.exponentialRampToValueAtTime(260 + hz * 1.6, start + duration * 0.6);
    felt.connect(target);

    const ring = context.createGain();
    ring.gain.setValueAtTime(0, start);
    ring.gain.linearRampToValueAtTime(peak, start + 0.006);
    ring.gain.exponentialRampToValueAtTime(peak * 0.4, start + duration * 0.16);
    ring.gain.exponentialRampToValueAtTime(peak * 0.015, end - 0.03);
    ring.gain.linearRampToValueAtTime(0, end);
    ring.connect(felt);
    const tone = oscillator(context, ring, hz, string, start, end);

    // An inharmonic knock lasting under 50 ms, far below the note itself.
    const hammer = context.createGain();
    hammer.gain.setValueAtTime(0, start);
    hammer.gain.linearRampToValueAtTime(peak * 0.22, start + 0.002);
    hammer.gain.exponentialRampToValueAtTime(peak * 0.004, start + 0.042);
    hammer.gain.linearRampToValueAtTime(0, start + 0.048);
    hammer.connect(felt);
    oscillator(context, hammer, hz * 2.76, undefined, start, start + 0.048);
    release(tone, ring, hammer, felt, ...(seat ? [seat] : []));
  };
}

// Which note of the keyboard chord sounds at each step, spread evenly over the bar.
const FIGURES = {
  waltz: [[0], [1, 2], [2, 3]],
  broken: [[0], [1], [2], [3], [2], [1]],
  engine: [[0], [2], [1], [2], [3], [2], [1], [2]],
};

function createTrack(context: AudioContext, mood: MusicMood, impulse: AudioBuffer | undefined) {
  const output = context.createGain();
  output.gain.value = 0;
  output.connect(context.destination);
  const stage = context.createGain();
  stage.connect(output);
  if (impulse) {
    // The tail passes through the same fade as the players, so a closing device never cuts it off.
    const hall = context.createConvolver();
    hall.buffer = impulse;
    const wet = context.createGain();
    wet.gain.value = 0.5;
    stage.connect(hall);
    hall.connect(wet);
    wet.connect(output);
  }
  const cello = bowed(context, stage, { pan: 0.24, cutoff: 1500, formants: [[115, 1.5], [220, 3.5], [430, 2]] }, 8);
  const viola = bowed(context, stage, { pan: 0.04, cutoff: 1900, formants: [[230, 2.5], [390, 3], [1050, 1.5]] }, 7);
  const violin = bowed(context, stage, { pan: -0.26, cutoff: 3000, formants: [[290, 2], [480, 3], [1500, -3]] }, 11);
  const piano = struck(context, stage);
  const { beats, tempo, rubato, bars } = SCORES[mood];
  const rail = mood === 'rail';
  let index = 0;
  let next = context.currentTime + 0.03;

  // Queue whole bars on the device clock. If a tab stalls, never rush through missed notes.
  function schedule() {
    if (context.state !== 'running' || next > context.currentTime + 0.3) return;
    const t = Math.max(next, context.currentTime + 0.015);
    const place = index % bars.length;
    const reprise = Math.floor(index / bars.length) % 2 === 1;
    const bar = bars[place]!;
    const beat = 60 / tempo * rubato[place]!;
    const length = beats * beat;
    const at = (offset: number) => t + offset * beat;
    // The bass keeps strict time and the others play around it by a few milliseconds.
    let touch = index * 31;
    const human = () => {
      const x = Math.sin(++touch * 12.9898) * 43758.5453;
      return (x - Math.floor(x) - 0.5) * 0.014;
    };
    // Each phrase grows towards its sixth bar and relaxes. The answer speaks up a little.
    const swell = 0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, (place % 8 + 1) / 11.5)) + (place >= 8 ? 0.08 : 0);

    for (const [offset, [pitch], held] of bar.cello) {
      if (rail) cello(pitch!, at(offset), beat * 0.46, (offset % 2 ? 0.06 : 0.08) * swell, 0.022);
      else cello(pitch!, at(offset), beat * held + 0.14, 0.056 * swell, 0.13);
    }
    for (const [offset, pitches, held] of bar.viola) {
      if (rail) {
        for (const [step, level] of [[0.5, 0.046], [0.75, 0.035]] as const) {
          viola(pitches[0]!, at(offset + step) + human() / 2, beat * 0.24, level * swell, 0.018);
        }
      } else {
        for (const pitch of pitches) viola(pitch, at(offset) + human(), beat * held + 0.2, 0.02 * swell, 0.16);
      }
    }
    for (const [offset, pitches, held] of bar.violin) {
      const start = at(offset) + human();
      const duration = beat * held + 0.1;
      const attack = Math.min(0.13, Math.max(0.08, duration * 0.12));
      pitches.forEach((pitch, i) => {
        const lead = i === pitches.length - 1;
        violin(pitch, start, duration, (lead ? 0.062 : 0.03) * swell, attack);
      });
      // The keyboard joins the theme an octave above when the movement comes round again.
      if (reprise) piano(pitches.at(-1)! + 12, start, 1.5, 0.026 * swell);
    }

    const figure = rail ? FIGURES.engine : mood === 'title' && place % 2 === 0 ? FIGURES.waltz : FIGURES.broken;
    figure.forEach((voices, step) => {
      const chord = bar.piano[Math.floor(step * bar.piano.length / figure.length)]!;
      const level = (step === 0 ? 0.075 : rail ? 0.044 : 0.058) * swell;
      voices.forEach((voice, i) => {
        piano(chord[voice]!, at(step * beats / figure.length) + human() + i * 0.012, rail ? 1.1 : 2.2, level / voices.length ** 0.5);
      });
    });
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
  impulse?: AudioBuffer;
  track?: ReturnType<typeof createTrack>;
  /** Tracks on their way out, with the device time at which they fall silent. */
  leaving: { output: GainNode; until: number }[];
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
  for (const { output } of player.leaving) output.disconnect();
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
      player.impulse = hallImpulse(player.context);
      player.track = undefined;
      player.leaving = [];
    }
    const { context, mood, volume } = player;
    if (context.state !== 'running') {
      await context.resume();
      if (current !== player || player.revision !== revision) return;
      if (player.context.state !== 'running') return dispose(player);
    }
    if (player.track?.mood !== mood) {
      // Only the incoming part schedules more bars. The old voices have finite release times.
      if (player.track) {
        player.track.fade(0);
        player.leaving.push({ output: player.track.output, until: context.currentTime + FADE });
      }
      player.track = createTrack(context, mood, player.impulse);
      clearInterval(player.tick);
      player.tick = undefined;
    }
    player.track.fade(volume);
    if (player.tick === undefined) {
      const { schedule } = player.track;
      schedule();
      player.tick = setInterval(() => {
        schedule();
        player.leaving = player.leaving.filter(({ output, until }) => {
          if (context.currentTime < until) return true;
          output.disconnect();
          return false;
        });
      }, 100);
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
    current = { mood, volume: level, leaving: [], revision: 0 };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibilityChanged);
  }
  clearTimeout(current.teardown);
  current.teardown = undefined;
  current.mood = mood;
  current.volume = level;
  if (typeof document === 'undefined' || !document.hidden) void play(current);
}
