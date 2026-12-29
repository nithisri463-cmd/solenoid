/**
 * player.js
 * Playable technician/unit with smooth acceleration, dash, knockback, and canvas rendering.
 */
(function (global) {
  'use strict';

  class Player {
    constructor(x = 80, y = 270) {
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.radius = 14;
      this.angle = 0;
      this.maxSpeed = 215;
      this.accel = 1600;
      this.friction = 12;
      this.dashSpeed = 520;
      this.dashTimer = 0;
      this.dashCooldown = 0;
      this.pulseCooldown = 0;
      this.hp = 3;
      this.maxHp = 3;
      this.invulnTimer = 0;
      this.walkPhase = 0;
    }

    reset(x, y, maxHp = 3) {
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.angle = 0;
      this.dashTimer = 0;
      this.dashCooldown = 0;
      this.pulseCooldown = 0;
      this.maxHp = maxHp;
      this.hp = maxHp;
      this.invulnTimer = 0;
      this.walkPhase = 0;
    }

    startDash(moveVec) {
      if (this.dashCooldown > 0 || this.dashTimer > 0) return false;
      const dx = moveVec.x !== 0 || moveVec.y !== 0 ? moveVec.x : Math.cos(this.angle);
      const dy = moveVec.x !== 0 || moveVec.y !== 0 ? moveVec.y : Math.sin(this.angle);
      const len = Math.hypot(dx, dy) || 1;
      this.vx = (dx / len) * this.dashSpeed;
      this.vy = (dy / len) * this.dashSpeed;
      this.dashTimer = 0.14;
      this.dashCooldown = 0.45;
      this.invulnTimer = Math.max(this.invulnTimer, 0.16);
      return true;
    }

    takeDamage(sourceX, sourceY) {
      if (this.invulnTimer > 0) return false;
      this.hp = Math.max(0, this.hp - 1);
      this.invulnTimer = 1.15;

      // Knockback away from hazard
      const dx = this.x - sourceX;
      const dy = this.y - sourceY;
      const len = Math.hypot(dx, dy) || 1;
      this.vx = (dx / len) * 280;
      this.vy = (dy / len) * 280;
      return true;
    }

    update(dt, moveVec) {
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
      if (this.pulseCooldown > 0) this.pulseCooldown = Math.max(0, this.pulseCooldown - dt);

      if (this.dashTimer > 0) {
        this.dashTimer = Math.max(0, this.dashTimer - dt);
      } else {
        this.vx += moveVec.x * this.accel * dt;
        this.vy += moveVec.y * this.accel * dt;

        // Damping
        const damp = Math.exp(-this.friction * dt);
        this.vx *= damp;
        this.vy *= damp;

        // Clamp regular speed
        const speed = Math.hypot(this.vx, this.vy);
        if (speed > this.maxSpeed) {
          this.vx = (this.vx / speed) * this.maxSpeed;
          this.vy = (this.vy / speed) * this.maxSpeed;
        }
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      const speedNow = Math.hypot(this.vx, this.vy);
      if (speedNow > 12) {
        this.angle = Math.atan2(this.vy, this.vx);
        this.walkPhase += dt * (speedNow * 0.06);
      }
    }

    draw(ctx, batteryRatio) {
      if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 18) % 2 === 0) {
        ctx.save();
        ctx.globalAlpha = 0.4;
      } else {
        ctx.save();
      }

      ctx.translate(this.x, this.y);

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 8, this.radius * 0.9, this.radius * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(this.angle);

      // Dash trail aura
      if (this.dashTimer > 0) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.beginPath();
        ctx.ellipse(-8, 0, this.radius * 1.4, this.radius * 0.95, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rear battery pack
      ctx.fillStyle = '#0f2537';
      ctx.strokeStyle = batteryRatio <= 0.25 ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-this.radius - 4, -8, 8, 16, 3);
      ctx.fill();
      ctx.stroke();

      // Chassis body
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Visor glow
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.roundRect(3, -7, 8, 14, 4);
      ctx.fill();

      // Front solenoid emitter prongs
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(this.radius - 2, -5);
      ctx.lineTo(this.radius + 5, -5);
      ctx.moveTo(this.radius - 2, 5);
      ctx.lineTo(this.radius + 5, 5);
      ctx.stroke();

      // Inner coil indicator LED
      ctx.fillStyle = batteryRatio <= 0.25 ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(-3, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  global.Player = Player;
})(window);
