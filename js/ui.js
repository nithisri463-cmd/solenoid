/**
 * ui.js
 * Synchronizes HUD counters, start screen panels, level selector, settings, and overlays with Game state.
 */
(function (global) {
  'use strict';

  function formatTime(sec) {
    const clamped = Math.max(0, Math.floor(sec));
    const m = String(Math.floor(clamped / 60)).padStart(2, '0');
    const s = String(clamped % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  class UIController {
    constructor() {
      this.els = {
        level: document.getElementById('hudLevel'),
        hp: document.getElementById('hudHp'),
        batteryBar: document.getElementById('hudBatteryBar'),
        batteryText: document.getElementById('hudBatteryText'),
        coils: document.getElementById('hudCoils'),
        lock: document.getElementById('hudLock'),
        time: document.getElementById('hudTime'),
        objective: document.getElementById('hudObjective'),

        btnMute: document.getElementById('btnMute'),
        btnRestart: document.getElementById('btnRestart'),
        btnPause: document.getElementById('btnPause'),

        overlayMenu: document.getElementById('overlayMenu'),
        overlayLevels: document.getElementById('overlayLevels'),
        overlayInstructions: document.getElementById('overlayInstructions'),
        overlaySettings: document.getElementById('overlaySettings'),
        overlayCredits: document.getElementById('overlayCredits'),
        overlayPause: document.getElementById('overlayPause'),
        overlayLevelComplete: document.getElementById('overlayLevelComplete'),
        overlayGameOver: document.getElementById('overlayGameOver'),
        overlayVictory: document.getElementById('overlayVictory'),

        menuParticles: document.getElementById('menuParticles'),
        levelSelectGrid: document.getElementById('levelSelectGrid'),

        btnStart: document.getElementById('btnStart'),
        btnLevels: document.getElementById('btnLevels'),
        btnInstructions: document.getElementById('btnInstructions'),
        btnSettings: document.getElementById('btnSettings'),
        btnCredits: document.getElementById('btnCredits'),

        btnLevelsBack: document.getElementById('btnLevelsBack'),
        btnInstructionsBack: document.getElementById('btnInstructionsBack'),
        btnSettingsBack: document.getElementById('btnSettingsBack'),
        btnCreditsBack: document.getElementById('btnCreditsBack'),

        settingMute: document.getElementById('settingMute'),
        settingVolume: document.getElementById('settingVolume'),
        settingVolumeVal: document.getElementById('settingVolumeVal'),
        settingParticles: document.getElementById('settingParticles'),
        settingShake: document.getElementById('settingShake'),
        settingResetRecords: document.getElementById('settingResetRecords'),
        settingRecordsInfo: document.getElementById('settingRecordsInfo'),

        btnResume: document.getElementById('btnResume'),
        btnPauseRestart: document.getElementById('btnPauseRestart'),
        btnNextLevel: document.getElementById('btnNextLevel'),
        btnLevelReplay: document.getElementById('btnLevelReplay'),
        btnRetry: document.getElementById('btnRetry'),
        btnMenuFromOver: document.getElementById('btnMenuFromOver'),
        btnPlayAgain: document.getElementById('btnPlayAgain'),

        levelCompleteTitle: document.getElementById('levelCompleteTitle'),
        statLevelTime: document.getElementById('statLevelTime'),
        statLevelBattery: document.getElementById('statLevelBattery'),
        gameOverReason: document.getElementById('gameOverReason'),
        statTotalTime: document.getElementById('statTotalTime'),
        statTotalSectors: document.getElementById('statTotalSectors')
      };

      this._lastHpKey = '';
      this._lastLockState = '';
      this._onSelectLevel = null;
      this._initMenuParticles();
    }

    _initMenuParticles() {
      const host = this.els.menuParticles;
      if (!host) return;
      host.innerHTML = '';
      const count = 26;
      for (let i = 0; i < count; i++) {
        const dot = document.createElement('span');
        dot.className = 'abyss-particle';
        const size = 2 + (i % 5) * 1.4;
        const left = (i * 3.85 + (i % 3) * 1.7) % 100;
        const duration = 8 + (i % 7) * 2.1;
        const delay = -((i * 1.37) % duration);
        dot.style.width = `${size}px`;
        dot.style.height = `${size}px`;
        dot.style.left = `${left.toFixed(1)}%`;
        dot.style.animationDuration = `${duration.toFixed(1)}s`;
        dot.style.animationDelay = `${delay.toFixed(1)}s`;
        host.appendChild(dot);
      }
    }

    bindActions(handlers) {
      this._onSelectLevel = handlers.onSelectLevel || null;

      const bind = (el, fn) => {
        if (el && fn) el.addEventListener('click', fn);
      };

      bind(this.els.btnStart, handlers.onStart);
      bind(this.els.btnLevels, handlers.onOpenLevels);
      bind(this.els.btnInstructions, handlers.onOpenInstructions);
      bind(this.els.btnSettings, handlers.onOpenSettings);
      bind(this.els.btnCredits, handlers.onOpenCredits);

      bind(this.els.btnLevelsBack, handlers.onMenu);
      bind(this.els.btnInstructionsBack, handlers.onMenu);
      bind(this.els.btnSettingsBack, handlers.onMenu);
      bind(this.els.btnCreditsBack, handlers.onMenu);

      bind(this.els.btnResume, handlers.onResume);
      bind(this.els.btnPause, handlers.onTogglePause);
      bind(this.els.btnRestart, handlers.onRestart);
      bind(this.els.btnPauseRestart, handlers.onRestart);
      bind(this.els.btnLevelReplay, handlers.onRestart);
      bind(this.els.btnNextLevel, handlers.onNextLevel);
      bind(this.els.btnRetry, handlers.onRestart);
      bind(this.els.btnMenuFromOver, handlers.onMenu);
      bind(this.els.btnPlayAgain, handlers.onStart);
      bind(this.els.btnMute, handlers.onToggleMute);

      // Settings controls
      bind(this.els.settingMute, handlers.onToggleMute);
      bind(this.els.settingParticles, handlers.onToggleParticles);
      bind(this.els.settingShake, handlers.onToggleShake);
      bind(this.els.settingResetRecords, handlers.onResetRecords);

      if (this.els.settingVolume && handlers.onVolumeChange) {
        this.els.settingVolume.addEventListener('input', (e) => {
          handlers.onVolumeChange(Number(e.target.value) / 100);
        });
      }
    }

    renderLevelSelect(levels, bestTimes = {}) {
      const grid = this.els.levelSelectGrid;
      if (!grid) return;
      grid.innerHTML = '';

      levels.forEach((lvl, idx) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'level-card';

        const num = document.createElement('span');
        num.className = 'level-card-num';
        num.textContent = `SECTOR 0${idx + 1}`;

        const title = document.createElement('span');
        title.className = 'level-card-title';
        title.textContent = lvl.name.replace(/^Sector \d+\s*[—-]\s*/, '');

        const meta = document.createElement('div');
        meta.className = 'level-card-meta';

        const coilPill = document.createElement('span');
        coilPill.className = 'level-meta-pill';
        coilPill.textContent = `${(lvl.solenoids || []).length} COIL${(lvl.solenoids || []).length === 1 ? '' : 'S'}`;

        const pinPill = document.createElement('span');
        pinPill.className = 'level-meta-pill';
        pinPill.textContent = `${lvl.pinLock ? lvl.pinLock.pinCount : 0} PINS`;

        const droneCount = (lvl.drones || []).length;
        const threatPill = document.createElement('span');
        threatPill.className = 'level-meta-pill';
        threatPill.textContent = droneCount > 0 ? `${droneCount} DRONE${droneCount > 1 ? 'S' : ''}` : 'LOW RISK';

        meta.appendChild(coilPill);
        meta.appendChild(pinPill);
        meta.appendChild(threatPill);

        const best = document.createElement('div');
        const rec = bestTimes[idx];
        best.className = 'level-card-best' + (rec !== undefined ? '' : ' unplayed');

        const bestLabel = document.createElement('span');
        bestLabel.textContent = rec !== undefined ? `BEST ${formatTime(rec)}` : 'NO RECORD';

        const playCue = document.createElement('span');
        playCue.textContent = 'LAUNCH →';

        best.appendChild(bestLabel);
        best.appendChild(playCue);

        card.appendChild(num);
        card.appendChild(title);
        card.appendChild(meta);
        card.appendChild(best);

        card.addEventListener('click', () => {
          if (this._onSelectLevel) {
            this._onSelectLevel(idx);
          }
        });

        grid.appendChild(card);
      });
    }

    syncSettings(settings, muted, volume, recordCount = 0) {
      this.setMuted(muted);

      if (this.els.settingMute) {
        const audioOn = !muted;
        this.els.settingMute.textContent = audioOn ? 'ON' : 'OFF';
        this.els.settingMute.classList.toggle('active', audioOn);
        this.els.settingMute.setAttribute('aria-pressed', String(audioOn));
      }

      const pct = Math.round(volume * 100);
      if (this.els.settingVolume) {
        this.els.settingVolume.value = String(pct);
      }
      if (this.els.settingVolumeVal) {
        this.els.settingVolumeVal.textContent = `${pct}%`;
      }

      if (this.els.settingParticles) {
        const on = Boolean(settings.particles);
        this.els.settingParticles.textContent = on ? 'ON' : 'OFF';
        this.els.settingParticles.classList.toggle('active', on);
        this.els.settingParticles.setAttribute('aria-pressed', String(on));
      }

      if (this.els.overlayMenu) {
        this.els.overlayMenu.classList.toggle('no-particles', !settings.particles);
      }

      if (this.els.settingShake) {
        const on = Boolean(settings.shake);
        this.els.settingShake.textContent = on ? 'ON' : 'OFF';
        this.els.settingShake.classList.toggle('active', on);
        this.els.settingShake.setAttribute('aria-pressed', String(on));
      }

      if (this.els.settingRecordsInfo) {
        this.els.settingRecordsInfo.textContent =
          recordCount > 0
            ? `${recordCount} sector record${recordCount > 1 ? 's' : ''} saved locally`
            : 'No sector records saved yet';
      }
    }

    setMuted(muted) {
      if (this.els.btnMute) {
        this.els.btnMute.textContent = muted ? '🔇' : '🔊';
        this.els.btnMute.setAttribute('aria-pressed', String(muted));
      }
    }

    setOverlay(state, meta = {}) {
      const map = {
        MENU: this.els.overlayMenu,
        LEVELS: this.els.overlayLevels,
        INSTRUCTIONS: this.els.overlayInstructions,
        SETTINGS: this.els.overlaySettings,
        CREDITS: this.els.overlayCredits,
        PAUSED: this.els.overlayPause,
        LEVEL_COMPLETE: this.els.overlayLevelComplete,
        GAME_OVER: this.els.overlayGameOver,
        VICTORY: this.els.overlayVictory
      };

      Object.values(map).forEach((el) => {
        if (el) el.classList.add('hidden');
      });

      const active = map[state];
      if (active) active.classList.remove('hidden');

      if (state === 'LEVEL_COMPLETE') {
        if (this.els.levelCompleteTitle) {
          this.els.levelCompleteTitle.textContent = meta.levelName || 'SECTOR CLEARED';
        }
        if (this.els.statLevelTime) {
          this.els.statLevelTime.textContent = formatTime(meta.levelTime || 0);
        }
        if (this.els.statLevelBattery) {
          this.els.statLevelBattery.textContent = `${Math.round(meta.batteryPct || 0)}%`;
        }
      } else if (state === 'GAME_OVER') {
        if (this.els.gameOverReason) {
          this.els.gameOverReason.textContent = meta.reason || 'Hull integrity breached.';
        }
      } else if (state === 'VICTORY') {
        if (this.els.statTotalTime) {
          this.els.statTotalTime.textContent = formatTime(meta.totalTime || 0);
        }
        if (this.els.statTotalSectors) {
          this.els.statTotalSectors.textContent = `${meta.sectors || 0} / ${meta.sectors || 0}`;
        }
      }
    }

    updateHud(snapshot) {
      if (this.els.level) {
        this.els.level.textContent = `${snapshot.levelIndex + 1} / ${snapshot.levelCount}`;
      }

      // HP pips
      const hpKey = `${snapshot.hp}/${snapshot.maxHp}`;
      if (this.els.hp && hpKey !== this._lastHpKey) {
        this._lastHpKey = hpKey;
        this.els.hp.innerHTML = '';
        for (let i = 0; i < snapshot.maxHp; i++) {
          const pip = document.createElement('span');
          pip.className = 'hp-pip' + (i >= snapshot.hp ? ' lost' : '');
          this.els.hp.appendChild(pip);
        }
      }

      // Battery meter
      const pct = Math.round(snapshot.batteryRatio * 100);
      if (this.els.batteryBar) {
        this.els.batteryBar.style.width = `${pct}%`;
        this.els.batteryBar.classList.toggle('low', snapshot.batteryLow);
      }
      if (this.els.batteryText) {
        this.els.batteryText.textContent = `${pct}%`;
      }

      // Solenoids
      if (this.els.coils) {
        this.els.coils.textContent = `${snapshot.poweredCoils} / ${snapshot.totalCoils}`;
      }

      // PinLock badge
      if (this.els.lock && snapshot.lockState !== this._lastLockState) {
        this._lastLockState = snapshot.lockState;
        this.els.lock.classList.remove('open', 'ready');
        if (snapshot.lockState === 'OPEN') {
          this.els.lock.textContent = 'OPEN';
          this.els.lock.classList.add('open');
        } else if (snapshot.lockState === 'READY') {
          this.els.lock.textContent = 'READY';
          this.els.lock.classList.add('ready');
        } else {
          this.els.lock.textContent = 'SEALED';
        }
      }

      if (this.els.time) {
        this.els.time.textContent = formatTime(snapshot.levelTime);
      }

      if (this.els.objective && snapshot.objective) {
        this.els.objective.textContent = snapshot.objective;
      }
    }
  }

  global.UIController = UIController;
})(window);
