import { erInnenfor, type LngLat } from './omrade';
import type { Feature, Polygon } from 'geojson';

export interface Sirkel {
  senter: LngLat;
  radius: number; // meter
}

export const MIN_RADIUS = 100;
export const MAX_RADIUS = 3000;

const JORDRADIUS = 6_371_000;
const rad = (g: number) => (g * Math.PI) / 180;
const grader = (r: number) => (r * 180) / Math.PI;

/** Avstand i meter mellom to punkter (haversine). */
export function avstand([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * JORDRADIUS * Math.asin(Math.sqrt(a));
}

/** Punktet `meter` unna `fra` i retning `retning` (grader, 0 = nord, 90 = øst). */
export function flytt([lng, lat]: LngLat, meter: number, retning: number): LngLat {
  const d = meter / JORDRADIUS;
  const b = rad(retning);
  const φ1 = rad(lat);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(d) + Math.cos(φ1) * Math.sin(d) * Math.cos(b));
  const λ2 = rad(lng) + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(φ1), Math.cos(d) - Math.sin(φ1) * Math.sin(φ2));
  return [grader(λ2), grader(φ2)];
}

export function begrensRadius(meter: number): number {
  return Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, meter));
}

/** Håndtaket for størrelse sitter på kanten rett øst for midten. */
export function håndtak(s: Sirkel): LngLat {
  return flytt(s.senter, s.radius, 90);
}

/** Ny radius når håndtaket dras til `punkt`. */
export function radiusTil(s: Sirkel, punkt: LngLat): number {
  return begrensRadius(avstand(s.senter, punkt));
}

// Gangtid fra kanten inn til midten. Folk går ca. 5 km/t (83 m/min), og veien er
// sjelden rett, så vi regner 1,3 ganger luftlinjen.
const METER_PER_MIN = 83;
const OMVEI = 1.3;

export function gangMinutter(radius: number): number {
  return Math.max(1, Math.round((radius * OMVEI) / METER_PER_MIN));
}

/** Gangtid mellom to punkter, rundet opp så man heller er litt tidlig enn for sen. */
export function gangtid(fra: LngLat, til: LngLat): number {
  return Math.max(1, Math.ceil((avstand(fra, til) * OMVEI) / METER_PER_MIN));
}

export function gangTekst(radius: number): string {
  return `ca. ${gangMinutter(radius)} min gange`;
}

/** Rektangelet [sørvest, nordøst] som rommer alle sirklene, til å zoome kartet. */
export function ramme(sirkler: Sirkel[]): [LngLat, LngLat] {
  const punkter = sirkler.flatMap((s) => [0, 90, 180, 270].map((r) => flytt(s.senter, s.radius, r)));
  const lng = punkter.map((p) => p[0]);
  const lat = punkter.map((p) => p[1]);
  return [
    [Math.min(...lng), Math.min(...lat)],
    [Math.max(...lng), Math.max(...lat)],
  ];
}

/** Sirkelen som GeoJSON-polygon, til tegning på kartet. */
export function polygon(s: Sirkel, punkter = 72): Feature<Polygon> {
  const ring: LngLat[] = [];
  for (let i = 0; i < punkter; i++) ring.push(flytt(s.senter, s.radius, (360 * i) / punkter));
  ring.push(ring[0]);
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

/** Hvor mange skjermpiksler en radius blir på kartet (MapLibre bruker 512-piksel fliser). */
export function pikselRadius(meter: number, breddegrad: number, zoom: number): number {
  const meterPerPiksel = (40_075_016.686 * Math.cos(rad(breddegrad))) / (512 * 2 ** zoom);
  return meter / meterPerPiksel;
}

export type Tastesteg = { type: 'flytt'; retning: number; meter: number } | { type: 'størrelse'; meter: number } | null;

const PILER: Record<string, number> = { ArrowUp: 0, ArrowRight: 90, ArrowDown: 180, ArrowLeft: 270 };

/** Tastatur på merket i midten: piler flytter (Shift = lenger), + og − endrer størrelsen. */
export function tastaturSteg(tast: string, shift: boolean): Tastesteg {
  if (tast in PILER) return { type: 'flytt', retning: PILER[tast], meter: shift ? 250 : 50 };
  if (tast === '+' || tast === '=') return { type: 'størrelse', meter: 50 };
  if (tast === '-' || tast === '−') return { type: 'størrelse', meter: -50 };
  return null;
}

/** Flytter sirkelen dit man står. Null hvis man er utenfor området kartet dekker. */
export function tilPosisjon(s: Sirkel, posisjon: LngLat): Sirkel | null {
  return erInnenfor(posisjon) ? { ...s, senter: posisjon } : null;
}

/** Hjemreisen: Fra blir Til og omvendt. */
export function snudd<T>(p: { A: T; B: T }): { A: T; B: T } {
  return { A: p.B, B: p.A };
}
