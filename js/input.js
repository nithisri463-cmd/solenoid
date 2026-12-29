/**
 * input.js
 * Centralized keyboard & mouse/pointer input management system.
 * Maps raw key codes and canvas pointer events to semantic game actions.
 */
(function (global) {
  'use strict';

  const PREVENT_SCROLL_KEYS = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space'
  ]);

  const DEFAULT_BINDINGS = {
    moveLeft: ['KeyA', 'ArrowLeft'],
    moveRight: ['KeyD', 'ArrowRight'],
    moveUp: ['KeyW', 'ArrowUp'],
    moveDown: ['KeyS', 'ArrowDown'],
    pulse: ['Space'],
    dash: ['ShiftLeft', 'ShiftRight', 'KeyQ'],
    interact: ['KeyE', 'Enter'],
    pause: ['Escape', 'KeyP'],
    restart: ['KeyR'],
    mute: ['KeyM']
  };

  class InputManager {
    constructor(canvas, bindings = DEFAULT_BINDINGS) {
      this.canvas = canvas;
      this.bindings = bindings;
      this.keys = new Set();
      this.pressed = new Set();
      this.pointerPressed = false;
      this.pointerPos = { x: 0, y: 0, inside: false, button: 0 };

      this._updatePointerCoords = (e) => {
        if (!this.canvas) return;
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = this.canvas.width / Math.max(1, rect.width);
        const scaleY = this.canvas.height / Math.max(1, rect.height);
        this.pointerPos.x = (e.clientX - rect.left) * scaleX;
        this.pointerPos.y = (e.clientY - rect.top) * scaleY;
        this.pointerPos.inside = true;
      };

      this._onKeyDown = (e) => {
        const code = e.code || e.key;
        if (PREVENT_SCROLL_KEYS.has(code)) {
          e.preventDefault();
        }
        if (!this.keys.has(code)) {
          this.pressed.add(code);
        }
        this.keys.add(code);
      };

      this._onKeyUp = (e) => {
        const code = e.code || e.key;
        this.keys.delete(code);
      };

      this._onBlur = () => {
        this.keys.clear();
        this.pressed.clear();
        this.pointerPressed = false;
        this.pointerPos.inside = false;
      };

      this._onPointerDown = (e) => {
        this._updatePointerCoords(e);
        this.pointerPos.button = e.button || 0;
        this.pointerPressed = true;
      };

      this._onPointerMove = (e) => {
        this._updatePointerCoords(e);
      };

      this._onPointerLeave = () => {
        this.pointerPos.inside = false;
      };

      global.addEventListener('keydown', this._onKeyDown);
      global.addEventListener('keyup', this._onKeyUp);
      global.addEventListener('blur', this._onBlur);
      if (this.canvas) {
        this.canvas.addEventListener('pointerdown', this._onPointerDown);
        this.canvas.addEventListener('pointermove', this._onPointerMove);
        this.canvas.addEventListener('pointerleave', this._onPointerLeave);
      }
    }

    isDown(code) {
      return this.keys.has(code);
    }

    isActionDown(action) {
      const codes = this.bindings[action];
      if (!codes) return false;
      for (let i = 0; i < codes.length; i++) {
        if (this.keys.has(codes[i])) return true;
      }
      return false;
    }

    consumePress(codes) {
      const list = Array.isArray(codes) ? codes : [codes];
      for (let i = 0; i < list.length; i++) {
        if (this.pressed.has(list[i])) {
          this.pressed.delete(list[i]);
          return true;
        }
      }
      return false;
    }

    consumeAction(action) {
      const codes = this.bindings[action];
      if (!codes) return false;
      return this.consumePress(codes);
    }

    getMousePos() {
      return {
        x: this.pointerPos.x,
        y: this.pointerPos.y,
        inside: this.pointerPos.inside
      };
    }

    consumePointerPress() {
      if (this.pointerPressed) {
        this.pointerPressed = false;
        return {
          x: this.pointerPos.x,
          y: this.pointerPos.y,
          button: this.pointerPos.button
        };
      }
      return null;
    }

    getMoveVector() {
      let x = 0;
      let y = 0;
      if (this.isActionDown('moveLeft')) x -= 1;
      if (this.isActionDown('moveRight')) x += 1;
      if (this.isActionDown('moveUp')) y -= 1;
      if (this.isActionDown('moveDown')) y += 1;
      const len = Math.hypot(x, y);
      if (len > 0) {
        x /= len;
        y /= len;
      }
      return { x, y };
    }

    clearTransient() {
      this.pressed.clear();
      this.pointerPressed = false;
    }

    destroy() {
      global.removeEventListener('keydown', this._onKeyDown);
      global.removeEventListener('keyup', this._onKeyUp);
      global.removeEventListener('blur', this._onBlur);
      if (this.canvas) {
        this.canvas.removeEventListener('pointerdown', this._onPointerDown);
        this.canvas.removeEventListener('pointermove', this._onPointerMove);
        this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
      }
    }
  }

  global.InputManager = InputManager;
})(window);
