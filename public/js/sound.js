'use strict';
/* All sound effects are synthesized with the Web Audio API — zero audio files. */
const SoundFX = (() => {
  let ctx = null, muted = false;
  function ac() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // iOS Safari unlocks audio on the first user gesture
  window.addEventListener('pointerdown', () => { try { ac(); } catch {} }, { once: false });
  function tone(freq, dur, type = 'sine', vol = 0.18, when = 0, slideTo = null) {
    if (muted) return;
    try {
      const c = ac(), t = c.currentTime + when;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(c.destination);
      o.start(t); o.stop(t + dur + 0.05);
    } catch {}
  }
  return {
    toggleMute() { muted = !muted; return muted; },
    isMuted: () => muted,
    play() { tone(520, 0.09, 'triangle', 0.2); tone(760, 0.08, 'triangle', 0.12, 0.03); },
    deal() { tone(340, 0.06, 'square', 0.08); tone(430, 0.06, 'square', 0.08, 0.05); },
    draw() { tone(300, 0.07, 'sawtooth', 0.07, 0, 190); },
    slam() { tone(160, 0.22, 'sawtooth', 0.28, 0, 55); tone(90, 0.28, 'square', 0.22, 0.02, 40); },
    tick() { tone(950, 0.04, 'square', 0.1); },
    buzzer() { tone(140, 0.5, 'sawtooth', 0.3, 0, 70); tone(145, 0.5, 'square', 0.2, 0.05, 75); },
    uno() { tone(880, 0.12, 'triangle', 0.25); tone(1174, 0.16, 'triangle', 0.25, 0.1); },
    swap() { tone(300, 0.25, 'sine', 0.2, 0, 900); },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.22, i * 0.13)); },
    lose() { [400, 350, 300, 220].forEach((f, i) => tone(f, 0.2, 'triangle', 0.15, i * 0.13)); },
    night() { tone(220, 0.4, 'sine', 0.12, 0, 180); },
    dawn() { [392, 523, 659].forEach((f, i) => tone(f, 0.18, 'sine', 0.14, i * 0.09)); },
    // --- Screw (سكرو) ---
    flip() { tone(700, 0.07, 'triangle', 0.16, 0, 990); tone(990, 0.06, 'triangle', 0.1, 0.05); },
    peekSnd() { tone(1180, 0.09, 'sine', 0.14); tone(1480, 0.1, 'sine', 0.1, 0.07); },
    screw() { [330, 415, 494, 659, 830].forEach((f, i) => tone(f, 0.24, 'sawtooth', 0.16, i * 0.09)); tone(165, 0.7, 'square', 0.2, 0, 82); },
    boom() { tone(70, 0.6, 'sawtooth', 0.34, 0, 34); tone(48, 0.7, 'square', 0.3, 0.03, 26); tone(900, 0.1, 'square', 0.1, 0, 200); },
    steal() { tone(880, 0.12, 'square', 0.12, 0, 440); tone(660, 0.12, 'square', 0.12, 0.1, 330); tone(440, 0.2, 'square', 0.14, 0.2, 220); },
  };
})();
