/**
 * collision.js
 * Pure 2D geometry and collision resolution helpers.
 */
(function (global) {
  'use strict';

  const Collision = {
    clamp(value, min, max) {
      return value < min ? min : value > max ? max : value;
    },

    distance(x1, y1, x2, y2) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      return Math.hypot(dx, dy);
    },

    rectRect(a, b) {
      return (
        a.x < b.x + b.w &&
        a.x + a.w > b.x &&
        a.y < b.y + b.h &&
        a.y + a.h > b.y
      );
    },

    circleCircle(ax, ay, ar, bx, by, br) {
      const dx = bx - ax;
      const dy = by - ay;
      const sum = ar + br;
      return dx * dx + dy * dy <= sum * sum;
    },

    circleRect(cx, cy, r, rect) {
      const closestX = this.clamp(cx, rect.x, rect.x + rect.w);
      const closestY = this.clamp(cy, rect.y, rect.y + rect.h);
      const dx = cx - closestX;
      const dy = cy - closestY;
      return dx * dx + dy * dy < r * r;
    },

    pointInRect(px, py, rect) {
      return (
        px >= rect.x &&
        px <= rect.x + rect.w &&
        py >= rect.y &&
        py <= rect.y + rect.h
      );
    },

    /**
     * Pushes a circle out of an axis-aligned rectangle.
     * Mutates pos ({ x, y }) if colliding and returns true.
     */
    resolveCircleRect(pos, r, rect) {
      const closestX = this.clamp(pos.x, rect.x, rect.x + rect.w);
      const closestY = this.clamp(pos.y, rect.y, rect.y + rect.h);
      let dx = pos.x - closestX;
      let dy = pos.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq >= r * r) {
        return false;
      }

      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const overlap = r - dist;
        pos.x += (dx / dist) * overlap;
        pos.y += (dy / dist) * overlap;
        return true;
      }

      // Circle center is inside the rectangle — push out along shallowest axis.
      const leftPen = pos.x - rect.x;
      const rightPen = rect.x + rect.w - pos.x;
      const topPen = pos.y - rect.y;
      const bottomPen = rect.y + rect.h - pos.y;
      const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

      if (minPen === leftPen) {
        pos.x = rect.x - r;
      } else if (minPen === rightPen) {
        pos.x = rect.x + rect.w + r;
      } else if (minPen === topPen) {
        pos.y = rect.y - r;
      } else {
        pos.y = rect.y + rect.h + r;
      }
      return true;
    },

    /**
     * Keeps a circular entity inside rectangular bounds.
     */
    clampCircleToBounds(pos, r, width, height) {
      pos.x = this.clamp(pos.x, r, width - r);
      pos.y = this.clamp(pos.y, r, height - r);
    }
  };

  global.Collision = Collision;
})(window);
