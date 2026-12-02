// Every tuning number and colour for Ember Ridge Rally in one place.
// The world is a fixed 3400x2400 mountain-ridge map; the camera follows the
// player's car, so no rule below depends on the screen size.

export const STEP = 1 / 60;

export const WORLD = { width: 3400, height: 2400 };

export const RACE = {
  laps: 3,
  rivals: 3,
  countdownSeconds: 3,
  /** px/s shown as km/h uses this factor: 620 px/s reads as 223 km/h. */
  kmhFactor: 0.36,
};

export const CAR = {
  length: 34,
  width: 18,
  radius: 15,
  /** px/s^2 of engine force at full throttle on asphalt. */
  accel: 430,
  brake: 760,
  reverseMax: 190,
  /** Top speed on asphalt, px/s. */
  topSpeed: 620,
  /** Top speed while off the asphalt. */
  offroadTopSpeed: 300,
  /** Steering rate at full lock, rad/s, before the speed falloff. */
  steerRate: 2.9,
  /** Grip: how fast sideways slide is pulled back each second (1 = instant). */
  gripRoad: 7.5,
  gripOffroad: 4.5,
  gripDrift: 2.6,
  /** Steering past this while fast starts a drift. */
  driftSteer: 0.55,
  driftSpeed: 320,
};

export const TRACK = {
  halfWidth: 58,
  /** Control points of the ridge circuit, in world coordinates. */
  points: [
    [600, 520], [1150, 430], [1750, 470], [2350, 680],
    [2780, 1080], [2690, 1580], [2220, 1900], [1720, 1740],
    [1420, 2010], [900, 1960], [520, 1620], [440, 1100],
    [540, 760],
  ],
  /** Distance between sampled centreline points, px. */
  sampleStep: 8,
  /** Boost pads: fractions of lap length where a glowing pad sits. */
  boosts: [0.18, 0.52, 0.84],
  boostLength: 90,
  boostExtra: 340,
};

export const RIVALS = [
  { name: 'Ash', color: '#e8b13c', trim: '#7a5a10', speed: 545, skill: 0.94, lineOffset: -24 },
  { name: 'Pip', color: '#4fc3f7', trim: '#0f5b7d', speed: 520, skill: 0.88, lineOffset: 4 },
  { name: 'Fern', color: '#7ed957', trim: '#2c5a1e', speed: 500, skill: 0.82, lineOffset: 24 },
];

export const PLAYER = { name: 'Ember', color: '#ff6a2b', trim: '#7a2c05' };

export const PALETTE = {
  grass: '#3d6b35',
  grassDark: '#33592d',
  dirt: '#6b4a2f',
  rock: '#8a8d94',
  asphalt: '#3a3d44',
  asphaltEdge: '#e8e4d8',
  centreDash: '#f2c94c',
  boost: '#39d5ff',
  tree: '#1f4d22',
  treeTop: '#2f7a33',
  ember: '#ff8c2b',
  hudPanel: 'rgba(12, 14, 20, 0.78)',
  hudText: '#f5f2ea',
  hudMuted: '#b9b3a4',
  accent: '#ff6a2b',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const BEST_KEY = 'ember-ridge-rally.best-lap-ms';
