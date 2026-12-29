/**
 * player.js
 * Controllable mechanical underwater diver with smooth movement,
 * idle & propulsion animations, thruster wake bubbles, and boundary clamping.
 */
(function (global) {
  'use strict';

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  class Player {
    constructor(x = 80, y = 270) {
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.radius = 14;
      this.angle = 0;
      this.maxSpeed = 215;
      this.accel = 1750;
      this.friction = 10.5;
      this.dashSpeed = 520;
      this.dashTimer = 0;
      this.dashCooldown = 0;
      this.pulseCooldown = 0;
      this.hp = 3;
      this.maxHp = 3;
      this.invulnTimer = 0;

      // Animation state
      this.idleTime = 0;
      this.walkPhase = 0;
      this.propPhase = 0;
      this.isMoving = false;
      this.moveIntensity = 0;
      this.bubbleTimer = 0;
      this.wakeBubbles = [];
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
      this.idleTime = 0;
      this.walkPhase = 0;
      this.propPhase = 0;
      this.isMoving = false;
      this.moveIntensity = 0;
      this.bubbleTimer = 0;
      this.wakeBubbles = [];
    }

    startDash(moveVec) {
      if (this.dashCooldown > 0 || this.dashTimer > 0) return false;
      const dx = moveVec.x !== 0 || moveVec.y !== 0 ? moveVec.x : Math.cos(this.angle);
      const dy = moveVec.x !== 0 || moveVec.y !== 0 ? moveVec.y : Math.sin(this.angle);
      const len = Math.hypot(dx, dy) || 1;
      this.vx = (dx / len) * this.dashSpeed;
      this.vy = (dy / len) * this.dashSpeed;
      this.angle = Math.atan2(dy, dx);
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

    /**
     * Ensures the diver remains strictly within the playable arena bounds.
     */
    constrainToBounds(width, height, margin = 0) {
      const minX = margin + this.radius;
      const maxX = width - margin - this.radius;
      const minY = margin + this.radius;
      const maxY = height - margin - this.radius;

      if (this.x < minX) {
        this.x = minX;
        if (this.vx < 0) this.vx = 0;
      } else if (this.x > maxX) {
        this.x = maxX;
        if (this.vx > 0) this.vx = 0;
      }

      if (this.y < minY) {
        this.y = minY;
        if (this.vy < 0) this.vy = 0;
      } else if (this.y > maxY) {
        this.y = maxY;
        if (this.vy > 0) this.vy = 0;
      }
    }

    _spawnWakeBubble(isThrust) {
      if (this.wakeBubbles.length >= 18) {
        this.wakeBubbles.shift();
      }
      const backX = this.x - Math.cos(this.angle) * (this.radius + 6);
      const backY = this.y - Math.sin(this.angle) * (this.radius + 6);
      this.wakeBubbles.push({
        x: (isThrust ? backX : this.x) + (Math.random() - 0.5) * 6,
        y: (isThrust ? backY : this.y - 6) + (Math.random() - 0.5) * 6,
        vx: isThrust ? -Math.cos(this.angle) * (25 + Math.random() * 25) : (Math.random() - 0.5) * 8,
        vy: -(18 + Math.random() * 22),
        r: isThrust ? 1.5 + Math.random() * 2.2 : 1.2 + Math.random() * 1.5,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9
      });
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

        // Smooth underwater drag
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
      this.moveIntensity = Math.min(1, speedNow / this.maxSpeed);
      this.isMoving = speedNow > 14;
      this.idleTime += dt;

      // Smoothly interpolate facing angle toward velocity
      if (this.isMoving) {
        const targetAngle = Math.atan2(this.vy, this.vx);
        const diff = normalizeAngle(targetAngle - this.angle);
        this.angle = normalizeAngle(this.angle + diff * Math.min(1, dt * 14));
        this.walkPhase += dt * (4 + this.moveIntensity * 9);
      }

      // Propeller spins slowly when idle, fast when moving
      this.propPhase += dt * (3 + this.moveIntensity * 22);

      // Periodic wake / breather bubbles
      this.bubbleTimer -= dt;
      const interval = this.dashTimer > 0 ? 0.035 : this.isMoving ? 0.09 : 0.48;
      if (this.bubbleTimer <= 0) {
        this.bubbleTimer = interval;
        this._spawnWakeBubble(this.isMoving || this.dashTimer > 0);
      }

      for (let i = this.wakeBubbles.length - 1; i >= 0; i--) {
        const b = this.wakeBubbles[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.vx *= 0.95;
        b.life -= dt;
        if (b.life <= 0) {
          this.wakeBubbles.splice(i, 1);
        }
      }
    }

    draw(ctx, batteryRatio) {
      // World-space thruster wake & breather bubbles
      for (let i = 0; i < this.wakeBubbles.length; i++) {
        const b = this.wakeBubbles[i];
        const alpha = Math.max(0, b.life / b.maxLife) * 0.65;
        ctx.save();
        ctx.strokeStyle = `rgba(186, 230, 253, ${alpha})`;
        ctx.fillStyle = `rgba(56, 189, 248, ${alpha * 0.25})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 18) % 2 === 0) {
        ctx.globalAlpha = 0.4;
      }

      // Idle buoyancy hover offset (stronger when stationary, subtle when moving)
      const hoverAmp = (1 - this.moveIntensity * 0.65) * 2.2;
      const hoverY = Math.sin(this.idleTime * 2.8) * hoverAmp;

      ctx.translate(this.x, this.y + hoverY);

      // Soft seabed shadow (stays grounded below hover)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.ellipse(0, 10 - hoverY * 0.5, this.radius * 0.95, this.radius * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(this.angle);

      // Dash trail aura
      if (this.dashTimer > 0) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.38)';
        ctx.beginPath();
        ctx.ellipse(-10, 0, this.radius * 1.55, this.radius * 1.0, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Thruster jet flame / hydro-plume when moving
      if (this.moveIntensity > 0.08 || this.dashTimer > 0) {
        const jetLen = 8 + this.moveIntensity * 12 + (this.dashTimer > 0 ? 10 : 0);
        const flicker = 0.8 + 0.2 * Math.sin(this.propPhase * 1.7);
        const grad = ctx.createLinearGradient(-this.radius - 4, 0, -this.radius - 4 - jetLen, 0);
        grad.addColorStop(0, `rgba(165, 243, 252, ${0.85 * flicker})`);
        grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-this.radius - 5, -4);
        ctx.lineTo(-this.radius - 5 - jetLen * flicker, 0);
        ctx.lineTo(-this.radius - 5, 4);
        ctx.closePath();
        ctx.fill();
      }

      // Articulated lateral stabilizer fins (oscillate with movement / idle)
      const finSweep = this.isMoving
        ? Math.sin(this.walkPhase) * 0.28 + this.moveIntensity * 0.22
        : Math.sin(this.idleTime * 2.4) * 0.12;
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.2;

      // Left fin
      ctx.save();
      ctx.translate(-2, -this.radius + 1);
      ctx.rotate(-0.45 - finSweep);
      ctx.beginPath();
      ctx.roundRect(-5, -5, 10, 5, 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Right fin
      ctx.save();
      ctx.translate(-2, this.radius - 1);
      ctx.rotate(0.45 + finSweep);
      ctx.beginPath();
      ctx.roundRect(-5, 0, 10, 5, 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Rear battery pack & thruster housing
      ctx.fillStyle = '#0f2537';
      ctx.strokeStyle = batteryRatio <= 0.25 ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-this.radius - 4, -8, 8, 16, 3);
      ctx.fill();
      ctx.stroke();

      // Spinning rear propeller blades
      const bladeSpan = 2 + Math.abs(Math.sin(this.propPhase)) * 7;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-this.radius - 6, -bladeSpan);
      ctx.lineTo(-this.radius - 6, bladeSpan);
      ctx.stroke();

      // Mechanical diver spherical pressure hull
      const hullGrad = ctx.createRadialGradient(-3, -3, 2, 0, 0, this.radius);
      hullGrad.addColorStop(0, '#f1f5f9');
      hullGrad.addColorStop(0.7, '#cbd5e1');
      hullGrad.addColorStop(1, '#64748b');
      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pulsing cyan diving visor
      const visorPulse = 0.78 + 0.22 * Math.sin(this.idleTime * 3.5);
      ctx.fillStyle = `rgba(14, 165, 233, ${visorPulse})`;
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(3, -7, 8, 14, 4);
      ctx.fill();
      ctx.stroke();

      // Front solenoid emitter prongs
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(this.radius - 2, -5);
      ctx.lineTo(this.radius + 5, -5);
      ctx.moveTo(this.radius - 2, 5);
      ctx.lineTo(this.radius + 5, 5);
      ctx.stroke();

      // Dorsal status / battery beacon LED
      const ledGlow = 0.6 + 0.4 * Math.sin(this.idleTime * 4.5);
      ctx.fillStyle = batteryRatio <= 0.25 ? '#ef4444' : `rgba(56, 224, 248, ${ledGlow})`;
      ctx.beginPath();
      ctx.arc(-3, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  global.Player = Player;
})(window);
