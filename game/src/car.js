// car.js — one car's physics and its drawing, nothing else.
// Physics follows the classic 2D arcade-car approach (Marco Monster style):
// velocity is split into forward and lateral parts every step; the tyres kill
// lateral velocity (grip) while the engine pushes forward. Cut the grip with
// the handbrake and the car drifts. No per-frame allocations in the hot path.

function makeCar(spec) {
  return {
    // identity (never changes)
    name: spec.name,
    number: spec.number,
    color: spec.color,
    accent: spec.accent,
    shape: spec.shape, // 'dart' | 'stock' | 'wing' — silhouette per driver
    // handling (per-driver: cars play differently)
    topSpeed: spec.topSpeed, // px/s
    accel: spec.accel, // px/s^2
    grip: spec.grip, // lateral-velocity kill rate
    steerRate: spec.steerRate,
    // state
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0,
    steer: 0, // -1..1, smoothed
    throttle: 0, brake: 0, handbrake: false,
    speedKmh: 0,
    offTrack: false,
    scraping: false,
    drifting: false,
    // race bookkeeping, filled by race.js
    sampleIndex: 0,
    progress: 0, // 0..1 along the loop this lap
    totalProgress: 0, // laps * 1 + progress, for positions
    lap: 1,
    finished: false,
    finishTime: 0,
    bestLap: 0,
    lastLapStart: 0,
  };
}

const KMH_PER_PXS = 0.42; // px/s -> km/h, so 505 px/s reads 212 km/h

function carSpeed(car) {
  return Math.hypot(car.vx, car.vy);
}

function stepCar(car, dt, track, stormGrip) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;

  let vF = car.vx * fx + car.vy * fy; // forward speed
  let vL = car.vx * rx + car.vy * ry; // lateral speed (drift)

  // Steering: sharper at low speed, gentler flat-out, and only while moving.
  const speedAbs = Math.abs(vF);
  const steerAuthority = 2.6 / (1 + speedAbs / 260);
  car.angle += car.steer * steerAuthority * Math.min(1, speedAbs / 60) * dt * (vF >= 0 ? 1 : -1);

  // Engine / brake.
  if (car.throttle > 0) vF += car.accel * car.throttle * dt * (1 - Math.max(0, vF) / car.topSpeed);
  if (car.brake > 0) {
    if (vF > 4) vF -= 620 * car.brake * dt;
    else vF -= 170 * car.brake * dt; // reverse, capped
    if (vF < -90) vF = -90;
  }
  // Drag + rolling resistance.
  vF -= vF * 0.22 * dt + Math.sign(vF) * 6 * dt;

  // Grip kills lateral velocity; handbrake or storm rain cuts it hard.
  let grip = car.grip * stormGrip;
  if (car.handbrake) grip *= 0.32;
  vL *= Math.exp(-grip * dt);
  car.drifting = car.handbrake && Math.abs(vL) > 60;

  // Recompose velocity from the (possibly rotated) frame.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;
  car.vx = nfx * vF + nrx * vL;
  car.vy = nfy * vF + nry * vL;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Track limits: nearest centreline sample, clamp to the edge, scrape.
  const near = track.nearest(car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  const p = near.point;
  const lat = track.lateralOffset(car.x, car.y, near.index);
  const half = p.halfWidth;
  car.offTrack = Math.abs(lat) > half;
  car.scraping = false;
  if (Math.abs(lat) > half + 14) {
    // Pushed into the wall: slide along it, lose speed, spark.
    const over = Math.abs(lat) - (half + 14);
    const sign = lat > 0 ? 1 : -1;
    car.x -= p.nx * sign * over;
    car.y -= p.ny * sign * over;
    const intoWall = car.vx * p.nx * sign + car.vy * p.ny * sign;
    if (intoWall > 0) {
      car.vx -= p.nx * sign * intoWall * 1.4;
      car.vy -= p.ny * sign * intoWall * 1.4;
    }
    car.vx *= 1 - 0.55 * dt;
    car.vy *= 1 - 0.55 * dt;
    car.scraping = true;
  }
  if (car.offTrack) {
    // Grass and gravel drag hard; the bridge has no runoff, only walls.
    if (!p.bridge) {
      car.vx *= 1 - 0.9 * dt;
      car.vy *= 1 - 0.9 * dt;
    }
  }

  car.speedKmh = Math.round(Math.abs(vF) * KMH_PER_PXS);
  car.progress = track.progressAt(car.sampleIndex, car.x, car.y);
}

// --- drawing: each driver reads apart by silhouette, not just by colour ---

function drawCar(ctx, car, scale) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const L = 34; // body length, px
  const W = 17; // body width, px
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 3, L * 0.62, W * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = car.color;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (car.shape === 'dart') {
    // Long nose, pinched tail: Mira, the agile one.
    ctx.moveTo(L * 0.62, 0);
    ctx.lineTo(L * 0.28, -W * 0.52);
    ctx.lineTo(-L * 0.42, -W * 0.42);
    ctx.lineTo(-L * 0.5, 0);
    ctx.lineTo(-L * 0.42, W * 0.42);
    ctx.lineTo(L * 0.28, W * 0.52);
  } else if (car.shape === 'wing') {
    // Wide rear wing, broad shoulders: Sari, the straight-line car.
    ctx.moveTo(L * 0.55, 0);
    ctx.lineTo(L * 0.3, -W * 0.5);
    ctx.lineTo(-L * 0.3, -W * 0.55);
    ctx.lineTo(-L * 0.52, -W * 0.62);
    ctx.lineTo(-L * 0.52, W * 0.62);
    ctx.lineTo(-L * 0.3, W * 0.55);
    ctx.lineTo(L * 0.3, W * 0.5);
  } else {
    // Stock body with a roof scoop: Dimas, the balanced one; Raka too.
    ctx.moveTo(L * 0.58, 0);
    ctx.lineTo(L * 0.32, -W * 0.5);
    ctx.lineTo(-L * 0.45, -W * 0.48);
    ctx.lineTo(-L * 0.52, -W * 0.2);
    ctx.lineTo(-L * 0.52, W * 0.2);
    ctx.lineTo(-L * 0.45, W * 0.48);
    ctx.lineTo(L * 0.32, W * 0.5);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cockpit + helmet.
  ctx.fillStyle = '#101418';
  ctx.beginPath();
  ctx.ellipse(L * 0.05, 0, L * 0.2, W * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = car.accent;
  ctx.beginPath();
  ctx.arc(L * 0.08, 0, 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Rear wing stripe + number roundel, so the car reads at minimap size too.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-L * 0.52, -W * 0.5, 3.5, W);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -L * 0.05, 0.5);

  // Headlights: two dots ahead, they sell speed at night-rain moments.
  ctx.fillStyle = '#fff8c0';
  ctx.beginPath();
  ctx.arc(L * 0.55, -W * 0.3, 1.8, 0, Math.PI * 2);
  ctx.arc(L * 0.55, W * 0.3, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
