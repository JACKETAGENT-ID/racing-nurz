// One car: arcade physics with a drift feel. The car has a heading and a
// velocity vector; steering turns the heading, grip pulls the velocity back
// toward the heading, and hard steering at speed leaves sideways slide behind
// (drift). Off the asphalt the engine and grip both fall away.
import { CAR, TRACK } from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createCar(track, spec, startDistance, lateral) {
  const spot = track.pointAt(startDistance);
  const px = -Math.sin(spot.heading) * lateral;
  const py = Math.cos(spot.heading) * lateral;
  return {
    name: spec.name,
    color: spec.color,
    trim: spec.trim,
    /** Racing-line offset from the centreline, so rivals run in own lanes. */
    lineOffset: spec.lineOffset ?? 0,
    x: spot.x + px,
    y: spot.y + py,
    angle: spot.heading,
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    drifting: false,
    offroad: false,
    boosting: false,
    // The wrapped centreline distance of the starting spot (a negative
    // startDistance means "that far before the line", i.e. near the lap end).
    distance: track.sampleDistance(spot.index),
    // The grid sits just before the line: the first crossing is the start,
    // not a lap — laps only count once the car is armed by crossing it.
    armed: false,
    lap: 1,
    progress: startDistance,
    sampleHint: spot.index,
    finished: false,
    finishTime: null,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    smoke: 0,
  };
}

/**
 * One fixed step. `drive` is { throttle: -1..1, steer: -1..1 } where throttle
 * 1 is full gas, -1 full brake/reverse. Returns events as flags.
 */
export const CAR_EVENT_BOOST = 1;

export function stepCar(car, track, drive, dt) {
  const near = track.nearest(car.x, car.y, car.sampleHint);
  car.sampleHint = near.index;
  car.offroad = near.dist > TRACK.halfWidth;
  const wasBoosting = car.boosting;
  car.boosting = !car.offroad && track.onBoost(car.distance);

  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const forwardSpeed = car.vx * forwardX + car.vy * forwardY;
  const sideX = -forwardY;
  const sideY = forwardX;
  let sideSpeed = car.vx * sideX + car.vy * sideY;

  const speedFactor = clamp(Math.abs(forwardSpeed) / 260, 0, 1);
  const steerTarget = clamp(drive.steer, -1, 1);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 10);
  const turn = car.steer * CAR.steerRate * (0.35 + 0.65 * (1 - speedFactor * 0.55));
  car.angle += turn * dt * (forwardSpeed >= 0 ? 1 : -1) * clamp(Math.abs(forwardSpeed) / 60, 0, 1);

  const top = car.offroad ? CAR.offroadTopSpeed : CAR.topSpeed;
  let accel = 0;
  if (drive.throttle > 0) accel = CAR.accel * drive.throttle * (car.offroad ? 0.45 : 1);
  else if (drive.throttle < 0) accel = CAR.brake * drive.throttle;
  if (forwardSpeed > top && drive.throttle > 0) accel = 0;
  if (forwardSpeed < -CAR.reverseMax && drive.throttle < 0) accel = 0;
  if (car.boosting) accel += TRACK.boostExtra;

  const newForward = forwardSpeed + accel * dt;
  car.drifting =
    Math.abs(car.steer) > CAR.driftSteer && Math.abs(forwardSpeed) > CAR.driftSpeed && !car.offroad;
  const grip = car.offroad ? CAR.gripOffroad : car.drifting ? CAR.gripDrift : CAR.gripRoad;
  sideSpeed *= Math.exp(-grip * dt);
  if (Math.abs(sideSpeed) < 1) sideSpeed = 0;

  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  car.vx = fx * newForward + -fy * sideSpeed;
  car.vy = fy * newForward + fx * sideSpeed;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Lap distance: the centreline distance the car has actually covered,
  // advanced from its nearest sample (windowed, so reversing unwinds it).
  const prev = car.distance;
  car.distance = track.sampleDistance(near.index);
  if (prev > track.total * 0.75 && car.distance < track.total * 0.25) {
    if (car.armed) car.lap += 1;
    else car.armed = true;
  } else if (prev < track.total * 0.25 && car.distance > track.total * 0.75) {
    if (car.armed) car.lap -= 1;
  }
  car.progress = (car.lap - 1) * track.total + car.distance;
  car.smoke = car.drifting ? 1 : Math.max(0, car.smoke - dt * 3);

  let events = 0;
  if (car.boosting && !wasBoosting) events |= CAR_EVENT_BOOST;
  return events;
}

/** Push two overlapping cars apart so the field cannot stack. */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR.radius * 2 + 8;
  if (dist === 0 || dist >= min) return;
  const push = (min - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const damp = 0.6;
  a.vx -= nx * 30 * damp;
  a.vy -= ny * 30 * damp;
  b.vx += nx * 30 * damp;
  b.vy += ny * 30 * damp;
}

/** Steering + throttle for an AI car chasing its own lane on the centreline. */
export function aiDrive(car, track, targetSpeed, dt) {
  const ahead = track.pointAt(car.distance + 60 + car.speed * 0.28);
  const off = car.lineOffset ?? 0;
  const targetX = ahead.x - Math.sin(ahead.heading) * off;
  const targetY = ahead.y + Math.cos(ahead.heading) * off;
  const desired = Math.atan2(targetY - car.y, targetX - car.x);
  const steer = clamp(angleDiff(desired, car.angle) * 1.9, -1, 1);
  const forward = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
  const throttle = forward < targetSpeed ? 1 : forward > targetSpeed + 60 ? -0.4 : 0.25;
  return { throttle, steer };
}
