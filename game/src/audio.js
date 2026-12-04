// Synthesised sound, live with WebAudio — no audio files. A low thruster rumble
// that follows the engines, a scan ping, a discovery arpeggio, a sample chime, a
// hull-hit thud, a low-fuel alarm and a mission-complete fanfare. Audio starts
// on the first user gesture; the mute key silences everything.

export function createAudio() {
  let context = null;
  let master = null;
  let thrustGain = null;
  let thrustSource = null;
  let muted = false;
  let alarmTimer = 0;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      context = new AudioContext();
    } catch {
      return false;
    }
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(context.destination);
    // Looping filtered noise for the thruster, silent until the engines fire.
    const length = context.sampleRate;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
    thrustSource = context.createBufferSource();
    thrustSource.buffer = buffer;
    thrustSource.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    thrustGain = context.createGain();
    thrustGain.gain.value = 0;
    thrustSource.connect(filter);
    filter.connect(thrustGain);
    thrustGain.connect(master);
    thrustSource.start();
    return true;
  }

  function tone(freq, at, dur, type, vol, slideTo) {
    if (!context) return;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, context.currentTime + at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, context.currentTime + at + dur);
    gain.gain.setValueAtTime(0, context.currentTime + at);
    gain.gain.linearRampToValueAtTime(vol, context.currentTime + at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + at + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(context.currentTime + at);
    osc.stop(context.currentTime + at + dur + 0.05);
  }

  function noiseBurst(dur, vol, freq) {
    if (!context) return;
    const length = Math.floor(context.sampleRate * dur);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const gain = context.createGain();
    gain.gain.value = vol;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
  }

  return {
    /** Call from any user gesture; harmless when audio is unavailable. */
    unlock() {
      ensure();
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.5;
      if (!muted) this.setThrust(0);
    },
    isMuted() {
      return muted;
    },
    /** 0..1 engine rumble; call every frame with the thrust amount. */
    setThrust(amount) {
      if (!context || !thrustGain) return;
      thrustGain.gain.setTargetAtTime(amount * 0.16, context.currentTime, 0.08);
    },
    click() {
      if (!ensure()) return;
      tone(660, 0, 0.07, 'triangle', 0.12);
    },
    scanStart() {
      if (!ensure()) return;
      tone(880, 0, 0.5, 'sine', 0.14, 1760);
    },
    scanDone() {
      if (!ensure()) return;
      tone(1174, 0, 0.18, 'sine', 0.16);
      tone(1568, 0.12, 0.3, 'sine', 0.16);
    },
    discover() {
      if (!ensure()) return;
      tone(523, 0, 0.16, 'triangle', 0.18);
      tone(659, 0.1, 0.16, 'triangle', 0.18);
      tone(784, 0.2, 0.22, 'triangle', 0.18);
      tone(1046, 0.32, 0.4, 'sine', 0.2);
    },
    sample() {
      if (!ensure()) return;
      tone(392, 0, 0.14, 'triangle', 0.16);
      tone(587, 0.09, 0.2, 'triangle', 0.16);
      tone(880, 0.18, 0.3, 'sine', 0.16);
    },
    hit() {
      if (!ensure()) return;
      noiseBurst(0.22, 0.5, 420);
      tone(120, 0, 0.25, 'square', 0.2, 55);
    },
    alarm() {
      if (!ensure()) return;
      const now = performance.now();
      if (now - alarmTimer < 900) return;
      alarmTimer = now;
      tone(220, 0, 0.16, 'square', 0.1);
      tone(220, 0.22, 0.16, 'square', 0.1);
    },
    complete() {
      if (!ensure()) return;
      const notes = [523, 659, 784, 1046, 1318];
      notes.forEach((freq, index) => tone(freq, index * 0.14, 0.5, 'triangle', 0.18));
      tone(261, 0, 1.2, 'sine', 0.12);
    },
    gameOver() {
      if (!ensure()) return;
      tone(392, 0, 0.4, 'sawtooth', 0.12, 196);
      tone(311, 0.35, 0.6, 'sawtooth', 0.12, 155);
    },
  };
}
