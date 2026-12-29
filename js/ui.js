/**
 * ui.js
 * Synchronizes HUD counters and modal overlays with Game state.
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
        overlayPause: document.getElementById('overlayPause'),
        overlayLevelComplete: document.getElementById('overlayLevelComplete'),
        overlayGameOver: document.getElementById('overlayGameOver'),
        overlayVictory: document.getElementById('overlayVictory'),

        btnStart: document.getElementById('btnStart'),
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
    }

    bindActions(handlers) {
      const bind = (el, fn) => {
        if (el && fn) el.addEventListener('click', fn);
      };
      bind(this.els.btnStart, handlers.onStart);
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
