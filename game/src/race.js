// race.js — the race itself: grid, countdown, laps, positions, the storm,
// results, and the particles (smoke, sparks, rain) the feel is made of.
// One fixed-step update; no rendering here, render.js reads this state.

const DRIVERS = [
  { name: 'RAKA', number: 7, color: '#f5b301', accent: '#111111', shape: 'stock',
    topSpeed: 505, accel: 330, grip: 7.5, steerRate: 1, skill: null }, // the player
  { name: 'MIRA', number: 12, color: '#12b5a5', accent: '#ffffff', shape: 'dart',
    topSpeed: 478, accel: 350, grip: 8.6, steerRate: 1, skill: { lookahead: 170, lane: -16, brakeNerve: 0.9, cruise: 0.99, wobble: 0.5, wobbleSeed: 1.3 } },
  { name: 'DIMAS', number: 33, color: '#d92626', accent: '#ffffff', shape: 'stock',
    topSpeed: 492, accel: 335, grip: 7.9, steerRate: 1, skill: { lookahead: 150, lane: 14, brakeNerve: 0.65, cruise: 0.98, wobble: 0.3, wobbleSeed: 4.7 } },
  { name: 'SARI', number: 88, color: '#8b46e8', accent: '#ffe14d', shape: 'wing',
    topSpeed: 520, accel: 315, grip: 7.0, steerRate: 1, skill: { lookahead: 130, lane: 20, brakeNerve: 0.45, cruise: 1.0, wobble: 0.4, wobbleSeed: 8.2 } },
];

const STORM_AFTER_SECONDS = 150; // "STORM IN 2:30" — the named deadline
const COUNTDOWN_SECONDS = 3.6; // 3-2-1-GO with lights

function makeRace(track, audio) {
  const race = {
    track, audio,
    phase: 'menu', // menu | countdown | racing | finished
    countdownT: 0,
    raceTime: 0,
    stormT: STORM_AFTER_SECONDS,
    stormActive: false,
    stormGrip: 1,
    cars: [],
    drivers: [],
    player: null,
    positions: [],
    message: null, // { text, sub, until }
    particles: [],
    rain: [],
    results: null,
    lapFlash: 0,
    finishedCount: 0,
  };

  function gridSpot(slot) {
    // 2-wide staggered grid just PAST the line, so the first wrap of the
    // start line is a genuine lap completion and lap 1 times from GO.
    // The front row sits furthest past the line: pole really is P1.
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    // Stagger every car, not just every row, so the grid order reads as
    // P1..P4 by progress: slot 0 furthest past the line, slot 3 last.
    const ahead = 148 - row * 62 - col * 8;
    const side = (col === 0 ? -30 : 30);
    const at = track.pointAt(ahead);
    return {
      x: at.x + Math.cos(at.angle + Math.PI / 2) * side,
      y: at.y + Math.sin(at.angle + Math.PI / 2) * side,
      angle: at.angle,
    };
  }

  function placeOnGrid() {
    // Player starts LAST (P4): the race is about fighting through the field.
    // order[car] = grid slot: Raka 3, Mira 0, Dimas 1, Sari 2.
    const order = [3, 0, 1, 2];
    race.cars.forEach((car, i) => {
      const spot = gridSpot(order[i]);
      car.x = spot.x; car.y = spot.y; car.angle = spot.angle;
      car.vx = 0; car.vy = 0; car.steer = 0;
      car.throttle = 0; car.brake = 0; car.handbrake = false;
      car.lap = 1; car.lapsDone = 0; car.finished = false; car.finishTime = 0;
      car.bestLap = 0; car.lastLapStart = 0;
      const near = track.nearest(car.x, car.y, 0);
      car.sampleIndex = near.index;
      car.progress = track.progressAt(car.sampleIndex, car.x, car.y);
      car._prevProgress = car.progress;
      car.totalProgress = car.progress;
    });
    race.positions = race.cars.slice().sort((a, b) => b.totalProgress - a.totalProgress);
    race.raceTime = 0;
    race.stormT = STORM_AFTER_SECONDS;
    race.stormActive = false;
    race.stormGrip = 1;
    race.particles.length = 0;
    race.rain.length = 0;
    race.results = null;
    race.finishedCount = 0;
  }

  race.buildCars = function buildCars() {
    race.cars = DRIVERS.map((d) => makeCar(d));
    race.drivers = race.cars.slice(1).map((car, i) => makeDriver(car, DRIVERS[i + 1].skill));
    race.player = race.cars[0];
    placeOnGrid();
  };

  race.startCountdown = function startCountdown() {
    race.phase = 'countdown';
    race.countdownT = COUNTDOWN_SECONDS;
    race.message = { text: '3', sub: 'PETIR BAY GP — 3 LAPS', until: 0 };
    if (audio) audio.countdownBeep(0);
  };

  race.showMessage = function showMessage(text, sub, seconds) {
    race.message = { text, sub: sub || '', until: race.raceTime + seconds };
  };

  function spawnParticles(car) {
    // Drift smoke from the rear wheels; sparks + shake food from the walls.
    if (car.drifting && Math.abs(car.vx) + Math.abs(car.vy) > 120) {
      for (let i = 0; i < 2; i++) {
        race.particles.push({
          kind: 'smoke',
          x: car.x - Math.cos(car.angle) * 16 + (Math.random() - 0.5) * 10,
          y: car.y - Math.sin(car.angle) * 16 + (Math.random() - 0.5) * 10,
          vx: -car.vx * 0.08 + (Math.random() - 0.5) * 20,
          vy: -car.vy * 0.08 + (Math.random() - 0.5) * 20,
          life: 0, maxLife: 0.7 + Math.random() * 0.5, size: 5 + Math.random() * 7,
        });
      }
    }
    if (car.scraping) {
      for (let i = 0; i < 3; i++) {
        race.particles.push({
          kind: 'spark',
          x: car.x + (Math.random() - 0.5) * 20,
          y: car.y + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * 260,
          vy: (Math.random() - 0.5) * 260,
          life: 0, maxLife: 0.25 + Math.random() * 0.2, size: 1.5 + Math.random() * 1.5,
        });
      }
      if (audio && car === race.player) audio.scrape();
    }
  }

  function stepParticles(dt) {
    for (let i = race.particles.length - 1; i >= 0; i--) {
      const p = race.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke') { p.size += 26 * dt; p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; }
      if (p.life >= p.maxLife) race.particles.splice(i, 1);
    }
    if (race.particles.length > 420) race.particles.splice(0, race.particles.length - 420);
    // Rain falls only while the storm is on; it is drawn in screen space.
    if (race.stormActive) {
      while (race.rain.length < 90) {
        race.rain.push({ x: Math.random() * 1280, y: Math.random() * 720, v: 520 + Math.random() * 260 });
      }
      for (const drop of race.rain) {
        drop.y += drop.v * dt;
        drop.x -= drop.v * 0.22 * dt;
        if (drop.y > 730) { drop.y = -10; drop.x = Math.random() * 1400; }
      }
    }
  }

  function countLap(car) {
    const prev = car._prevProgress;
    const now = car.progress;
    if (car.finished) {
      // Already home: a later line crossing is a cooldown lap, not a new lap.
      car._prevProgress = now;
      return;
    }
    if (prev > 0.9 && now < 0.1) {
      // A full loop is done: lapsDone only ever grows, so totalProgress is
      // monotonic and positions never flicker at the line.
      const lapTime = race.raceTime - car.lastLapStart;
      car.lastLapStart = race.raceTime;
      if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lapsDone += 1;
      car.lap = car.lapsDone + 1;
      if (car.lapsDone >= track.TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = race.raceTime;
        race.finishedCount += 1;
        if (car === race.player) {
          race.phase = 'finished';
          race.results = buildResults();
          race.showMessage('FINISH', 'P' + positionOf(car) + ' — ' + formatTime(car.finishTime), 999);
          if (audio) audio.fanfare();
        }
      } else if (car === race.player) {
        if (car.lap === track.TOTAL_LAPS) {
          race.showMessage('FINAL LAP', 'One more around Teluk Petir', 2.2);
          if (audio) audio.countdownBeep(2);
        } else {
          race.showMessage('LAP ' + car.lap + '/' + track.TOTAL_LAPS, 'Best ' + formatTime(car.bestLap), 2.0);
          if (audio) audio.countdownBeep(1);
        }
      }
    } else if (prev < 0.1 && now > 0.9) {
      // Crossed the line backwards: ignore, do not un-lap.
    }
    car._prevProgress = now;
    car.totalProgress = car.lapsDone + now;
    if (car.finished) car.totalProgress = track.TOTAL_LAPS + 1 + (1 - Math.min(1, car.finishTime / 600));
  }

  function positionOf(car) {
    return race.positions.indexOf(car) + 1;
  }

  function buildResults() {
    const order = race.cars.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    return order.map((car, i) => ({
      pos: i + 1,
      name: car.name,
      number: car.number,
      color: car.color,
      time: car.finished ? formatTime(car.finishTime) : 'LAP ' + car.lap + '/' + track.TOTAL_LAPS,
      best: car.bestLap ? formatTime(car.bestLap) : '—',
      you: car === race.player,
    }));
  }

  race.step = function step(dt, input, autopilot) {
    if (race.phase === 'countdown') {
      race.countdownT -= dt;
      const n = Math.ceil(race.countdownT - 0.6);
      const label = race.countdownT <= 0.6 ? 'GO!' : String(Math.max(1, n));
      if (!race.message || race.message.text !== label) {
        race.message = { text: label, sub: 'PETIR BAY GP — 3 LAPS', until: 0 };
        if (audio) audio.countdownBeep(label === 'GO!' ? 3 : 0);
      }
      if (race.countdownT <= 0) {
        race.phase = 'racing';
        race.raceTime = 0;
        race.cars.forEach((c) => { c.lastLapStart = 0; });
        race.showMessage('GO!', 'Out-brake them into Tikungan Kilat', 1.2);
      }
      stepParticles(dt);
      return;
    }
    if (race.phase !== 'racing' && race.phase !== 'finished') { stepParticles(dt); return; }

    race.raceTime += dt;
    if (race.message && race.raceTime > race.message.until) race.message = null;
    if (race.lapFlash > 0) race.lapFlash -= dt;

    // The storm: a named deadline with a real consequence.
    if (!race.stormActive) {
      race.stormT -= dt;
      if (race.stormT <= 0) {
        race.stormActive = true;
        race.stormGrip = 0.85;
        race.showMessage('STORM HITS', 'Rain on the bridge — grip down', 3);
        if (audio) audio.storm();
      }
    }

    // Player input (or autopilot in demo / staged shots).
    const p = race.player;
    if (!p.finished) {
      if (autopilot) {
        stepAutopilot(p, dt, track);
      } else if (input) {
        p.throttle = input.up ? 1 : 0;
        p.brake = input.down ? 1 : 0;
        p.handbrake = !!input.handbrake;
        const steerTarget = (input.left ? -1 : 0) + (input.right ? 1 : 0);
        p.steer += (steerTarget - p.steer) * Math.min(1, dt * 10);
      }
    } else {
      p.throttle = 0; p.brake = 0.3; p.steer *= 0.9;
    }

    for (const driver of race.drivers) stepDriver(driver, dt, track, race.player, true);
    for (const car of race.cars) {
      stepCar(car, dt, track, race.stormGrip);
      spawnParticles(car);
      countLap(car);
    }
    race.positions = race.cars.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    stepParticles(dt);
  };

  race.reset = function reset() {
    placeOnGrid();
    race.phase = 'menu';
    race.message = null;
  };

  race.formatTime = formatTime;
  race.positionOf = positionOf;
  return race;
}

function formatTime(t) {
  if (!t || t <= 0) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3);
}
