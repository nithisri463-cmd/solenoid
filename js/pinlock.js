/**
 * pinlock.js
 * World-space pin-lock terminal + interactive on-canvas tumbler mini-game.
 */
(function (global) {
  'use strict';

  class PinLock {
    constructor(data) {
      this.id = data.id || 'mainLock';
      this.x = data.x;
      this.y = data.y;
      this.radius = 24;
      this.pinCount = data.pinCount || 3;
      this.requiredSolenoids = data.requiredSolenoids || [];
      this.targetGateId = data.targetGateId || 'exitGate';
      this.unlocked = false;
      this.active = false; // True while mini-game modal is open

      // Mini-game state
      this.currentPin = 0;
      this.pins = [];
      this.feedbackTimer = 0;
      this.feedbackType = 'none'; // 'hit' | 'miss' | 'done'
      this.initPins();
    }

    initPins() {
      this.pins = [];
      this.currentPin = 0;
      for (let i = 0; i < this.pinCount; i++) {
        this.pins.push({
          position: Math.random(), // 0 (bottom) to 1 (top)
          direction: i % 2 === 0 ? 1 : -1,
          speed: 0.95 + i * 0.24,
          targetCenter: 0.5 + (Math.random() * 0.2 - 0.1),
          targetHalfWidth: Math.max(0.11, 0.17 - i * 0.014),
          locked: false
        });
      }
      this.feedbackTimer = 0;
      this.feedbackType = 'none';
    }

    isPowered(solenoids, ballast = null) {
      for (let i = 0; i < this.requiredSolenoids.length; i++) {
        const id = this.requiredSolenoids[i];
        if (ballast && ballast.id === id) {
          if (!ballast.engaged) return false;
          continue;
        }
        const found = solenoids.find((s) => s.id === id);
        if (!found || !found.powered) {
          return false;
        }
      }
      return true;
    }

    getRemainingPower(solenoids, ballast = null) {
      let remaining = 0;
      for (let i = 0; i < this.requiredSolenoids.length; i++) {
        const id = this.requiredSolenoids[i];
        if (ballast && ballast.id === id) {
          if (!ballast.engaged) remaining++;
          continue;
        }
        const found = solenoids.find((s) => s.id === id);
        if (!found || !found.powered) {
          remaining++;
        }
      }
      return remaining;
    }

    open() {
      if (this.unlocked) return false;
      this.initPins();
      this.active = true;
      return true;
    }

    close() {
      this.active = false;
    }

    /**
     * Attempts to latch the active tumbler pin.
     * Returns { result: 'hit' | 'miss' | 'unlocked' | 'ignored' }
     */
    attemptPin(audio) {
      if (!this.active || this.unlocked || this.feedbackType === 'done') {
        return { result: 'ignored' };
      }

      const pin = this.pins[this.currentPin];
      if (!pin) return { result: 'ignored' };

      const dist = Math.abs(pin.position - pin.targetCenter);
      if (dist <= pin.targetHalfWidth) {
        pin.locked = true;
        pin.position = pin.targetCenter;
        this.currentPin++;
        this.feedbackTimer = 0.28;
        this.feedbackType = 'hit';

        if (this.currentPin >= this.pins.length) {
          this.unlocked = true;
          this.feedbackType = 'done';
          this.feedbackTimer = 0.65;
          if (audio) audio.playLockOpen();
          return { result: 'unlocked' };
        }
        if (audio) audio.playPinClick(true);
        return { result: 'hit' };
      }

      // Miss resets only the current pin's speed slightly or steps back one pin for tension
      if (this.currentPin > 0) {
        this.currentPin--;
        this.pins[this.currentPin].locked = false;
      }
      this.feedbackTimer = 0.35;
      this.feedbackType = 'miss';
      if (audio) audio.playPinClick(false);
      return { result: 'miss' };
    }

    update(dt) {
      if (!this.active) return false;

      if (this.feedbackTimer > 0) {
        this.feedbackTimer = Math.max(0, this.feedbackTimer - dt);
        if (this.feedbackType === 'done' && this.feedbackTimer <= 0) {
          this.active = false;
          return true; // Signals mini-game closed after unlock
        }
      }

      const pin = this.pins[this.currentPin];
      if (pin && !pin.locked) {
        pin.position += pin.direction * pin.speed * dt;
        if (pin.position >= 1) {
          pin.position = 1;
          pin.direction = -1;
        } else if (pin.position <= 0) {
          pin.position = 0;
          pin.direction = 1;
        }
      }
      return false;
    }

    drawTerminal(ctx, solenoids, playerNear, time, ballast = null) {
      const powered = this.isPowered(solenoids, ballast);
      const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);

      ctx.save();
      if (playerNear && !this.unlocked) {
        ctx.strokeStyle = powered
          ? `rgba(56, 189, 248, ${0.55 + pulse * 0.4})`
          : `rgba(239, 68, 68, ${0.45 + pulse * 0.35})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius + 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Console body
      ctx.fillStyle = '#122030';
      ctx.strokeStyle = this.unlocked ? '#22c55e' : powered ? '#38bdf8' : '#ef4444';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(this.x - 20, this.y - 20, 40, 40, 8);
      ctx.fill();
      ctx.stroke();

      // Padlock / keyhole glyph
      ctx.strokeStyle = this.unlocked ? '#4ade80' : powered ? '#7dd3fc' : '#fca5a5';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      if (this.unlocked) {
        ctx.arc(this.x + 2, this.y - 5, 6, Math.PI, 0, false);
      } else {
        ctx.arc(this.x, this.y - 5, 6, Math.PI, 0, false);
      }
      ctx.stroke();

      ctx.fillStyle = this.unlocked ? '#22c55e' : powered ? '#0ea5e9' : '#dc2626';
      ctx.beginPath();
      ctx.roundRect(this.x - 8, this.y - 4, 16, 13, 3);
      ctx.fill();

      // Keyhole dot
      ctx.fillStyle = '#0c131c';
      ctx.beginPath();
      ctx.arc(this.x, this.y + 2, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Label
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = this.unlocked ? '#86efac' : powered ? '#bae6fd' : '#fca5a5';
      ctx.fillText(this.unlocked ? 'UNLOCKED' : 'PIN LOCK', this.x, this.y + 34);

      if (playerNear && !this.unlocked) {
        ctx.fillStyle = powered ? '#e0f2fe' : '#fecaca';
        const rem = this.getRemainingPower(solenoids, ballast);
        ctx.fillText(powered ? '[E] CRACK' : `NEED ${rem} COIL${rem > 1 ? 'S' : ''}`, this.x, this.y - 28);
      }

      ctx.restore();
    }

    drawMiniGame(ctx, canvasWidth, canvasHeight) {
      if (!this.active) return;

      const boxW = Math.min(540, 120 + this.pinCount * 76);
      const boxH = 320;
      const boxX = (canvasWidth - boxW) / 2;
      const boxY = (canvasHeight - boxH) / 2;

      ctx.save();
      // Dim backdrop
      ctx.fillStyle = 'rgba(6, 11, 18, 0.78)';
      ctx.fillRect(0, 0, canvasWidth, canvasHeight);

      // Modal border glow on feedback
      let borderCol = '#38bdf8';
      if (this.feedbackType === 'miss' && this.feedbackTimer > 0) borderCol = '#ef4444';
      if (this.feedbackType === 'hit' && this.feedbackTimer > 0) borderCol = '#22c55e';
      if (this.feedbackType === 'done') borderCol = '#4ade80';

      ctx.fillStyle = '#111b27';
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 16);
      ctx.fill();
      ctx.stroke();

      // Header text
      ctx.textAlign = 'center';
      ctx.font = 'bold 20px "Segoe UI", sans-serif';
      ctx.fillStyle = '#f0f9ff';
      ctx.fillText(
        this.feedbackType === 'done' ? 'LOCK DISENGAGED' : 'SOLENOID PIN-LOCK BYPASS',
        canvasWidth / 2,
        boxY + 38
      );

      ctx.font = '12px Consolas, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(
        'Press [SPACE], [E], or CLICK when the active pin enters the green shear line',
        canvasWidth / 2,
        boxY + 60
      );

      // Pin chambers
      const trackH = 166;
      const trackTop = boxY + 86;
      const spacing = Math.min(76, (boxW - 80) / Math.max(1, this.pinCount));
      const startX = canvasWidth / 2 - ((this.pinCount - 1) * spacing) / 2;

      for (let i = 0; i < this.pins.length; i++) {
        const pin = this.pins[i];
        const cx = startX + i * spacing;
        const isCurrent = i === this.currentPin && !this.unlocked;

        // Chamber slot
        ctx.fillStyle = '#090f17';
        ctx.strokeStyle = pin.locked ? '#22c55e' : isCurrent ? '#38bdf8' : '#26384d';
        ctx.lineWidth = isCurrent ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.roundRect(cx - 22, trackTop, 44, trackH, 8);
        ctx.fill();
        ctx.stroke();

        // Target shear zone
        const zoneTop = trackTop + (1 - (pin.targetCenter + pin.targetHalfWidth)) * trackH;
        const zoneH = pin.targetHalfWidth * 2 * trackH;
        ctx.fillStyle = pin.locked ? 'rgba(34, 197, 94, 0.35)' : 'rgba(34, 197, 94, 0.22)';
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 1.5;
        ctx.fillRect(cx - 20, zoneTop, 40, zoneH);
        ctx.strokeRect(cx - 20, zoneTop, 40, zoneH);

        // Moving brass/cyan tumbler pin
        const pinY = trackTop + (1 - pin.position) * (trackH - 22);
        const inside = Math.abs(pin.position - pin.targetCenter) <= pin.targetHalfWidth;
        ctx.fillStyle = pin.locked
          ? '#22c55e'
          : isCurrent && inside
            ? '#4ade80'
            : isCurrent
              ? '#fbbf24'
              : '#475569';
        ctx.beginPath();
        ctx.roundRect(cx - 14, pinY, 28, 22, 5);
        ctx.fill();

        // Center notch line
        ctx.fillStyle = '#0b121b';
        ctx.fillRect(cx - 10, pinY + 9, 20, 4);

        // Pin number
        ctx.font = 'bold 11px Consolas, monospace';
        ctx.fillStyle = pin.locked ? '#86efac' : isCurrent ? '#e0f2fe' : '#64748b';
        ctx.fillText(`P${i + 1}`, cx, trackTop + trackH + 18);
      }

      // Footer close hint
      ctx.font = '12px Consolas, monospace';
      ctx.fillStyle = '#64748b';
      ctx.fillText('[ESC] Cancel   |   Progress: ' + this.currentPin + ' / ' + this.pinCount, canvasWidth / 2, boxY + boxH - 18);
      ctx.restore();
    }
  }

  global.PinLock = PinLock;
})(window);
