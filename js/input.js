/**
 * input.js
 * Keyboard and pointer input manager with edge-triggered press helpers.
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

  class InputManager {
    constructor(canvas) {
      this.canvas = canvas;
      this.keys = new Set();
      this.pressed = new Set();
      this.pointerPressed = false;
      this.pointerPos = { x: 0, y: 0 };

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
      };

      this._onPointerDown = (e) => {
        if (!this.canvas) {
          return;
        }
        const rect = this.canvas.getBoundingClientRect();
        const scaleX = this.canvas.width / Math.max(1, rect.width);
        const scaleY = this.canvas.height / Math.max(1, rect.height);
        this.pointerPos.x = (e.clientX - rect.left) * scaleX;
        this.pointerPos.y = (e.clientY - rect.top) * scaleY;
        this.pointerPressed = true;
      };

      global.addEventListener('keydown', this._onKeyDown);
      global.addEventListener('keyup', this._onKeyUp);
      global.addEventListener('blur', this._onBlur);
      if (this.canvas) {
        this.canvas.addEventListener('pointerdown', this._onPointerDown);
      }
    }

    isDown(code) {
      return this.keys.has(code);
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

    consumePointerPress() {
      if (this.pointerPressed) {
        this.pointerPressed = false;
        return { x: this.pointerPos.x, y: this.pointerPos.y };
      }
      return null;
    }

    getMoveVector() {
      let x = 0;
      let y = 0;
      if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
      if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
      if (this.isDown('KeyW') || this.isDown('ArrowUp')) y -= 1;
      if (this.isDown('KeyS') || this.isDown('ArrowDown')) y += 1;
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
      }
    }
  }

  global.InputManager = InputManager;
})(window);
