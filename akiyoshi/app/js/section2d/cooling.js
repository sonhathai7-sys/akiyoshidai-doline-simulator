// Plate cooling model (pure functions, no DOM).
//
// Sea-floor depth follows half-space cooling, d = 2500 m + 350 m * sqrt(t / Myr)
// (Parsons and Sclater 1977), and flattens smoothly toward a plate-model limit of
// about 6,400 m for old plate. The blend is a "soft minimum" of the square-root
// term and its limit, so depth and its rate of change are smooth and monotonic.
//
// Lithosphere thickness is the thermal boundary layer of half-space cooling,
// L = 2.32 * sqrt(kappa * t), with kappa = 1e-6 m^2/s, softly capped at 125 km.

export const KAPPA = 1e-6;              // thermal diffusivity, m^2/s
export const SEC_PER_MYR = 3.15576e13;  // seconds in a million years
export const D_RIDGE = 2500;            // depth at the ridge axis, m
export const D_COEF = 350;              // m per sqrt(Myr)
export const D_MAX = 6400;              // plate-model limit, m
export const L_MAX = 125;               // cap on lithosphere thickness, km
const P = 6;                            // sharpness of the soft minimum

function softMin(x, lim) {
  return x / Math.pow(1 + Math.pow(x / lim, P), 1 / P);
}

/** Half-space depth only (no flattening), m. */
export function depthHalfSpace(tMyr) {
  return D_RIDGE + D_COEF * Math.sqrt(Math.max(0, tMyr));
}

/** Sea-floor depth below sea level (m) for plate age t (Myr). */
export function seafloorDepth(tMyr) {
  const x = D_COEF * Math.sqrt(Math.max(0, tMyr));
  return D_RIDGE + softMin(x, D_MAX - D_RIDGE);
}

/** Rate of thermal subsidence (m per Myr) at plate age t (Myr). */
export function subsidenceRate(tMyr) {
  const t = Math.max(0.02, tMyr);
  const x = D_COEF * Math.sqrt(t);
  const r = Math.pow(x / (D_MAX - D_RIDGE), P);
  return Math.pow(1 + r, -1 / P - 1) * D_COEF / (2 * Math.sqrt(t));
}

/** Lithosphere thickness (km) for plate age t (Myr). */
export function lithosphereThickness(tMyr) {
  const y = 2.32 * Math.sqrt(KAPPA * Math.max(0, tMyr) * SEC_PER_MYR) / 1000;
  return softMin(y, L_MAX);
}
