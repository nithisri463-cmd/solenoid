/**
 * solenoid.js
 * Electromagnetic coils and expanding magnetic pulse waves.
 */
(function (global) {
  'use strict';

  class MagneticPulse {
    constructor(x, y, maxRadius = 115) {
      this.x = x;
      this.y = y;
      this.radius = 12;
      this.maxRadius = maxRadius;
      this.speed = 380;
      this.active = true;
      this.hitIds = new Set();
    }

    update(dt) {
      this.radius += this.speed * dt;
      if (this.radius >= this.maxRadius) {
        this.active = false;
      }
    }

    draw(ctx) {
      const progress = this.radius / this.maxRadius;
      const alpha = Math.max(0, 1 - progress);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * 0.9})`;
      ctx.lineWidth = 3 + (1 - progress) * 4;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(186, 230, 253, ${alpha * 0.45})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(this.x, this.y, Math.max(4, this.radius - 10), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  class Solenoid {
    constructor(data) {
      this.id = data.id;
      this.label = data.label || data.id.toUpperCase();
      this.x = data.x;
      this.y = data.y;
      this.radius = data.radius || 22;
      this.powered = Boolean(data.powered);
      this.toggleable = data.toggleable !== undefined ? data.toggleable : false;
      this.targets = data.targets || []; // IDs of gates, lasers, or pinlocks
      this.flashTimer = 0;
      this.coilPhase = Math.random() * Math.PI * 2;
    }

    hitByPulse() {
      if (this.powered && !this.toggleable) {
        this.flashTimer = 0.25;
        return false; // Already latched on
      }
      this.powered = !this.powered;
      this.flashTimer = 0.45;
      return true;
    }

    update(dt) {
      this.coilPhase += dt * (this.powered ? 8 : 2);
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - dt);
      }
    }

    draw(ctx, playerNear) {
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(this.coilPhase);

      // Interaction ring hint
      if (!this.powered && playerNear) {
        ctx.strokeStyle = `rgba(245, 158, 11, ${0.45 + pulse * 0.4})`;
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius + 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Magnetic field aura when powered
      if (this.powered || this.flashTimer > 0) {
        const aura = ctx.createRadialGradient(
          this.x,
          this.y,
          6,
          this.x,
          this.y,
          this.radius + 22
        );
        aura.addColorStop(0, this.powered ? 'rgba(34, 197, 94, 0.35)' : 'rgba(56, 189, 248, 0.35)');
        aura.addColorStop(1, 'rgba(34, 197, 94, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius + 22, 0, Math.PI * 2);
        ctx.fill();
      }

      // Base mounting plate
      ctx.fillStyle = '#182433';
      ctx.strokeStyle = this.powered ? '#22c55e' : '#f59e0b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Copper coil windings
      const windingColor = this.powered ? '#4ade80' : '#d97706';
      ctx.strokeStyle = windingColor;
      ctx.lineWidth = 2.5;
      for (let i = -2; i <= 2; i++) {
        const oy = i * 5;
        ctx.beginPath();
        ctx.moveTo(this.x - 11, this.y + oy);
        ctx.lineTo(this.x + 11, this.y + oy);
        ctx.stroke();
      }

      // Iron core & status LED
      ctx.fillStyle = '#0f1721';
      ctx.beginPath();
      ctx.roundRect(this.x - 5, this.y - 13, 10, 26, 2);
      ctx.fill();

      ctx.fillStyle = this.powered ? '#4ade80' : '#fbbf24';
      ctx.beginPath();
      ctx.arc(this.x, this.y, 4, 0, Math.PI * 2);
      ctx.fill();

      // Label
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = this.powered ? '#86efac' : '#fde68a';
      ctx.fillText(this.label, this.x, this.y + this.radius + 14);

      if (!this.powered && playerNear) {
        ctx.font = 'bold 10px Consolas, monospace';
        ctx.fillStyle = '#e0f2fe';
        ctx.fillText('[SPACE]', this.x, this.y - this.radius - 10);
      }

      ctx.restore();
    }
  }

  global.MagneticPulse = MagneticPulse;
  global.Solenoid = Solenoid;
})(window);
