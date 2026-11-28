// Tiny synthesised sound effects for the 3D table (no audio files needed).

let context = null;
let enabled = true;

function audio() {
  if (!enabled) return null;
  try {
    if (!context) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
    }
    if (context.state === "suspended") context.resume().catch(() => {});
    return context;
  } catch {
    return null;
  }
}

function noiseBurst(ctx, { duration, gain, frequency, q = 1 }) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const volume = ctx.createGain();
  volume.gain.value = gain;
  source.connect(filter).connect(volume).connect(ctx.destination);
  source.start();
}

function tone(ctx, { frequency, duration, gain, type = "sine", slideTo = null }) {
  const oscillator = ctx.createOscillator();
  const volume = ctx.createGain();
  const now = ctx.currentTime;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  volume.gain.setValueAtTime(gain, now);
  volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  oscillator.connect(volume).connect(ctx.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + 0.02);
}

export const sfx = {
  setEnabled(value) { enabled = Boolean(value); },
  unlock() { audio(); },
  /** A wooden piece being set down. */
  place() {
    const ctx = audio();
    if (!ctx) return;
    noiseBurst(ctx, { duration: 0.07, gain: 0.5, frequency: 900, q: 0.8 });
    tone(ctx, { frequency: 180, slideTo: 90, duration: 0.09, gain: 0.35 });
  },
  capture() {
    const ctx = audio();
    if (!ctx) return;
    this.place();
    setTimeout(() => this.place(), 90);
  },
  /** The clock button being slapped. */
  clock() {
    const ctx = audio();
    if (!ctx) return;
    noiseBurst(ctx, { duration: 0.04, gain: 0.45, frequency: 3200, q: 2 });
    tone(ctx, { frequency: 1500, slideTo: 700, duration: 0.05, gain: 0.18, type: "square" });
  },
  handshake() {
    const ctx = audio();
    if (!ctx) return;
    noiseBurst(ctx, { duration: 0.12, gain: 0.12, frequency: 400, q: 0.5 });
  },
  chair() {
    const ctx = audio();
    if (!ctx) return;
    noiseBurst(ctx, { duration: 0.35, gain: 0.1, frequency: 250, q: 0.7 });
  },
};
