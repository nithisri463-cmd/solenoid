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

  /**
   * Individual mechanical node (Node A or Node B) of the Main Chamber-Ballast Solenoid.
   * Contains: mechanical chamber, sliding magnetic plunger, activation indication,
   * connection line to the main chamber, and active/inactive state.
   */
  class BallastNode {
    constructor(data) {
      this.id = data.id;
      this.label = data.label || 'NODE';
      this.x = data.x;
      this.y = data.y;
      this.w = data.w || 52;
      this.h = data.h || 42;
      this.radius = 28; // Hit/hover radius
      this.active = Boolean(data.active);
      this.toggleable = data.toggleable !== undefined ? data.toggleable : true;
      this.plungerPos = this.active ? 1 : 0; // 0 = retracted (inactive), 1 = extended/locked (active)
      this.cooldownDuration = data.cooldownDuration || 0.75;
      this.cooldownTimer = 0;
      this.flashTimer = 0;
      this.flashDuration = 0.5;
      this.phase = Math.random() * Math.PI * 2;
    }

    isOnCooldown() {
      return this.cooldownTimer > 0;
    }

    toggle() {
      if (this.cooldownTimer > 0) {
        return false;
      }
      if (this.active && !this.toggleable) {
        this.flashTimer = 0.25;
        return false;
      }
      this.active = !this.active;
      this.cooldownTimer = this.cooldownDuration;
      this.flashTimer = this.flashDuration;
      return true;
    }

    update(dt) {
      this.phase += dt * (this.active ? 7 : 2);
      const target = this.active ? 1 : 0;
      this.plungerPos += (target - this.plungerPos) * Math.min(1, dt * 12);
      if (this.cooldownTimer > 0) {
        this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
      }
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - dt);
      }
    }

    drawConnectionLine(ctx, chamberX, chamberY, time) {
      ctx.save();
      ctx.strokeStyle = this.active
        ? 'rgba(34, 211, 238, 0.85)'
        : 'rgba(100, 116, 139, 0.38)';
      ctx.lineWidth = this.active ? 3 : 2;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = this.active ? -time * 36 : 0;
      ctx.beginPath();
      ctx.moveTo(this.x, this.y - this.h / 2);
      ctx.lineTo(this.x, chamberY + 18);
      ctx.lineTo(chamberX, chamberY + 18);
      ctx.lineTo(chamberX, chamberY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Conduit junction dot
      ctx.fillStyle = this.active ? '#22d3ee' : '#475569';
      ctx.beginPath();
      ctx.arc(this.x, chamberY + 18, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    draw(ctx, playerNear) {
      const pulse = 0.5 + 0.5 * Math.sin(this.phase);
      const left = this.x - this.w / 2;
      const top = this.y - this.h / 2;

      ctx.save();

      // Proximity interaction hint ring
      if (playerNear) {
        ctx.strokeStyle = this.active
          ? `rgba(34, 211, 238, ${0.4 + pulse * 0.35})`
          : `rgba(245, 158, 11, ${0.45 + pulse * 0.4})`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.roundRect(left - 6, top - 6, this.w + 12, this.h + 12, 10);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Active glow halo & successful activation shockwave ring
      if (this.active || this.flashTimer > 0) {
        const aura = ctx.createRadialGradient(this.x, this.y, 4, this.x, this.y, 38);
        aura.addColorStop(0, this.active ? 'rgba(34, 211, 238, 0.34)' : 'rgba(245, 158, 11, 0.26)');
        aura.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(this.x, this.y, 38, 0, Math.PI * 2);
        ctx.fill();
      }

      if (this.flashTimer > 0) {
        const prog = 1 - this.flashTimer / this.flashDuration;
        const ringR = 24 + prog * 34;
        const ringA = Math.max(0, 1 - prog) * 0.85;
        ctx.strokeStyle = this.active
          ? `rgba(74, 222, 128, ${ringA})`
          : `rgba(251, 191, 36, ${ringA})`;
        ctx.lineWidth = 3 * (1 - prog) + 1;
        ctx.beginPath();
        ctx.arc(this.x, this.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 1. Mechanical chamber housing
      ctx.fillStyle = '#111e2d';
      ctx.strokeStyle = this.active ? '#22d3ee' : '#64748b';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(left, top, this.w, this.h, 6);
      ctx.fill();
      ctx.stroke();

      // Chamber copper coil windings
      ctx.strokeStyle = this.active ? '#38bdf8' : '#b45309';
      ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        const wy = this.y + i * 7;
        ctx.beginPath();
        ctx.moveTo(left + 7, wy);
        ctx.lineTo(left + this.w - 7, wy);
        ctx.stroke();
      }

      // 2. Magnetic plunger bore & animated sliding plunger
      ctx.fillStyle = '#070f18';
      ctx.fillRect(this.x - 7, top + 4, 14, this.h - 8);

      const travel = this.plungerPos * 12; // Slides upward toward connection line when active
      const plungerY = this.y + 4 - travel;
      ctx.fillStyle = this.active ? '#e0f2fe' : '#94a3b8';
      ctx.strokeStyle = this.active ? '#0ea5e9' : '#475569';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(this.x - 4, plungerY - 8, 8, 18, 2);
      ctx.fill();
      ctx.stroke();

      // Magnetic plunger tip cap
      ctx.fillStyle = this.active ? '#22d3ee' : '#f59e0b';
      ctx.fillRect(this.x - 5, plungerY - 10, 10, 4);

      // 3. Activation indicator LED & status badge
      const ledColor = this.active ? '#4ade80' : '#f59e0b';
      ctx.fillStyle = ledColor;
      ctx.beginPath();
      ctx.arc(left + this.w - 8, top + 8, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Label & state text
      ctx.font = 'bold 9px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = this.active ? '#a5f3fc' : '#cbd5e1';
      ctx.fillText(this.label, this.x, top + this.h + 12);

      ctx.font = '8px Consolas, monospace';
      ctx.fillStyle = this.active ? '#4ade80' : '#fbbf24';
      ctx.fillText(this.active ? 'ACTIVE' : 'INACTIVE', this.x, top + this.h + 21);

      // Cooldown recharge bar
      if (this.cooldownTimer > 0) {
        const ratio = Math.min(1, this.cooldownTimer / this.cooldownDuration);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(this.x - 18, top + this.h + 24, 36, 3);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(this.x - 18, top + this.h + 24, 36 * (1 - ratio), 3);
      }

      if (playerNear) {
        ctx.font = 'bold 9px Consolas, monospace';
        ctx.fillStyle = this.cooldownTimer > 0 ? '#94a3b8' : '#e0f2fe';
        ctx.fillText(this.cooldownTimer > 0 ? 'COOLING...' : '[SPACE / CLICK]', this.x, top - 8);
      }

      ctx.restore();
    }
  }

  /**
   * Main Chamber-Ballast Solenoid assembly combining Node A, Node B,
   * and the central pressurized ballast chamber.
   */
  class ChamberBallastSolenoid {
    constructor(data) {
      this.id = data.id || 'ballastMain';
      this.x = data.x;
      this.y = data.y;
      this.w = data.w || 74;
      this.h = data.h || 48;
      this.targets = data.targets || ['mainLock'];
      this.nodeA = new BallastNode(Object.assign({ id: `${this.id}_A`, label: 'NODE A' }, data.nodeA));
      this.nodeB = new BallastNode(Object.assign({ id: `${this.id}_B`, label: 'NODE B' }, data.nodeB));
      this.ballastLevel = 0; // 0..1 pressure/ballast equalization
      this.engaged = false;
    }

    getNodes() {
      return [this.nodeA, this.nodeB];
    }

    hitByPulse(pulse) {
      const nodes = this.getNodes();
      const changed = [];
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (pulse.hitIds.has(node.id)) continue;
        const d = global.Collision.distance(pulse.x, pulse.y, node.x, node.y);
        if (d <= pulse.radius + node.radius) {
          pulse.hitIds.add(node.id);
          if (node.toggle()) {
            changed.push(node);
          }
        }
      }
      return changed;
    }

    update(dt) {
      this.nodeA.update(dt);
      this.nodeB.update(dt);
      const bothActive = this.nodeA.active && this.nodeB.active;
      const target = bothActive ? 1 : 0;
      this.ballastLevel += (target - this.ballastLevel) * Math.min(1, dt * 4.5);
      this.engaged = bothActive;
    }

    draw(ctx, player, time) {
      // Connection lines from Node A & Node B into the main ballast chamber
      this.nodeA.drawConnectionLine(ctx, this.x, this.y, time);
      this.nodeB.drawConnectionLine(ctx, this.x, this.y, time);

      // Central Main Chamber-Ballast tank
      const left = this.x - this.w / 2;
      const top = this.y - this.h / 2;
      ctx.save();
      ctx.fillStyle = '#0c1a29';
      ctx.strokeStyle = this.engaged ? '#22c55e' : '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(left, top, this.w, this.h, 8);
      ctx.fill();
      ctx.stroke();

      // Internal ballast fluid level gauge
      const fillH = (this.h - 16) * this.ballastLevel;
      if (fillH > 1) {
        ctx.fillStyle = this.engaged ? 'rgba(34, 197, 94, 0.35)' : 'rgba(56, 189, 248, 0.32)';
        ctx.fillRect(left + 6, top + this.h - 8 - fillH, this.w - 12, fillH);
      }

      // Header & status readout
      ctx.font = 'bold 8px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#93c5fd';
      ctx.fillText('CHAMBER BALLAST', this.x, top + 12);

      ctx.font = 'bold 10px Consolas, monospace';
      ctx.fillStyle = this.engaged ? '#4ade80' : '#fbbf24';
      const activeCount = (this.nodeA.active ? 1 : 0) + (this.nodeB.active ? 1 : 0);
      ctx.fillText(this.engaged ? 'ENGAGED' : `NODES ${activeCount}/2`, this.x, top + 29);

      // Pressure indicator bar
      ctx.fillStyle = '#071019';
      ctx.fillRect(left + 10, top + this.h - 11, this.w - 20, 4);
      ctx.fillStyle = this.engaged ? '#4ade80' : '#38bdf8';
      ctx.fillRect(left + 10, top + this.h - 11, (this.w - 20) * this.ballastLevel, 4);
      ctx.restore();

      // Draw Node A and Node B
      const nearA = player
        ? global.Collision.distance(player.x, player.y, this.nodeA.x, this.nodeA.y) <= 125
        : false;
      const nearB = player
        ? global.Collision.distance(player.x, player.y, this.nodeB.x, this.nodeB.y) <= 125
        : false;
      this.nodeA.draw(ctx, nearA);
      this.nodeB.draw(ctx, nearB);
    }
  }

  global.MagneticPulse = MagneticPulse;
  global.Solenoid = Solenoid;
  global.BallastNode = BallastNode;
  global.ChamberBallastSolenoid = ChamberBallastSolenoid;
})(window);
