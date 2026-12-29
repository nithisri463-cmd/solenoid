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
      this.ballast = null;
      this.pulses = [];
      this.particles = [];
      this.abyssParticles = [];
      this.ventChimneys = [];
      this.ventBubbles = [];
      this.ventPlumes = [];
      this.parallaxX = 0;
      this.parallaxY = 0;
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
      this._initAbyssEnvironment();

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

    _initAbyssEnvironment() {
      // Multi-depth floating marine snow & bioluminescent motes
      this.abyssParticles = [];
      for (let i = 0; i < 58; i++) {
        const depth = 0.25 + (i % 4) * 0.24; // 4 parallax depth planes
        this.abyssParticles.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          r: 0.7 + depth * 2.1,
          vy: 6 + depth * 18 + Math.random() * 8,
          vx: (Math.random() - 0.5) * 10 * depth,
          alpha: 0.12 + depth * 0.36,
          depth,
          glow: i % 5 === 0,
          phase: Math.random() * Math.PI * 2
        });
      }

      // Hydrothermal underwater vent chimneys along the trench floor
      this.ventChimneys = [
        { x: 145, baseY: 540, h: 86, w: 46, phase: 0.2, glowHue: 'thermal' },
        { x: 350, baseY: 540, h: 64, w: 36, phase: 1.7, glowHue: 'cyan' },
        { x: 645, baseY: 540, h: 78, w: 42, phase: 3.1, glowHue: 'thermal' },
        { x: 830, baseY: 540, h: 98, w: 50, phase: 4.5, glowHue: 'cyan' }
      ];

      // Seed buoyant bubbles rising from vents
      this.ventBubbles = [];
      for (let i = 0; i < 34; i++) {
        const v = this.ventChimneys[i % this.ventChimneys.length];
        this.ventBubbles.push(this._makeVentBubble(v, Math.random() * 440));
      }

      // Seed translucent thermal smoke plumes rising from chimneys
      this.ventPlumes = [];
      for (let i = 0; i < 24; i++) {
        const v = this.ventChimneys[i % this.ventChimneys.length];
        this.ventPlumes.push(this._makeVentPlume(v, Math.random()));
      }
    }

    _makeVentBubble(vent, startOffsetY = 0) {
      return {
        ventX: vent.x,
        x: vent.x + (Math.random() - 0.5) * 14,
        y: vent.baseY - vent.h - startOffsetY,
        r: 1.8 + Math.random() * 4.2,
        vy: 34 + Math.random() * 48,
        drift: 0.8 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.28 + Math.random() * 0.42
      };
    }

    _makeVentPlume(vent, progress = 0) {
      return {
        ventX: vent.x,
        thermal: vent.glowHue === 'thermal',
        x: vent.x + (Math.random() - 0.5) * 10,
        y: vent.baseY - vent.h - progress * 210,
        r: 12 + progress * 28,
        life: progress, // 0 at mouth -> 1 dissipated
        speed: 0.16 + Math.random() * 0.11,
        sway: (Math.random() - 0.5) * 16
      };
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
      this.ballast = data.ballastAssembly
        ? new global.ChamberBallastSolenoid(data.ballastAssembly)
        : null;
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
      if (this.input.consumeAction('mute')) {
        this.audio.unlock();
        this.audio.toggleMute();
        this._saveSettings();
        this._syncSettingsUI();
      }
      if (this.input.consumeAction('restart') && (this.state === STATES.PLAYING || this.state === STATES.PAUSED || this.state === STATES.GAME_OVER)) {
        this.audio.unlock();
        this.loadLevel(this.levelIndex, true);
      }
      if (this.input.consumeAction('pause')) {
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
      if (this.state === STATES.MENU && (this.input.consumeAction('interact') || this.input.consumeAction('pulse'))) {
        this.audio.unlock();
        this.audio.playUiClick();
        this.totalTime = 0;
        this.loadLevel(0, true);
        this.canvas.focus();
      }
    }

    _activatePulse(preHitId = null) {
      if (this.player.pulseCooldown > 0) return false;
      if (this.battery.consume(this.battery.pulseCost)) {
        this.player.pulseCooldown = 0.25;
        const pulse = new global.MagneticPulse(this.player.x, this.player.y, 125);
        if (preHitId) pulse.hitIds.add(preHitId);
        this.pulses.push(pulse);
        this.audio.playPulse();
        this.spawnParticles(this.player.x, this.player.y, '#38bdf8', 10);
        return true;
      }
      this.audio.playEmptyClick();
      this.showToast('Battery depleted! Collect a cell or recharge.', 1.5);
      return false;
    }

    _tryOpenPinLock() {
      if (!this.pinLock || this.pinLock.unlocked) return false;
      const dist = global.Collision.distance(this.player.x, this.player.y, this.pinLock.x, this.pinLock.y);
      if (dist > 74) {
        this.audio.playEmptyClick();
        this.showToast('Move closer to Pin Lock!', 1.4);
        return false;
      }
      if (this.pinLock.isPowered(this.solenoids, this.ballast)) {
        this.pinLock.open();
        this.state = STATES.PINLOCK;
        this.input.clearTransient();
        return true;
      }
      const rem = this.pinLock.getRemainingPower(this.solenoids, this.ballast);
      this.audio.playEmptyClick();
      this.showToast(`Energize ${rem} more coil${rem > 1 ? 's' : ''} first!`, 1.7);
      return false;
    }

    _findMechanicalComponentAt(x, y) {
      if (this.pinLock && global.Collision.distance(x, y, this.pinLock.x, this.pinLock.y) <= 34) {
        return { type: 'pinlock', entity: this.pinLock };
      }
      for (let i = 0; i < this.solenoids.length; i++) {
        const sol = this.solenoids[i];
        if (global.Collision.distance(x, y, sol.x, sol.y) <= 32) {
          return { type: 'solenoid', entity: sol };
        }
      }
      if (this.ballast) {
        const nodes = this.ballast.getNodes();
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i];
          if (global.Collision.distance(x, y, node.x, node.y) <= 32) {
            return { type: 'ballastNode', entity: node };
          }
        }
      }
      for (let i = 0; i < this.battery.pads.length; i++) {
        const pad = this.battery.pads[i];
        if (global.Collision.pointInRect(x, y, pad)) {
          return { type: 'pad', entity: pad };
        }
      }
      return null;
    }

    _handleBallastResult(res) {
      if (!res || !res.node) return;
      const node = res.node;
      if (res.outcome === 'completed') {
        this.audio.playLockOpen();
        this.spawnParticles(this.ballast.x, this.ballast.y, '#4ade80', 22);
        this.spawnParticles(node.x, node.y, '#4ade80', 14);
        this.triggerShake(4.5, 0.2);
        this.showToast('BALLAST SYNCED! Mechanism engaged.', 1.8);
      } else if (res.outcome === 'success') {
        this.audio.playPinClick(true);
        this.spawnParticles(node.x, node.y, '#4ade80', 14);
        this.triggerShake(2.5, 0.1);
        this.showToast(
          `SYNC HIT! (${this.ballast.sequenceIndex}/${this.ballast.sequence.length})`,
          1.2
        );
      } else if (res.outcome === 'wrong_timing') {
        this.audio.playPinClick(false);
        this.spawnParticles(node.x, node.y, '#ef4444', 12);
        this.triggerShake(4, 0.16);
        this.showToast('OFF-BEAT! Pulse when marker is in the green zone.', 1.5);
      } else if (res.outcome === 'wrong_node') {
        this.audio.playPinClick(false);
        this.spawnParticles(node.x, node.y, '#f59e0b', 12);
        this.triggerShake(3.5, 0.15);
        this.showToast(`WRONG NODE! Pulse NODE ${res.expectedKey} next.`, 1.5);
      } else if (res.outcome === 'cooldown') {
        this.audio.playEmptyClick();
      }
    }

    _handleComponentClick(x, y) {
      const target = this._findMechanicalComponentAt(x, y);
      if (!target) return;

      if (target.type === 'pinlock') {
        this._tryOpenPinLock();
      } else if (target.type === 'solenoid') {
        const sol = target.entity;
        const dist = global.Collision.distance(this.player.x, this.player.y, sol.x, sol.y);
        if (dist <= 125) {
          this._activatePulse();
        } else {
          this.audio.playEmptyClick();
          this.showToast(`Move closer to ${sol.label} to interact!`, 1.4);
        }
      } else if (target.type === 'ballastNode') {
        const node = target.entity;
        const dist = global.Collision.distance(this.player.x, this.player.y, node.x, node.y);
        if (dist > 125) {
          this.audio.playEmptyClick();
          this.showToast(`Move closer to ${node.label} to interact!`, 1.4);
          return;
        }
        if (node.isOnCooldown()) {
          this.audio.playEmptyClick();
          this.showToast(`${node.label} recharging...`, 0.9);
          return;
        }
        if (this._activatePulse(node.id)) {
          const res = this.ballast.attemptNodeActivation(node);
          this._handleBallastResult(res);
        }
      } else if (target.type === 'pad') {
        this.showToast('Stand on CHG pad to recharge battery.', 1.4);
      }
    }

    _updateAbyssEnvironment(dt) {
      // Smooth parallax target: gentle sway on menu, player offset during gameplay
      let targetX = Math.sin(this.globalTime * 0.28) * 18;
      let targetY = Math.cos(this.globalTime * 0.22) * 8;
      if (!MENU_STATES.has(this.state)) {
        targetX = -((this.player.x - this.width / 2) / (this.width / 2)) * 22;
        targetY = -((this.player.y - this.height / 2) / (this.height / 2)) * 10;
      }
      const ease = Math.min(1, dt * 3.5);
      this.parallaxX += (targetX - this.parallaxX) * ease;
      this.parallaxY += (targetY - this.parallaxY) * ease;

      if (!this.settings.particles) return;

      // Floating marine snow & bioluminescent particles
      for (let i = 0; i < this.abyssParticles.length; i++) {
        const p = this.abyssParticles[i];
        p.phase += dt * (0.9 + p.depth * 0.9);
        p.y -= p.vy * dt;
        p.x += (p.vx + Math.sin(p.phase) * 7 * p.depth) * dt;
        if (p.y < -10) {
          p.y = this.height + 10;
          p.x = Math.random() * this.width;
        }
        if (p.x < -12) p.x = this.width + 12;
        if (p.x > this.width + 12) p.x = -12;
      }

      // Rising vent bubbles
      for (let i = 0; i < this.ventBubbles.length; i++) {
        const b = this.ventBubbles[i];
        b.phase += dt * (2.6 + b.drift);
        b.y -= b.vy * dt;
        b.x += Math.sin(b.phase) * 14 * dt;
        if (b.y < -14) {
          const v = this.ventChimneys[i % this.ventChimneys.length];
          this.ventBubbles[i] = this._makeVentBubble(v, 0);
        }
      }

      // Rising hydrothermal vent plumes
      for (let i = 0; i < this.ventPlumes.length; i++) {
        const pl = this.ventPlumes[i];
        pl.life += pl.speed * dt;
        pl.y -= (24 + pl.life * 18) * dt;
        pl.x += (pl.sway * 0.4 + Math.sin(this.globalTime * 0.8 + i) * 7) * dt;
        pl.r = 12 + pl.life * 32;
        if (pl.life >= 1) {
          const v = this.ventChimneys[i % this.ventChimneys.length];
          this.ventPlumes[i] = this._makeVentPlume(v, 0);
        }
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

      // Keep abyssal environment smoothly animated across states
      if (this.state !== STATES.PAUSED) {
        this._updateAbyssEnvironment(dt);
      }

      // Live abyssal underwater simulation behind Menu & sub-panels
      if (MENU_STATES.has(this.state)) {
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
          this.input.consumeAction('pulse') ||
          this.input.consumeAction('interact') ||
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

      // Magnetic dash (Shift / Q)
      if (this.input.consumeAction('dash')) {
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

      // Solenoid pulse (Space)
      if (this.input.consumeAction('pulse')) {
        this.audio.unlock();
        this._activatePulse();
      }

      // Interact with PinLock terminal (E / Enter)
      if (this.input.consumeAction('interact')) {
        this.audio.unlock();
        const dist = global.Collision.distance(this.player.x, this.player.y, this.pinLock.x, this.pinLock.y);
        if (dist <= 74 && !this.pinLock.unlocked) {
          if (this._tryOpenPinLock()) return;
        }
      }

      // Mouse click: interact with mechanical components (coils, pinlock, charge pads)
      const clickPos = this.input.consumePointerPress();
      if (clickPos) {
        this.audio.unlock();
        this._handleComponentClick(clickPos.x, clickPos.y);
        if (this.state === STATES.PINLOCK) return;
      }

      // Movement & collision resolution
      this.player.update(dt, moveVec);
      this.obstacles.resolveSolids(this.player, this.width, this.height);
      this.player.constrainToBounds(this.width, this.height, 20);

      // Update battery system (pickups & recharge pads)
      const charging = this.battery.update(dt, this.player, this.audio, (x, y, c, n) =>
        this.spawnParticles(x, y, c, n)
      );
      if (charging && Math.random() < 0.35) {
        this.spawnParticles(this.player.x, this.player.y, '#38bdf8', 1);
      }

      // Update pulses & check solenoid / ballast node hits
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
        if (this.ballast) {
          const results = this.ballast.hitByPulse(pulse);
          for (let n = 0; n < results.length; n++) {
            this._handleBallastResult(results[n]);
          }
        }
        if (!pulse.active) {
          this.pulses.splice(i, 1);
        }
      }

      // Update solenoids, ballast assembly & world obstacles
      for (let i = 0; i < this.solenoids.length; i++) {
        this.solenoids[i].update(dt);
      }
      if (this.ballast) {
        this.ballast.update(dt);
      }
      this.obstacles.update(dt, this.solenoids, this.pinLock, this.ballast);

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
        : this.pinLock.isPowered(this.solenoids, this.ballast)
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
      // Translucent submerged facility viewport glaze so the layered abyss shows underneath
      ctx.fillStyle = 'rgba(4, 15, 28, 0.56)';
      ctx.fillRect(0, 0, this.width, this.height);

      // Subtle reinforced steel grating / blueprint grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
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

      // Subtle sector watermark & depth readout stamp
      ctx.save();
      ctx.font = 'bold 42px Consolas, monospace';
      ctx.fillStyle = 'rgba(125, 211, 252, 0.06)';
      ctx.textAlign = 'center';
      ctx.fillText(`SECTOR 0${this.levelIndex + 1}`, this.width / 2, this.height / 2 + 12);
      ctx.font = '11px Consolas, monospace';
      ctx.fillStyle = 'rgba(103, 232, 249, 0.14)';
      ctx.fillText(`TRENCH DEPTH ${2400 + this.levelIndex * 180}M`, this.width / 2, this.height / 2 + 34);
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

      // Main Chamber-Ballast Solenoid trace to targets
      if (this.ballast) {
        const bColor = this.ballast.engaged
          ? 'rgba(34, 197, 94, 0.6)'
          : 'rgba(56, 189, 248, 0.28)';
        for (let t = 0; t < this.ballast.targets.length; t++) {
          const targetId = this.ballast.targets[t];
          let dest = null;
          if (this.pinLock && this.pinLock.id === targetId) {
            dest = { x: this.pinLock.x, y: this.pinLock.y };
          }
          if (!dest) continue;
          ctx.save();
          ctx.strokeStyle = bColor;
          ctx.lineWidth = this.ballast.engaged ? 2.5 : 1.5;
          ctx.setLineDash([8, 6]);
          ctx.lineDashOffset = this.ballast.engaged ? -this.globalTime * 28 : 0;
          ctx.beginPath();
          ctx.moveTo(this.ballast.x, this.ballast.y);
          ctx.lineTo(dest.x, this.ballast.y);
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

    _drawDeepOceanLayer(ctx) {
      // Layer 1: Dark abyssal ocean gradient
      const bg = ctx.createLinearGradient(0, 0, 0, this.height);
      bg.addColorStop(0, '#05223d');
      bg.addColorStop(0.32, '#031528');
      bg.addColorStop(0.7, '#020c18');
      bg.addColorStop(1, '#01050b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.width, this.height);

      // Volumetric pelagic light shafts drifting down from far above
      ctx.save();
      const rayShift = Math.sin(this.globalTime * 0.22) * 26;
      const rays = [
        { x: 140 + rayShift, w: 120, a: 0.065 },
        { x: 380 - rayShift * 0.6, w: 170, a: 0.08 },
        { x: 640 + rayShift * 0.8, w: 145, a: 0.06 },
        { x: 840 - rayShift * 0.5, w: 110, a: 0.05 }
      ];
      for (let i = 0; i < rays.length; i++) {
        const r = rays[i];
        const grad = ctx.createLinearGradient(r.x, 0, r.x + 80, this.height * 0.85);
        grad.addColorStop(0, `rgba(56, 189, 248, ${r.a})`);
        grad.addColorStop(0.55, `rgba(14, 165, 233, ${r.a * 0.32})`);
        grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(r.x - r.w * 0.35, 0);
        ctx.lineTo(r.x + r.w * 0.35, 0);
        ctx.lineTo(r.x + r.w * 1.15, this.height * 0.9);
        ctx.lineTo(r.x - r.w * 0.15, this.height * 0.9);
        ctx.closePath();
        ctx.fill();
      }

      // Soft bioluminescent abyssal haze pockets
      const haze1 = ctx.createRadialGradient(230, 390, 20, 230, 390, 260);
      haze1.addColorStop(0, 'rgba(6, 182, 212, 0.11)');
      haze1.addColorStop(1, 'rgba(6, 182, 212, 0)');
      ctx.fillStyle = haze1;
      ctx.fillRect(0, 120, 520, 420);

      const haze2 = ctx.createRadialGradient(740, 330, 20, 740, 330, 250);
      haze2.addColorStop(0, 'rgba(14, 116, 144, 0.12)');
      haze2.addColorStop(1, 'rgba(14, 116, 144, 0)');
      ctx.fillStyle = haze2;
      ctx.fillRect(460, 80, 500, 460);
      ctx.restore();
    }

    _drawFarTrenchCliffs(ctx, ox, oy) {
      // Layer 2: Distant canyon silhouettes & far outpost beacons
      ctx.save();
      ctx.translate(ox, oy);

      // Far rear horizon ridge
      ctx.fillStyle = '#041221';
      ctx.beginPath();
      ctx.moveTo(-40, this.height + 20);
      ctx.lineTo(-40, 315);
      ctx.lineTo(100, 285);
      ctx.lineTo(220, 338);
      ctx.lineTo(355, 298);
      ctx.lineTo(485, 344);
      ctx.lineTo(625, 292);
      ctx.lineTo(765, 326);
      ctx.lineTo(905, 276);
      ctx.lineTo(this.width + 40, 310);
      ctx.lineTo(this.width + 40, this.height + 20);
      ctx.closePath();
      ctx.fill();

      // Far left canyon wall
      ctx.fillStyle = '#03101d';
      ctx.beginPath();
      ctx.moveTo(-40, -20);
      ctx.lineTo(128, -20);
      ctx.lineTo(95, 110);
      ctx.lineTo(148, 225);
      ctx.lineTo(108, 340);
      ctx.lineTo(175, 455);
      ctx.lineTo(240, this.height + 20);
      ctx.lineTo(-40, this.height + 20);
      ctx.closePath();
      ctx.fill();

      // Far right canyon wall
      ctx.beginPath();
      ctx.moveTo(this.width + 40, -20);
      ctx.lineTo(this.width - 135, -20);
      ctx.lineTo(this.width - 96, 120);
      ctx.lineTo(this.width - 155, 240);
      ctx.lineTo(this.width - 112, 355);
      ctx.lineTo(this.width - 185, 462);
      ctx.lineTo(this.width - 250, this.height + 20);
      ctx.lineTo(this.width + 40, this.height + 20);
      ctx.closePath();
      ctx.fill();

      // Distant canyon marker beacons
      const pulse = 0.5 + 0.5 * Math.sin(this.globalTime * 2.1);
      const beacons = [
        { x: 132, y: 215, c: 'rgba(56, 189, 248,' },
        { x: this.width - 140, y: 232, c: 'rgba(56, 189, 248,' },
        { x: 485, y: 332, c: 'rgba(251, 191, 36,' }
      ];
      for (let i = 0; i < beacons.length; i++) {
        const b = beacons[i];
        const a = 0.28 + pulse * 0.45;
        ctx.fillStyle = `${b.c} ${a})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `${b.c} ${a * 0.24})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawMechanicalStructures(ctx, ox, oy) {
      // Layer 3: Mid-ground submerged towers, pressure dome, pipes, and glowing strips
      ctx.save();
      ctx.translate(ox, oy);
      const glowPulse = 0.6 + 0.4 * Math.sin(this.globalTime * 2.8);

      // Hanging catenary power cables spanning the trench
      ctx.strokeStyle = 'rgba(30, 58, 86, 0.72)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(160, 118);
      ctx.quadraticCurveTo(480, 210, 800, 118);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(14, 165, 233, 0.18)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(160, 134);
      ctx.quadraticCurveTo(480, 242, 800, 134);
      ctx.stroke();

      // Left braced industrial pylon tower
      this._drawSubTower(ctx, 132, 92, 54, 378, glowPulse, 'cyan');
      // Right braced industrial pylon tower
      this._drawSubTower(ctx, 774, 88, 56, 386, glowPulse, 'cyan');

      // Mid-background submerged pressure dome / research hub
      const dx = 480;
      const dy = 382;
      ctx.fillStyle = '#07182a';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(dx, dy, 88, Math.PI, 0, false);
      ctx.lineTo(dx + 88, dy + 65);
      ctx.lineTo(dx - 88, dy + 65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Dome structural ribs
      ctx.strokeStyle = 'rgba(100, 160, 205, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(dx, dy - 88);
      ctx.lineTo(dx, dy + 40);
      ctx.moveTo(dx - 44, dy - 75);
      ctx.lineTo(dx - 30, dy + 40);
      ctx.moveTo(dx + 44, dy - 75);
      ctx.lineTo(dx + 30, dy + 40);
      ctx.stroke();

      // Glowing viewport strip across the pressure dome
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 12;
      ctx.fillStyle = `rgba(56, 189, 248, ${0.42 + glowPulse * 0.35})`;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.roundRect(dx + i * 26 - 8, dy - 30, 16, 10, 3);
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      // Vertical conduit pipes flanking the dome
      ctx.fillStyle = '#0b2238';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.lineWidth = 1.5;
      const pipes = [258, 274, 672, 688];
      for (let i = 0; i < pipes.length; i++) {
        ctx.fillRect(pipes[i], 0, 8, this.height);
        ctx.strokeRect(pipes[i], 0, 8, this.height);
      }

      // Faint animated energy pulses traveling down conduits
      ctx.fillStyle = 'rgba(103, 232, 249, 0.55)';
      for (let i = 0; i < pipes.length; i++) {
        const py = ((this.globalTime * (45 + i * 9) + i * 130) % this.height);
        ctx.fillRect(pipes[i] + 1, py, 6, 18);
      }
      ctx.restore();
    }

    _drawSubTower(ctx, x, y, w, h, glowPulse) {
      // Tower main frame
      ctx.fillStyle = '#061524';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 2;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);

      // Diagonal truss cross-braces
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 1.5;
      for (let sy = y + 18; sy < y + h - 30; sy += 46) {
        ctx.beginPath();
        ctx.moveTo(x + 4, sy);
        ctx.lineTo(x + w - 4, sy + 36);
        ctx.moveTo(x + w - 4, sy);
        ctx.lineTo(x + 4, sy + 36);
        ctx.stroke();
      }

      // Glowing vertical neon strips
      ctx.fillStyle = `rgba(34, 211, 238, ${0.35 + glowPulse * 0.32})`;
      ctx.fillRect(x + 6, y + 14, 3, h - 28);
      ctx.fillRect(x + w - 9, y + 14, 3, h - 28);

      // Amber warning beacon on crown
      const blink = 0.5 + 0.5 * Math.sin(this.globalTime * 3.4 + x);
      ctx.fillStyle = `rgba(245, 158, 11, ${0.35 + blink * 0.6})`;
      ctx.beginPath();
      ctx.arc(x + w / 2, y - 4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(245, 158, 11, ${0.14 + blink * 0.18})`;
      ctx.beginPath();
      ctx.arc(x + w / 2, y - 4, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawRockyTrench(ctx, ox, oy) {
      // Layer 4: Foreground stratified basalt trench walls & rocky floor ledges
      ctx.save();
      ctx.translate(ox, oy);

      // Trench floor basalt polygon
      const floorPts = [
        [-40, 560], [-40, 448], [62, 434], [145, 456], [235, 422],
        [330, 448], [418, 430], [505, 458], [608, 428], [695, 448],
        [788, 418], [878, 442], [1000, 426], [1000, 560]
      ];
      ctx.fillStyle = '#040e1a';
      ctx.beginPath();
      ctx.moveTo(floorPts[0][0], floorPts[0][1]);
      for (let i = 1; i < floorPts.length; i++) {
        ctx.lineTo(floorPts[i][0], floorPts[i][1]);
      }
      ctx.closePath();
      ctx.fill();

      // Subtle cyan rim-light along top rock ridge (light filtering from above)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(floorPts[1][0], floorPts[1][1]);
      for (let i = 2; i < floorPts.length - 1; i++) {
        ctx.lineTo(floorPts[i][0], floorPts[i][1]);
      }
      ctx.stroke();

      // Stratified lower rock shelf shadow & bevel facets
      ctx.fillStyle = '#020810';
      ctx.beginPath();
      ctx.moveTo(-40, 560);
      ctx.lineTo(-40, 492);
      ctx.lineTo(110, 474);
      ctx.lineTo(245, 502);
      ctx.lineTo(395, 468);
      ctx.lineTo(548, 498);
      ctx.lineTo(712, 470);
      ctx.lineTo(860, 496);
      ctx.lineTo(1000, 476);
      ctx.lineTo(1000, 560);
      ctx.closePath();
      ctx.fill();

      // Rocky framing overhangs on left & right foreground edges
      ctx.fillStyle = '#030b14';
      ctx.beginPath();
      ctx.moveTo(-40, -20);
      ctx.lineTo(44, -20);
      ctx.lineTo(30, 88);
      ctx.lineTo(56, 178);
      ctx.lineTo(26, 275);
      ctx.lineTo(52, 378);
      ctx.lineTo(95, 560);
      ctx.lineTo(-40, 560);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(1000, -20);
      ctx.lineTo(916, -20);
      ctx.lineTo(932, 95);
      ctx.lineTo(902, 198);
      ctx.lineTo(936, 298);
      ctx.lineTo(908, 392);
      ctx.lineTo(865, 560);
      ctx.lineTo(1000, 560);
      ctx.closePath();
      ctx.fill();

      // Faint specular edge on overhang rock lips
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(44, -20);
      ctx.lineTo(30, 88);
      ctx.lineTo(56, 178);
      ctx.lineTo(26, 275);
      ctx.lineTo(52, 378);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(916, -20);
      ctx.lineTo(932, 95);
      ctx.lineTo(902, 198);
      ctx.lineTo(936, 298);
      ctx.lineTo(908, 392);
      ctx.stroke();
      ctx.restore();
    }

    _drawVentsAndParticles(ctx, ox, oy) {
      // Layer 5: Hydrothermal vents, rising smoke plumes, buoyant bubbles, floating motes
      ctx.save();
      ctx.translate(ox, oy);

      // Smoke plumes behind chimney lip
      if (this.settings.particles) {
        for (let i = 0; i < this.ventPlumes.length; i++) {
          const pl = this.ventPlumes[i];
          const alpha = (1 - pl.life) * 0.24;
          const grad = ctx.createRadialGradient(pl.x, pl.y, 2, pl.x, pl.y, pl.r);
          if (pl.thermal) {
            grad.addColorStop(0, `rgba(249, 115, 22, ${alpha * 0.45})`);
            grad.addColorStop(0.45, `rgba(15, 42, 62, ${alpha})`);
          } else {
            grad.addColorStop(0, `rgba(34, 211, 238, ${alpha * 0.55})`);
            grad.addColorStop(0.45, `rgba(12, 46, 68, ${alpha})`);
          }
          grad.addColorStop(1, 'rgba(6, 20, 34, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pl.x, pl.y, pl.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Basalt hydrothermal chimneys
      for (let i = 0; i < this.ventChimneys.length; i++) {
        const v = this.ventChimneys[i];
        const topY = v.baseY - v.h;
        const flicker = 0.65 + 0.35 * Math.sin(this.globalTime * 7 + v.phase);

        ctx.fillStyle = '#071522';
        ctx.strokeStyle = 'rgba(71, 130, 175, 0.32)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(v.x - v.w * 0.62, v.baseY + 20);
        ctx.lineTo(v.x - v.w * 0.38, topY + 24);
        ctx.lineTo(v.x - v.w * 0.24, topY);
        ctx.lineTo(v.x + v.w * 0.24, topY);
        ctx.lineTo(v.x + v.w * 0.38, topY + 28);
        ctx.lineTo(v.x + v.w * 0.66, v.baseY + 20);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing vent mouth core
        const mouthGrad = ctx.createRadialGradient(v.x, topY + 2, 1, v.x, topY + 2, 22);
        if (v.glowHue === 'thermal') {
          mouthGrad.addColorStop(0, `rgba(251, 191, 36, ${0.85 * flicker})`);
          mouthGrad.addColorStop(0.45, `rgba(234, 88, 12, ${0.42 * flicker})`);
          mouthGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
        } else {
          mouthGrad.addColorStop(0, `rgba(165, 243, 252, ${0.85 * flicker})`);
          mouthGrad.addColorStop(0.45, `rgba(14, 165, 233, ${0.44 * flicker})`);
          mouthGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
        }
        ctx.fillStyle = mouthGrad;
        ctx.beginPath();
        ctx.arc(v.x, topY + 2, 22, 0, Math.PI * 2);
        ctx.fill();
      }

      // Buoyant rising bubbles with specular highlight
      if (this.settings.particles) {
        for (let i = 0; i < this.ventBubbles.length; i++) {
          const b = this.ventBubbles[i];
          ctx.strokeStyle = `rgba(186, 230, 253, ${b.alpha})`;
          ctx.fillStyle = `rgba(56, 189, 248, ${b.alpha * 0.16})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Tiny specular glint dot
          ctx.fillStyle = `rgba(240, 249, 255, ${b.alpha * 0.9})`;
          ctx.beginPath();
          ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, Math.max(0.6, b.r * 0.25), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Multi-depth floating marine snow & bioluminescent particles
      if (this.settings.particles) {
        ctx.save();
        for (let i = 0; i < this.abyssParticles.length; i++) {
          const p = this.abyssParticles[i];
          const px = p.x + this.parallaxX * p.depth * 0.9;
          const py = p.y + this.parallaxY * p.depth * 0.9;
          if (p.glow) {
            ctx.fillStyle = `rgba(103, 232, 249, ${p.alpha * 0.28})`;
            ctx.beginPath();
            ctx.arc(px, py, p.r * 3.1, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = p.glow
            ? `rgba(207, 250, 254, ${p.alpha * 1.15})`
            : `rgba(148, 207, 238, ${p.alpha})`;
          ctx.beginPath();
          ctx.arc(px, py, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    _drawDepthIndicators(ctx, isMenu) {
      // Layer 6: Diegetic submarine depth scale rulers & vignette
      const baseDepth = 2300 + this.levelIndex * 180;
      const ratio = isMenu
        ? 0.45 + 0.1 * Math.sin(this.globalTime * 0.5)
        : global.Collision.clamp(this.player.y / this.height, 0, 1);
      const currentDepth = Math.round(baseDepth + ratio * 240);

      ctx.save();
      // Outer depth vignette
      const vig = ctx.createRadialGradient(
        this.width / 2,
        this.height / 2,
        this.width * 0.28,
        this.width / 2,
        this.height / 2,
        this.width * 0.65
      );
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, isMenu ? 'rgba(1, 5, 12, 0.58)' : 'rgba(1, 6, 14, 0.4)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.width, this.height);

      // Left depth scale ruler
      const rulerX = isMenu ? 24 : 7;
      const topY = 58;
      const botY = this.height - 58;
      const span = botY - topY;
      ctx.strokeStyle = isMenu ? 'rgba(56, 189, 248, 0.42)' : 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(rulerX, topY);
      ctx.lineTo(rulerX, botY);
      ctx.stroke();

      ctx.font = '9px Consolas, monospace';
      ctx.fillStyle = isMenu ? 'rgba(125, 211, 252, 0.68)' : 'rgba(125, 211, 252, 0.42)';
      ctx.textAlign = 'left';
      for (let i = 0; i <= 8; i++) {
        const y = topY + (span * i) / 8;
        const major = i % 2 === 0;
        ctx.beginPath();
        ctx.moveTo(rulerX, y);
        ctx.lineTo(rulerX + (major ? 10 : 5), y);
        ctx.stroke();
        if (major && isMenu) {
          ctx.fillText(`${baseDepth + i * 30}M`, rulerX + 14, y + 3);
        }
      }

      // Live depth pointer triangle
      const ptrY = topY + ratio * span;
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.moveTo(rulerX + 1, ptrY);
      ctx.lineTo(rulerX + 7, ptrY - 4);
      ctx.lineTo(rulerX + 7, ptrY + 4);
      ctx.closePath();
      ctx.fill();

      // Right-edge compact depth badge
      if (isMenu) {
        ctx.textAlign = 'right';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
        ctx.beginPath();
        ctx.moveTo(this.width - 24, topY);
        ctx.lineTo(this.width - 24, botY);
        ctx.stroke();
        for (let i = 0; i <= 8; i++) {
          const y = topY + (span * i) / 8;
          ctx.beginPath();
          ctx.moveTo(this.width - 24, y);
          ctx.lineTo(this.width - 24 - (i % 2 === 0 ? 10 : 5), y);
          ctx.stroke();
        }
        ctx.font = 'bold 10px Consolas, monospace';
        ctx.fillStyle = 'rgba(103, 232, 249, 0.85)';
        ctx.fillText(`${currentDepth}M`, this.width - 30, 44);
      } else {
        ctx.textAlign = 'right';
        ctx.font = 'bold 9px Consolas, monospace';
        ctx.fillStyle = 'rgba(103, 232, 249, 0.55)';
        ctx.fillText(`${currentDepth}M`, this.width - 26, 14);
      }
      ctx.restore();
    }

    _drawAbyssEnvironment(ctx, isMenu) {
      this._drawDeepOceanLayer(ctx);
      this._drawFarTrenchCliffs(ctx, this.parallaxX * 0.18, this.parallaxY * 0.14);
      this._drawMechanicalStructures(ctx, this.parallaxX * 0.38, this.parallaxY * 0.28);
      this._drawRockyTrench(ctx, this.parallaxX * 0.62, this.parallaxY * 0.42);
      this._drawVentsAndParticles(ctx, this.parallaxX * 0.62, this.parallaxY * 0.42);

      // Menu-mode sonar rings & ping
      if (isMenu) {
        ctx.save();
        const cx = this.width / 2;
        const cy = this.height / 2;
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.08)';
        ctx.lineWidth = 1.2;
        for (let r = 110; r <= 370; r += 85) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.05)';
        ctx.beginPath();
        ctx.moveTo(cx, 20);
        ctx.lineTo(cx, this.height - 20);
        ctx.moveTo(40, cy);
        ctx.lineTo(this.width - 40, cy);
        ctx.stroke();

        const pingR = (this.globalTime * 55) % 420;
        const pingA = Math.max(0, 1 - pingR / 420) * 0.22;
        ctx.strokeStyle = `rgba(103, 232, 249, ${pingA})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, pingR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (isMenu) {
        this._drawDepthIndicators(ctx, true);
      }
    }

    _drawAbyssBackdrop(ctx) {
      this._drawAbyssEnvironment(ctx, true);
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

      this._drawAbyssEnvironment(ctx, false);
      this._drawFloorGrid(ctx);
      this._drawDepthIndicators(ctx, false);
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

      // Main Chamber-Ballast Solenoid assembly (Node A + Node B + chamber)
      if (this.ballast) {
        this.ballast.draw(ctx, this.player, this.globalTime);
      }

      // PinLock terminal
      if (this.pinLock) {
        const nearLock = global.Collision.distance(this.player.x, this.player.y, this.pinLock.x, this.pinLock.y) <= 74;
        this.pinLock.drawTerminal(ctx, this.solenoids, nearLock, this.globalTime, this.ballast);
      }

      // Hover targeting reticle for clickable mechanical components
      if (this.state === STATES.PLAYING) {
        const mouse = this.input.getMousePos();
        if (mouse.inside) {
          const hovered = this._findMechanicalComponentAt(mouse.x, mouse.y);
          if (hovered && (hovered.type === 'solenoid' || hovered.type === 'pinlock' || hovered.type === 'ballastNode')) {
            const e = hovered.entity;
            ctx.save();
            ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.arc(e.x, e.y, (e.radius || 22) + 8, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }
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
