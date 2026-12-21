// Reef growth versus subsidence (pure functions, no DOM).
//
// The reef on the seamount's summit can grow upward at a net long-term rate
// g (m per Myr) that depends on sea-surface temperature, which falls with
// latitude. The summit sinks with the plate at rate s. While g >= s the reef
// keeps its top at the sea surface and the limestone thickens at rate s. When
// g < s the top slips below the surface; growth then also falls with depth
// (less light), so the reef falls further behind and drowns (the "Darwin point"
// in the Hawaiian chain). A drowned reef stops growing and never recovers.
//
// The numbers are a simplified, modern-ocean stand-in (Carboniferous-Permian
// temperatures are not known well enough to do better). They are calibrated so
// that a route near the equator keeps the reef alive for the 80 Myr from 340 Ma
// to the trench at 260 Ma, and a Hawaii-like route drifting from about 19 N to
// higher latitude drowns it after about 30 Myr, as the pamphlet says.

export const SST_EQ = 28;        // sea-surface temperature at the equator, deg C
export const SST_K = 0.0055;     // deg C per (deg latitude)^2
export const G_MAX = 1000;       // m per Myr (1 mm per year), long-term net
export const T_HALF = 25.6;      // deg C where growth is half of G_MAX
export const T_WIDTH = 0.6;      // deg C, steepness of the fall-off
export const T_HOT = 31.5;       // deg C, above this growth falls again
export const H_LIGHT = 15;       // m, e-folding depth of growth (light)
export const H_DROWN = 60;       // m, below this the reef is drowned

/** Sea-surface temperature (deg C) at latitude lat (degrees). */
export function sstAtLat(lat) {
  return SST_EQ - SST_K * lat * lat;
}

/** Net vertical growth potential of a reef at the surface (m per Myr). */
export function reefGrowth(sst) {
  const cold = 1 / (1 + Math.exp(-(sst - T_HALF) / T_WIDTH));
  const hot = 1 / (1 + Math.exp((sst - T_HOT) / 0.6));
  return G_MAX * cold * hot;
}

/** Growth potential (m per Myr) at a latitude. */
export const growthAtLat = (lat) => reefGrowth(sstAtLat(lat));

// Routes: signed latitude (deg, + is north) as a function of tau, the time in
// Myr after the reef starts (340 Ma). Defined for tau from -10 (eruption) to 80.
// They are illustrative; the pamphlet says only "near the equator".
export const ROUTES = {
  akiyoshi: (tau) => -4 + 12 * (tau / 80) + 3 * Math.sin(tau * 2 * Math.PI / 60),
  hawaii: (tau) => 19 + 0.42 * tau,
};

/** A route that follows a recorded list of {tau, lat} steps (piecewise constant). */
export function pathRoute(path, before) {
  return (tau) => {
    let lat = null;
    for (const p of path) { if (p.tau <= tau + 1e-9) lat = p.lat; else break; }
    if (lat === null) return before ? before(tau) : (path.length ? path[0].lat : 0);
    return lat;
  };
}

/**
 * Integrate the reef from tau = 0 to tEnd.
 *  depthAt(tau)  depth (m) of the planed basalt summit (0 at tau = 0)
 *  latAt(tau)    signed latitude (deg)
 * Returns time series sampled every dt and the drowning time (null if alive).
 */
export function simulateReef({ depthAt, latAt, tEnd = 80, dt = 0.05 }) {
  const n = Math.round(tEnd / dt) + 1;
  const out = {
    dt, n,
    top: new Float32Array(n),    // depth of the reef top below sea level, m
    thick: new Float32Array(n),  // limestone thickness, m
    g: new Float32Array(n),      // growth potential at the surface, m/Myr
    s: new Float32Array(n),      // subsidence rate, m/Myr
    sst: new Float32Array(n),
    lat: new Float32Array(n),
    drownedAt: null,
  };
  let top = 0, thick = 0, alive = true;
  for (let i = 0; i < n; i++) {
    const tau = i * dt;
    const lat = latAt(tau);
    const sst = sstAtLat(lat);
    const g = reefGrowth(sst);
    const s = (depthAt(tau + dt) - depthAt(tau)) / dt;
    out.top[i] = top; out.thick[i] = thick; out.g[i] = g; out.s[i] = s;
    out.sst[i] = sst; out.lat[i] = lat;
    if (i === n - 1) break;
    // advance one step
    let grow = 0;
    if (alive) {
      const pot = g * Math.exp(-top / H_LIGHT) * dt;   // what the reef could add
      const room = top + s * dt;                        // space up to sea level
      grow = Math.max(0, Math.min(pot, room));
    }
    thick += grow;
    top = Math.max(0, top + s * dt - grow);
    if (alive && top > H_DROWN) { alive = false; out.drownedAt = tau + dt; }
  }
  return out;
}

/** Sample a simulation at tau (linear interpolation). */
export function sampleReef(sim, tau) {
  const x = Math.max(0, Math.min(sim.n - 1, tau / sim.dt));
  const i = Math.floor(x), j = Math.min(sim.n - 1, i + 1), f = x - i;
  const L = (a) => a[i] + (a[j] - a[i]) * f;
  const alive = sim.drownedAt === null || tau < sim.drownedAt;
  return {
    tau, top: L(sim.top), thick: L(sim.thick), g: L(sim.g), s: L(sim.s),
    sst: L(sim.sst), lat: L(sim.lat), alive,
    age: alive ? tau : sim.drownedAt,   // how long it has lived
  };
}

/** Survival time (Myr) of a whole simulation: drowning time or full length. */
export const survival = (sim) => (sim.drownedAt === null ? (sim.n - 1) * sim.dt : sim.drownedAt);
