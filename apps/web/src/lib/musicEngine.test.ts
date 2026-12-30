import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stopMusic, syncMusic } from './musicEngine';

function mockAudio() {
  const param = () => ({
    value: 1,
    setValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const context = {
    state: 'running' as AudioContextState,
    currentTime: 2,
    destination: {},
    resume: vi.fn(async () => { context.state = 'running'; }),
    suspend: vi.fn(async () => { context.state = 'suspended'; }),
    close: vi.fn(async () => { context.state = 'closed'; }),
    createGain: vi.fn(() => ({ ...node(), gain: param() })),
    createOscillator: vi.fn(() => ({
      ...node(), frequency: param(), detune: { setValueCurveAtTime: vi.fn() },
      setPeriodicWave: vi.fn(), start: vi.fn(), stop: vi.fn(),
    })),
    createPeriodicWave: vi.fn(() => ({})),
    createStereoPanner: vi.fn(() => ({ ...node(), pan: param() })),
    createBiquadFilter: vi.fn(() => ({ ...node(), type: '', frequency: param(), Q: param(), gain: param() })),
  };
  const outputs = () => context.createGain.mock.results.map(({ value }) => value)
    .filter(({ connect }) => connect.mock.calls.some(([dest]: unknown[]) => dest === context.destination));
  const tones = () => context.createOscillator.mock.results.map(({ value }) => value);
  const AudioContext = vi.fn(function () { return context; });
  return { context, outputs, tones, AudioContext };
}

/** Adds a concert hall to the basic device. */
function mockHall(audio: ReturnType<typeof mockAudio>) {
  const createBuffer = vi.fn((channels: number, length: number, sampleRate: number) => {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { length, sampleRate, getChannelData: (i: number) => data[i]! };
  });
  const createConvolver = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn(), buffer: null }));
  Object.assign(audio.context, { sampleRate: 8000, createBuffer, createConvolver });
  return { createBuffer, createConvolver };
}

describe('chamber music', () => {
  let audio: ReturnType<typeof mockAudio>;
  let page: EventTarget & { hidden: boolean };
  function hide(hidden: boolean) {
    page.hidden = hidden;
    page.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    audio = mockAudio();
    page = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('window', { AudioContext: audio.AudioContext });
    vi.stubGlobal('document', page);
  });
  afterEach(() => {
    stopMusic();
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('does not open a device when disabled, muted or clamped to zero', () => {
    syncMusic(false, 'title');
    syncMusic(true, 'rail', -1);
    syncMusic(true, 'canal', 0);
    expect(audio.AudioContext).not.toHaveBeenCalled();
  });

  it.each(['title', 'canal', 'rail'] as const)('gives every %s note a finite, click-free envelope', (mood) => {
    syncMusic(true, mood);
    expect(audio.tones().length).toBeGreaterThan(16);
    for (const tone of audio.tones()) {
      expect(tone.start).toHaveBeenCalledOnce();
      expect(tone.stop).toHaveBeenCalledOnce();
      const start = tone.start.mock.calls[0][0];
      const end = tone.stop.mock.calls[0][0];
      expect(start).toBeGreaterThan(audio.context.currentTime);
      expect(end).toBeGreaterThan(start);
      expect(tone.frequency.value).toBeGreaterThan(50);
      const envelope = tone.connect.mock.calls[0][0].gain;
      expect(envelope.setValueAtTime).toHaveBeenCalledWith(0, start);
      const ramps = [...envelope.linearRampToValueAtTime.mock.calls, ...envelope.exponentialRampToValueAtTime.mock.calls];
      for (const [level, at] of ramps) {
        expect(level).toBeLessThan(0.1);
        expect(at).toBeGreaterThan(start);
        expect(at).toBeLessThanOrEqual(end);
      }
      expect(envelope.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, end);
    }
  });

  it('seats three string players through resonant bodies, each note on two detuned strings', () => {
    syncMusic(true, 'title');
    const { context } = audio;
    const filters = context.createBiquadFilter.mock.results.map(({ value }) => value);
    expect(filters.filter(({ type }) => type === 'peaking').length).toBeGreaterThanOrEqual(8);
    const seats = context.createStereoPanner.mock.results.map(({ value }) => value.pan.value);
    const [cello, viola, violin] = seats;
    expect(cello).toBeGreaterThan(viola);
    expect(viola).toBeGreaterThan(violin);
    const keyboard = seats.slice(4);
    expect(Math.min(...keyboard)).toBeLessThan(-0.2);
    expect(Math.max(...keyboard)).toBeGreaterThan(0.1);
    const [first, second] = audio.tones();
    const cents = 1200 * Math.log2(second.frequency.value / first.frequency.value);
    expect(cents).toBeGreaterThan(2);
    expect(cents).toBeLessThan(10);
    // The bow takes 80 to 160 ms to bring a sustained note to life.
    const bow = first.connect.mock.calls[0][0].gain;
    const attack = bow.linearRampToValueAtTime.mock.calls[0][1] - first.start.mock.calls[0][0];
    expect(attack).toBeGreaterThanOrEqual(0.08);
    expect(attack).toBeLessThanOrEqual(0.16);
  });

  it('takes a finished note out of the graph', () => {
    syncMusic(true, 'canal');
    const [tone] = audio.tones();
    const bow = tone.connect.mock.calls[0][0];
    const filter = bow.connect.mock.calls[0][0];
    expect(bow.disconnect).not.toHaveBeenCalled();
    tone.onended();
    expect(bow.disconnect).toHaveBeenCalledOnce();
    expect(filter.disconnect).toHaveBeenCalledOnce();
  });

  it('builds one decaying stereo hall per device and shares it between movements', () => {
    const { createBuffer, createConvolver } = mockHall(audio);
    syncMusic(true, 'title');
    syncMusic(true, 'canal');
    syncMusic(true, 'rail');
    expect(createBuffer).toHaveBeenCalledOnce();
    expect(createConvolver).toHaveBeenCalledTimes(3);
    const impulse = createBuffer.mock.results[0]!.value;
    for (const { value } of createConvolver.mock.results) expect(value.buffer).toBe(impulse);
    const energy = (samples: Float32Array): number => samples.reduce((sum, x) => sum + x * x, 0);
    const [left, right] = [0, 1].map((i): Float32Array => impulse.getChannelData(i));
    for (const samples of [left!, right!]) {
      expect(Number.isFinite(energy(samples))).toBe(true);
      const early = energy(samples.subarray(1600, 4800));
      const late = energy(samples.subarray(16000, 19200));
      expect(early).toBeGreaterThan(0);
      expect(late).toBeLessThan(early * 0.01);
      expect(Math.abs(samples.at(-1)!)).toBeLessThan(1e-3);
    }
    const shared = left!.reduce((sum, x, i) => sum + x * right![i]!, 0);
    expect(Math.abs(shared)).toBeLessThan(0.3 * Math.sqrt(energy(left!) * energy(right!)));
    // The tail runs through the faded output. It never reaches the device directly.
    expect(audio.outputs()).toHaveLength(3);
  });

  it('plays dry when the device cannot allocate a hall', () => {
    const { createBuffer, createConvolver } = mockHall(audio);
    createBuffer.mockImplementation(() => { throw new Error('No memory'); });
    syncMusic(true, 'rail');
    expect(createConvolver).not.toHaveBeenCalled();
    expect(audio.tones().length).toBeGreaterThan(16);
  });

  it('ramps on and off over 900 ms and stops scheduling before releasing the device', () => {
    syncMusic(true, 'title');
    const [output] = audio.outputs();
    expect(output.gain.setValueAtTime).toHaveBeenCalledWith(0, 2);
    expect(output.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.75, 2.9);
    audio.context.currentTime = 5;
    syncMusic(false, 'title');
    stopMusic();
    expect(output.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 5.9);
    const count = audio.tones().length;
    vi.advanceTimersByTime(899);
    expect(audio.context.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(audio.context.close).toHaveBeenCalledOnce();
    expect(output.disconnect).toHaveBeenCalledOnce();
    expect(audio.tones()).toHaveLength(count);
    expect(vi.getTimerCount()).toBe(0);
    hide(false);
    expect(audio.AudioContext).toHaveBeenCalledOnce();
  });

  it('eases vibrato into sustained bowed notes while keeping the piano steady', () => {
    syncMusic(true, 'canal');
    const curves = audio.tones().flatMap((tone) => tone.detune.setValueCurveAtTime.mock.calls);
    expect(curves.length).toBeGreaterThan(3);
    expect(curves.length).toBeLessThan(audio.tones().length);
    for (const [curve, , duration] of curves) {
      expect(duration).toBeGreaterThan(0.55);
      expect(curve[0]).toBe(0);
      expect(curve.at(-1)).toBeCloseTo(0);
      expect(Math.max(...curve)).toBeGreaterThan(1);
      expect(Math.max(...curve)).toBeLessThanOrEqual(11);
      expect(Math.min(...curve)).toBeGreaterThanOrEqual(-11);
      // The first 150 ms of the bow are still.
      expect(curve.slice(0, 9).every((cents: number) => Math.abs(cents) < 1e-9)).toBe(true);
    }
  });

  it('clamps volume, uses a finite default and leaves the current bar playing', () => {
    syncMusic(true, 'canal', NaN);
    const { gain } = audio.outputs()[0];
    const count = audio.tones().length;
    syncMusic(true, 'canal');
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledOnce();
    expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0.75, 2.9);
    gain.value = 0.34;
    audio.context.currentTime = 2.5;
    syncMusic(true, 'canal', 2);
    expect(gain.cancelScheduledValues).toHaveBeenCalledWith(2.5);
    expect(gain.setValueAtTime).toHaveBeenLastCalledWith(0.34, 2.5);
    expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(1, 3.4);
    syncMusic(true, 'canal', 0.25);
    expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0.25, 3.4);
    expect(audio.tones()).toHaveLength(count);
    expect(audio.outputs()).toHaveLength(1);
    syncMusic(true, 'canal', 0);
    expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 3.4);
  });

  it('crossfades both transitions on one device with only one active scheduler', () => {
    syncMusic(true, 'title');
    const firstBar = audio.tones().length;
    audio.context.currentTime = 3;
    syncMusic(true, 'canal', 0.6);
    const secondBar = audio.tones().length;
    audio.context.currentTime = 4;
    syncMusic(true, 'rail', 0.6);
    const [title, canal, rail] = audio.outputs();
    expect(title.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 3.9);
    expect(canal.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.6, 3.9);
    expect(canal.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 4.9);
    expect(rail.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.6, 4.9);
    expect(audio.tones()[0].frequency.value).toBeCloseTo(73.42, 2);
    expect(audio.tones()[firstBar].frequency.value).toBeCloseTo(98, 2);
    expect(audio.tones()[secondBar].frequency.value).toBeCloseTo(65.41, 2);
    expect(audio.AudioContext).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(1);
    // Each track leaves the graph once its own fade is over, and only once.
    audio.context.currentTime = 4.2;
    vi.advanceTimersByTime(100);
    expect(title.disconnect).toHaveBeenCalledOnce();
    expect(canal.disconnect).not.toHaveBeenCalled();
    audio.context.currentTime = 5;
    vi.advanceTimersByTime(200);
    expect(title.disconnect).toHaveBeenCalledOnce();
    expect(canal.disconnect).toHaveBeenCalledOnce();
    expect(rail.disconnect).not.toHaveBeenCalled();
  });

  // Nominal bar length in seconds, and how far the tempo may lean on any one bar.
  it.each([['title', 3 * 60 / 80, 0.15], ['canal', 6 * 60 / 146, 0.1], ['rail', 4 * 60 / 112, 0]] as const)(
    'keeps %s bar lines on the audio clock through a 16-bar loop', (mood, nominal, lean) => {
      syncMusic(true, mood);
      const first = audio.tones()[0];
      let barLine = first.start.mock.calls[0][0];
      expect(barLine).toBeCloseTo(2.03, 6);
      let from = 0;
      for (let i = 1; i <= 16; i++) {
        const count = audio.tones().length;
        while (audio.tones().length === count) {
          audio.context.currentTime += 0.1;
          vi.advanceTimersByTime(100);
        }
        const bass = audio.tones()[count];
        const nextLine = bass.start.mock.calls[0][0];
        const length = nextLine - barLine;
        expect(audio.context.currentTime).toBeLessThan(nextLine);
        expect(Math.abs(length / nominal - 1)).toBeLessThanOrEqual(lean + 1e-6);
        for (const tone of audio.tones().slice(from, count)) {
          const start = tone.start.mock.calls[0][0];
          expect(start).toBeGreaterThan(barLine - 0.01);
          expect(start).toBeLessThan(nextLine);
        }
        if (i === 16) expect(bass.frequency.value).toBe(first.frequency.value);
        barLine = nextLine;
        from = count;
      }
    },
  );

  it('reverses a quick stop without duplicating notes, timers or contexts', () => {
    syncMusic(true, 'canal');
    const count = audio.tones().length;
    stopMusic();
    vi.advanceTimersByTime(200);
    syncMusic(true, 'canal');
    vi.advanceTimersByTime(900);
    expect(audio.context.close).not.toHaveBeenCalled();
    expect(audio.tones()).toHaveLength(count);
    expect(audio.AudioContext).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(1);
  });

  it('suspends when hidden and fades the paused score back in with the latest volume', async () => {
    syncMusic(true, 'canal');
    const count = audio.tones().length;
    hide(true);
    await vi.advanceTimersByTimeAsync(120);
    expect(audio.context.suspend).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    syncMusic(true, 'canal', 0.45);
    expect(audio.context.resume).not.toHaveBeenCalled();
    hide(false);
    await Promise.resolve();
    expect(audio.context.resume).toHaveBeenCalledOnce();
    expect(audio.outputs()[0].gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0.45, 2.9);
    expect(audio.tones()).toHaveLength(count);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('defers a hidden start, then cancels a pending suspend on quick tab switches', () => {
    hide(true);
    syncMusic(true, 'title');
    syncMusic(true, 'rail');
    expect(audio.AudioContext).not.toHaveBeenCalled();
    hide(false);
    expect(audio.tones()[0].frequency.value).toBeCloseTo(65.41, 2);
    hide(true);
    vi.advanceTimersByTime(50);
    hide(false);
    vi.advanceTimersByTime(150);
    expect(audio.context.suspend).not.toHaveBeenCalled();
    expect(audio.outputs()).toHaveLength(1);
  });

  it('does not resume a hidden score once stopped', async () => {
    syncMusic(true, 'canal');
    hide(true);
    await vi.advanceTimersByTimeAsync(200);
    stopMusic();
    hide(false);
    expect(audio.context.close).toHaveBeenCalledOnce();
    expect(audio.context.resume).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('handles missing or failed audio devices and can retry with WebKit', () => {
    vi.stubGlobal('window', undefined);
    syncMusic(true, 'canal');
    vi.stubGlobal('window', {});
    syncMusic(true, 'rail');
    vi.stubGlobal('window', { AudioContext: class { constructor() { throw new Error('No device'); } } });
    syncMusic(true, 'title');
    expect(vi.getTimerCount()).toBe(0);
    vi.stubGlobal('window', { webkitAudioContext: audio.AudioContext });
    syncMusic(true, 'rail');
    expect(audio.outputs()).toHaveLength(1);
  });

  it('does not schedule if autoplay rejects or leaves the device suspended', async () => {
    audio.context.state = 'suspended';
    audio.context.resume.mockRejectedValueOnce(new Error('Autoplay'));
    syncMusic(true, 'canal');
    await Promise.resolve();
    expect(audio.context.close).toHaveBeenCalledOnce();
    audio.context.state = 'suspended';
    audio.context.resume.mockResolvedValueOnce(undefined);
    syncMusic(true, 'title');
    await Promise.resolve();
    expect(audio.tones()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('discards a stale resume after a mood switch or stop', async () => {
    audio.context.state = 'interrupted';
    syncMusic(true, 'title');
    syncMusic(true, 'rail', 0.3);
    await Promise.resolve();
    expect(audio.outputs()).toHaveLength(1);
    expect(audio.outputs()[0].gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0.3, 2.9);
    expect(audio.tones()[0].frequency.value).toBeCloseTo(65.41, 2);
    const count = audio.tones().length;
    audio.context.state = 'suspended';
    let release!: () => void;
    audio.context.resume.mockReturnValueOnce(new Promise<void>((resolve) => { release = resolve; }));
    syncMusic(true, 'canal');
    stopMusic();
    release();
    await Promise.resolve();
    expect(audio.tones()).toHaveLength(count);
    expect(vi.getTimerCount()).toBe(0);
  });
});
