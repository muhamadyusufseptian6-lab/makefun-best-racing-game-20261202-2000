// ai.js — the three rivals: Mira, Dimas, Sari. Each one drives the same racing
// line differently (lookahead, lane offset, braking nerve, top speed), and a
// rubber band keeps the field close for a whole race: a rival pulling away
// loses a little pace, one falling behind finds a little more. Nobody ever
// teleports; the band only trims target speed, so every overtake is real.

function makeDriver(car, skill) {
  return {
    car,
    // skill: how this driver plays, all in the open
    lookahead: skill.lookahead, // px ahead to aim at
    lane: skill.lane, // lateral offset from the centreline, px
    brakeNerve: skill.brakeNerve, // 0..1, higher = brakes later
    cruise: skill.cruise, // fraction of top speed held on straights
    wobble: skill.wobble, // steering noise, makes them feel human
    wobbleSeed: skill.wobbleSeed,
    wobbleT: 0,
  };
}

// Target speed for the corner ahead: slow for the corner you are about to
// reach, not the one you are in. That is the whole "brake early" lesson,
// and the AI does it too, so the player can out-brake them into a hairpin.
function aiTargetSpeed(driver, track) {
  const car = driver.car;
  const speed = carSpeed(car);
  const ahead = Math.min(420, 140 + speed * 0.55);
  const lookSamples = Math.max(2, Math.round(ahead / 26));
  let worst = 0;
  for (let k = 1; k <= lookSamples; k++) {
    worst = Math.max(worst, Math.abs(track.points[(car.sampleIndex + k) % track.COUNT].curve));
  }
  // curve ~0.02 on a straight, ~0.16 in the hairpins.
  const cornerFactor = Math.max(0.34, 1 - (worst - 0.02) * 5.2);
  let target = car.topSpeed * cornerFactor * driver.cruise;
  // Bravery: a nervy driver holds more speed into the corner.
  target *= 0.94 + driver.brakeNerve * 0.08;
  return target;
}

function stepDriver(driver, dt, track, player, rubberBand) {
  const car = driver.car;
  if (car.finished) { car.throttle = 0; car.brake = 0.4; car.steer = 0; return; }

  // Stuck recovery: pinned against a wall at walking pace, reverse out.
  // The timer lives on the car, so the autopilot's fresh ghost keeps it too.
  const speed = carSpeed(car);
  if (speed < 30 && (car.offTrack || car.scraping)) {
    car._stuckT = (car._stuckT || 0) + dt;
  } else {
    car._stuckT = 0;
  }
  if (car._stuckT > 1.5) {
    car.throttle = 0;
    car.brake = 1; // reverse
    car.steer = -Math.sign(driver.lane || 1) * 0.7;
    car.handbrake = false;
    if (car._stuckT > 2.4) car._stuckT = 0;
    return;
  }

  driver.wobbleT += dt;
  const wob = Math.sin(driver.wobbleT * 1.7 + driver.wobbleSeed) * driver.wobble;

  // Aim point: the racing line ahead, offset into this driver's lane.
  const look = driver.lookahead + speed * 0.28;
  const steps = Math.max(1, Math.round(look / 26));
  const aim = track.points[(car.sampleIndex + steps) % track.COUNT];
  const tx = aim.x + aim.nx * (driver.lane + wob * 14);
  const ty = aim.y + aim.ny * (driver.lane + wob * 14);

  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const targetSteer = Math.max(-1, Math.min(1, diff * 2.4));
  // Smooth the wheel: no snapping, and slower hands at speed.
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * (speed > 300 ? 5 : 8));

  // Pace: rubber band around the player keeps the field within a few seconds.
  let target = aiTargetSpeed(driver, track);
  if (rubberBand && player) {
    const gap = car.totalProgress - player.totalProgress; // laps ahead (+) / behind (-)
    if (gap > 0.02) target *= 0.93; // pulling away: ease off
    else if (gap < -0.02) target *= 1.06; // falling behind: push
  }
  const vF = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
  if (vF < target) { car.throttle = 1; car.brake = 0; }
  else { car.throttle = 0; car.brake = vF > target + 40 ? 0.8 : 0.15; }
  car.handbrake = false;
}

// Autopilot for the player's car (demo + screenshot staging): the same
// racing-line brain, with the player's own handling. Used only when the game
// is opened with ?demo=1 or a staged ?shot=, never in a real race.
function stepAutopilot(car, dt, track) {
  const ghost = {
    car,
    lookahead: 150, lane: 0, brakeNerve: 0.7, cruise: 0.97, wobble: 0.1,
    wobbleSeed: 3.1, wobbleT: car._autoT || 0,
  };
  car._autoT = ghost.wobbleT + dt;
  stepDriver(ghost, dt, track, null, false);
}
