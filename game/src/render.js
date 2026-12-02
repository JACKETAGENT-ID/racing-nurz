// Everything the eye sees: the ridge, the asphalt, the cars, the HUD, the
// minimap and every screen. The camera follows the player's car; the world
// is drawn in world coordinates and the HUD in screen coordinates.
import { CAR, PALETTE, RACE, TRACK, WORLD } from './config.js';
import { PHASE_COUNTDOWN, PHASE_MENU, PHASE_RACING, PHASE_RESULTS, formatTime } from './race.js';

export const SCREEN_MENU = 'menu';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACING = 'racing';
export const SCREEN_RESULTS = 'results';

function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const random = createRandom(20261203);
  // Scenery the track never touches: trees, rocks and ember bushes, placed
  // once from a fixed seed so every visit looks the same.
  const scenery = [];
  for (let i = 0; i < 260; i += 1) {
    const x = random() * WORLD.width;
    const y = random() * WORLD.height;
    scenery.push({ x, y, kind: random() < 0.62 ? 'tree' : random() < 0.5 ? 'rock' : 'ember', size: 10 + random() * 22 });
  }
  const particles = [];
  let viewW = 1280;
  let viewH = 720;

  function resize(w, h) {
    viewW = w;
    viewH = h;
    canvas.width = w;
    canvas.height = h;
  }

  function spawnParticles(car, dt) {
    if (car.drifting || car.offroad) {
      const backX = car.x - Math.cos(car.angle) * 16;
      const backY = car.y - Math.sin(car.angle) * 16;
      particles.push({
        x: backX + (random() - 0.5) * 10,
        y: backY + (random() - 0.5) * 10,
        vx: (random() - 0.5) * 30,
        vy: (random() - 0.5) * 30,
        life: 0.7,
        max: 0.7,
        size: 5 + random() * 7,
        color: car.offroad ? '#8a6a44' : '#cfd4da',
      });
    }
    if (car.boosting) {
      const backX = car.x - Math.cos(car.angle) * 20;
      const backY = car.y - Math.sin(car.angle) * 20;
      particles.push({
        x: backX, y: backY,
        vx: -Math.cos(car.angle) * 120, vy: -Math.sin(car.angle) * 120,
        life: 0.35, max: 0.35, size: 6 + random() * 5, color: '#39d5ff',
      });
    }
    if (particles.length > 220) particles.splice(0, particles.length - 220);
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function drawScenery(camX, camY, vw, vh) {
    for (const s of scenery) {
      if (s.x < camX - 60 || s.x > camX + vw + 60 || s.y < camY - 60 || s.y > camY + vh + 60) continue;
      if (s.kind === 'tree') {
        ctx.fillStyle = PALETTE.tree;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.treeTop;
        ctx.beginPath();
        ctx.arc(s.x - s.size * 0.15, s.y - s.size * 0.15, s.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.kind === 'rock') {
        ctx.fillStyle = PALETTE.rock;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.arc(s.x - s.size * 0.12, s.y - s.size * 0.14, s.size * 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = PALETTE.ember;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawTrackPath(track, width, style) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    const pts = track.samples;
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.stroke();
  }

  function drawTrack(track) {
    // Dirt shoulder, then a pale edge band, then asphalt, then centre dashes.
    // The edge band peeking out from under the asphalt reads as edge lines.
    drawTrackPath(track, TRACK.halfWidth * 2 + 26, PALETTE.dirt);
    drawTrackPath(track, TRACK.halfWidth * 2 + 6, PALETTE.asphaltEdge);
    drawTrackPath(track, TRACK.halfWidth * 2 - 6, PALETTE.asphalt);
    ctx.setLineDash([26, 34]);
    drawTrackPath(track, 3, PALETTE.centreDash);
    ctx.setLineDash([]);
    // Boost pads: glowing chevrons across the road.
    for (const boost of track.boosts) {
      const mid = track.pointAt((boost.start + boost.end) / 2);
      const nx = -Math.sin(mid.heading);
      const ny = Math.cos(mid.heading);
      ctx.save();
      ctx.translate(mid.x, mid.y);
      ctx.rotate(mid.heading);
      ctx.fillStyle = PALETTE.boost;
      ctx.globalAlpha = 0.85;
      for (const off of [-26, 0, 26]) {
        ctx.beginPath();
        ctx.moveTo(off - 10, -14);
        ctx.lineTo(off + 10, 0);
        ctx.lineTo(off - 10, 14);
        ctx.lineTo(off - 2, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    // Start / finish line: a checkered band across the road at distance 0.
    const start = track.startPoint;
    const nx = -Math.sin(start.heading);
    const ny = Math.cos(start.heading);
    const fx = Math.cos(start.heading);
    const fy = Math.sin(start.heading);
    for (let row = -2; row < 2; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const across = -TRACK.halfWidth + col * (TRACK.halfWidth * 2 / 8);
        const along = row * 7;
        ctx.fillStyle = (row + col) % 2 === 0 ? '#f5f2ea' : '#14161c';
        ctx.fillRect(
          start.x + fx * along + nx * across - 3,
          start.y + fy * along + ny * across - 3,
          8, 8,
        );
      }
    }
  }

  function drawCar(car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, -CAR.length / 2 + 2, -CAR.width / 2 + 3, CAR.length, CAR.width, 7);
    ctx.fill();
    // Body.
    ctx.fillStyle = car.color;
    roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    ctx.fill();
    ctx.fillStyle = car.trim;
    roundRect(ctx, -CAR.length / 2 + 3, -CAR.width / 2 + 2, CAR.length - 6, 3, 2);
    ctx.fill();
    roundRect(ctx, -CAR.length / 2 + 3, CAR.width / 2 - 5, CAR.length - 6, 3, 2);
    ctx.fill();
    // Cabin + windshield.
    ctx.fillStyle = '#10151d';
    roundRect(ctx, -6, -CAR.width / 2 + 4, 13, CAR.width - 8, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(180,220,255,0.85)';
    ctx.fillRect(4, -CAR.width / 2 + 5, 3, CAR.width - 10);
    // Spoiler and headlights.
    ctx.fillStyle = car.trim;
    ctx.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 + 1, 4, CAR.width - 2);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(CAR.length / 2 - 2, -CAR.width / 2 + 3, 2, 4);
    ctx.fillRect(CAR.length / 2 - 2, CAR.width / 2 - 7, 2, 4);
    if (isPlayer) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px ' + 'system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('1', -CAR.length / 2 + 9, 0);
    }
    ctx.restore();
    if (car.boosting) {
      ctx.save();
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(performance.now() / 40);
      ctx.strokeStyle = PALETTE.boost;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(car.x, car.y, CAR.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max) * 0.8;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * (1 - p.life / p.max)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
  }

  function drawHud(state) {
    const player = state.player;
    const kmh = Math.round(Math.abs(player.speed) * RACE.kmhFactor);
    const lap = Math.min(player.lap, RACE.laps);
    // Top-left: lap + position.
    panel(16, 14, 210, 86);
    ctx.fillStyle = PALETTE.hudText;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 30px ' + 'system-ui, sans-serif';
    ctx.fillText(`LAP ${lap}/${RACE.laps}`, 30, 48);
    ctx.font = 'bold 20px ' + 'system-ui, sans-serif';
    ctx.fillStyle = PALETTE.accent;
    ctx.fillText(`P${state.position} / 4`, 30, 78);
    // Top-centre: speed.
    panel(viewW / 2 - 110, 14, 220, 86);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 40px ' + 'system-ui, sans-serif';
    ctx.fillText(`${kmh}`, viewW / 2, 56);
    ctx.font = '16px ' + 'system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.fillText('km/h', viewW / 2, 80);
    if (player.boosting) {
      ctx.fillStyle = PALETTE.boost;
      ctx.font = 'bold 15px ' + 'system-ui, sans-serif';
      ctx.fillText('BOOST', viewW / 2, 98);
    }
    // Top-right: timers.
    panel(viewW - 246, 14, 230, 86);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 22px ' + 'system-ui, sans-serif';
    ctx.fillText(formatTime(Math.round(state.time * 1000)), viewW - 30, 46);
    ctx.font = '15px ' + 'system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.fillText(`LAP ${formatTime(Math.round(state.currentLapTime * 1000))}`, viewW - 30, 70);
    ctx.fillText(`BEST ${formatTime(state.bestLap)}`, viewW - 30, 90);
    // Off-road warning.
    if (player.offroad && player.speed > 60) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffb13c';
      ctx.font = 'bold 18px ' + 'system-ui, sans-serif';
      ctx.fillText('OFF ROAD — SLOW!', viewW / 2, 128);
    }
    drawMinimap(state);
  }

  function drawMinimap(state) {
    const w = 190;
    const h = 132;
    const x = viewW - w - 16;
    const y = viewH - h - 16;
    panel(x, y, w, h);
    const scale = Math.min((w - 24) / WORLD.width, (h - 24) / WORLD.height);
    const ox = x + (w - WORLD.width * scale) / 2;
    const oy = y + (h - WORLD.height * scale) / 2;
    const pts = state.track.samples;
    ctx.strokeStyle = '#c9c2b2';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ox + pts[0][0] * scale, oy + pts[0][1] * scale);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(ox + pts[i][0] * scale, oy + pts[i][1] * scale);
    ctx.closePath();
    ctx.stroke();
    for (const car of state.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * scale, oy + car.y * scale, car === state.player ? 5 : 4, 0, Math.PI * 2);
      ctx.fill();
      if (car === state.player) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function drawCountdown(state) {
    const shown = state.countdown > 0 ? Math.ceil(state.countdown) : 0;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (shown > 0) {
      ctx.fillStyle = 'rgba(12,14,20,0.55)';
      ctx.beginPath();
      ctx.arc(viewW / 2, viewH / 2 - 40, 74, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.accent;
      ctx.font = 'bold 96px ' + 'system-ui, sans-serif';
      ctx.fillText(String(shown), viewW / 2, viewH / 2 - 40);
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = 'bold 22px ' + 'system-ui, sans-serif';
      ctx.fillText('GET READY', viewW / 2, viewH / 2 + 60);
    }
    ctx.textBaseline = 'alphabetic';
  }

  function drawGoFlash() {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7ed957';
    ctx.font = 'bold 84px ' + 'system-ui, sans-serif';
    ctx.fillText('GO!', viewW / 2, viewH / 2 - 40);
  }

  function drawMenu(state, buttons) {
    ctx.fillStyle = 'rgba(10, 16, 12, 0.72)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.ember;
    ctx.font = 'bold 64px ' + 'system-ui, sans-serif';
    ctx.fillText('EMBER RIDGE', viewW / 2, viewH / 2 - 130);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 64px ' + 'system-ui, sans-serif';
    ctx.fillText('RALLY', viewW / 2, viewH / 2 - 62);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '20px ' + 'system-ui, sans-serif';
    ctx.fillText('3 laps around a winding mountain ridge — beat Ash, Pip and Fern.', viewW / 2, viewH / 2 - 18);
    ctx.fillText('Arrows / WASD to drive  •  P pause  •  M mute  •  boost pads glow blue', viewW / 2, viewH / 2 + 14);
    if (state.storedBest !== null) {
      ctx.fillStyle = PALETTE.centreDash;
      ctx.font = 'bold 18px ' + 'system-ui, sans-serif';
      ctx.fillText(`Your best lap: ${formatTime(state.storedBest)}`, viewW / 2, viewH / 2 + 46);
    }
    const b = buttons.start;
    ctx.fillStyle = PALETTE.accent;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px ' + 'system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('START RACE', viewW / 2, b.y + b.h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '15px ' + 'system-ui, sans-serif';
    ctx.fillText('or press Enter', viewW / 2, b.y + b.h + 30);
  }

  function drawResults(state, buttons) {
    ctx.fillStyle = 'rgba(10, 16, 12, 0.78)';
    ctx.fillRect(0, 0, viewW, viewH);
    const rows = state.results || [];
    const panelW = 520;
    const panelH = 120 + rows.length * 44;
    const px = (viewW - panelW) / 2;
    const py = (viewH - panelH) / 2 - 10;
    panel(px, py, panelW, panelH);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 36px ' + 'system-ui, sans-serif';
    ctx.fillText('RACE RESULTS', viewW / 2, py + 52);
    const playerPlace = rows.find((r) => r.name === state.player.name);
    ctx.fillStyle = playerPlace && playerPlace.place === 1 ? '#7ed957' : PALETTE.accent;
    ctx.font = 'bold 22px ' + 'system-ui, sans-serif';
    ctx.fillText(
      playerPlace ? (playerPlace.place === 1 ? 'You win the ridge!' : `You finished P${playerPlace.place}`) : '',
      viewW / 2, py + 86,
    );
    ctx.textAlign = 'left';
    rows.forEach((row, i) => {
      const y = py + 118 + i * 44;
      ctx.fillStyle = row.color;
      ctx.beginPath();
      ctx.arc(px + 36, y - 6, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = 'bold 20px ' + 'system-ui, sans-serif';
      ctx.fillText(`P${row.place}  ${row.name}`, px + 56, y);
      ctx.textAlign = 'right';
      ctx.font = '19px ' + 'system-ui, sans-serif';
      ctx.fillStyle = PALETTE.hudMuted;
      ctx.fillText(row.finished ? formatTime(Math.round(row.time * 1000)) : 'DNF', px + panelW - 24, y);
      ctx.textAlign = 'left';
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '16px ' + 'system-ui, sans-serif';
    ctx.fillText(`Best lap: ${formatTime(state.bestLap)}`, viewW / 2, py + panelH - 18);
    const b = buttons.again;
    ctx.fillStyle = PALETTE.accent;
    roundRect(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px ' + 'system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('RACE AGAIN', viewW / 2, b.y + b.h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(10, 16, 12, 0.6)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 52px ' + 'system-ui, sans-serif';
    ctx.fillText('PAUSED', viewW / 2, viewH / 2);
    ctx.font = '20px ' + 'system-ui, sans-serif';
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.fillText('Press P or click to resume', viewW / 2, viewH / 2 + 40);
  }

  function draw(state, screen, buttons, dt, goFlash) {
    // Camera: follow the player, zoomed in a little so the cars read large,
    // clamped to the world.
    const ZOOM = 1.3;
    const player = state.player;
    const vw = viewW / ZOOM;
    const vh = viewH / ZOOM;
    const camX = Math.max(0, Math.min(WORLD.width - vw, player.x - vw / 2));
    const camY = Math.max(0, Math.min(WORLD.height - vh, player.y - vh / 2));
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, 0, viewW, viewH);
    // Soft grass patches for texture: faint circles, never hard rectangles.
    for (let i = 0; i < 48; i += 1) {
      const gx = ((i * 733) % WORLD.width) - camX;
      const gy = ((i * 521) % WORLD.height) - camY;
      if (gx > -160 && gx < vw && gy > -120 && gy < vh) {
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = PALETTE.grassDark;
        ctx.beginPath();
        ctx.arc(gx * ZOOM + 70 * ZOOM, gy * ZOOM + 55 * ZOOM, (46 + (i % 5) * 12) * ZOOM, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.setTransform(ZOOM, 0, 0, ZOOM, -camX * ZOOM, -camY * ZOOM);
    drawScenery(camX, camY, vw, vh);
    drawTrack(state.track);
    for (const car of state.cars) spawnParticles(car, dt);
    updateParticles(dt);
    drawParticles();
    // Rivals first, player on top.
    for (const car of state.cars) if (car !== player) drawCar(car, false);
    drawCar(player, true);
    ctx.restore();

    if (screen === SCREEN_RACING || screen === SCREEN_COUNTDOWN) {
      drawHud(state);
      if (screen === SCREEN_COUNTDOWN) drawCountdown(state);
      if (goFlash > 0) drawGoFlash();
    }
    if (screen === SCREEN_MENU) drawMenu(state, buttons);
    if (screen === SCREEN_RESULTS) drawResults(state, buttons);
  }

  return { resize, draw, drawPaused, view: () => ({ w: viewW, h: viewH }) };
}
