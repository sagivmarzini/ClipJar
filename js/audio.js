/**
 * AudioEngine — Web Audio API synthesized sounds, no external files.
 * Must call resume() inside a user gesture before any sound plays.
 */
window.AudioEngine = (() => {
  let ctx = null;

  function getCtx() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    return ctx;
  }

  function resume() {
    const c = getCtx();
    if (c.state === 'suspended') c.resume();
  }

  /**
   * Glass clink — a resonant tone at fixed pitch with quick decay.
   * Real glass doesn't sweep in pitch; it rings at a steady frequency.
   */
  function clink(intensity = 1.0) {
    const c = getCtx();
    const t = c.currentTime;

    // Fundamental: 900–1100 Hz, randomised for variety between marbles
    const f0 = 920 + Math.random() * 180;

    // Very brief impact noise (the tap itself)
    _noise(c, t, 0.018, 'highpass', 3500, 0.055 * intensity);

    // Primary resonant tone — stays at f0 (glass doesn't sweep)
    _tone(c, t, f0,         0.0, 0.38, 0.14 * intensity);
    // Second partial (glass harmonics are inharmonic; ~2.76× fundamental)
    _tone(c, t, f0 * 2.76,  0.0, 0.18, 0.05 * intensity);
    // Third partial
    _tone(c, t, f0 * 5.4,   0.0, 0.10, 0.025 * intensity);
  }

  /** Helper: a sine oscillator with linear attack + exponential release */
  function _tone(c, startTime, freq, attackDur, decayDur, peakGain) {
    const osc  = c.createOscillator();
    const gain = c.createGain();
    osc.connect(gain);
    gain.connect(c.destination);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.max(attackDur, 0.001));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + attackDur + decayDur);

    osc.start(startTime);
    osc.stop(startTime + attackDur + decayDur + 0.01);
  }

  /** Helper: shaped noise burst through a filter (the physical impact transient) */
  function _noise(c, startTime, duration, filterType, filterFreq, gain) {
    const len  = Math.floor(c.sampleRate * duration);
    const buf  = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    }

    const src  = c.createBufferSource();
    src.buffer = buf;

    const filt = c.createBiquadFilter();
    filt.type  = filterType;
    filt.frequency.value = filterFreq;
    filt.Q.value = 0.5;

    const g = c.createGain();
    g.gain.setValueAtTime(gain, startTime);

    src.connect(filt);
    filt.connect(g);
    g.connect(c.destination);
    src.start(startTime);
  }

  /**
   * Glass marble flick — a crisp high-pitched tink as the marble is launched.
   */
  function launch() {
    const c = getCtx();
    const t = c.currentTime;
    // Short bright tink: a high sine tone with quick decay
    const f0 = 2200 + Math.random() * 600;
    _tone(c, t, f0,        0.001, 0.10, 0.10);
    _tone(c, t, f0 * 1.5,  0.001, 0.06, 0.04);
  }

  /**
   * Ascending 3-note chime on completion.
   */
  function success() {
    const c     = getCtx();
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
    notes.forEach((freq, i) => {
      const t = c.currentTime + i * 0.13;
      _tone(c, t, freq,     0.015, 0.55, 0.13);
      _tone(c, t, freq * 2, 0.010, 0.30, 0.04);
    });
  }

  return { resume, clink, launch, success };
})();
