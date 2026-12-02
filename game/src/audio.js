// audio.js — every sound is synthesized with WebAudio: no audio files, no
// network, nothing to load. The engine is two detuned oscillators whose pitch
// follows speed; the rest is short beeps and filtered noise. Audio starts
// only after a user gesture (or never, in a headless screenshot run), and any
// failure to create the context is swallowed — the game plays silent.

function makeAudio() {
  const audio = {
    ctx: null, engineOsc1: null, engineOsc2: null, engineGain: null,
    enabled: false, lastScrape: 0,
  };

  function ensure() {
    if (audio.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      audio.ctx = new AC();
      audio.engineGain = audio.ctx.createGain();
      audio.engineGain.gain.value = 0;
      audio.engineGain.connect(audio.ctx.destination);
      audio.engineOsc1 = audio.ctx.createOscillator();
      audio.engineOsc1.type = 'sawtooth';
      audio.engineOsc2 = audio.ctx.createOscillator();
      audio.engineOsc2.type = 'square';
      const filter = audio.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      audio.engineOsc1.connect(filter);
      audio.engineOsc2.connect(filter);
      filter.connect(audio.engineGain);
      audio.engineOsc1.start();
      audio.engineOsc2.start();
      audio.enabled = true;
      return true;
    } catch {
      return false;
    }
  }

  audio.unlock = function unlock() {
    if (ensure() && audio.ctx.state === 'suspended') audio.ctx.resume();
  };

  audio.engine = function engine(speedKmh, throttle) {
    if (!audio.enabled || !audio.ctx) return;
    const t = audio.ctx.currentTime;
    const rpm = 50 + speedKmh * 1.15 + (throttle ? 18 : 0);
    audio.engineOsc1.frequency.setTargetAtTime(rpm, t, 0.05);
    audio.engineOsc2.frequency.setTargetAtTime(rpm * 1.5, t, 0.05);
    audio.engineGain.gain.setTargetAtTime(throttle ? 0.045 : 0.02, t, 0.1);
  };

  function beep(freq, dur, when, vol) {
    if (!ensure()) return;
    const t = audio.ctx.currentTime + (when || 0);
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol || 0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(audio.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // 0 = tick, 1 = lap chime, 2 = final-lap chime, 3 = GO fanfare.
  audio.countdownBeep = function countdownBeep(kind) {
    if (kind === 3) { beep(880, 0.5, 0, 0.2); beep(1320, 0.4, 0.08, 0.12); }
    else if (kind === 2) { beep(660, 0.18, 0); beep(990, 0.3, 0.12); }
    else if (kind === 1) { beep(740, 0.22, 0); }
    else beep(440, 0.14, 0);
  };

  audio.fanfare = function fanfare() {
    beep(523, 0.22, 0, 0.18);
    beep(659, 0.22, 0.18, 0.18);
    beep(784, 0.4, 0.36, 0.2);
  };

  audio.storm = function storm() {
    beep(196, 0.8, 0, 0.14);
    beep(147, 1.1, 0.15, 0.12);
  };

  audio.scrape = function scrape() {
    const now = performance.now();
    if (now - audio.lastScrape < 120) return;
    audio.lastScrape = now;
    if (!ensure()) return;
    const dur = 0.12;
    const buf = audio.ctx.createBuffer(1, audio.ctx.sampleRate * dur, audio.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = audio.ctx.createBufferSource();
    src.buffer = buf;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    const gain = audio.ctx.createGain();
    gain.gain.value = 0.1;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.ctx.destination);
    src.start();
  };

  return audio;
}
