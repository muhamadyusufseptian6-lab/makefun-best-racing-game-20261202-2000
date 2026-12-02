// render.js — everything the eye sees: the bay, the track, the cars, the
// particles, and the HUD. The camera follows the player; the HUD lives in
// screen space at the edges, never over the road. All drawing reads race
// state, it never writes it (except the camera shake decay).

const VIEW_W = 1280;
const VIEW_H = 720;

function makeRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const state = {
    camX: 0, camY: 0, shake: 0,
    // Pre-rendered track layer (drawn once per resize/zoom, blitted per frame).
    trackLayer: null,
  };

  function buildTrackLayer(track) {
    const layer = document.createElement('canvas');
    layer.width = track.WORLD_W;
    layer.height = track.WORLD_H;
    const g = layer.getContext('2d');

    // Ground: grass with mown stripes + a sandy rim.
    g.fillStyle = '#3f7a34';
    g.fillRect(0, 0, track.WORLD_W, track.WORLD_H);
    g.fillStyle = '#3a7030';
    for (let y = 0; y < track.WORLD_H; y += 160) {
      if ((y / 160) % 2 === 0) g.fillRect(0, y, track.WORLD_W, 80);
    }
    // Scattered trees (deterministic positions, seeded by index).
    let seed = 1234567;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < 420; i++) {
      const x = rnd() * track.WORLD_W;
      const y = rnd() * track.WORLD_H;
      const near = track.nearest(x, y, 0);
      if (near.dist < 150) continue; // keep the road clear
      const inBay = ((x - track.BAY.x) / track.BAY.rx) ** 2 + ((y - track.BAY.y) / track.BAY.ry) ** 2 < 1.2;
      if (inBay) continue;
      g.fillStyle = '#2c5a24';
      g.beginPath(); g.arc(x, y, 10 + rnd() * 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#4c8a3a';
      g.beginPath(); g.arc(x - 3, y - 3, 7 + rnd() * 6, 0, Math.PI * 2); g.fill();
    }

    // The bay: open water the bridge crosses.
    const bayGrad = g.createRadialGradient(track.BAY.x, track.BAY.y, 60, track.BAY.x, track.BAY.y, track.BAY.rx);
    bayGrad.addColorStop(0, '#2f7fb8');
    bayGrad.addColorStop(1, '#1d5a8a');
    g.fillStyle = bayGrad;
    g.beginPath();
    g.ellipse(track.BAY.x, track.BAY.y, track.BAY.rx, track.BAY.ry, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(track.BAY.x, track.BAY.y, track.BAY.rx - 26, track.BAY.ry - 22, 0, 0.4, 2.2);
    g.stroke();
    g.beginPath();
    g.ellipse(track.BAY.x, track.BAY.y, track.BAY.rx - 70, track.BAY.ry - 60, 0, 2.6, 4.4);
    g.stroke();

    // Track bed: wide dark ribbon + kerbs, drawn as one path.
    const pts = track.points;
    // Outer kerb (red/white) — draw as thick dashed stroke along the edges.
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (const side of [1, -1]) {
      g.beginPath();
      for (let i = 0; i <= pts.length; i++) {
        const p = pts[i % pts.length];
        const x = p.x + p.nx * side * (p.halfWidth + 10);
        const y = p.y + p.ny * side * (p.halfWidth + 10);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.strokeStyle = '#c8c8c8';
      g.lineWidth = 20;
      g.stroke();
    }
    // Asphalt: one stroked centreline, smooth at any width.
    g.beginPath();
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
    }
    g.closePath();
    g.strokeStyle = '#33373c';
    g.lineWidth = 124;
    g.stroke();
    // Bridge deck: wooden planks + rails over the water stretch.
    g.beginPath();
    let bridgeRun = false;
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      if (p.bridge && !bridgeRun) { g.moveTo(p.x, p.y); bridgeRun = true; }
      else if (p.bridge) g.lineTo(p.x, p.y);
    }
    g.strokeStyle = '#7a5a34';
    g.lineWidth = 84;
    g.stroke();
    // Plank seams across the bridge.
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 2;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!p.bridge || i % 3 !== 0) continue;
      g.beginPath();
      g.moveTo(p.x - p.tx * 0 + p.nx * -40, p.y + p.ny * -40);
      g.lineTo(p.x + p.nx * 40, p.y + p.ny * 40);
      g.stroke();
    }
    // Bridge rails.
    for (const side of [1, -1]) {
      g.beginPath();
      for (let i = 0; i <= pts.length; i++) {
        const p = pts[i % pts.length];
        if (!p.bridge) continue;
        const x = p.x + p.nx * side * 46;
        const y = p.y + p.ny * side * 46;
        if (i === 0 || !pts[(i - 1 + pts.length) % pts.length].bridge) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokeStyle = '#e8b13c';
      g.lineWidth = 5;
      g.stroke();
    }

    // Centre dashes (skip the bridge, the planks are the texture there).
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 4;
    g.setLineDash([26, 34]);
    g.beginPath();
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      if (p.bridge) continue;
      if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
    }
    g.stroke();
    g.setLineDash([]);

    // Brake-zone chevrons: three amber arrows before each sharp corner.
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (!p.brakeZone || i % 4 !== 0) continue;
      const a = Math.atan2(p.ty, p.tx);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(a);
      g.fillStyle = 'rgba(255,176,32,0.85)';
      g.beginPath();
      g.moveTo(-14, -16); g.lineTo(2, 0); g.lineTo(-14, 16); g.lineTo(-6, 0);
      g.closePath(); g.fill();
      g.restore();
    }

    // Start/finish: chequered band across the road at sample 0.
    const s0 = pts[0];
    const sA = Math.atan2(s0.ty, s0.tx);
    g.save();
    g.translate(s0.x, s0.y);
    g.rotate(sA);
    const sq = 11;
    for (let r = -5; r < 5; r++) {
      for (let c = 0; c < 2; c++) {
        g.fillStyle = (r + c) % 2 === 0 ? '#f2f2f2' : '#111111';
        g.fillRect(c * sq - sq, r * sq, sq, sq);
      }
    }
    g.restore();
    return layer;
  }

  function drawWorld(race, dt) {
    const track = race.track;
    if (!state.trackLayer) state.trackLayer = buildTrackLayer(track);
    const p = race.player;
    // Camera: follow the player, look a little ahead of travel.
    const lookX = p.x + p.vx * 0.22;
    const lookY = p.y + p.vy * 0.22;
    state.camX += (lookX - VIEW_W / 2 - state.camX) * Math.min(1, dt * 5);
    state.camY += (lookY - VIEW_H / 2 - state.camY) * Math.min(1, dt * 5);
    state.camX = Math.max(0, Math.min(track.WORLD_W - VIEW_W, state.camX));
    state.camY = Math.max(0, Math.min(track.WORLD_H - VIEW_H, state.camY));
    if (p.scraping) state.shake = Math.min(9, state.shake + 5);
    state.shake *= Math.max(0, 1 - dt * 7);
    const shX = (Math.random() - 0.5) * state.shake;
    const shY = (Math.random() - 0.5) * state.shake;

    ctx.save();
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    // Storm darkening + vignette while the rain is on.
    ctx.translate(-Math.round(state.camX + shX), -Math.round(state.camY + shY));
    ctx.drawImage(state.trackLayer, 0, 0);

    // Particles under the cars: smoke first, sparks on top.
    for (const pt of race.particles) {
      const a = 1 - pt.life / pt.maxLife;
      if (pt.kind === 'smoke') {
        ctx.fillStyle = 'rgba(210,210,210,' + (a * 0.55).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255,200,60,' + a.toFixed(2) + ')';
        ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size * 2.4);
      }
    }

    // Speed lines at over 160 km/h: they sell velocity in a still frame.
    if (p.speedKmh > 160 && race.phase === 'racing') {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      const n = Math.floor((p.speedKmh - 160) / 12);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 260 + Math.random() * 320;
        const x = p.x + Math.cos(a) * r;
        const y = p.y + Math.sin(a) * r;
        const ux = Math.cos(p.angle);
        const uy = Math.sin(p.angle);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + ux * 46, y + uy * 46);
        ctx.stroke();
      }
    }

    // Cars, backmarkers first so the player draws on top.
    const sorted = race.cars.slice().sort((a, b) => a.totalProgress - b.totalProgress);
    for (const car of sorted) drawCar(ctx, car, 1);

    // Player marker: a small yellow triangle above the player's car.
    ctx.save();
    ctx.translate(p.x, p.y - 34);
    ctx.fillStyle = '#ffe14d';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 8); ctx.lineTo(-8, -4); ctx.lineTo(8, -4); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();

    // Rain overlay in screen space.
    if (race.stormActive) {
      ctx.fillStyle = 'rgba(10,20,40,0.18)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.strokeStyle = 'rgba(200,220,255,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const drop of race.rain) {
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x - 8, drop.y + 22);
      }
      ctx.stroke();
    }
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(8,12,16,0.78)';
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
  }

  function drawHud(race) {
    const p = race.player;
    const track = race.track;
    const pos = race.positionOf(p);

    // Top bar: LAP | SPEED | POS | BEST | STORM — the five systems, one glance.
    panel(16, 14, 1248, 64);
    ctx.textBaseline = 'middle';
    // LAP
    ctx.fillStyle = '#8fa3b0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LAP', 36, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(Math.min(p.lap, track.TOTAL_LAPS) + '/' + track.TOTAL_LAPS, 36, 56);
    // SPEED
    ctx.fillStyle = '#8fa3b0';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('SPEED', 210, 34);
    ctx.fillStyle = p.speedKmh > 180 ? '#ffe14d' : '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(p.speedKmh, 210, 56);
    ctx.fillStyle = '#8fa3b0';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('km/h', 292, 60);
    // Speed bar under the number.
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(210, 68, 130, 5);
    ctx.fillStyle = '#ffe14d';
    ctx.fillRect(210, 68, 130 * Math.min(1, p.speedKmh / 212), 5);
    // POSITION
    ctx.fillStyle = '#8fa3b0';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('POSITION', 420, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('P' + pos + '/4', 420, 56);
    // BEST LAP
    ctx.fillStyle = '#8fa3b0';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('BEST LAP', 560, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(race.formatTime(p.bestLap), 560, 56);
    // RACE TIME
    ctx.fillStyle = '#8fa3b0';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('RACE', 730, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(race.formatTime(race.raceTime), 730, 56);
    // STORM — the named deadline.
    ctx.fillStyle = race.stormActive ? '#ff5a4d' : '#7ec8ff';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(race.stormActive ? 'STORM IS HERE' : 'STORM IN', 880, 34);
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(race.stormActive ? 'GRIP DOWN' : formatStorm(race.stormT), 880, 56);
    // Corner name ticker.
    ctx.fillStyle = '#8fa3b0';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('NEXT: ' + track.cornerNameAt(p.progress), 1244, 34);
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('TELUK PETIR', 1244, 58);
    ctx.textAlign = 'left';

    // Position tower, right edge.
    panel(1136, 96, 128, 132);
    ctx.fillStyle = '#8fa3b0';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('FIELD', 1152, 112);
    race.positions.forEach((car, i) => {
      const y = 132 + i * 24;
      ctx.fillStyle = car.color;
      ctx.fillRect(1152, y - 6, 12, 12);
      ctx.fillStyle = car === p ? '#ffe14d' : '#ffffff';
      ctx.font = (car === p ? 'bold ' : '') + '14px sans-serif';
      ctx.fillText('P' + (i + 1) + '  ' + car.name + (car === p ? '  ◄ YOU' : ''), 1170, y);
    });

    // Minimap, bottom-right: the whole track shape + every car as a dot.
    drawMinimap(race, 1050, 560, 214, 134);

    // Controls hint, bottom-left (fades once racing).
    if (race.phase !== 'racing' || race.raceTime < 6) {
      panel(16, 668, 300, 36);
      ctx.fillStyle = '#c8d4dc';
      ctx.font = '13px sans-serif';
      ctx.fillText('↑/W gas   ↓/S brake   ←/→ steer   SPACE drift   P pause', 28, 686);
    }

    // Off-track warning.
    if (p.offTrack && race.phase === 'racing') {
      ctx.fillStyle = '#ff5a4d';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — SLOWING', VIEW_W / 2, 110);
      ctx.textAlign = 'left';
    }

    drawMessage(race);
    if (race.phase === 'menu') drawMenu(race);
    if (race.phase === 'finished' && race.results) drawResults(race);
  }

  function formatStorm(t) {
    const s = Math.max(0, Math.ceil(t));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function drawMinimap(race, x, y, w, h) {
    const track = race.track;
    panel(x - 8, y - 8, w + 16, h + 16);
    const sx = w / track.WORLD_W;
    const sy = h / track.WORLD_H;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    for (let i = 0; i <= track.COUNT; i++) {
      const pt = track.points[i % track.COUNT];
      if (i === 0) ctx.moveTo(pt.x * sx, pt.y * sy); else ctx.lineTo(pt.x * sx, pt.y * sy);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Start/finish tick.
    const s0 = track.points[0];
    ctx.fillStyle = '#ffe14d';
    ctx.fillRect(s0.x * sx - 4, s0.y * sy - 4, 8, 8);
    // Cars.
    for (const car of race.cars) {
      ctx.fillStyle = car.color;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(car.x * sx, car.y * sy, car === race.player ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMessage(race) {
    const m = race.message;
    if (!m) return;
    if (race.phase === 'finished' && race.results) return; // results own the frame
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,12,16,0.72)';
    const w = Math.max(240, m.text.length * 34);
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - w / 2, 200, w, m.sub ? 96 : 70, 12);
    ctx.fill();
    ctx.fillStyle = m.text === 'GO!' || m.text === 'FINISH' ? '#7dff6a' : '#ffffff';
    ctx.font = 'bold 52px sans-serif';
    ctx.fillText(m.text, VIEW_W / 2, m.sub ? 242 : 246);
    if (m.sub) {
      ctx.fillStyle = '#c8d4dc';
      ctx.font = '16px sans-serif';
      ctx.fillText(m.sub, VIEW_W / 2, 276);
    }
    ctx.textAlign = 'left';
  }

  function drawMenu(race) {
    ctx.fillStyle = 'rgba(6,10,14,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('PETIR BAY GP', VIEW_W / 2, 190);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('3 laps  •  4 drivers  •  12 corners  •  1 storm bridge', VIEW_W / 2, 232);
    ctx.fillStyle = '#c8d4dc';
    ctx.font = '16px sans-serif';
    ctx.fillText('Out-brake Mira, Dimas and Sari around Teluk Petir — and beat the storm home.', VIEW_W / 2, 262);
    ctx.fillText('Brake early into the chevrons. The bridge has no runoff. The storm cuts grip.', VIEW_W / 2, 288);
    // Start button (mouse) + key hint.
    ctx.fillStyle = '#f5b301';
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - 130, 330, 260, 64, 10);
    ctx.fill();
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('START RACE', VIEW_W / 2, 370);
    ctx.fillStyle = '#c8d4dc';
    ctx.font = '15px sans-serif';
    ctx.fillText('or press ENTER  •  ↑/W gas  •  ←/→ steer  •  SPACE drift  •  P pause', VIEW_W / 2, 430);
    ctx.fillText('You start P4. The field stays close — every overtake is earned.', VIEW_W / 2, 458);
    ctx.textAlign = 'left';
  }

  function drawResults(race) {
    ctx.fillStyle = 'rgba(6,10,14,0.66)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    panel(VIEW_W / 2 - 300, 130, 600, 340);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('PETIR BAY GP — RESULTS', VIEW_W / 2, 178);
    ctx.font = 'bold 15px sans-serif';
    ctx.fillStyle = '#c8d4dc';
    ctx.fillText('3 laps around Teluk Petir  •  storm ' + (race.stormActive ? 'hit' : 'held off'), VIEW_W / 2, 206);
    race.results.forEach((r, i) => {
      const y = 240 + i * 44;
      ctx.fillStyle = r.color;
      ctx.fillRect(VIEW_W / 2 - 260, y - 14, 16, 16);
      ctx.fillStyle = r.you ? '#ffe14d' : '#ffffff';
      ctx.font = (r.you ? 'bold ' : '') + '18px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('P' + r.pos + '  #' + r.number + ' ' + r.name + (r.you ? '  ◄ YOU' : ''), VIEW_W / 2 - 236, y);
      ctx.textAlign = 'right';
      ctx.fillText(r.time + '   best ' + r.best, VIEW_W / 2 + 260, y);
      ctx.textAlign = 'center';
    });
    ctx.fillStyle = '#c8d4dc';
    ctx.font = '15px sans-serif';
    ctx.fillText('Press R to race again', VIEW_W / 2, 440);
    ctx.textAlign = 'left';
  }

  function drawCountdownLights(race) {
    if (race.phase !== 'countdown') return;
    // One light per second of the 3.6 s countdown; all three burn at GO.
    const elapsed = COUNTDOWN_SECONDS - race.countdownT;
    const lightsOn = race.countdownT <= 0.6 ? 3 : Math.min(3, Math.floor(elapsed) + 1);
    ctx.save();
    ctx.translate(VIEW_W / 2, 150);
    for (let i = 0; i < 3; i++) {
      const on = i < lightsOn;
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(-70 + i * 70, 0, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = on ? '#ff2e2e' : '#3a1515';
      ctx.beginPath(); ctx.arc(-70 + i * 70, 0, 20, 0, Math.PI * 2); ctx.fill();
      if (on) {
        ctx.fillStyle = 'rgba(255,46,46,0.35)';
        ctx.beginPath(); ctx.arc(-70 + i * 70, 0, 30, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  function render(race, dt) {
    drawWorld(race, dt);
    drawCountdownLights(race);
    drawHud(race);
  }

  return { render, buildTrackLayer, VIEW_W, VIEW_H };
}
