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
    createBiquadFilter: vi.fn(() => ({ ...node(), type: '', frequency: param() })),
  };
  const outputs = () => context.createGain.mock.results.map(({ value }) => value)
    .filter(({ connect }) => connect.mock.calls.some(([dest]: unknown[]) => dest === context.destination));
  const tones = () => context.createOscillator.mock.results.map(({ value }) => value);
  const AudioContext = vi.fn(function () { return context; });
  return { context, outputs, tones, AudioContext };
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

  it('starts four quiet, filtered sections with finite note envelopes', () => {
    syncMusic(true, 'title');
    const { context } = audio;
    expect(context.createPeriodicWave).toHaveBeenCalledTimes(4);
    expect(context.createStereoPanner).toHaveBeenCalledTimes(4);
    expect(context.createBiquadFilter.mock.results.map(({ value }) => value.type))
      .toEqual(Array(4).fill('lowpass'));
    expect(audio.tones().length).toBeGreaterThan(8);
    for (const tone of audio.tones()) {
      expect(tone.start).toHaveBeenCalledOnce();
      expect(tone.stop).toHaveBeenCalledOnce();
      const start = tone.start.mock.calls[0][0];
      const end = tone.stop.mock.calls[0][0];
      expect(end).toBeGreaterThan(start);
      expect(tone.frequency.value).toBeGreaterThan(50);
      const envelope = tone.connect.mock.calls[0][0].gain;
      const peak = envelope.linearRampToValueAtTime.mock.calls[0][0];
      expect(peak).toBeGreaterThan(0);
      expect(peak).toBeLessThan(0.01);
      expect(envelope.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, end);
    }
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
      expect(Math.max(...curve)).toBeLessThanOrEqual(8);
      expect(Math.min(...curve)).toBeGreaterThanOrEqual(-8);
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
    expect(audio.tones()[firstBar].frequency.value).toBeCloseTo(73.42, 2);
    expect(audio.tones()[secondBar].frequency.value).toBeCloseTo(98, 2);
    expect(audio.AudioContext).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(1);
  });

  it.each([['title', 3], ['canal', 3 * 60 / 66], ['rail', 4 * 60 / 84]] as const)(
    'keeps %s bar lines on the audio clock through a 16-bar loop', (mood, barLength) => {
      syncMusic(true, mood);
      const first = audio.tones()[0];
      for (let i = 1; i <= 16; i++) {
        const count = audio.tones().length;
        const barLine = 2.03 + i * barLength;
        audio.context.currentTime = barLine - 0.2;
        vi.advanceTimersByTime(100);
        const bass = audio.tones()[count];
        expect(bass.start.mock.calls[0][0]).toBeCloseTo(barLine, 6);
        if (i === 16) expect(bass.frequency.value).toBe(first.frequency.value);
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
    expect(audio.tones()[0].frequency.value).toBeCloseTo(98, 2);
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
    expect(audio.tones()[0].frequency.value).toBeCloseTo(98, 2);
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
