/** The robot's voice treatment: a little robotic, a little nostalgic. Presets from narration-sound.md section D. */
interface Preset {
  hp: number;
  peak: [hz: number, db: number];
  lp: number;
  drive: number;
  /** [carrier Hz, wet 0..1] */
  ring?: [number, number];
  wobble?: boolean;
  /** [seconds, wet 0..1] */
  room: [number, number];
}

export const PRESETS = {
  radio: { hp: 160, peak: [1600, 4], lp: 5200, drive: 1.6, room: [0.32, 0.1] },
  droid: { hp: 140, peak: [2200, 3], lp: 7500, drive: 1.2, ring: [52, 0.14], room: [0.25, 0.08] },
  film: { hp: 220, peak: [1200, 3], lp: 4200, drive: 2, wobble: true, room: [0.45, 0.16] },
} satisfies Record<string, Preset>;

/** The captain picks from voice-samples.html; "Warm radio" until then. */
export const VOICE_PRESET: keyof typeof PRESETS = 'radio';

function impulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  return buffer;
}

function curve(drive: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(1024);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(drive * ((i / (out.length - 1)) * 2 - 1)) / Math.tanh(drive);
  return out;
}

export function buildVoiceChain(ctx: BaseAudioContext, id: keyof typeof PRESETS = VOICE_PRESET): { input: AudioNode; output: AudioNode } {
  const p: Preset = PRESETS[id];
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = p.hp;
  const peak = ctx.createBiquadFilter();
  peak.type = 'peaking';
  [peak.frequency.value, peak.gain.value] = p.peak;
  peak.Q.value = 0.9;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = p.lp;
  const saturate = ctx.createWaveShaper();
  saturate.curve = curve(p.drive);
  saturate.oversample = '2x';
  hp.connect(peak).connect(lp).connect(saturate);

  let tone: AudioNode = saturate;
  if (p.wobble) {
    const delay = ctx.createDelay(0.02);
    delay.delayTime.value = 0.006;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.4;
    const depth = ctx.createGain();
    depth.gain.value = 0.002;
    lfo.connect(depth).connect(delay.delayTime);
    lfo.start();
    tone = tone.connect(delay);
  }
  const mix = ctx.createGain();
  tone.connect(mix);
  if (p.ring) {
    const carrier = ctx.createOscillator();
    carrier.frequency.value = p.ring[0];
    const ring = ctx.createGain();
    ring.gain.value = 0;
    carrier.connect(ring.gain);
    carrier.start();
    const wet = ctx.createGain();
    wet.gain.value = p.ring[1] / 0.5;
    tone.connect(ring).connect(wet).connect(mix);
  }

  const output = ctx.createDynamicsCompressor();
  output.threshold.value = -20;
  output.ratio.value = 3;
  const room = ctx.createConvolver();
  room.buffer = impulse(ctx, p.room[0]);
  const wet = ctx.createGain();
  wet.gain.value = p.room[1];
  const dry = ctx.createGain();
  dry.gain.value = 1 - p.room[1];
  mix.connect(dry).connect(output);
  mix.connect(room).connect(wet).connect(output);
  return { input: hp, output };
}
