import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stopAmbientAudio, syncAmbientAudio } from './ambientAudio';

function mockAudio() {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  });
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const source = () => ({ ...node(), start: vi.fn(), stop: vi.fn() });
  const context = {
    state: 'running' as AudioContextState,
    currentTime: 2,
    sampleRate: 8000,
    destination: {},
    resume: vi.fn(async () => { context.state = 'running'; }),
    close: vi.fn(async () => { context.state = 'closed'; }),
    createBuffer: vi.fn((_channels: number, length: number) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    }),
    createBufferSource: vi.fn(() => ({ ...source(), loop: false, buffer: null })),
    createGain: vi.fn(() => ({ ...node(), gain: param() })),
    createOscillator: vi.fn(() => ({ ...source(), type: '', frequency: param() })),
    createBiquadFilter: vi.fn(() => ({ ...node(), type: '', frequency: param() })),
  };
  const output = () => context.createGain.mock.results.map(({ value }) => value)
    .find(({ connect }) => connect.mock.calls.some(([dest]: unknown[]) => dest === context.destination))!.gain;
  const AudioContext = vi.fn(function () { return context; });
  return { context, output, AudioContext };
}

describe('ambient audio', () => {
  let audio: ReturnType<typeof mockAudio>;

  beforeEach(() => {
    vi.useFakeTimers();
    audio = mockAudio();
    vi.stubGlobal('window', { AudioContext: audio.AudioContext });
  });

  afterEach(() => {
    stopAmbientAudio();
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('does not open a device when disabled or silent', () => {
    syncAmbientAudio(false);
    syncAmbientAudio(true, -1);
    syncAmbientAudio(true, 0);
    stopAmbientAudio();
    expect(audio.AudioContext).not.toHaveBeenCalled();
  });

  it('loops a softened noise bed and filters the low engine harmonics', () => {
    syncAmbientAudio(true);
    const { context } = audio;
    const rain = context.createBufferSource.mock.results[0]!.value;
    expect(rain.loop).toBe(true);
    const samples = context.createBuffer.mock.results[0]!.value.getChannelData();
    expect(samples.length).toBeGreaterThan(context.sampleRate);
    expect(samples.some((v: number) => v !== 0)).toBe(true);
    expect(samples[0]).toBeCloseTo(samples.at(-1), 4);
    const filters = context.createBiquadFilter.mock.results.map(({ value }) => value);
    expect(filters.every((filter) => filter.type === 'lowpass')).toBe(true);
    expect(filters.map((filter) => filter.frequency.value)).toEqual([420, 180]);
    expect(rain.connect).toHaveBeenCalledWith(filters[0]);
    const tones = context.createOscillator.mock.results.map(({ value }) => value);
    expect(tones.map((tone) => tone.frequency.value)).toEqual([expect.closeTo(0.06, 2), 65, 98]);
    expect(tones[0]!.connect.mock.calls[0]![0].connect).toHaveBeenCalledWith(filters[0]!.frequency);
    for (const voice of [rain, ...tones]) expect(voice.start).toHaveBeenCalledOnce();
  });

  it('ramps in over 600 ms and updates the same graph without restarting it', () => {
    syncAmbientAudio(true);
    expect(audio.output().setValueAtTime).toHaveBeenCalledWith(0, 2);
    expect(audio.output().linearRampToValueAtTime).toHaveBeenCalledWith(0.75, 2.6);
    syncAmbientAudio(true, 0.75);
    expect(audio.output().linearRampToValueAtTime).toHaveBeenCalledOnce();
    audio.context.currentTime = 3;
    audio.output().value = 0.75;
    syncAmbientAudio(true, 4);
    expect(audio.output().cancelScheduledValues).toHaveBeenCalledWith(3);
    expect(audio.output().setValueAtTime).toHaveBeenCalledWith(0.75, 3);
    expect(audio.output().linearRampToValueAtTime).toHaveBeenLastCalledWith(1, 3.6);
    expect(audio.AudioContext).toHaveBeenCalledOnce();
    expect(audio.context.createBuffer).toHaveBeenCalledOnce();
  });

  it('fades before stopping and disconnecting all sources and nodes exactly once', () => {
    syncAmbientAudio(true, 0.4);
    const { context } = audio;
    context.currentTime = 3;
    syncAmbientAudio(false);
    stopAmbientAudio();
    expect(audio.output().linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 3.6);
    vi.advanceTimersByTime(599);
    expect(context.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    const sources = [...context.createBufferSource.mock.results, ...context.createOscillator.mock.results];
    for (const { value } of sources) expect(value.stop).toHaveBeenCalledOnce();
    for (const { value } of [...sources, ...context.createBiquadFilter.mock.results, ...context.createGain.mock.results]) {
      expect(value.disconnect).toHaveBeenCalledOnce();
    }
    stopAmbientAudio();
    expect(context.close).toHaveBeenCalledOnce();
  });

  it('reverses a pending fade-out without creating competing loops', () => {
    syncAmbientAudio(true);
    stopAmbientAudio();
    vi.advanceTimersByTime(250);
    syncAmbientAudio(true);
    vi.advanceTimersByTime(900);
    expect(audio.context.close).not.toHaveBeenCalled();
    expect(audio.context.createBufferSource).toHaveBeenCalledOnce();
    expect(audio.output().linearRampToValueAtTime).toHaveBeenLastCalledWith(0.75, 2.6);
  });

  it('tolerates missing and failed audio devices, then tries WebKit on the next request', () => {
    vi.stubGlobal('window', undefined);
    syncAmbientAudio(true);
    vi.stubGlobal('window', {});
    syncAmbientAudio(true);
    vi.stubGlobal('window', { AudioContext: class { constructor() { throw new Error('Unavailable'); } } });
    syncAmbientAudio(true);
    vi.stubGlobal('window', { webkitAudioContext: audio.AudioContext });
    syncAmbientAudio(true, NaN);
    expect(audio.output().linearRampToValueAtTime).toHaveBeenCalledWith(0.75, 2.6);
  });

  it('stays silent on an autoplay rejection and permits a retry', async () => {
    audio.context.state = 'suspended';
    audio.context.resume.mockRejectedValueOnce(new Error('Autoplay blocked'));
    syncAmbientAudio(true);
    await vi.runAllTimersAsync();
    expect(audio.context.createBufferSource).not.toHaveBeenCalled();
    const retry = mockAudio();
    vi.stubGlobal('window', { AudioContext: retry.AudioContext });
    syncAmbientAudio(true);
    expect(retry.context.createBufferSource).toHaveBeenCalledOnce();
  });

  it('uses the latest level when an interrupted device resumes', async () => {
    audio.context.state = 'interrupted';
    syncAmbientAudio(true, 0.9);
    syncAmbientAudio(true, 0.2);
    await vi.runAllTimersAsync();
    expect(audio.context.createBufferSource).toHaveBeenCalledOnce();
    expect(audio.output().linearRampToValueAtTime).toHaveBeenLastCalledWith(0.2, 2.6);
  });

  it('ignores a stale resume after stop', async () => {
    audio.context.state = 'suspended';
    syncAmbientAudio(true);
    stopAmbientAudio();
    await vi.runAllTimersAsync();
    expect(audio.context.close).toHaveBeenCalledOnce();
    expect(audio.context.createBuffer).not.toHaveBeenCalled();
  });
});
