// VINEWARD's soundscape: a quiet dawn wind, a low two-note pad and a short rising chime when the
// island begins. Everything is synthesized with WebAudio, so the game still loads no sound files.
// Browsers only allow audio after a gesture, which is why the title screen's Start button calls start().

export function createSound() {
  let context = null;
  let master = null;
  let running = false;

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

    // Wind: a slowly wandering low-passed noise bed.
    const seconds = 3;
    const length = Math.floor(context.sampleRate * seconds);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      brown = brown * 0.985 + white * 0.015;
      data[i] = brown * 3;
    }
    const noise = context.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.6;
    const noiseGain = context.createGain();
    noiseGain.gain.value = 0.16;
    noise.connect(filter).connect(noiseGain).connect(master);
    noise.start();

    // Pad: two sine notes with a slow breath.
    const padGain = context.createGain();
    padGain.gain.value = 0.018;
    padGain.connect(master);
    for (const frequency of [196, 293.66]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      const noteGain = context.createGain();
      noteGain.gain.value = 0.5;
      const lfo = context.createOscillator();
      lfo.frequency.value = 0.08 + Math.random() * 0.04;
      const lfoGain = context.createGain();
      lfoGain.gain.value = 0.12;
      lfo.connect(lfoGain).connect(noteGain.gain);
      lfo.start();
      oscillator.connect(noteGain).connect(padGain);
      oscillator.start();
    }

    // Fade the bed in, then play a small rising chime.
    master.gain.setTargetAtTime(0.5, context.currentTime, 1.8);
    const now = context.currentTime;
    for (const [frequency, delay, gain] of [[523.25, 0, 0.12], [783.99, 0.18, 0.08], [1046.5, 0.36, 0.05]]) {
      const oscillator = context.createOscillator();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      const noteGain = context.createGain();
      noteGain.gain.setValueAtTime(0, now + delay);
      noteGain.gain.linearRampToValueAtTime(gain, now + delay + 0.02);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 2.4);
      oscillator.connect(noteGain).connect(master);
      oscillator.start(now + delay);
      oscillator.stop(now + delay + 2.5);
    }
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
      // A context that is already closed is fine.
    }
  }

  return { start, stop };
}
