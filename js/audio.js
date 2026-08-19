/**
 * PS3 Rental Master - Audio Notification Synthesizer (Web Audio API)
 * Guarantees zero-dependency offline audio chimes for warnings & time expiry.
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.8;
  }

  initContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playTone(freq, type, duration, delay = 0, fadeOut = true) {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type; // 'sine', 'square', 'sawtooth', 'triangle'
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime + delay);

    gain.gain.setValueAtTime(this.volume, this.ctx.currentTime + delay);
    if (fadeOut) {
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + delay + duration);
    }

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(this.ctx.currentTime + delay);
    osc.stop(this.ctx.currentTime + delay + duration);
  }

  // Play subtle UI click
  playClick() {
    this.playTone(800, 'sine', 0.05);
  }

  // Play warning chime (Sisa 5 menit)
  playWarning() {
    this.playTone(587.33, 'sine', 0.2, 0);     // D5
    this.playTone(880, 'sine', 0.35, 0.15);    // A5
  }

  // Play time expired alarm chime (Waktu Habis!)
  playAlarm() {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx) return;

    const notes = [
      { f: 523.25, d: 0.15, delay: 0 },    // C5
      { f: 659.25, d: 0.15, delay: 0.15 }, // E5
      { f: 783.99, d: 0.15, delay: 0.3 },  // G5
      { f: 1046.5, d: 0.4, delay: 0.45 },  // C6
      { f: 1046.5, d: 0.4, delay: 0.9 },   // C6 repeat pulse
    ];

    notes.forEach(note => {
      this.playTone(note.f, 'triangle', note.d, note.delay);
    });
  }

  // Sound test method
  testSound() {
    this.playAlarm();
  }
}

window.soundEngine = new SoundEngine();
