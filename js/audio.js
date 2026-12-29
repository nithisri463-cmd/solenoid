/**
 * audio.js
 * Procedural Web Audio synthesizer for crisp mechanical & electrical SFX.
 * Safely degrades to a no-op if audio is blocked or unsupported.
 */
(function (global) {
  'use strict';

  class AudioManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.volume = 1.0;
      this.unlocked = false;
    }

    unlock() {
      if (this.unlocked) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) {
        return;
      }
      try {
        this.ctx = new AudioCtx();
        this.unlocked = true;
      } catch (_err) {
        this.ctx = null;
      }
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      return this.muted;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    isMuted() {
      return this.muted;
    }

    setVolume(value) {
      this.volume = Math.max(0, Math.min(1, Number(value)));
      return this.volume;
    }

    getVolume() {
      return this.volume;
    }

    _playTone(opts) {
      if (this.muted || this.volume <= 0 || !this.ctx) {
        return;
      }
      try {
        const now = this.ctx.currentTime + (opts.delay || 0);
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const peak = (opts.volume || 0.1) * this.volume;
        osc.type = opts.type || 'sine';
        osc.frequency.setValueAtTime(opts.freq, now);
        if (opts.freqEnd !== undefined) {
          osc.frequency.exponentialRampToValueAtTime(
            Math.max(20, opts.freqEnd),
            now + opts.duration
          );
        }
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + opts.duration + 0.02);
      } catch (_err) {
        // Ignore transient Web Audio errors
      }
    }

    playUiClick() {
      this._playTone({ type: 'triangle', freq: 520, freqEnd: 780, duration: 0.055, volume: 0.07 });
    }

    playPulse() {
      this._playTone({ type: 'triangle', freq: 220, freqEnd: 620, duration: 0.16, volume: 0.12 });
      this._playTone({ type: 'sine', freq: 110, freqEnd: 55, duration: 0.22, volume: 0.1 });
    }

    playDash() {
      this._playTone({ type: 'sawtooth', freq: 320, freqEnd: 90, duration: 0.14, volume: 0.06 });
    }

    playSolenoidToggle(active) {
      if (active) {
        this._playTone({ type: 'square', freq: 280, freqEnd: 560, duration: 0.12, volume: 0.07 });
        this._playTone({ type: 'sine', freq: 720, duration: 0.14, delay: 0.06, volume: 0.09 });
      } else {
        this._playTone({ type: 'square', freq: 420, freqEnd: 180, duration: 0.11, volume: 0.06 });
      }
    }

    playBatteryPickup() {
      this._playTone({ type: 'sine', freq: 520, freqEnd: 780, duration: 0.11, volume: 0.1 });
      this._playTone({ type: 'sine', freq: 780, freqEnd: 1040, duration: 0.15, delay: 0.07, volume: 0.09 });
    }

    playEmptyClick() {
      this._playTone({ type: 'square', freq: 140, freqEnd: 85, duration: 0.06, volume: 0.06 });
    }

    playPinClick(hit) {
      if (hit) {
        this._playTone({ type: 'triangle', freq: 660, freqEnd: 920, duration: 0.09, volume: 0.11 });
      } else {
        this._playTone({ type: 'sawtooth', freq: 170, freqEnd: 90, duration: 0.14, volume: 0.09 });
      }
    }

    playLockOpen() {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((n, idx) => {
        this._playTone({
          type: 'triangle',
          freq: n,
          duration: 0.18,
          delay: idx * 0.065,
          volume: 0.1
        });
      });
    }

    playHurt() {
      this._playTone({ type: 'sawtooth', freq: 190, freqEnd: 60, duration: 0.22, volume: 0.12 });
      this._playTone({ type: 'square', freq: 120, freqEnd: 50, duration: 0.16, delay: 0.04, volume: 0.07 });
    }

    playLevelComplete() {
      const notes = [392, 493.88, 587.33, 783.99];
      notes.forEach((n, idx) => {
        this._playTone({
          type: 'sine',
          freq: n,
          duration: 0.26,
          delay: idx * 0.09,
          volume: 0.11
        });
      });
    }

    playGameOver() {
      const notes = [310, 260, 210, 150];
      notes.forEach((n, idx) => {
        this._playTone({
          type: 'sawtooth',
          freq: n,
          duration: 0.24,
          delay: idx * 0.11,
          volume: 0.06
        });
      });
    }
  }

  global.AudioManager = AudioManager;
})(window);
