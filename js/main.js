/**
 * main.js
 * Application entry point — initializes the HTML5 canvas and starts the Game loop.
 */
(function (global) {
  'use strict';

  function init() {
    const canvas = document.getElementById('gameCanvas');
    if (!canvas) {
      console.error('Could not find #gameCanvas element.');
      return;
    }

    const game = new global.Game(canvas);
    global.game = game;
    game.start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
