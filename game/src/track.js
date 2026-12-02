// track.js — Teluk Petir Circuit: the track itself, nothing else.
// A closed Catmull-Rom loop through 13 control points: bottom straight, right
// hairpin, a narrow wooden bridge over the bay, top S-curves, left hairpin.
// Every sample knows its position, tangent, normal, half-width, curvature and
// whether it sits on the bridge. Lap counting, off-track tests and the minimap
// all read from this one table, so the track can never disagree with itself.

const TRACK = (() => {
  const WORLD_W = 3200;
  const WORLD_H = 2000;
  const TOTAL_LAPS = 3;

  // Control points of the loop, clockwise. The bay (water) sits on the east
  // side; segments 4-5 cross it on the bridge. The west hairpin exit spreads
  // its 90-degree turn over three long segments (P12-P14-P0), so no sample
  // bends harder than the cars can steer at braking speed and no short
  // segment joins two wildly different tangents (that loops the spline).
  const CONTROL = [
    [580, 1560], [1150, 1585], [1850, 1560], [2380, 1420],
    [2680, 1080], [2760, 700], [2500, 420], [1950, 330],
    [1400, 300], [950, 420], [620, 650], [420, 1000],
    [350, 1250], [420, 1470], [470, 1545],
  ];
  const SAMPLES_PER_SEGMENT = 28;
  const BASE_HALF_WIDTH = 62;
  const BRIDGE_HALF_WIDTH = 40;
  // Segments (by control-point index) that run on the bridge over the bay.
  const BRIDGE_SEGMENTS = new Set([4, 5]);
  // The bay: an ellipse of open water the bridge crosses.
  const BAY = { x: 2960, y: 820, rx: 430, ry: 400 };

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return [
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    ];
  }

  function buildSamples() {
    const n = CONTROL.length;
    const pts = [];
    for (let s = 0; s < n; s++) {
      const p0 = CONTROL[(s - 1 + n) % n];
      const p1 = CONTROL[s];
      const p2 = CONTROL[(s + 1) % n];
      const p3 = CONTROL[(s + 2) % n];
      for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) {
        const [x, y] = catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT);
        pts.push({ x, y, bridge: BRIDGE_SEGMENTS.has(s) });
      }
    }
    // Tangents, normals, cumulative length, curvature.
    let total = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      a.tx = dx / len;
      a.ty = dy / len;
      a.nx = -a.ty;
      a.ny = a.tx;
      a.dist = total;
      total += len;
    }
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i - 1 + pts.length) % pts.length];
      const next = pts[(i + 1) % pts.length];
      const a1 = Math.atan2(prev.ty, prev.tx);
      const a2 = Math.atan2(next.ty, next.tx);
      let d = a2 - a1;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      pts[i].curve = d;
      pts[i].halfWidth = pts[i].bridge ? BRIDGE_HALF_WIDTH : BASE_HALF_WIDTH;
    }
    // Brake zones: a sample is a brake marker when a sharp corner waits within
    // the next ~260 px of track. The chevrons are drawn from this flag.
    const LOOK = 14; // samples ahead (~260 px)
    for (let i = 0; i < pts.length; i++) {
      let worst = 0;
      for (let k = 1; k <= LOOK; k++) worst = Math.max(worst, Math.abs(pts[(i + k) % pts.length].curve));
      pts[i].brakeZone = worst > 0.075;
      pts[i].cornerAhead = worst;
    }
    return { points: pts, length: total };
  }

  const { points, length } = buildSamples();
  const COUNT = points.length;

  // Nearest sample to (x, y). Cars move continuously, so search a window
  // around the last known index first and fall back to a full scan.
  function nearest(x, y, hint) {
    let best = -1;
    let bestD = Infinity;
    const scan = (from, to) => {
      for (let k = from; k < to; k++) {
        const i = ((k % COUNT) + COUNT) % COUNT;
        const p = points[i];
        const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
        if (d < bestD) { bestD = d; best = i; }
      }
    };
    if (hint !== undefined && hint >= 0) {
      scan(hint - 48, hint + 48);
      if (bestD < 120 * 120) return { index: best, dist: Math.sqrt(bestD), point: points[best] };
    }
    scan(0, COUNT);
    return { index: best, dist: Math.sqrt(bestD), point: points[best] };
  }

  // Signed distance from the centreline: positive = left of travel direction.
  function lateralOffset(x, y, sampleIndex) {
    const p = points[sampleIndex];
    return (x - p.x) * p.nx + (y - p.y) * p.ny;
  }

  // Progress along the loop in [0, 1): sample index + fraction to the next.
  function progressAt(sampleIndex, x, y) {
    const p = points[sampleIndex];
    const q = points[(sampleIndex + 1) % COUNT];
    const segX = q.x - p.x;
    const segY = q.y - p.y;
    const segLen = Math.hypot(segX, segY) || 1;
    const along = Math.max(0, Math.min(1, ((x - p.x) * segX + (y - p.y) * segY) / (segLen * segLen)));
    return (p.dist + along * segLen) / length;
  }

  // Point + heading a given distance along the loop from the start line.
  function pointAt(distance) {
    const d = ((distance % length) + length) % length;
    let lo = 0;
    let hi = COUNT - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (points[mid].dist <= d) lo = mid; else hi = mid - 1;
    }
    const p = points[lo];
    const q = points[(lo + 1) % COUNT];
    const segLen = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const f = Math.min(1, (d - p.dist) / segLen);
    return {
      x: p.x + (q.x - p.x) * f,
      y: p.y + (q.y - p.y) * f,
      angle: Math.atan2(q.y - p.y, q.x - p.x),
      point: p,
    };
  }

  // Named corners, for the HUD ticker and the race commentary line.
  const CORNERS = [
    { at: 0.06, name: 'Tikungan Kilat' },
    { at: 0.22, name: 'Hairpin Batu Karang' },
    { at: 0.38, name: 'Jembatan Petir' },
    { at: 0.55, name: 'S-Kilat Atas' },
    { at: 0.72, name: 'Tikungan Mangga' },
    { at: 0.88, name: 'Hairpin Teluk' },
  ];

  function cornerNameAt(progress) {
    let name = 'Lurus Petir';
    for (const c of CORNERS) if (progress >= c.at) name = c.name;
    return name;
  }

  const START = pointAt(0);
  const START_ANGLE = START.angle;

  return {
    WORLD_W, WORLD_H, TOTAL_LAPS, BAY, CONTROL,
    points, length, COUNT, START, START_ANGLE,
    nearest, lateralOffset, progressAt, pointAt, cornerNameAt,
  };
})();
