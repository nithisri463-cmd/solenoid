/**
 * battery.js
 * Player charge reserve, collectible battery cells, and recharge pads.
 */
(function (global) {
  'use strict';

  class BatterySystem {
    constructor(maxCharge = 100) {
      this.maxCharge = maxCharge;
      this.charge = maxCharge;
      this.cells = [];
      this.pads = [];
      this.lowThreshold = 25;
      this.pulseCost = 16;
      this.dashCost = 18;
      this.padRate = 38; // units per second
    }

    reset(maxCharge, startCharge, cellsData, padsData) {
      this.maxCharge = maxCharge || 100;
      this.charge = startCharge !== undefined ? startCharge : this.maxCharge;
      this.cells = (cellsData || []).map((c) => ({
        x: c.x,
        y: c.y,
        amount: c.amount || 35,
        radius: 12,
        collected: false,
        phase: Math.random() * Math.PI * 2
      }));
      this.pads = (padsData || []).map((p) => ({
        x: p.x,
        y: p.y,
        w: p.w || 58,
        h: p.h || 58,
        active: true,
        phase: Math.random() * Math.PI * 2
      }));
    }

    consume(amount) {
      if (this.charge < amount) {
        return false;
      }
      this.charge = Math.max(0, this.charge - amount);
      return true;
    }

    add(amount) {
      const prev = this.charge;
      this.charge = Math.min(this.maxCharge, this.charge + amount);
      return this.charge - prev;
    }

    getRatio() {
      return this.maxCharge > 0 ? this.charge / this.maxCharge : 0;
    }

    isLow() {
      return this.charge <= this.lowThreshold;
    }

    update(dt, player, audio, spawnParticles) {
      let chargingOnPad = false;

      // Collectible battery cells
      for (let i = 0; i < this.cells.length; i++) {
        const cell = this.cells[i];
        if (cell.collected) continue;
        cell.phase += dt * 3.5;

        if (global.Collision.circleCircle(player.x, player.y, player.radius + 4, cell.x, cell.y, cell.radius)) {
          cell.collected = true;
          this.add(cell.amount);
          if (audio) audio.playBatteryPickup();
          if (spawnParticles) spawnParticles(cell.x, cell.y, '#38bdf8', 12);
        }
      }

      // Recharge stations
      for (let i = 0; i < this.pads.length; i++) {
        const pad = this.pads[i];
        pad.phase += dt * 2.8;
        if (global.Collision.circleRect(player.x, player.y, player.radius * 0.5, pad)) {
          if (this.charge < this.maxCharge) {
            this.add(this.padRate * dt);
            chargingOnPad = true;
          }
        }
      }

      return chargingOnPad;
    }

    draw(ctx, time) {
      // Recharge pads
      for (let i = 0; i < this.pads.length; i++) {
        const p = this.pads[i];
        const pulse = 0.5 + 0.5 * Math.sin(time * 3.2 + p.phase);

        ctx.save();
        ctx.fillStyle = `rgba(14, 165, 233, ${0.12 + pulse * 0.08})`;
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.55 + pulse * 0.35})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, p.w, p.h, 8);
        ctx.fill();
        ctx.stroke();

        // Corner brackets & lightning bolt icon
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        ctx.fillStyle = `rgba(125, 211, 252, ${0.65 + pulse * 0.35})`;
        ctx.beginPath();
        ctx.moveTo(cx + 2, cy - 12);
        ctx.lineTo(cx - 8, cy + 1);
        ctx.lineTo(cx - 1, cy + 1);
        ctx.lineTo(cx - 3, cy + 12);
        ctx.lineTo(cx + 8, cy - 1);
        ctx.lineTo(cx + 1, cy - 1);
        ctx.closePath();
        ctx.fill();

        ctx.font = 'bold 9px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(186, 230, 253, 0.78)';
        ctx.fillText('CHG', cx, p.y + p.h - 5);
        ctx.restore();
      }

      // Collectible battery cells
      for (let i = 0; i < this.cells.length; i++) {
        const c = this.cells[i];
        if (c.collected) continue;
        const bob = Math.sin(c.phase) * 3;
        const y = c.y + bob;

        ctx.save();
        // Outer glow
        const grad = ctx.createRadialGradient(c.x, y, 2, c.x, y, 20);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(c.x, y, 20, 0, Math.PI * 2);
        ctx.fill();

        // Battery body
        ctx.fillStyle = '#0f2537';
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(c.x - 9, y - 11, 18, 22, 3);
        ctx.fill();
        ctx.stroke();

        // Top terminal cap
        ctx.fillStyle = '#bae6fd';
        ctx.fillRect(c.x - 4, y - 14, 8, 3);

        // Energy bars
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(c.x - 5, y - 6, 10, 4);
        ctx.fillRect(c.x - 5, y, 10, 4);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(c.x - 5, y + 6, 10, 3);
        ctx.restore();
      }
    }
  }

  global.BatterySystem = BatterySystem;
})(window);
