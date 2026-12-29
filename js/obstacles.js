/**
 * obstacles.js
 * Walls, solenoid-controlled gates, laser barriers, electric floor tiles, and patrol drones.
 */
(function (global) {
  'use strict';

  class Obstacles {
    constructor() {
      this.walls = [];
      this.gates = [];
      this.lasers = [];
      this.shockTiles = [];
      this.drones = [];
    }

    reset(levelData) {
      this.walls = (levelData.walls || []).map((w) => ({
        x: w.x,
        y: w.y,
        w: w.w,
        h: w.h
      }));

      this.gates = (levelData.gates || []).map((g) => ({
        id: g.id,
        x: g.x,
        y: g.y,
        w: g.w,
        h: g.h,
        openWhen: g.openWhen || [], // solenoid IDs or pinlock IDs
        openProgress: 0, // 0 closed, 1 open
        isOpen: false,
        color: g.color || '#38bdf8'
      }));

      this.lasers = (levelData.lasers || []).map((l) => ({
        id: l.id,
        x: l.x,
        y: l.y,
        w: l.w,
        h: l.h,
        disableWhen: l.disableWhen || [], // solenoid IDs
        active: true,
        phase: Math.random() * Math.PI * 2
      }));

      this.shockTiles = (levelData.shockTiles || []).map((t) => ({
        x: t.x,
        y: t.y,
        w: t.w,
        h: t.h,
        cycle: t.cycle || 3.0,
        activeDuration: t.activeDuration || 1.25,
        offset: t.offset || 0,
        timer: t.offset || 0,
        state: 'idle' // 'idle' | 'warn' | 'active'
      }));

      this.drones = (levelData.drones || []).map((d) => ({
        x: d.path[0].x,
        y: d.path[0].y,
        radius: d.radius || 15,
        speed: d.speed || 110,
        path: d.path,
        targetIdx: d.path.length > 1 ? 1 : 0,
        angle: 0,
        pulse: Math.random() * Math.PI * 2
      }));
    }

    _areRequirementsMet(reqIds, solenoids, pinLock, ballast = null) {
      if (!reqIds || reqIds.length === 0) return false;
      for (let i = 0; i < reqIds.length; i++) {
        const id = reqIds[i];
        if (pinLock && pinLock.id === id) {
          if (!pinLock.unlocked) return false;
          continue;
        }
        if (ballast && ballast.id === id) {
          if (!ballast.engaged) return false;
          continue;
        }
        const sol = solenoids.find((s) => s.id === id);
        if (!sol || !sol.powered) return false;
      }
      return true;
    }

    update(dt, solenoids, pinLock, ballast = null) {
      // Gates
      for (let i = 0; i < this.gates.length; i++) {
        const g = this.gates[i];
        g.isOpen = this._areRequirementsMet(g.openWhen, solenoids, pinLock, ballast);
        const target = g.isOpen ? 1 : 0;
        g.openProgress += (target - g.openProgress) * Math.min(1, dt * 8);
      }

      // Lasers
      for (let i = 0; i < this.lasers.length; i++) {
        const l = this.lasers[i];
        l.phase += dt * 14;
        const disabled = this._areRequirementsMet(l.disableWhen, solenoids, pinLock, ballast);
        l.active = !disabled;
      }

      // Shock tiles
      for (let i = 0; i < this.shockTiles.length; i++) {
        const t = this.shockTiles[i];
        t.timer = (t.timer + dt) % t.cycle;
        const warnStart = Math.max(0, t.cycle - t.activeDuration - 0.6);
        const activeStart = t.cycle - t.activeDuration;
        if (t.timer >= activeStart) {
          t.state = 'active';
        } else if (t.timer >= warnStart) {
          t.state = 'warn';
        } else {
          t.state = 'idle';
        }
      }

      // Patrol drones
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i];
        d.pulse += dt * 6;
        if (d.path.length < 2) continue;
        const target = d.path[d.targetIdx];
        const dx = target.x - d.x;
        const dy = target.y - d.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 4) {
          d.targetIdx = (d.targetIdx + 1) % d.path.length;
        } else {
          d.x += (dx / dist) * d.speed * dt;
          d.y += (dy / dist) * d.speed * dt;
          d.angle = Math.atan2(dy, dx);
        }
      }
    }

    /**
     * Resolves player collision against static walls and closed gates.
     */
    resolveSolids(player, width, height) {
      const pos = { x: player.x, y: player.y };

      for (let i = 0; i < this.walls.length; i++) {
        global.Collision.resolveCircleRect(pos, player.radius, this.walls[i]);
      }

      for (let i = 0; i < this.gates.length; i++) {
        const g = this.gates[i];
        if (g.openProgress < 0.72) {
          global.Collision.resolveCircleRect(pos, player.radius, g);
        }
      }

      global.Collision.clampCircleToBounds(pos, player.radius, width, height);
      player.x = pos.x;
      player.y = pos.y;
    }

    /**
     * Returns hazard damage source info if player touches an active hazard, or null.
     */
    checkHazards(player) {
      // Lasers
      for (let i = 0; i < this.lasers.length; i++) {
        const l = this.lasers[i];
        if (l.active && global.Collision.circleRect(player.x, player.y, player.radius - 2, l)) {
          return { x: l.x + l.w / 2, y: l.y + l.h / 2, reason: 'Laser barrier breach.' };
        }
      }

      // Active shock tiles
      for (let i = 0; i < this.shockTiles.length; i++) {
        const t = this.shockTiles[i];
        if (t.state === 'active' && global.Collision.circleRect(player.x, player.y, player.radius * 0.4, t)) {
          return { x: t.x + t.w / 2, y: t.y + t.h / 2, reason: 'Electrocuted by floor relay.' };
        }
      }

      // Patrol drones
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i];
        if (global.Collision.circleCircle(player.x, player.y, player.radius - 2, d.x, d.y, d.radius - 2)) {
          return { x: d.x, y: d.y, reason: 'Intercepted by security drone.' };
        }
      }

      return null;
    }

    draw(ctx, time) {
      // Shock floor tiles (under entities)
      for (let i = 0; i < this.shockTiles.length; i++) {
        const t = this.shockTiles[i];
        ctx.save();
        if (t.state === 'active') {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
          ctx.strokeStyle = '#f87171';
        } else if (t.state === 'warn') {
          const blink = 0.5 + 0.5 * Math.sin(time * 22);
          ctx.fillStyle = `rgba(245, 158, 11, ${0.12 + blink * 0.16})`;
          ctx.strokeStyle = '#fbbf24';
        } else {
          ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
          ctx.strokeStyle = '#334155';
        }
        ctx.lineWidth = 2;
        ctx.fillRect(t.x, t.y, t.w, t.h);
        ctx.strokeRect(t.x, t.y, t.w, t.h);

        // Diagonal hazard bars
        ctx.strokeStyle =
          t.state === 'active'
            ? 'rgba(252, 165, 165, 0.7)'
            : t.state === 'warn'
              ? 'rgba(253, 224, 71, 0.45)'
              : 'rgba(100, 116, 139, 0.2)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(t.x + 8, t.y + t.h - 8);
        ctx.lineTo(t.x + t.w - 8, t.y + 8);
        ctx.moveTo(t.x + 8, t.y + 8);
        ctx.lineTo(t.x + t.w - 8, t.y + t.h - 8);
        ctx.stroke();
        ctx.restore();
      }

      // Walls
      for (let i = 0; i < this.walls.length; i++) {
        const w = this.walls[i];
        ctx.save();
        ctx.fillStyle = '#1b2838';
        ctx.strokeStyle = '#334b66';
        ctx.lineWidth = 2;
        ctx.fillRect(w.x, w.y, w.w, w.h);
        ctx.strokeRect(w.x, w.y, w.w, w.h);

        // Subtle metallic bevel top line
        ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
        ctx.fillRect(w.x + 2, w.y + 2, Math.max(0, w.w - 4), Math.min(6, w.h - 2));
        ctx.restore();
      }

      // Magnetic gates
      for (let i = 0; i < this.gates.length; i++) {
        const g = this.gates[i];
        ctx.save();
        const isHorizontal = g.w >= g.h;
        if (g.openProgress > 0.02) {
          ctx.strokeStyle = 'rgba(34, 197, 94, 0.35)';
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(g.x, g.y, g.w, g.h);
          ctx.setLineDash([]);
        }
        const shrink = g.openProgress;
        if (shrink < 0.98) {
          const drawW = isHorizontal ? g.w * (1 - shrink) : g.w;
          const drawH = isHorizontal ? g.h : g.h * (1 - shrink);
          ctx.fillStyle = g.isOpen ? 'rgba(34, 197, 94, 0.65)' : '#334155';
          ctx.strokeStyle = g.isOpen ? '#4ade80' : g.color;
          ctx.lineWidth = 2;
          ctx.fillRect(g.x, g.y, drawW, drawH);
          ctx.strokeRect(g.x, g.y, drawW, drawH);

          // Stripe accents
          if (!g.isOpen) {
            ctx.fillStyle = '#fbbf24';
            if (isHorizontal) {
              for (let sx = g.x + 6; sx < g.x + drawW - 8; sx += 16) {
                ctx.fillRect(sx, g.y + g.h / 2 - 2, 8, 4);
              }
            } else {
              for (let sy = g.y + 6; sy < g.y + drawH - 8; sy += 16) {
                ctx.fillRect(g.x + g.w / 2 - 2, sy, 4, 8);
              }
            }
          }
        }
        ctx.restore();
      }

      // Laser barriers
      for (let i = 0; i < this.lasers.length; i++) {
        const l = this.lasers[i];
        const isHorizontal = l.w >= l.h;
        ctx.save();

        // Emitter caps
        ctx.fillStyle = '#334155';
        if (isHorizontal) {
          ctx.fillRect(l.x - 4, l.y - 4, 8, l.h + 8);
          ctx.fillRect(l.x + l.w - 4, l.y - 4, 8, l.h + 8);
        } else {
          ctx.fillRect(l.x - 4, l.y - 4, l.w + 8, 8);
          ctx.fillRect(l.x - 4, l.y + l.h - 4, l.w + 8, 8);
        }

        if (l.active) {
          const glow = 0.65 + 0.35 * Math.sin(l.phase);
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 12;
          ctx.fillStyle = `rgba(239, 68, 68, ${glow})`;
          ctx.fillRect(l.x, l.y, l.w, l.h);
          ctx.fillStyle = 'rgba(254, 226, 226, 0.9)';
          if (isHorizontal) {
            ctx.fillRect(l.x, l.y + l.h / 2 - 1, l.w, 2);
          } else {
            ctx.fillRect(l.x + l.w / 2 - 1, l.y, 2, l.h);
          }
        }
        ctx.restore();
      }

      // Patrol drones
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i];
        const p = 0.5 + 0.5 * Math.sin(d.pulse);
        ctx.save();
        ctx.translate(d.x, d.y);

        // Danger ring
        ctx.fillStyle = `rgba(239, 68, 68, ${0.14 + p * 0.1})`;
        ctx.beginPath();
        ctx.arc(0, 0, d.radius + 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(d.angle);
        // Body
        ctx.fillStyle = '#1f2937';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Spinning blades / bumpers
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-d.radius + 3, 0);
        ctx.lineTo(d.radius - 3, 0);
        ctx.stroke();

        // Glowing sensor eye
        ctx.fillStyle = '#f87171';
        ctx.beginPath();
        ctx.arc(d.radius * 0.45, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  global.Obstacles = Obstacles;
})(window);
