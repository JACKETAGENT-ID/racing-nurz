// The ridge circuit: a closed Catmull-Rom spline through TRACK.points, sampled
// into a dense centreline. Everything lap- and road-related reads from here:
// nearest point on the line, off-road test, boost pads, start line.
import { TRACK, WORLD } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildCentreline() {
  const pts = TRACK.points;
  const count = pts.length;
  const samples = [];
  for (let i = 0; i < count; i += 1) {
    const p0 = pts[(i - 1 + count) % count];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % count];
    const p3 = pts[(i + 2) % count];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / TRACK.sampleStep));
    for (let s = 0; s < steps; s += 1) samples.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  // Cumulative length and heading per sample, so a distance along the lap
  // maps to a point and a direction in O(1).
  const length = [0];
  for (let i = 1; i <= samples.length; i += 1) {
    const a = samples[i - 1];
    const b = samples[i % samples.length];
    length.push(length[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = length[samples.length];
  const headings = samples.map((_, i) => {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  });
  return { samples, length, total, headings };
}

export function createTrack() {
  const line = buildCentreline();
  const { samples, length, total, headings } = line;
  const count = samples.length;
  const boosts = TRACK.boosts.map((f) => ({
    start: f * total,
    end: f * total + TRACK.boostLength,
  }));

  /** Distance along the lap of sample `i`. */
  function sampleDistance(i) {
    return length[((i % count) + count) % count];
  }

  /** Nearest centreline sample to (x, y), searching a window around `hint`. */
  function nearest(x, y, hint) {
    let best = hint;
    let bestDist = Infinity;
    const window = 60;
    for (let d = -window; d <= window; d += 1) {
      const i = ((hint + d) % count + count) % count;
      const dx = samples[i][0] - x;
      const dy = samples[i][1] - y;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    return { index: best, dist: Math.sqrt(bestDist) };
  }

  /** Point + heading at a distance `s` along the lap (wraps). */
  function pointAt(s) {
    const wrapped = ((s % total) + total) % total;
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (length[mid] < wrapped) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(0, lo - 1);
    const segLen = length[i + 1] - length[i] || 1;
    const t = (wrapped - length[i]) / segLen;
    const a = samples[i];
    const b = samples[(i + 1) % count];
    return {
      x: a[0] + (b[0] - a[0]) * t,
      y: a[1] + (b[1] - a[1]) * t,
      heading: headings[i],
      index: i,
    };
  }

  function onBoost(s) {
    const wrapped = ((s % total) + total) % total;
    return boosts.some((b) => wrapped >= b.start && wrapped <= b.end);
  }

  return {
    samples,
    length,
    total,
    headings,
    boosts,
    startPoint: pointAt(0),
    sampleDistance,
    nearest,
    pointAt,
    onBoost,
    world: WORLD,
  };
}
