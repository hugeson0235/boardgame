const FADE = 0.6;

interface Ambience {
  context: AudioContext;
  nodes: AudioNode[];
  sources: AudioScheduledSourceNode[];
  output?: GainNode;
  level?: number;
  resume?: Promise<void>;
  teardown?: ReturnType<typeof setTimeout>;
}

let current: Ambience | undefined;

function rainBuffer(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, 6 * context.sampleRate, context.sampleRate);
  const samples = buffer.getChannelData(0);
  const edge = context.sampleRate * 0.01;
  // Leaky integration gives the water a brown spectrum. Feather the loop seam.
  let water = 0;
  for (let i = 0; i < samples.length; i++) {
    water = water * 0.985 + (Math.random() * 2 - 1) * 0.045;
    samples[i] = water * Math.min(1, i / edge, (samples.length - 1 - i) / edge);
  }
  return buffer;
}

function createVoices(mix: Ambience): GainNode {
  const { context, nodes, sources } = mix;
  function gain(level: number, target?: AudioNode) {
    const node = context.createGain();
    nodes.push(node);
    node.gain.value = level;
    if (target) node.connect(target);
    return node;
  }

  function lowpass(hz: number, target: AudioNode) {
    const filter = context.createBiquadFilter();
    nodes.push(filter);
    filter.type = 'lowpass';
    filter.frequency.value = hz;
    filter.connect(target);
    return filter;
  }

  function oscillator(hz: number, wave: OscillatorType, target: AudioNode) {
    const tone = context.createOscillator();
    sources.push(tone);
    tone.type = wave;
    tone.frequency.value = hz;
    tone.connect(target);
  }

  const output = gain(0, context.destination);
  const water = lowpass(420, gain(0.105, output));
  const rain = context.createBufferSource();
  sources.push(rain);
  rain.buffer = rainBuffer(context);
  rain.loop = true;
  rain.connect(water);
  const breath = gain(85);
  breath.connect(water.frequency);
  oscillator(0.06, 'sine', breath);

  const foundry = lowpass(180, output);
  oscillator(65, 'triangle', gain(0.009, foundry));
  oscillator(98, 'sine', gain(0.004, foundry));
  for (const source of sources) source.start();
  return output;
}

function fade(mix: Ambience, level: number): void {
  if (mix.level === level) return;
  const now = mix.context.currentTime;
  const param = (mix.output ??= createVoices(mix)).gain;
  // A slider change or a quick toggle can arrive halfway through an earlier ramp.
  if (mix.level !== undefined && param.cancelAndHoldAtTime) {
    param.cancelAndHoldAtTime(now);
  } else {
    const held = param.value;
    if (mix.level !== undefined) param.cancelScheduledValues(now);
    param.setValueAtTime(held, now);
  }
  param.linearRampToValueAtTime(level, now + FADE);
  mix.level = level;
}

function dispose(mix: Ambience): void {
  if (current !== mix) return;
  current = undefined;
  clearTimeout(mix.teardown);
  for (const source of mix.sources) {
    try { source.stop(); } catch { /* The device failed before start. */ }
    source.disconnect();
  }
  for (const node of mix.nodes) node.disconnect();
  if (mix.context.state !== 'closed') void mix.context.close().catch(() => {});
}

export function stopAmbientAudio(): void {
  const mix = current;
  if (!mix || mix.teardown !== undefined) return;
  if (!mix.output || mix.context.state !== 'running') return dispose(mix);
  fade(mix, 0);
  mix.teardown = setTimeout(() => dispose(mix), FADE * 1000);
}

async function play(level: number): Promise<void> {
  if (current?.context.state === 'closed') dispose(current);
  if (!current) {
    const BrowserAudioContext = window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!BrowserAudioContext) return;
    current = { context: new BrowserAudioContext(), nodes: [], sources: [] };
  }

  const mix = current;
  clearTimeout(mix.teardown);
  mix.teardown = undefined;
  let resume: Promise<void> | undefined;
  try {
    if (mix.context.state !== 'running') {
      resume = mix.resume = mix.context.resume();
      await resume;
      if (current !== mix || mix.resume !== resume || mix.teardown !== undefined) return;
    }
    fade(mix, level);
    mix.resume = undefined;
  } catch {
    if (!resume || mix.resume === resume) dispose(mix);
  }
}

/** Ambient sound has its own switch, independent of the one-shot tabletop cues. */
export function syncAmbientAudio(enabled: boolean, volume = 0.75): void {
  const level = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.75;
  if (!enabled || !level) return stopAmbientAudio();
  if (typeof window !== 'undefined') void play(level).catch(() => { /* No audio device. */ });
}
