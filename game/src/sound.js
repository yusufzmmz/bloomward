// COVERAGE PASS — my take: sound.js is the quiet half of VINEWARD's polish, synthesising wind and action blips in WebAudio with no audio files at all.
// VINEWARD — witnessed rewrite.
// VINEWARD's soundscape: a quiet dawn wind plus short synthesized effects for mining, building and
// footsteps. Everything is generated in WebAudio, so the game still loads no sound files. The first
// gesture (Start or Resume) creates the audio context.
//
// Role in VINEWARD: this module owns the WebAudio context plus the synthesised sound effects used
// by the loop — break, place, footstep, swing, hit, harvest and the title melody.
// Shot staging never calls it, so every screenshot frame is silent and the title melody cannot
// fire during a captured frame.

export function createSound() {
  let context = null;
  let master = null;
  let running = false;

  function tone(frequency, duration, type = 'sine', gain = 0.08, slideTo = null) {
    if (!context || !master) return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    envelope.gain.setValueAtTime(gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope).connect(master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  function noiseBurst(duration, gain, frequency) {
    if (!context || !master) return;
    const now = context.currentTime;
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = 0.8;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(envelope).connect(master);
    source.start(now);
  }

  function start() {
    if (running) {
      if (context && context.state === 'suspended') context.resume();
      return;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    running = true;
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);

    // Wind: a slow, filtered brown-noise bed.
    const length = Math.floor(context.sampleRate * 2);
    const windBuffer = context.createBuffer(1, length, context.sampleRate);
    const windData = windBuffer.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < length; i += 1) {
      brown = (brown + (Math.random() * 2 - 1) * 0.02) * 0.998;
      windData[i] = brown;
    }
    const wind = context.createBufferSource();
    wind.buffer = windBuffer;
    wind.loop = true;
    const windFilter = context.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 520;
    const windGain = context.createGain();
    windGain.gain.value = 0.16;
    wind.connect(windFilter).connect(windGain).connect(master);
    wind.start();

    // A quiet two-note pad and a short rising chime.
    for (const frequency of [196, 293.66]) {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      envelope.gain.value = 0.06;
      oscillator.connect(envelope).connect(master);
      oscillator.start();
    }
    master.gain.linearRampToValueAtTime(0.32, context.currentTime + 2.2);
    tone(523.25, 0.7, 'sine', 0.1, 783.99);
  }

  function stop() {
    if (!context) return;
    const old = context;
    context = null;
    master = null;
    running = false;
    try {
      old.close();
    } catch {
      // The context may already be closed.
    }
  }

  return {
    start,
    stop,
    /**
     * A short crunch for a broken block.
     */
    breakBlock() {
      noiseBurst(0.12, 0.11, 900);
      tone(140, 0.16, 'triangle', 0.06, 90);
    },
    /**
     * A softer thud for a placed block.
     */
    placeBlock() {
      tone(220, 0.12, 'triangle', 0.07, 150);
      noiseBurst(0.05, 0.03, 500);
    },
    /**
     * A very quiet scuff for each step.
     */
    footstep() {
      noiseBurst(0.07, 0.022, 420);
    },

    /**
     * A short happy sound for harvesting a Sunfruit.
     */
    harvestFruit() {
      tone(659, 0.15, 'sine', 0.08);
      tone(784, 0.15, 'sine', 0.08);
    },

    /**
     * Title-screen melody: a short ascending arpeggio (C4-E4-G4-C5) with a gentle reverb tail.
     * Safe to call any time; it no-ops when the audio context is not running.
     */
    titleMelody() {
      if (!context) return;
      const now = context.currentTime;
      const notes = [
        { freq: 261.63, start: 0 },     // C4
        { freq: 329.63, start: 0.3 },   // E4
        { freq: 392.00, start: 0.6 },   // G4
        { freq: 523.25, start: 0.9 },   // C5
      ];
      for (const n of notes) {
        const osc = context.createOscillator();
        const env = context.createGain();
        osc.type = 'sine';
        osc.frequency.value = n.freq;
        env.gain.setValueAtTime(0.0, now + n.start);
        env.gain.linearRampToValueAtTime(0.09, now + n.start + 0.03);
        env.gain.exponentialRampToValueAtTime(0.0001, now + n.start + 0.6);
        osc.connect(env).connect(master);
        osc.start(now + n.start);
        osc.stop(now + n.start + 0.62);
      }
    },

    /**
     * A short whoosh for a Sunblade swing: a quick falling sweep over a brief filtered-noise burst.
     */
    swingSound() {
      if (!context || !master) return;
      const now = context.currentTime;
      const osc = context.createOscillator();
      const env = context.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(900, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.14);
      env.gain.setValueAtTime(0.0, now);
      env.gain.linearRampToValueAtTime(0.07, now + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(env).connect(master);
      osc.start(now);
      osc.stop(now + 0.2);
      noiseBurst(0.1, 0.05, 1400);
    },

    /**
     * A short woody thunk for a hit with the Sunblade.
     */
    hitSound() {
      if (!context || !master) return;
      tone(180, 0.08, 'triangle', 0.1, 90);
      noiseBurst(0.06, 0.04, 420);
    },
  };
}