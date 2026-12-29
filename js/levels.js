/**
 * levels.js
 * Handcrafted playable sectors for a 960x540 logical canvas.
 */
(function (global) {
  'use strict';

  function perimeterWalls(w = 960, h = 540, t = 20) {
    return [
      { x: 0, y: 0, w: w, h: t },
      { x: 0, y: h - t, w: w, h: t },
      { x: 0, y: 0, w: t, h: h },
      { x: w - t, y: 0, w: t, h: h }
    ];
  }

  const LEVELS = [
    {
      name: 'Sector 1 — Relay Bay',
      objective: 'Energize coil C1 with [SPACE] to drop the laser, crack the lock with [E], then exit.',
      spawn: { x: 95, y: 270 },
      maxHp: 3,
      startCharge: 100,
      exit: { x: 822, y: 220, w: 86, h: 100 },
      walls: [
        ...perimeterWalls(),
        // First bulkhead with middle doorway
        { x: 340, y: 20, w: 22, h: 190 },
        { x: 340, y: 330, w: 22, h: 190 },
        // Cover pillar in central room
        { x: 470, y: 120, w: 28, h: 72 },
        { x: 470, y: 348, w: 28, h: 72 },
        // Exit airlock bulkhead
        { x: 740, y: 20, w: 22, h: 190 },
        { x: 740, y: 330, w: 22, h: 190 }
      ],
      solenoids: [
        { id: 'c1', label: 'C1', x: 220, y: 135, powered: false, targets: ['l1', 'mainLock'] }
      ],
      ballastAssembly: {
        id: 'ballastMain',
        x: 590,
        y: 88,
        sequence: ['A', 'B'],
        beatDuration: 1.6,
        targets: ['mainLock'],
        nodeA: { x: 540, y: 165, label: 'NODE A', active: false },
        nodeB: { x: 645, y: 165, label: 'NODE B', active: false }
      },
      lasers: [
        { id: 'l1', x: 345, y: 210, w: 12, h: 120, disableWhen: ['c1'] }
      ],
      gates: [
        { id: 'exitGate', x: 742, y: 210, w: 18, h: 120, openWhen: ['mainLock'], color: '#22c55e' }
      ],
      pinLock: {
        id: 'mainLock',
        x: 625,
        y: 270,
        pinCount: 3,
        requiredSolenoids: ['c1', 'ballastMain'],
        targetGateId: 'exitGate'
      },
      batteries: [
        { x: 220, y: 405, amount: 40 },
        { x: 545, y: 110, amount: 35 }
      ],
      rechargePads: [
        { x: 72, y: 416, w: 62, h: 62 }
      ],
      shockTiles: [],
      drones: []
    },
    {
      name: 'Sector 2 — Dual Coil Hall',
      objective: 'Power both coils (C1 & C2) while avoiding the patrol drone, then crack the 4-pin lock.',
      spawn: { x: 85, y: 270 },
      maxHp: 3,
      startCharge: 90,
      exit: { x: 830, y: 220, w: 80, h: 100 },
      walls: [
        ...perimeterWalls(),
        // Entry baffles
        { x: 240, y: 20, w: 22, h: 150 },
        { x: 240, y: 370, w: 22, h: 150 },
        // Center island dividing upper and lower coil bays
        { x: 360, y: 235, w: 170, h: 70 },
        // Exit bulkhead
        { x: 760, y: 20, w: 22, h: 190 },
        { x: 760, y: 330, w: 22, h: 190 }
      ],
      solenoids: [
        { id: 'c1', label: 'C1', x: 445, y: 108, powered: false, targets: ['l1', 'mainLock'] },
        { id: 'c2', label: 'C2', x: 445, y: 432, powered: false, targets: ['mainLock'] }
      ],
      ballastAssembly: {
        id: 'ballastMain',
        x: 680,
        y: 86,
        sequence: ['A', 'B', 'A'],
        beatDuration: 1.45,
        targets: ['mainLock'],
        nodeA: { x: 642, y: 162, label: 'NODE A', active: false },
        nodeB: { x: 718, y: 162, label: 'NODE B', active: false }
      },
      lasers: [
        { id: 'l1', x: 530, y: 305, w: 12, h: 215, disableWhen: ['c1'] }
      ],
      gates: [
        { id: 'exitGate', x: 762, y: 210, w: 18, h: 120, openWhen: ['mainLock'], color: '#22c55e' }
      ],
      pinLock: {
        id: 'mainLock',
        x: 682,
        y: 270,
        pinCount: 4,
        requiredSolenoids: ['c1', 'c2', 'ballastMain'],
        targetGateId: 'exitGate'
      },
      batteries: [
        { x: 310, y: 108, amount: 35 },
        { x: 640, y: 440, amount: 40 }
      ],
      rechargePads: [
        { x: 78, y: 78, w: 62, h: 62 }
      ],
      shockTiles: [
        { x: 360, y: 162, w: 72, h: 60, cycle: 3.4, activeDuration: 1.2, offset: 0.4 }
      ],
      drones: [
        {
          radius: 15,
          speed: 135,
          path: [
            { x: 605, y: 90 },
            { x: 605, y: 450 }
          ]
        }
      ]
    },
    {
      name: 'Sector 3 — Core Vault',
      objective: 'Energize all 3 coils (C1, C2, C3), bypass the timed relays, and crack the 5-pin master lock.',
      spawn: { x: 80, y: 270 },
      maxHp: 4,
      startCharge: 95,
      exit: { x: 840, y: 220, w: 74, h: 100 },
      walls: [
        ...perimeterWalls(),
        // Left coil bay divider
        { x: 185, y: 20, w: 20, h: 160 },
        // Mid vertical pillars
        { x: 375, y: 185, w: 22, h: 170 },
        { x: 560, y: 20, w: 22, h: 165 },
        { x: 560, y: 355, w: 22, h: 165 },
        // Exit vault wall
        { x: 785, y: 20, w: 22, h: 195 },
        { x: 785, y: 325, w: 22, h: 195 }
      ],
      solenoids: [
        { id: 'c1', label: 'C1', x: 290, y: 98, powered: false, targets: ['l1', 'mainLock'] },
        { id: 'c2', label: 'C2', x: 472, y: 445, powered: false, targets: ['l2', 'mainLock'] },
        { id: 'c3', label: 'C3', x: 668, y: 100, powered: false, targets: ['mainLock'] }
      ],
      ballastAssembly: {
        id: 'ballastMain',
        x: 470,
        y: 60,
        sequence: ['A', 'B', 'A', 'B'],
        beatDuration: 1.35,
        targets: ['mainLock'],
        nodeA: { x: 424, y: 118, label: 'NODE A', active: false },
        nodeB: { x: 516, y: 118, label: 'NODE B', active: false }
      },
      lasers: [
        { id: 'l1', x: 565, y: 185, w: 12, h: 170, disableWhen: ['c1'] },
        { id: 'l2', x: 785, y: 215, w: 12, h: 110, disableWhen: ['c2'] }
      ],
      gates: [
        { id: 'exitGate', x: 790, y: 215, w: 18, h: 110, openWhen: ['mainLock'], color: '#22c55e' }
      ],
      pinLock: {
        id: 'mainLock',
        x: 720,
        y: 270,
        pinCount: 5,
        requiredSolenoids: ['c1', 'c2', 'c3', 'ballastMain'],
        targetGateId: 'exitGate'
      },
      batteries: [
        { x: 280, y: 440, amount: 40 },
        { x: 475, y: 105, amount: 35 },
        { x: 668, y: 440, amount: 40 }
      ],
      rechargePads: [
        { x: 62, y: 420, w: 62, h: 62 }
      ],
      shockTiles: [
        { x: 240, y: 240, w: 72, h: 62, cycle: 3.0, activeDuration: 1.1, offset: 0.0 },
        { x: 440, y: 240, w: 72, h: 62, cycle: 3.0, activeDuration: 1.1, offset: 1.5 }
      ],
      drones: [
        {
          radius: 15,
          speed: 130,
          path: [
            { x: 230, y: 165 },
            { x: 515, y: 165 }
          ]
        },
        {
          radius: 15,
          speed: 145,
          path: [
            { x: 645, y: 185 },
            { x: 645, y: 395 }
          ]
        }
      ]
    }
  ];

  global.LEVELS = LEVELS;
})(window);
