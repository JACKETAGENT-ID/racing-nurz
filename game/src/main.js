// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: menu,
// countdown, racing and results.
//
// ?shot=start|cover|drift|finish (with &seed=N, ignored: the track is fixed)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRace, PHASE_COUNTDOWN, PHASE_MENU, PHASE_RACING, PHASE_RESULTS, RACE_EVENT_BOOST, RACE_EVENT_COUNT, RACE_EVENT_FINISH, RACE_EVENT_LAP } from './race.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_MENU, SCREEN_RACING, SCREEN_RESULTS } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace();
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function announce(message) {
  status.textContent = message;
}

function fitCanvas() {
  renderer.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function buttons() {
  const { w, h } = renderer.view();
  return {
    start: { x: w / 2 - 130, y: h / 2 + 78, w: 260, h: 62 },
    again: { x: w / 2 - 130, y: h / 2 + 130, w: 260, h: 56 },
  };
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  // Paint many frames (no simulation steps): particles such as drift smoke
  // and boost flames accumulate, so the still shows the race mid-motion.
  const FRAMES = 24;
  function paint() {
    renderer.draw(race.state, scene.screen, buttons(), STEP, 0);
    painted += 1;
    if (painted < FRAMES) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_MENU;
  let paused = false;
  let goFlash = 0;
  let accumulator = 0;
  let last = performance.now();
  race.state.storedBest = readBest() || null;

  function startRace() {
    audio.unlock();
    race.startRace();
    screen = SCREEN_COUNTDOWN;
    announce('Race starting. Three, two, one, go.');
  }

  function react(events) {
    if (events & RACE_EVENT_BOOST) audio.boost();
    if (events & RACE_EVENT_LAP) {
      audio.lap();
      const lapMs = race.state.player.lapTimes[race.state.player.lapTimes.length - 1];
      announce(`Lap ${race.state.player.lap - 1} done in ${race.state.bestLap ? '' : ''}${(lapMs / 1000).toFixed(3)} seconds.`);
      if (race.state.bestLap !== null && race.state.bestLap <= (race.state.storedBest ?? Infinity)) {
        race.state.storedBest = race.state.bestLap;
        saveBest(race.state.bestLap);
      }
    }
    if (events & RACE_EVENT_COUNT) {
      const shown = race.state.countdown > 0 ? Math.ceil(race.state.countdown) : 0;
      audio.countdownTick(shown);
      if (shown === 0) goFlash = 0.9;
    }
    if (events & RACE_EVENT_FINISH) {
      audio.finish();
      announce('Finished! See the results.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    if (goFlash > 0) goFlash -= elapsed;

    for (const action of input.consumePressed()) {
      if (action === 'mute') {
        const muted = audio.toggleMute();
        announce(muted ? 'Sound off.' : 'Sound on.');
      }
      if (action === 'confirm') {
        audio.unlock();
        if (screen === SCREEN_MENU) startRace();
        else if (screen === SCREEN_RESULTS) startRace();
      }
      if (action === 'pause' && (screen === SCREEN_RACING || screen === SCREEN_COUNTDOWN)) {
        paused = !paused;
        announce(paused ? 'Paused.' : 'Resumed.');
      }
      if (action === 'restart' && screen === SCREEN_RACING) startRace();
    }
    for (const click of input.consumeClicks()) {
      audio.unlock();
      const b = buttons();
      if (screen === SCREEN_MENU && input.inside(click, b.start)) startRace();
      else if (screen === SCREEN_RESULTS && input.inside(click, b.again)) startRace();
      else if (paused) paused = false;
    }

    if (!paused && (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACING)) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        const events = race.step(input.drive(), STEP);
        react(events);
        accumulator -= STEP;
      }
      if (race.state.phase === PHASE_RESULTS) screen = SCREEN_RESULTS;
      else if (race.state.phase === PHASE_COUNTDOWN) screen = SCREEN_COUNTDOWN;
      else if (race.state.phase === PHASE_RACING) screen = SCREEN_RACING;
      audio.engine(race.state.player.speed, race.state.player.drifting, race.state.player.boosting);
    } else if (screen === SCREEN_MENU || screen === SCREEN_RESULTS) {
      audio.engine(0, false, false);
    }

    renderer.draw(race.state, screen, buttons(), elapsed, goFlash);
    if (paused) renderer.drawPaused();
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

/** Headless self-check used by the playtest: drive the whole race with the
 * autopilot and report the laps, the finish and the best lap. */
window.__game = {
  race,
  mode: () => race.state.phase,
  state: () => ({
    phase: race.state.phase,
    lap: race.state.player.lap,
    position: race.state.position,
    speedKmh: Math.round(Math.abs(race.state.player.speed) * 0.36),
    time: race.state.time,
    bestLap: race.state.bestLap,
    results: race.state.results,
  }),
  autoRace: (seconds) => {
    race.startRace();
    race.state.phase = PHASE_RACING;
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps; i += 1) {
      const drive = { throttle: 1, steer: 0 };
      const car = race.state.player;
      const ahead = race.state.track.pointAt(car.distance + 60 + car.speed * 0.28);
      const desired = Math.atan2(ahead.y - car.y, ahead.x - car.x);
      let d = desired - car.angle;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      drive.steer = Math.max(-1, Math.min(1, d * 1.9));
      race.step(drive, STEP);
      if (race.state.phase === PHASE_RESULTS) break;
    }
    return {
      phase: race.state.phase,
      lap: race.state.player.lap,
      laps: race.state.player.lapTimes,
      bestLap: race.state.bestLap,
      results: race.state.results,
      time: race.state.time,
    };
  },
};
