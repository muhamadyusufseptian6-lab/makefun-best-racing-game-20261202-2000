// main.js — bootstrap: fixed-step loop, pause/restart wiring, and the staged
// screenshot modes (?shot=start|race|drift|finish) that place the cars with
// the game's own code and freeze the frame. Demo mode (?demo=1) autopilots
// the player's car so the game can be watched hands-free.

(function main() {
  const params = new URLSearchParams(location.search);
  const seedParam = params.get('seed');
  const shot = params.get('shot');
  const demo = params.get('demo') === '1';

  // Seeded RNG for staged shots: the same seed stages the same frame.
  if (seedParam !== null) {
    let s = (parseInt(seedParam, 10) || 1) >>> 0;
    Math.random = () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const canvas = document.getElementById('game');
  const audio = makeAudio();
  const race = makeRace(TRACK, audio);
  const renderer = makeRenderer(canvas);
  race.buildCars();

  let paused = false;
  let frozen = false; // staged shots: render, never step
  let autopilot = demo;

  const input = makeInput(canvas, {
    onEnter() {
      audio.unlock();
      if (race.phase === 'menu') race.startCountdown();
      else if (race.phase === 'finished') { race.reset(); race.startCountdown(); }
    },
    onPause() {
      if (race.phase === 'racing') paused = !paused;
    },
    onRestart() {
      race.reset();
      race.startCountdown();
      paused = false;
    },
    onClick(x, y) {
      audio.unlock();
      if (race.phase === 'menu') {
        // START RACE button: centred, 330..394 px down.
        if (x >= 510 && x <= 770 && y >= 330 && y <= 394) race.startCountdown();
      } else if (race.phase === 'finished') {
        race.reset();
        race.startCountdown();
      }
    },
  });

  // --- staged screenshots: place cars with the game's own track math ---
  function placeCarAt(car, lapProgress, lap, lateral, speedKmh, driftAngle) {
    const at = TRACK.pointAt(lapProgress * TRACK.length);
    const nx = -Math.sin(at.angle);
    const ny = Math.cos(at.angle);
    car.x = at.x + nx * lateral;
    car.y = at.y + ny * lateral;
    car.angle = at.angle + (driftAngle || 0);
    const v = speedKmh / 0.42;
    car.vx = Math.cos(car.angle) * v;
    car.vy = Math.sin(car.angle) * v;
    car.lapsDone = lap - 1;
    car.lap = lap;
    car.lastLapStart = 0;
    const near = TRACK.nearest(car.x, car.y, 0);
    car.sampleIndex = near.index;
    car.progress = TRACK.progressAt(car.sampleIndex, car.x, car.y);
    car.totalProgress = car.lapsDone + car.progress;
    car._prevProgress = car.progress;
    car.finished = false;
    car.speedKmh = speedKmh;
  }

  function seedSmoke(car, count) {
    for (let i = 0; i < count; i++) {
      race.particles.push({
        kind: 'smoke',
        x: car.x - Math.cos(car.angle) * (18 + i * 9) + (Math.random() - 0.5) * 12,
        y: car.y - Math.sin(car.angle) * (18 + i * 9) + (Math.random() - 0.5) * 12,
        vx: -car.vx * 0.05, vy: -car.vy * 0.05,
        life: i * 0.05, maxLife: 0.9, size: 6 + i * 1.6,
      });
    }
  }

  function stageShot(name) {
    const p = race.player;
    const [mira, dimas, sari] = race.drivers.map((d) => d.car);
    race.phase = 'racing';
    race.message = null;
    if (name === 'start') {
      race.reset();
      race.startCountdown();
      // Advance the countdown to the "2" light.
      for (let i = 0; i < 72; i++) race.step(1 / 120, input, false);
      frozen = true;
      return;
    }
    if (name === 'race') {
      // Cover: lap 2, final straight, finish line ahead, full field in view.
      race.raceTime = 96.412;
      race.stormT = 107;
      p.bestLap = 52.481;
      placeCarAt(p, 0.965, 2, -14, 184, -0.16);
      placeCarAt(mira, 0.978, 2, 18, 188, 0);
      placeCarAt(dimas, 0.952, 2, 22, 178, 0.1);
      placeCarAt(sari, 0.928, 2, -24, 171, -0.08);
      p.drifting = true;
      seedSmoke(p, 9);
      seedSmoke(dimas, 4);
    } else if (name === 'drift') {
      // Hairpin Batu Karang, lap 1: sideways, smoke, chevrons ahead.
      race.raceTime = 34.208;
      race.stormT = 128;
      p.bestLap = 0;
      placeCarAt(p, 0.235, 1, 8, 96, -0.42);
      placeCarAt(mira, 0.252, 1, -18, 104, -0.1);
      placeCarAt(dimas, 0.221, 1, 16, 92, 0.12);
      placeCarAt(sari, 0.198, 1, -10, 88, 0);
      p.drifting = true;
      seedSmoke(p, 14);
    } else if (name === 'finish') {
      // Final lap, metres from the line: autopilot across it, results up.
      race.raceTime = 168.733;
      race.stormT = 4;
      race.stormActive = true;
      race.stormGrip = 0.85;
      p.bestLap = 51.902;
      placeCarAt(p, 0.972, 3, -10, 192, 0);
      placeCarAt(mira, 0.981, 3, 16, 194, 0);
      placeCarAt(dimas, 0.955, 3, -20, 186, 0);
      placeCarAt(sari, 0.93, 3, 12, 180, 0);
      // The final lap started ~52 s before this moment, so the last lap
      // times read like real laps instead of the whole race.
      for (const car of race.cars) car.lastLapStart = race.raceTime - 52;
      autopilot = true;
      let guard = 0;
      while (race.phase !== 'finished' && guard < 1500) {
        race.step(1 / 120, input, true);
        guard++;
      }
      // Let the finish banner settle, then freeze on the results panel.
      for (let i = 0; i < 240; i++) race.step(1 / 120, input, true);
      frozen = true;
      return;
    } else {
      return;
    }
    race.positions = race.cars.slice().sort((a, b) => b.totalProgress - a.totalProgress);
    frozen = true;
  }

  if (shot) stageShot(shot);
  if (demo && !shot) {
    race.startCountdown();
  }

  // --- fixed-step loop ---
  const STEP = 1 / 120;
  let last = performance.now();
  let acc = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (!paused && !frozen) {
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 12) {
        race.step(STEP, input, autopilot);
        acc -= STEP;
        n++;
      }
      if (n === 12) acc = 0;
    }
    if (race.phase === 'racing' || race.phase === 'finished') {
      audio.engine(race.player.speedKmh, race.player.throttle);
    }
    renderer.render(race, dt);
  }

  // Exposed for playtesting and for the screenshot harness to read state.
  window.__race = race;
  window.__track = TRACK;
  document.title = 'Petir Bay GP — 3 laps, 4 drivers, 1 storm bridge';
  requestAnimationFrame(frame);
})();
