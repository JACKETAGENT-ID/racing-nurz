// The race itself: countdown, laps, positions, timers and the results table.
// No drawing and no browser in here: step() advances one fixed step and the
// renderer reads the plain state it leaves behind.
import { RACE, STEP } from './config.js';
import { aiDrive, createCar, separateCars, stepCar, CAR_EVENT_BOOST } from './car.js';
import { createTrack } from './track.js';
import { RIVALS, PLAYER } from './config.js';

export const PHASE_MENU = 'menu';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_RESULTS = 'results';

export const RACE_EVENT_BOOST = 1;
export const RACE_EVENT_LAP = 2;
export const RACE_EVENT_FINISH = 4;
export const RACE_EVENT_COUNT = 8;

export function formatTime(ms) {
  if (ms === null || ms === undefined) return '--:--.---';
  const total = Math.floor(ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function createRace() {
  const track = createTrack();
  const grid = [0, -26, 26, -52];
  const cars = [];
  const player = createCar(track, PLAYER, -40, grid[0]);
  cars.push(player);
  RIVALS.forEach((spec, i) => {
    cars.push(createCar(track, spec, -40 - (i + 1) * 0, grid[i + 1]));
  });
  // Rivals start a car-length or two behind so the player sees them ahead.
  cars[1].distance = -70;
  cars[2].distance = -100;
  cars[3].distance = -130;
  for (const car of cars) {
    const spot = track.pointAt(car.distance);
    const px = -Math.sin(spot.heading) * (car === player ? 0 : car === cars[1] ? -26 : car === cars[2] ? 26 : -52);
    const py = Math.cos(spot.heading) * (car === player ? 0 : car === cars[1] ? -26 : car === cars[2] ? 26 : -52);
    car.x = spot.x + px;
    car.y = spot.y + py;
    car.angle = spot.heading;
    car.sampleHint = spot.index;
    // Wrap the grid offset onto the lap so stepCar's lap math starts clean.
    car.distance = ((car.distance % track.total) + track.total) % track.total;
    car.progress = car.distance;
  }

  const state = {
    track,
    cars,
    player,
    phase: PHASE_MENU,
    countdown: RACE.countdownSeconds,
    countdownShown: 3,
    time: 0,
    lapStart: 0,
    currentLapTime: 0,
    bestLap: null,
    position: 4,
    finished: false,
    results: null,
    /** Best lap ever, kept across visits. */
    storedBest: null,
  };

  function positions() {
    return [...cars].sort((a, b) => b.progress - a.progress);
  }

  function startRace() {
    for (const car of cars) {
      car.lap = 1;
      car.armed = false;
      car.progress = car.distance;
      car.finished = false;
      car.finishTime = null;
      car.lapTimes = [];
      car.bestLap = null;
      car.vx = 0;
      car.vy = 0;
    }
    state.phase = PHASE_COUNTDOWN;
    state.countdown = RACE.countdownSeconds;
    state.countdownShown = 3;
    state.time = 0;
    state.lapStart = 0;
    state.currentLapTime = 0;
    state.bestLap = null;
    state.finished = false;
    state.results = null;
    state.position = positions().indexOf(player) + 1;
  }

  function finishCar(car) {
    car.finished = true;
    car.finishTime = state.time;
  }

  function buildResults() {
    const done = cars.filter((c) => c.finished);
    const racing = cars.filter((c) => !c.finished);
    const order = [
      ...done.sort((a, b) => a.finishTime - b.finishTime),
      ...racing.sort((a, b) => b.progress - a.progress),
    ];
    return order.map((car, i) => ({
      place: i + 1,
      name: car.name,
      color: car.color,
      time: car.finishTime,
      bestLap: car.bestLap,
      finished: car.finished,
    }));
  }

  function step(drive, dt) {
    if (state.phase === PHASE_COUNTDOWN) {
      const before = state.countdown;
      state.countdown -= dt;
      const shown = Math.ceil(state.countdown);
      if (shown !== state.countdownShown && shown > 0) {
        state.countdownShown = shown;
        return RACE_EVENT_COUNT;
      }
      if (before > 0 && state.countdown <= 0) {
        state.phase = PHASE_RACING;
        state.time = 0;
        state.lapStart = 0;
        return RACE_EVENT_COUNT;
      }
      return 0;
    }
    if (state.phase !== PHASE_RACING) return 0;

    state.time += dt;
    state.currentLapTime = state.time - state.lapStart;
    let events = 0;

    const playerLapBefore = player.lap;
    const playerEvents = stepCar(player, track, drive, dt);
    if (playerEvents & CAR_EVENT_BOOST) events |= RACE_EVENT_BOOST;
    if (player.lap > playerLapBefore) {
      const lapMs = Math.round((state.time - state.lapStart) * 1000);
      player.lapTimes.push(lapMs);
      if (player.bestLap === null || lapMs < player.bestLap) player.bestLap = lapMs;
      if (state.bestLap === null || lapMs < state.bestLap) state.bestLap = lapMs;
      state.lapStart = state.time;
      events |= RACE_EVENT_LAP;
      if (player.lap > RACE.laps) {
        finishCar(player);
        state.finished = true;
        events |= RACE_EVENT_FINISH;
      }
    }

    cars.forEach((car, i) => {
      if (car === player) return;
      // Rubber band: a rival behind the player runs a touch quicker, one
      // ahead a touch slower, so the field stays close for the whole race.
      const behind = car.progress < player.progress;
      const target = RIVALS[i - 1].speed + (behind ? 42 : -26);
      const rivalDrive = aiDrive(car, track, target, dt);
      const lapBefore = car.lap;
      stepCar(car, track, rivalDrive, dt);
      if (car.lap > lapBefore) {
        const lapMs = Math.round((state.time - (car.lapStart || 0)) * 1000);
        car.lapStart = state.time;
        car.lapTimes.push(lapMs);
        if (car.bestLap === null || lapMs < car.bestLap) car.bestLap = lapMs;
      }
      if (!car.finished && car.lap > RACE.laps) finishCar(car);
    });

    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) separateCars(cars[i], cars[j]);
    }

    const order = positions();
    state.position = order.indexOf(player) + 1;
    if (state.finished && cars.every((c) => c.finished)) {
      state.results = buildResults();
      state.phase = PHASE_RESULTS;
    }
    return events;
  }

  return { state, startRace, step, positions, formatTime };
}

export { STEP };
