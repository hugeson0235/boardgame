import { useUiStore } from '../store/uiStore';

export type SoundCue =
  | 'place'
  | 'turn'
  | 'build'
  | 'network'
  | 'develop'
  | 'sell'
  | 'loan'
  | 'scout'
  | 'flip'
  | 'era'
  | 'card'
  | 'drag'
  | 'drop'
  | 'banner';

interface Engine {
  context: AudioContext;
  output?: AudioNode;
  noise?: AudioBuffer;
  resuming?: Promise<void>;
}

let engine: Engine | undefined;

function cueVolume(): number {
  const { soundEnabled, masterVolume } = useUiStore.getState() as { soundEnabled: boolean; masterVolume?: number };
  if (!soundEnabled) return 0;
  return typeof masterVolume === 'number' && Number.isFinite(masterVolume)
    ? Math.max(0, Math.min(1, masterVolume)) : 0.75;
}

export function playCue(cue: SoundCue): void {
  if (typeof window === 'undefined' || !cueVolume()) return;
  void play(cue).catch(() => {
    // A blocked audio device or autoplay policy must never interrupt a move.
  });
}

async function play(cue: SoundCue): Promise<void> {
  if (!engine || engine.context.state === 'closed') {
    const BrowserAudioContext = window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!BrowserAudioContext) return;
    engine = { context: new BrowserAudioContext() };
  }

  const { context } = engine;
  if (context.state === 'suspended' || context.state === 'interrupted') {
    // Autoplay can leave resume pending until a gesture. Avoid replaying a backlog of moves.
    const resume = context.resume();
    engine.resuming = resume;
    await resume;
    if (engine.resuming !== resume) return;
  }
  engine.resuming = undefined;
  const master = cueVolume();
  if (master > 0) schedule(engine, cue, master);
}

function makeNoise(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.65), context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
}

/** One room per device. A short pre-delay keeps the leading edge of each clack clear. */
function parlor(context: AudioContext): AudioNode {
  if (!context.createConvolver) return context.destination;
  try {
    const room = context.createConvolver();
    const rate = context.sampleRate;
    const impulse = context.createBuffer(2, Math.ceil(rate * 0.32), rate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = impulse.getChannelData(channel);
      const first = Math.round(rate * (channel ? 0.009 : 0.007));
      let filtered = 0;
      for (let i = first; i < samples.length; i++) {
        const age = (i - first) / (samples.length - first);
        // The reflections lose treble faster than the low wooden resonance.
        filtered += (Math.random() * 2 - 1 - filtered) * (0.38 - age * 0.3);
        samples[i] = filtered * Math.exp(-6.9 * age);
      }
    }
    room.buffer = impulse;
    const input = context.createGain();
    const dry = context.createGain();
    const wet = context.createGain();
    dry.gain.value = 0.82;
    wet.gain.value = 0.24;
    input.connect(dry);
    dry.connect(context.destination);
    input.connect(room);
    room.connect(wet);
    wet.connect(context.destination);
    return input;
  } catch {
    // Some devices expose the constructor but cannot allocate a stereo impulse.
    return context.destination;
  }
}

interface Envelope {
  gain: number;
  duration: number;
  delay?: number;
  attack?: number;
}

function schedule(engine: Engine, cue: SoundCue, master: number): void {
  const { context } = engine;
  const now = context.currentTime;
  const output = engine.output ??= parlor(context);

  // All layers share the same audio clock. Finish the exponential decay at zero with a short fade.
  function envelope({ gain, duration, delay = 0, attack = 0.002 }: Envelope) {
    const start = now + delay;
    const end = start + duration;
    const volume = context.createGain();
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(gain * master, start + attack);
    volume.gain.exponentialRampToValueAtTime(gain * master * 0.01, end - 0.002);
    volume.gain.linearRampToValueAtTime(0, end);
    volume.connect(output);
    return { start, end, volume };
  }

  function tone(hz: number, voice: Envelope & { wave?: OscillatorType; dropTo?: number }) {
    const { start, end, volume } = envelope(voice);
    const oscillator = context.createOscillator();
    oscillator.type = voice.wave ?? 'sine';
    oscillator.frequency.setValueAtTime(hz, start);
    if (voice.dropTo) oscillator.frequency.exponentialRampToValueAtTime(voice.dropTo, start + 0.048);
    oscillator.connect(volume);
    oscillator.start(start);
    oscillator.stop(end);
  }

  function noise(type: BiquadFilterType, hz: number, voice: Envelope & { sweepTo?: number }) {
    const buffer = engine.noise ??= makeNoise(context);
    const { start, end, volume } = envelope(voice);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(hz, start);
    if (voice.sweepTo) filter.frequency.exponentialRampToValueAtTime(voice.sweepTo, end);
    source.connect(filter);
    filter.connect(volume);
    // Vary the grain of repeated impacts without filling another buffer.
    source.start(start, Math.random() * (buffer.duration - voice.duration));
    source.stop(end);
  }

  function brass(hz: number, voice: Envelope) {
    tone(hz, { ...voice, wave: 'triangle' });
    tone(hz * 2, { ...voice, gain: voice.gain * 0.18, duration: voice.duration * 0.75 });
  }

  switch (cue) {
    case 'drag':
      noise('bandpass', 1750, { sweepTo: 5800, gain: 0.055, duration: 0.105, attack: 0.021 });
      break;
    case 'drop':
      noise('lowpass', 2350, { gain: 0.045, duration: 0.024, attack: 0.001 });
      tone(238, { dropTo: 94, gain: 0.067, duration: 0.105, wave: 'triangle' });
      tone(2020, { gain: 0.016, duration: 0.086, delay: 0.009 });
      break;
    case 'banner':
      brass(293.66, { gain: 0.019, duration: 0.47, attack: 0.082 });
      brass(440, { gain: 0.012, duration: 0.52, attack: 0.095, delay: 0.038 });
      break;
    case 'build':
    case 'place':
      tone(160, { dropTo: 62, gain: 0.098, duration: 0.16 });
      noise('lowpass', 1650, { gain: 0.042, duration: 0.034, attack: 0.001 });
      break;
    case 'network':
      noise('lowpass', 3200, { gain: 0.055, duration: 0.026 });
      tone(1280, { gain: 0.027, duration: 0.19 });
      tone(3020, { gain: 0.012, duration: 0.11, delay: 0.004 });
      break;
    case 'loan':
      [1850, 2320, 2790].forEach((hz, i) => {
        const delay = i * 0.052;
        noise('bandpass', 2900, { delay, gain: 0.023, duration: 0.019, attack: 0.001 });
        tone(hz, { delay, gain: 0.024 - i * 0.004, duration: 0.15, wave: i === 1 ? 'triangle' : 'sine' });
      });
      break;
    case 'sell':
    case 'flip':
      noise('bandpass', 850, { sweepTo: 4200, gain: 0.08, duration: 0.09, attack: 0.028 });
      for (const hz of [261.63, 329.63, 392]) {
        brass(hz, { delay: 0.08, gain: 0.026, duration: 0.34, attack: 0.045 });
      }
      break;
    case 'develop':
      for (const delay of [0, 0.073]) {
        noise('bandpass', 2150, { delay, gain: 0.075, duration: 0.025, attack: 0.001 });
        tone(delay ? 780 : 930, { delay, gain: 0.042, duration: 0.046, wave: 'triangle' });
      }
      break;
    case 'scout':
    case 'card':
      noise('bandpass', 2900, { sweepTo: 5600, gain: 0.064, duration: 0.045, attack: 0.009 });
      break;
    case 'era': {
      const bell = 130.81;
      tone(bell, { gain: 0.055, duration: 0.65 });
      tone(bell * 2, { gain: 0.031, duration: 0.52 });
      tone(bell * 3, { gain: 0.018, duration: 0.37 });
      // Let a distant steam whistle emerge behind the strike.
      noise('bandpass', 2150, { sweepTo: 750, delay: 0.07, gain: 0.022, duration: 0.58, attack: 0.11 });
      for (const hz of [329.63, 392, 523.25]) {
        tone(hz, { delay: 0.07, gain: 0.009, duration: 0.58, attack: 0.13 });
      }
      break;
    }
    case 'turn':
      brass(587.33, { gain: 0.033, duration: 0.19, attack: 0.009 });
      brass(880, { gain: 0.027, duration: 0.26, attack: 0.012, delay: 0.11 });
      break;
  }
}
