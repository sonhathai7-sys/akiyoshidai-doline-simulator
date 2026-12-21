// The shared "world" of chapters 1 and 2 (pure functions, no DOM).
//
// Horizontal coordinate w (km) is distance from the ridge axis along the
// plate's path, positive toward the trench and the continent (to the LEFT on
// screen, as in the pamphlet). The ridge, the hotspot and the trench are fixed;
// the plate moves at U km per Myr. The piece of sea floor that becomes
// Akiyoshi is born at the ridge at 380 Ma.
//
// Story dates (brief.md): plate born 380 Ma, eruption begins 350 Ma (about
// 30 Myr later), summit reaches the sea surface about 345 Ma, reef from 340 Ma,
// near the trench at 260 Ma. Everything else (speeds, swell, sizes) is a
// simplified, illustrative choice and is described in the About panel.

import { seafloorDepth, lithosphereThickness } from './cooling.js';

export const U = 50;             // plate speed, km per Myr (5 cm per year)
export const T_BIRTH = 380;      // Ma
export const T_ERUPT = 350;      // Ma
export const T_SURFACE = 345;    // Ma
export const T_REEF = 340;       // Ma
export const T_TRENCH = 260;     // Ma

export const W_HOT = U * (T_BIRTH - 345);   // hotspot centre, 1750 km
export const R_HOT = U * 5;                 // the volcano is fed within 250 km
export const SWELL_H = 500;                 // hotspot swell height, m
export const SWELL_W = 450;                 // swell half-width (1/e), km
export const W_TRENCH = U * (T_BIRTH - T_TRENCH) + 200; // trench axis, km
export const TRENCH_W = 190;                // width of the outer trench slope, km
export const TRENCH_EXTRA = 1700;           // extra depth at the trench axis, m
export const SEAMOUNT_R = 140;              // base radius of the full seamount, km
export const ISLAND_MAX = 400;              // waves keep an active island below this, m

/** Plate age (Myr) at position w. Both sides of the ridge are symmetric. */
export const ageAt = (w) => Math.abs(w) / U;

/** Position (km) at time T (Ma) of the Akiyoshi parcel. */
export const parcelW = (T) => U * (T_BIRTH - T);

/** Height of the hotspot swell (m) at position w. */
export function swell(w) {
  const q = (w - W_HOT) / SWELL_W;
  return SWELL_H * Math.exp(-q * q);
}

/** Extra depth of the outer trench slope (m) at position w (before the axis). */
export function trenchBend(w) {
  const s = w - (W_TRENCH - TRENCH_W);
  if (s <= 0) return 0;
  const f = Math.min(1, s / TRENCH_W);
  return TRENCH_EXTRA * f * f;
}

/** Sea-floor depth (m) at position w: plate cooling minus swell plus trench. */
export function floorDepth(w, withTrench = true) {
  return seafloorDepth(ageAt(w)) - swell(w) + (withTrench ? trenchBend(w) : 0);
}

/** Lithosphere thickness (km) at position w. */
export const plateThick = (w) => lithosphereThickness(ageAt(w));

/** Depth (m) of the base of the parcel's seamount at time T (Ma). */
export const parcelFloor = (T) => floorDepth(parcelW(T), false);

/** Is the hotspot feeding the parcel at time T? */
export const volcanoActive = (T) => T <= T_ERUPT && T > T_REEF;

// The edifice. Its "potential" height grows like the cube root of erupted
// volume (a cone of fixed shape fed at a steady rate) and is scaled so that the
// summit reaches the sea surface at T_SURFACE. While the volcano is active
// anything above sea level is an island; when it dies (T_REEF) waves plane the
// island off at sea level, which leaves the flat summit the reef grows on.
const H_SURF = parcelFloor(T_SURFACE);
export const H_FINAL = parcelFloor(T_REEF);   // edifice height once planed, m

export function edificePotential(T) {
  if (T > T_ERUPT) return 0;
  const t = Math.min(T_ERUPT - T, T_ERUPT - T_REEF);
  const k = t / (T_ERUPT - T_SURFACE);
  return H_SURF * Math.cbrt(Math.min(k, 1)) * (1 + 0.35 * Math.max(0, k - 1));
}

/** Seamount profile shape, 1 at the centre and 0 at r = R. */
export function seamountShape(r, R) {
  const q = 1 - (r / R) * (r / R);
  return q <= 0 ? 0 : Math.pow(q, 1.6);
}

/**
 * State of the parcel's seamount at time T (Ma):
 *  w        centre position, km
 *  base     depth of the sea floor under it, m
 *  pot      potential edifice height, m (profile = pot * shape)
 *  cap      maximum edifice height (planed top), m, or Infinity while active
 *  R        base radius, km
 *  summit   depth of the basalt summit, m (negative = island above sea)
 *  active   hotspot feeding it
 *  rFlat    half-width of the planed summit, km
 */
export function seamountAt(T) {
  const w = parcelW(T);
  const base = parcelFloor(T);
  const pot = edificePotential(T);
  if (pot <= 0) return null;
  const active = volcanoActive(T);
  const R = SEAMOUNT_R * Math.cbrt(Math.min(1, pot / H_SURF));
  const cap = active ? base + ISLAND_MAX : H_FINAL;
  const top = Math.min(pot, cap);
  const summit = base - top;
  const rFlat = flankRadius(pot, R, cap);
  return { w, base, pot, cap, R, summit, active, rFlat };
}

/** Radius (km) where the profile pot * shape(r) equals height h (0 if never). */
export function flankRadius(pot, R, h) {
  if (pot <= h) return 0;
  return R * Math.sqrt(1 - Math.pow(Math.max(0, h) / pot, 1 / 1.6));
}

/** Depth (m) of the planed basalt summit at time T, once the reef phase starts. */
export function summitDepth(T) {
  return parcelFloor(T) - H_FINAL;
}
