// The screenshot scenes behind ?shot=start|cover|drift|finish. Each one plays
// the real race forward from a fresh start for a fixed number of steps, with
// the player steered by a simple autopilot (chase the centreline ahead, brake
// for tight corners), so the frame is what a real race looks like and the
// same seed always gives the same frame. The scene paints twice, then sets
// window.__shotReady for the screenshot runner.
import { STEP } from './config.js';
import { aiDrive } from './car.js';
import { PHASE_COUNTDOWN, PHASE_RACING, PHASE_RESULTS } from './race.js';
import { SCREEN_COUNTDOWN, SCREEN_RACING, SCREEN_RESULTS } from './render.js';

const SHOT_STEPS = {
  start: 0,
  cover: 60 * 46,
  drift: 60 * 24,
  finish: 60 * 60,
};

function autopilot(race, targetSpeed) {
  const car = race.state.player;
  const drive = aiDrive(car, race.state.track, targetSpeed, STEP);
  // Brake a little harder into the hairpins than the rivals do.
  return drive;
}

export function stageShot(name, race) {
  const steps = SHOT_STEPS[name] ?? SHOT_STEPS.cover;
  race.startRace();
  // Skip the countdown instantly: the race clock starts at GO.
  race.state.phase = PHASE_RACING;
  race.state.time = 0;
  race.state.lapStart = 0;
  race.state.countdown = 0;
  let screen = SCREEN_RACING;
  if (name === 'start') {
    race.state.phase = PHASE_COUNTDOWN;
    race.state.countdown = 2.4;
    race.state.countdownShown = 3;
    screen = SCREEN_COUNTDOWN;
    return { screen, steps: 0 };
  }
  for (let i = 0; i < steps; i += 1) {
    const drive = autopilot(race, name === 'drift' ? 500 : 560);
    race.step(drive, STEP);
    if (race.state.phase === PHASE_RESULTS) break;
    // The cover (and the drift shot) wait for a real drift: the player sliding
    // through a corner with smoke, rivals close, HUD live — then stop at once.
    if ((name === 'cover' || name === 'drift') && i > 60 * 12 && race.state.player.drifting) break;
    if (name === 'cover' && i > 60 * 55) break;
  }
  if (name === 'finish') {
    // The autopilot may not have finished in 60 s; drive it home: keep
    // stepping until the player crosses the line, then let the field settle.
    let guard = 0;
    while (race.state.phase !== PHASE_RESULTS && guard < 60 * 90) {
      race.step(autopilot(race, 560), STEP);
      guard += 1;
    }
    screen = SCREEN_RESULTS;
  }
  return { screen, steps };
}
