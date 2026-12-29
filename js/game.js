/**
 * game.js
 * Core simulation loop, state machine, circuit rendering, particles, and module orchestration.
 */
(function (global) {
  'use strict';

  const STATES = {
    MENU: 'MENU',
    LEVELS: 'LEVELS',
    INSTRUCTIONS: 'INSTRUCTIONS',
    SETTINGS: 'SETTINGS',
    CREDITS: 'CREDITS',
    PLAYING: 'PLAYING',
    PINLOCK: 'PINLOCK',
    PAUSED: 'PAUSED',
    LEVEL_COMPLETE: 'LEVEL_COMPLETE',
    GAME_OVER: 'GAME_OVER',
    VICTORY: 'VICTORY'
  };

  const MENU_STATES = new Set([
    STATES.MENU,
    STATES.LEVELS,
    STATES.INSTRUCTIONS,
    STATES.SETTINGS,
    STATES.CREDITS
  ]);

  const STORAGE_KEYS = {
    SETTINGS: 'solenoid_settings_v1',
    RECORDS: 'solenoid_records_v1'
  };

  function safeReadJson(key, fallback) {
    try {
      if (!global.localStorage) return fallback;
      const raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function safeWriteJson(key, value) {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(key, JSON.stringify(value));
    } catch (_err) {
      // Ignore storage failures (e.g., restricted file:// contexts)
    }
  }

  class Game {
    constructor(canvas) {
      if (!canvas) {
        throw new Error('Game requires a valid HTML5 canvas element.');
      }
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 960;
      this.height = 540;
      this.canvas.width = this.width;
      this.canvas.height = this.height;

      this.levels = global.LEVELS || [];
      this.audio = new global.AudioManager();
      this.input = new global.InputManager(this.canvas);
      this.battery = new global.BatterySystem(100);
      this.obstacles = new global.Obstacles();
      this.player = new global.Player(95, 270);
      this.ui = new global.UIController();

      this.solenoids = [];
      this.pulses = [];
      this.particles = [];
      this.abyssParticles = [];
      this.pinLock = null;
      this.exitZone = { x: 820, y: 220, w: 80, h: 100 };

      // Persisted settings & sector records
      const savedSettings = safeReadJson(STORAGE_KEYS.SETTINGS, {});
      this.settings = {
        muted: Boolean(savedSettings.muted),
        volume: typeof savedSettings.volume === 'number' ? savedSettings.volume : 1.0,
        particles: savedSettings.particles !== false,
        shake: savedSettings.shake !== false
      };
      this.bestTimes = safeReadJson(STORAGE_KEYS.RECORDS, {});
      this.audio.setMuted(this.settings.muted);
      this.audio.setVolume(this.settings.volume);
      this._initAbyssParticles();

      this.state = STATES.MENU;
      this.levelIndex = 0;
      this.levelTime = 0;
      this.totalTime = 0;
      this.globalTime = 0;
      this.shakeTimer = 0;
      this.shakeStrength = 0;
      this.toastText = '';
      this.toastTimer = 0;

      this.rafId = null;
      this.lastTimestamp = 0;
      this._running = false;

      this._bindUI();
      this._syncSettingsUI();
      this.loadLevel(0, false);
      this.ui.setOverlay(STATES.MENU);
      this.syncHud();
    }

    _initAbyssParticles() {
      this.abyssParticles = [];
      for (let i = 0; i < 42; i++) {
        this.abyssParticles.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          r: 1 + Math.random() * 2.8,
          vy: 12 + Math.random() * 26,
          vx: (Math.random() - 0.5) * 10,
          alpha: 0.16 + Math.random() * 0.42,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    _saveSettings() {
      this.settings.muted = this.audio.isMuted();
      this.settings.volume = this.audio.getVolume();
      safeWriteJson(STORAGE_KEYS.SETTINGS, this.settings);
    }

    _syncSettingsUI() {
      const recordCount = Object.keys(this.bestTimes).length;
      this.ui.syncSettings(
        this.settings,
        this.audio.isMuted(),
        this.audio.getVolume(),
        recordCount
      );
    }

    _recordLevelBest(index, timeSec) {
      const prev = this.bestTimes[index];
      if (prev === undefined || timeSec < prev) {
        this.bestTimes[index] = Math.floor(timeSec);
        safeWriteJson(STORAGE_KEYS.RECORDS, this.bestTimes);
        this._syncSettingsUI();
      }
    }

    _openMenuSubpanel(state) {
      this.audio.unlock();
      this.audio.playUiClick();
      if (state === STATES.LEVELS) {
        this.ui.renderLevelSelect(this.levels, this.bestTimes);
      } else if (state === STATES.SETTINGS) {
        this._syncSettingsUI();
      }
      this.state = state;
      this.ui.setOverlay(state);
    }

    _bindUI() {
      this.ui.bindActions({
        onStart: () => {
          this.audio.unlock();
          this.audio.playUiClick();
          this.totalTime = 0;
          this.loadLevel(0, true);
          this.canvas.focus();
        },
        onOpenLevels: () => this._openMenuSubpanel(STATES.LEVELS),
        onOpenInstructions: () => this._openMenuSubpanel(STATES.INSTRUCTIONS),
        onOpenSettings: () => this._openMenuSubpanel(STATES.SETTINGS),
        onOpenCredits: () => this._openMenuSubpanel(STATES.CREDITS),
        onSelectLevel: (idx) => {
          this.audio.unlock();
          this.audio.playUiClick();
          this.totalTime = 0;
          this.loadLevel(idx, true);
          this.canvas.focus();
        },
        onResume: () => {
          if (this.state === STATES.PAUSED) {
            this.audio.playUiClick();
            this.state = this.pinLock && this.pinLock.active ? STATES.PINLOCK : STATES.PLAYING;
            this.ui.setOverlay(this.state);
            this.canvas.focus();
          }
        },
        onTogglePause: () => {
          this.togglePause();
        },
        onRestart: () => {
          this.audio.unlock();
          this.audio.playUiClick();
          this.loadLevel(this.levelIndex, true);
          this.canvas.focus();
        },
        onNextLevel: () => {
          this.audio.unlock();
          this.audio.playUiClick();
          if (this.levelIndex + 1 < this.levels.length) {
            this.loadLevel(this.levelIndex + 1, true);
          } else {
            this.state = STATES.VICTORY;
            this.ui.setOverlay(STATES.VICTORY, {
              totalTime: this.totalTime,
              sectors: this.levels.length
            });
          }
          this.canvas.focus();
        },
        onMenu: () => {
          this.audio.unlock();
          this.audio.playUiClick();
          this.state = STATES.MENU;
          this.loadLevel(this.levelIndex, false);
          this.ui.setOverlay(STATES.MENU);
        },
        onToggleMute: () => {
          this.audio.unlock();
          this.audio.toggleMute();
          this._saveSettings();
          this._syncSettingsUI();
          if (!this.audio.isMuted()) {
            this.audio.playUiClick();
          }
        },
        onVolumeChange: (vol) => {
          this.audio.unlock();
          this.audio.setVolume(vol);
          if (vol > 0 && this.audio.isMuted()) {
            this.audio.setMuted(false);
          }
          this._saveSettings();
          this._syncSettingsUI();
        },
        onToggleParticles: () => {
          this.audio.unlock();
          this.settings.particles = !this.settings.particles;
          this._saveSettings();
          this._syncSettingsUI();
          this.audio.playUiClick();
        },
        onToggleShake: () => {
          this.audio.unlock();
          this.settings.shake = !this.settings.shake;
          this._saveSettings();
          this._syncSettingsUI();
          this.audio.playUiClick();
        },
        onResetRecords: () => {
          this.audio.unlock();
          this.bestTimes = {};
          safeWriteJson(STORAGE_KEYS.RECORDS, this.bestTimes);
          this.ui.renderLevelSelect(this.levels, this.bestTimes);
          this._syncSettingsUI();
          this.audio.playUiClick();
        }
      });
    }

    loadLevel(index, startPlaying = true) {
      const safeIdx = Math.max(0, Math.min(index, this.levels.length - 1));
      this.levelIndex = safeIdx;
      const data = this.levels[safeIdx];

      this.player.reset(data.spawn.x, data.spawn.y, data.maxHp || 3);
      this.battery.reset(100, data.startCharge, data.batteries, data.rechargePads);
      this.solenoids = (data.solenoids || []).map((s) => new global.Solenoid(s));
      this.pinLock = new global.PinLock(data.pinLock);
      this.obstacles.reset(data);
      this.exitZone = Object.assign({}, data.exit);
      this.pulses = [];
      this.particles = [];
      this.levelTime = 0;
      this.shakeTimer = 0;
      this.toastText = '';
      this.toastTimer = 0;
      this.input.clearTransient();

      if (startPlaying) {
        this.state = STATES.PLAYING;
        this.ui.setOverlay(STATES.PLAYING);
      } else {
        this.state = STATES.MENU;
      }
      this.syncHud();
    }

    togglePause() {
      if (this.state === STATES.PLAYING || this.state === STATES.PINLOCK) {
        this.state = STATES.PAUSED;
        this.ui.setOverlay(STATES.PAUSED);
      } else if (this.state === STATES.PAUSED) {
        this.state = this.pinLock && this.pinLock.active ? STATES.PINLOCK : STATES.PLAYING;
        this.ui.setOverlay(this.state);
      }
    }

    showToast(text, duration = 1.6) {
      this.toastText = text;
      this.toastTimer = duration;
    }

    triggerShake(strength = 6, duration = 0.22) {
      if (!this.settings.shake) return;
      this.shakeStrength = Math.max(this.shakeStrength, strength);
      this.shakeTimer = Math.max(this.shakeTimer, duration);
    }

    spawnParticles(x, y, color, count = 10) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 140;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0.35 + Math.random() * 0.28,
          maxLife: 0.63,
          size: 2 + Math.random() * 3,
          color
        });
      }
    }

    start() {
      if (this._running) return;
      this._running = true;
      this.lastTimestamp = performance.now();
      const tick = (now) => {
        if (!this._running) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
        this.lastTimestamp = now;
        this.update(dt);
        this.render();
        this.rafId = global.requestAnimationFrame(tick);
      };
      this.rafId = global.requestAnimationFrame(tick);
    }

    stop() {
      this._running = false;
      if (this.rafId !== null) {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    _handleGlobalShortcuts() {
      if (this.input.consumePress('KeyM')) {
        this.audio.unlock();
        this.audio.toggleMute();
        this._saveSettings();
        this._syncSettingsUI();
      }
      if (this.input.consumePress('KeyP')) {
        this.togglePause();
      }
      if (this.input.consumePress('KeyR') && (this.state === STATES.PLAYING || this.state === STATES.PAUSED || this.state === STATES.GAME_OVER)) {
        this.audio.unlock();
        this.loadLevel(this.levelIndex, true);
      }
      if (this.input.consumePress('Escape')) {
        if (this.state === STATES.PINLOCK) {
          this.pinLock.close();
          this.state = STATES.PLAYING;
        } else if (
          this.state === STATES.LEVELS ||
          this.state === STATES.INSTRUCTIONS ||
          this.state === STATES.SETTINGS ||
          this.state === STATES.CREDITS
        ) {
          this.audio.playUiClick();
          this.state = STATES.MENU;
          this.ui.setOverlay(STATES.MENU);
        } else if (this.state === STATES.PLAYING || this.state === STATES.PAUSED) {
          this.togglePause();
        }
      }
      if (this.state === STATES.MENU && this.input.consumePress(['Enter', 'Space'])) {
        this.audio.unlock();
        this.audio.playUiClick();
        this.totalTime = 0;
        this.loadLevel(0, true);
        this.canvas.focus();
      }
    }

    _updateAbyssParticles(dt) {
      if (!this.settings.particles) return;
      for (let i = 0; i < this.abyssParticles.length; i++) {
        const p = this.abyssParticles[i];
        p.phase += dt * 1.4;
        p.y -= p.vy * dt;
        p.x += (p.vx + Math.sin(p.phase) * 8) * dt;
        if (p.y < -8) {
          p.y = this.height + 8;
          p.x = Math.random() * this.width;
        }
        if (p.x < -8) p.x = this.width + 8;
        if (p.x > this.width + 8) p.x = -8;
      }
    }

    update(dt) {
      this.globalTime += dt;
      this._handleGlobalShortcuts();

      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        if (this.shakeTimer === 0) this.shakeStrength = 0;
      }
      if (this.toastTimer > 0) {
        this.toastTimer = Math.max(0, this.toastTimer - dt);
      }

      // Live abyssal underwater simulation behind Menu & sub-panels
      if (MENU_STATES.has(this.state)) {
        this._updateAbyssParticles(dt);
        this.obstacles.update(dt, this.solenoids, this.pinLock);
        for (let i = 0; i < this.solenoids.length; i++) {
          this.solenoids[i].update(dt);
        }
        return;
      }

      if (this.state === STATES.PAUSED || this.state === STATES.LEVEL_COMPLETE || this.state === STATES.GAME_OVER || this.state === STATES.VICTORY) {
        return;
      }

      this.levelTime += dt;

      // Pin-lock mini-game state
      if (this.state === STATES.PINLOCK) {
        const trigger =
          this.input.consumePress(['Space', 'KeyE', 'Enter']) ||
          Boolean(this.input.consumePointerPress());
        if (trigger) {
          const outcome = this.pinLock.attemptPin(this.audio);
          if (outcome.result === 'miss') {
            this.triggerShake(4, 0.16);
          } else if (outcome.result === 'unlocked') {
            this.spawnParticles(this.pinLock.x, this.pinLock.y, '#4ade80', 22);
            this.showToast('Airlock unsealed! Proceed to EXIT.', 2.2);
          }
        }
        const finished = this.pinLock.update(dt);
        this.obstacles.update(dt, this.solenoids, this.pinLock);
        this._updateParticles(dt);
        if (finished) {
          this.state = STATES.PLAYING;
        }
        this.syncHud();
        return;
      }

      // PLAYING state
      const moveVec = this.input.getMoveVector();

      // Magnetic dash (Shift)
      if (this.input.consumePress(['ShiftLeft', 'ShiftRight', 'KeyQ'])) {
        this.audio.unlock();
        if (this.battery.charge >= this.battery.dashCost && this.player.startDash(moveVec)) {
          this.battery.consume(this.battery.dashCost);
          this.audio.playDash();
          this.spawnParticles(this.player.x, this.player.y, '#7dd3fc', 8);
        } else if (this.battery.charge < this.battery.dashCost) {
          this.audio.playEmptyClick();
          this.showToast('Low charge for dash!', 1.2);
        }
      }

      // Solenoid pulse (Space or click)
      if (this.input.consumePress('Space') || Boolean(this.input.consumePointerPress())) {
        this.audio.unlock();
        if (this.player.pulseCooldown <= 0) {
          if (this.battery.consume(this.battery.pulseCost)) {
            this.player.pulseCooldown = 0.25;
            this.pulses.push(new global.MagneticPulse(this.player.x, this.player.y, 125));
            this.audio.playPulse();
            this.spawnParticles(this.player.x, this.player.y, '#38bdf8', 10);
          } else {
            this.audio.playEmptyClick();
            this.showToast('Battery depleted! Collect a cell or recharge.', 1.5);
          }
        }
      }

      // Interact with PinLock terminal (E)
      if (this.input.consumePress(['KeyE', 'Enter'])) {
        this.audio.unlock();
        const dist = global.Collision.distance(this.player.x, this.player.y, this.pinLock.x, this.pinLock.y);
        if (dist <= 68 && !this.pinLock.unlocked) {
          if (this.pinLock.isPowered(this.solenoids)) {
            this.pinLock.open();
            this.state = STATES.PINLOCK;
            this.input.clearTransient();
            return;
          } else {
            const rem = this.pinLock.getRemainingPower(this.solenoids);
            this.audio.playEmptyClick();
            this.showToast(`Energize ${rem} more coil${rem > 1 ? 's' : ''} first!`, 1.7);
          }
        }
      }

      // Movement & collision resolution
      this.player.update(dt, moveVec);
      this.obstacles.resolveSolids(this.player, this.width, this.height);

      // Update battery system (pickups & recharge pads)
      const charging = this.battery.update(dt, this.player, this.audio, (x, y, c, n) =>
        this.spawnParticles(x, y, c, n)
      );
      if (charging && Math.random() < 0.35) {
        this.spawnParticles(this.player.x, this.player.y, '#38bdf8', 1);
      }

      // Update pulses & check solenoid hits
      for (let i = this.pulses.length - 1; i >= 0; i--) {
        const pulse = this.pulses[i];
        pulse.update(dt);
        for (let s = 0; s < this.solenoids.length; s++) {
          const sol = this.solenoids[s];
          if (pulse.hitIds.has(sol.id)) continue;
          const d = global.Collision.distance(pulse.x, pulse.y, sol.x, sol.y);
          if (d <= pulse.radius + sol.radius) {
            pulse.hitIds.add(sol.id);
            const changed = sol.hitByPulse();
            if (changed) {
              this.audio.playSolenoidToggle(sol.powered);
              this.spawnParticles(sol.x, sol.y, sol.powered ? '#4ade80' : '#fbbf24', 16);
              this.triggerShake(3.5, 0.14);
              this.showToast(`${sol.label} ${sol.powered ? 'ENERGIZED' : 'DISCHARGED'}`, 1.2);
            }
          }
        }
        if (!pulse.active) {
          this.pulses.splice(i, 1);
        }
      }

      // Update solenoids & world obstacles
      for (let i = 0; i < this.solenoids.length; i++) {
        this.solenoids[i].update(dt);
      }
      this.obstacles.update(dt, this.solenoids, this.pinLock);

      // Check hazards
      const hazard = this.obstacles.checkHazards(this.player);
      if (hazard && this.player.takeDamage(hazard.x, hazard.y)) {
        this.audio.playHurt();
        this.triggerShake(8, 0.28);
        this.spawnParticles(this.player.x, this.player.y, '#ef4444', 18);
        if (this.player.hp <= 0) {
          this.audio.playGameOver();
          this.state = STATES.GAME_OVER;
          this.ui.setOverlay(STATES.GAME_OVER, { reason: hazard.reason });
          this.syncHud();
          return;
        }
      }

      // Check exit airlock completion
      if (this.pinLock.unlocked && global.Collision.pointInRect(this.player.x, this.player.y, this.exitZone)) {
        this._recordLevelBest(this.levelIndex, this.levelTime);
        this.totalTime += this.levelTime;
        this.audio.playLevelComplete();
        this.spawnParticles(this.player.x, this.player.y, '#4ade80', 26);

        if (this.levelIndex + 1 >= this.levels.length) {
          this.state = STATES.VICTORY;
          this.ui.setOverlay(STATES.VICTORY, {
            totalTime: this.totalTime,
            sectors: this.levels.length
          });
        } else {
          this.state = STATES.LEVEL_COMPLETE;
          this.ui.setOverlay(STATES.LEVEL_COMPLETE, {
            levelName: this.levels[this.levelIndex].name,
            levelTime: this.levelTime,
            batteryPct: this.battery.getRatio() * 100
          });
        }
        this.syncHud();
        return;
      }

      this._updateParticles(dt);
      this.syncHud();
    }

    _updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
        }
      }
    }

    syncHud() {
      const poweredCoils = this.solenoids.filter((s) => s.powered).length;
      const lockState = this.pinLock.unlocked
        ? 'OPEN'
        : this.pinLock.isPowered(this.solenoids)
          ? 'READY'
          : 'SEALED';
      this.ui.updateHud({
        levelIndex: this.levelIndex,
        levelCount: this.levels.length,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        batteryRatio: this.battery.getRatio(),
        batteryLow: this.battery.isLow(),
        poweredCoils,
        totalCoils: this.solenoids.length,
        lockState,
        levelTime: this.levelTime,
        objective: this.levels[this.levelIndex] ? this.levels[this.levelIndex].objective : ''
      });
    }

    _drawFloorGrid(ctx) {
      ctx.fillStyle = '#0d1520';
      ctx.fillRect(0, 0, this.width, this.height);

      // Blueprint grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
      ctx.lineWidth = 1;
      const step = 40;
      ctx.beginPath();
      for (let x = step; x < this.width; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.height);
      }
      for (let y = step; y < this.height; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(this.width, y);
      }
      ctx.stroke();

      // Subtle sector watermark
      ctx.save();
      ctx.font = 'bold 42px Consolas, monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.05)';
      ctx.textAlign = 'center';
      ctx.fillText(`SECTOR 0${this.levelIndex + 1}`, this.width / 2, this.height / 2 + 14);
      ctx.restore();
    }

    _drawCircuitTraces(ctx) {
      // Draw dashed power lines connecting solenoids to their targets
      for (let i = 0; i < this.solenoids.length; i++) {
        const sol = this.solenoids[i];
        const color = sol.powered ? 'rgba(34, 197, 94, 0.55)' : 'rgba(245, 158, 11, 0.25)';

        for (let t = 0; t < sol.targets.length; t++) {
          const targetId = sol.targets[t];
          let dest = null;
          if (this.pinLock && this.pinLock.id === targetId) {
            dest = { x: this.pinLock.x, y: this.pinLock.y };
          } else {
            const laser = this.obstacles.lasers.find((l) => l.id === targetId);
            if (laser) dest = { x: laser.x + laser.w / 2, y: laser.y + laser.h / 2 };
            const gate = this.obstacles.gates.find((g) => g.id === targetId);
            if (gate) dest = { x: gate.x + gate.w / 2, y: gate.y + gate.h / 2 };
          }
          if (!dest) continue;

          ctx.save();
          ctx.strokeStyle = color;
          ctx.lineWidth = sol.powered ? 2.5 : 1.5;
          ctx.setLineDash([8, 6]);
          ctx.lineDashOffset = sol.powered ? -this.globalTime * 28 : 0;
          ctx.beginPath();
          ctx.moveTo(sol.x, sol.y);
          ctx.lineTo(dest.x, sol.y);
          ctx.lineTo(dest.x, dest.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      // PinLock to exit gate trace
      if (this.pinLock) {
        const exitGate = this.obstacles.gates.find((g) => g.id === this.pinLock.targetGateId);
        if (exitGate) {
          ctx.save();
          ctx.strokeStyle = this.pinLock.unlocked
            ? 'rgba(34, 197, 94, 0.65)'
            : 'rgba(148, 163, 184, 0.25)';
          ctx.lineWidth = this.pinLock.unlocked ? 2.5 : 1.5;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(this.pinLock.x, this.pinLock.y);
          ctx.lineTo(exitGate.x + exitGate.w / 2, exitGate.y + exitGate.h / 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    _drawExitZone(ctx) {
      const z = this.exitZone;
      const open = this.pinLock && this.pinLock.unlocked;
      const pulse = 0.5 + 0.5 * Math.sin(this.globalTime * 4);

      ctx.save();
      ctx.fillStyle = open
        ? `rgba(34, 197, 94, ${0.14 + pulse * 0.14})`
        : 'rgba(30, 41, 59, 0.45)';
      ctx.strokeStyle = open ? '#4ade80' : '#475569';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(z.x, z.y, z.w, z.h, 8);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 13px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = open ? '#86efac' : '#64748b';
      ctx.fillText('EXIT', z.x + z.w / 2, z.y + z.h / 2 - 4);
      ctx.font = '10px Consolas, monospace';
      ctx.fillText(open ? 'OPEN' : 'LOCKED', z.x + z.w / 2, z.y + z.h / 2 + 12);
      ctx.restore();
    }

    _drawAbyssBackdrop(ctx) {
      // Deep oceanic trench gradient
      const bg = ctx.createLinearGradient(0, 0, 0, this.height);
      bg.addColorStop(0, '#041a30');
      bg.addColorStop(0.45, '#031222');
      bg.addColorStop(1, '#01070f');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.width, this.height);

      // Subtle submarine ridge silhouettes along the abyssal floor
      ctx.save();
      ctx.fillStyle = 'rgba(2, 11, 22, 0.9)';
      ctx.beginPath();
      ctx.moveTo(0, this.height);
      ctx.lineTo(0, 425);
      ctx.lineTo(130, 392);
      ctx.lineTo(265, 438);
      ctx.lineTo(420, 378);
      ctx.lineTo(590, 432);
      ctx.lineTo(745, 385);
      ctx.lineTo(880, 428);
      ctx.lineTo(this.width, 405);
      ctx.lineTo(this.width, this.height);
      ctx.closePath();
      ctx.fill();

      // Subtle concentric sonar rings centered behind menu
      const cx = this.width / 2;
      const cy = this.height / 2;
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.08)';
      ctx.lineWidth = 1.2;
      for (let r = 110; r <= 370; r += 85) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Crosshair hairlines
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
      ctx.beginPath();
      ctx.moveTo(cx, 20);
      ctx.lineTo(cx, this.height - 20);
      ctx.moveTo(40, cy);
      ctx.lineTo(this.width - 40, cy);
      ctx.stroke();

      // Expanding gentle sonar ping
      const pingR = ((this.globalTime * 55) % 420);
      const pingA = Math.max(0, 1 - pingR / 420) * 0.22;
      ctx.strokeStyle = `rgba(103, 232, 249, ${pingA})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, pingR, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle drifting underwater bubbles & glowing cyan motes
      if (this.settings.particles) {
        for (let i = 0; i < this.abyssParticles.length; i++) {
          const p = this.abyssParticles[i];
          ctx.fillStyle = `rgba(125, 211, 252, ${p.alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    render() {
      const ctx = this.ctx;
      if (MENU_STATES.has(this.state)) {
        this._drawAbyssBackdrop(ctx);
        return;
      }

      ctx.save();

      if (this.shakeTimer > 0) {
        const sx = (Math.random() - 0.5) * this.shakeStrength * 2;
        const sy = (Math.random() - 0.5) * this.shakeStrength * 2;
        ctx.translate(sx, sy);
      }

      this._drawFloorGrid(ctx);
      this._drawCircuitTraces(ctx);
      this._drawExitZone(ctx);
      this.battery.draw(ctx, this.globalTime);
      this.obstacles.draw(ctx, this.globalTime);

      // Solenoids
      for (let i = 0; i < this.solenoids.length; i++) {
        const sol = this.solenoids[i];
        const near = global.Collision.distance(this.player.x, this.player.y, sol.x, sol.y) <= 115;
        sol.draw(ctx, near);
      }

      // PinLock terminal
      if (this.pinLock) {
        const nearLock = global.Collision.distance(this.player.x, this.player.y, this.pinLock.x, this.pinLock.y) <= 72;
        this.pinLock.drawTerminal(ctx, this.solenoids, nearLock, this.globalTime);
      }

      // Expanding magnetic pulses
      for (let i = 0; i < this.pulses.length; i++) {
        this.pulses[i].draw(ctx);
      }

      // Player
      this.player.draw(ctx, this.battery.getRatio());

      // Sparks & particles
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Floating status toast
      if (this.toastTimer > 0 && this.toastText) {
        const alpha = Math.min(1, this.toastTimer * 1.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = 'bold 13px Consolas, monospace';
        const tw = ctx.measureText(this.toastText).width + 28;
        ctx.fillStyle = 'rgba(15, 23, 34, 0.9)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect((this.width - tw) / 2, 34, tw, 30, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e0f2fe';
        ctx.textAlign = 'center';
        ctx.fillText(this.toastText, this.width / 2, 54);
        ctx.restore();
      }

      ctx.restore();

      // Draw interactive PinLock mini-game above world
      if (this.state === STATES.PINLOCK && this.pinLock) {
        this.pinLock.drawMiniGame(ctx, this.width, this.height);
      }
    }
  }

  global.Game = Game;
})(window);
