import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundCue } from './sound';

const ui = vi.hoisted(() => ({ soundEnabled: true, masterVolume: undefined as number | undefined }));
vi.mock('../store/uiStore', () => ({ useUiStore: { getState: () => ui } }));

function mockAudio() {
  const start = vi.fn();
  const stop = vi.fn();
  const connect = vi.fn();
  const param = () => ({
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const gain = param();
  const pitch = param();
  const context = {
    state: 'running' as AudioContextState,
    currentTime: 1,
    sampleRate: 48000,
    destination: {},
    resume: vi.fn(async () => { context.state = 'running'; }),
    createGain: vi.fn(() => ({ gain: { ...gain, value: 1 }, connect: vi.fn() })),
    createOscillator: () => ({ frequency: pitch, connect, start, stop }),
    createBiquadFilter: vi.fn(() => ({ type: '', frequency: param(), connect })),
    createBufferSource: vi.fn(() => ({ buffer: null, connect, start, stop })),
    createBuffer: vi.fn((channels: number, length: number, rate: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { duration: length / rate, getChannelData: (channel: number) => data[channel]! };
    }),
  };
  const AudioContext = vi.fn(function () { return context; });
  return { AudioContext, context, start, stop, gain, pitch };
}

describe('playCue', () => {
  let audio: ReturnType<typeof mockAudio>;
  let playCue: typeof import('./sound').playCue;

  beforeEach(async () => {
    vi.resetModules();
    ui.soundEnabled = true;
    ui.masterVolume = undefined;
    audio = mockAudio();
    vi.stubGlobal('window', { AudioContext: audio.AudioContext });
    ({ playCue } = await import('./sound'));
  });

  afterEach(() => { vi.unstubAllGlobals(); });

  it('shares one short stereo room between cues with separate dry and wet sends', () => {
    const { context } = audio;
    const room = { buffer: null as ReturnType<typeof context.createBuffer> | null, connect: vi.fn() };
    const createConvolver = vi.fn(() => room);
    Object.assign(context, { createConvolver });
    playCue('banner');
    playCue('turn');
    expect(createConvolver).toHaveBeenCalledOnce();
    expect(context.createBuffer).toHaveBeenCalledOnce();
    expect(room.buffer!.duration).toBeCloseTo(0.32);
    const left = room.buffer!.getChannelData(0);
    const right = room.buffer!.getChannelData(1);
    expect(left[0]).toBe(0);
    expect(left.some((sample, i) => sample !== right[i])).toBe(true);
    const energy = (data: Float32Array) => data.reduce((sum, sample) => sum + sample ** 2, 0);
    for (const channel of [left, right]) {
      expect(energy(channel.subarray(0, channel.length / 2))).toBeGreaterThan(100 * energy(channel.subarray(channel.length / 2)));
    }
    const [input, dry, wet, ...voices] = context.createGain.mock.results.map(({ value }) => value);
    expect(input.connect).toHaveBeenCalledWith(dry);
    expect(input.connect).toHaveBeenCalledWith(room);
    expect(room.connect).toHaveBeenCalledWith(wet);
    expect(dry.gain.value).toBe(0.82);
    expect(wet.gain.value).toBe(0.24);
    expect(dry.connect).toHaveBeenCalledWith(context.destination);
    expect(wet.connect).toHaveBeenCalledWith(context.destination);
    expect(voices).toHaveLength(8);
    for (const voice of voices) expect(voice.connect).toHaveBeenCalledWith(input);
  });

  it.each(['missing', 'unavailable'])('keeps the direct path when the convolver is %s', (condition) => {
    const { context } = audio;
    if (condition === 'unavailable') {
      Object.assign(context, { createConvolver: () => { throw new Error('Unsupported'); } });
    }
    playCue('turn');
    expect(audio.start).toHaveBeenCalledTimes(4);
    expect(context.createBuffer).not.toHaveBeenCalled();
    for (const { value } of context.createGain.mock.results) {
      expect(value.connect).toHaveBeenCalledWith(context.destination);
    }
  });

  it('does not create a context or play through an existing one when muted', () => {
    ui.soundEnabled = false;
    playCue('place');
    expect(audio.AudioContext).not.toHaveBeenCalled();

    ui.soundEnabled = true;
    playCue('turn');
    audio.start.mockClear();
    ui.soundEnabled = false;
    playCue('card');
    expect(audio.start).not.toHaveBeenCalled();
    expect(audio.context.createBuffer).not.toHaveBeenCalled();
  });

  const cues: SoundCue[] = [
    'place', 'turn', 'build', 'network', 'develop', 'sell', 'loan', 'scout', 'flip', 'era', 'card',
    'drag', 'drop', 'banner',
  ];
  it.each(cues)('schedules a quiet, finite sound for %s', (cue) => {
    expect(() => playCue(cue)).not.toThrow();
    expect(audio.start).toHaveBeenCalled();
    expect(audio.stop).toHaveBeenCalledTimes(audio.start.mock.calls.length);
    audio.stop.mock.calls.forEach(([end], i) => {
      expect(end).toBeGreaterThan(audio.start.mock.calls[i]![0]);
    });
    const peaks = audio.gain.linearRampToValueAtTime.mock.calls.map(([value]) => value);
    expect(Math.max(...peaks)).toBeGreaterThan(0);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(0.14);
  });

  it('brushes the card on lift and adds a pitched wooden snap on drop', () => {
    playCue('drag');
    expect(audio.context.createBiquadFilter.mock.results[0]!.value.type).toBe('bandpass');
    expect(audio.pitch.setValueAtTime).not.toHaveBeenCalled();
    playCue('drop');
    expect(audio.context.createBufferSource).toHaveBeenCalledTimes(2);
    expect(audio.pitch.exponentialRampToValueAtTime).toHaveBeenCalled();
  });

  it('keeps the banner quieter than the era bell', () => {
    const peak = () => Math.max(...audio.gain.linearRampToValueAtTime.mock.calls.map(([value]) => value));
    playCue('banner');
    const banner = peak();
    audio.gain.linearRampToValueAtTime.mockClear();
    playCue('era');
    expect(banner).toBeLessThan(peak());
  });

  it.each([[undefined, 0.75], [NaN, 0.75], [0.4, 0.4], [2, 1]] as const)(
    'scales attack and decay of every voice with volume %s', (setting, scale) => {
      ui.masterVolume = setting;
      playCue('build');
      const peaks = audio.gain.linearRampToValueAtTime.mock.calls.filter(([value]) => value > 0);
      [0.098, 0.042].forEach((gain, i) => {
        expect(peaks[i]![0]).toBeCloseTo(gain * scale, 7);
        expect(audio.gain.exponentialRampToValueAtTime.mock.calls[i]![0]).toBeCloseTo(gain * scale * 0.01, 7);
      });
    },
  );

  it('never schedules a zero exponential ramp, even when muted during resume', async () => {
    ui.masterVolume = -1;
    playCue('drag');
    expect(audio.AudioContext).not.toHaveBeenCalled();
    ui.masterVolume = 1;
    audio.context.state = 'suspended';
    playCue('banner');
    ui.masterVolume = 0;
    await Promise.resolve();
    expect(audio.start).not.toHaveBeenCalled();
  });

  it('reuses the context and noise samples but starts a new source per impact', () => {
    playCue('place');
    playCue('card');
    playCue('build');
    expect(audio.AudioContext).toHaveBeenCalledTimes(1);
    expect(audio.context.createBuffer).toHaveBeenCalledTimes(1);
    const sources = audio.context.createBufferSource.mock.results;
    expect(sources).toHaveLength(3);
    for (const source of sources) {
      expect(source.value.buffer).toBe(audio.context.createBuffer.mock.results[0]!.value);
    }
    const filters = audio.context.createBiquadFilter.mock.results.map(({ value }) => value.type);
    expect(filters).toEqual(['lowpass', 'bandpass', 'lowpass']);
    expect(audio.pitch.exponentialRampToValueAtTime).toHaveBeenCalledWith(62, expect.any(Number));
  });

  it('replaces a closed context along with its noise buffer', () => {
    playCue('card');
    audio.context.state = 'closed';
    const replacement = mockAudio();
    vi.stubGlobal('window', { AudioContext: replacement.AudioContext });
    playCue('scout');
    expect(audio.context.createBuffer).toHaveBeenCalledOnce();
    expect(replacement.context.createBuffer).toHaveBeenCalledOnce();
    expect(replacement.start).toHaveBeenCalledOnce();
  });

  it('schedules three staggered coin pings', () => {
    playCue('loan');
    const notes = audio.pitch.setValueAtTime.mock.calls;
    expect(notes.map(([hz]) => hz)).toEqual([1850, 2320, 2790]);
    expect(notes[0]![1]).toBeLessThan(notes[1]![1]);
    expect(notes[1]![1]).toBeLessThan(notes[2]![1]);
  });

  it('works without Web Audio or a window', () => {
    vi.stubGlobal('window', {});
    expect(() => playCue('era')).not.toThrow();
    vi.stubGlobal('window', undefined);
    expect(() => playCue('turn')).not.toThrow();
    expect(audio.start).not.toHaveBeenCalled();
  });

  it('silently handles a failed constructor and can retry via WebKit', () => {
    vi.stubGlobal('window', { AudioContext: class { constructor() { throw new Error('Unavailable'); } } });
    expect(() => playCue('turn')).not.toThrow();
    vi.stubGlobal('window', { webkitAudioContext: audio.AudioContext });
    playCue('turn');
    expect(audio.start).toHaveBeenCalled();
  });

  it('handles an autoplay rejection and retries on the next cue', async () => {
    audio.context.state = 'suspended';
    audio.context.resume.mockRejectedValueOnce(new Error('Autoplay blocked'));
    playCue('turn');
    await Promise.resolve();
    expect(audio.context.resume).toHaveBeenCalledOnce();
    expect(audio.start).not.toHaveBeenCalled();
    playCue('card');
    await Promise.resolve();
    expect(audio.start).toHaveBeenCalledOnce();
  });

  it('stays silent if muted while resuming', async () => {
    audio.context.state = 'suspended';
    playCue('build');
    ui.soundEnabled = false;
    await Promise.resolve();
    expect(audio.context.resume).toHaveBeenCalledOnce();
    expect(audio.start).not.toHaveBeenCalled();
  });

  it('drops stale cues when an interrupted context resumes', async () => {
    audio.context.state = 'interrupted';
    audio.context.resume.mockResolvedValueOnce(undefined);
    playCue('loan');
    playCue('card');
    await Promise.resolve();
    expect(audio.start).toHaveBeenCalledOnce();
    expect(audio.pitch.setValueAtTime).not.toHaveBeenCalled();
  });
});
