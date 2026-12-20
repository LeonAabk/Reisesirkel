import type { Feature, FeatureCollection, Point } from 'geojson';
import { graphql, type Henter } from './entur';
import { OMRADE, type LngLat } from './omrade';
import { avstand, type Sirkel } from './sirkel';

export interface Holdeplass {
  id: string;
  navn: string;
  posisjon: LngLat;
  typer: string[]; // bus, rail, water
}

interface EnturStopp {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  transportMode: string[] | null;
}

// GraphQL-navn kan bare ha a–z, A–Z, 0–9 og _, så ingen æøå her.
const SPØRRING = `query ($syd: Float!, $vest: Float!, $nord: Float!, $ost: Float!) {
  stopPlacesByBbox(minimumLatitude: $syd, minimumLongitude: $vest, maximumLatitude: $nord, maximumLongitude: $ost) {
    id name latitude longitude transportMode
  }
}`;

const MED = new Set(['bus', 'rail', 'water', 'coach', 'tram']);

/** Gjør Entur-svaret om til holdeplasser. Fly og stopp uten posisjon tas bort. */
export function tolk(stopp: EnturStopp[]): Holdeplass[] {
  return stopp
    .filter((s) => s.latitude != null && s.longitude != null)
    .map((s) => ({ id: s.id, navn: s.name, posisjon: [s.longitude!, s.latitude!] as LngLat, typer: s.transportMode ?? [] }))
    .filter((h) => h.typer.some((t) => MED.has(t)));
}

export const LAGRINGSNØKKEL = 'reisesirkel:holdeplasser:v1';
const MAKS_ALDER = 7 * 24 * 60 * 60 * 1000;

type Lager = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Henter alle holdeplasser i området. Svaret lagres på enheten i en uke,
 * så siden åpner raskt og ikke spør Entur hver gang.
 */
export async function hentHoldeplasser(hent: Henter = fetch, lager: Lager = localStorage, nå = Date.now()): Promise<Holdeplass[]> {
  try {
    const lagret = JSON.parse(lager.getItem(LAGRINGSNØKKEL) ?? 'null') as { tid: number; data: Holdeplass[] } | null;
    if (lagret && nå - lagret.tid < MAKS_ALDER && Array.isArray(lagret.data) && lagret.data.length) return lagret.data;
  } catch {
    // Ødelagt lagring: hent på nytt.
  }
  const data = await graphql<{ stopPlacesByBbox: EnturStopp[] }>(
    SPØRRING,
    { syd: OMRADE.sørvest[1], vest: OMRADE.sørvest[0], nord: OMRADE.nordøst[1], ost: OMRADE.nordøst[0] },
    hent,
  );
  const holdeplasser = tolk(data.stopPlacesByBbox);
  try {
    lager.setItem(LAGRINGSNØKKEL, JSON.stringify({ tid: nå, data: holdeplasser }));
  } catch {
    // Full lagring er ikke farlig, vi henter bare på nytt neste gang.
  }
  return holdeplasser;
}

/** Teksten etter gangtiden i sirkelen. Tom sirkel får et tydelig råd. */
export function antallTekst(n: number | null): string {
  if (n === null) return '';
  if (n === 0) return ' · ingen stopp, gjør større';
  return ` · ${n} stopp`;
}

export function inni(holdeplasser: Holdeplass[], s: Sirkel): Holdeplass[] {
  return holdeplasser.filter((h) => avstand(h.posisjon, s.senter) <= s.radius);
}

export type Merke = 'A' | 'B' | '';

/** Holdeplassene som kartpunkter, merket med hvilken sirkel de ligger i (A vinner hvis begge). */
export function somKartpunkter(holdeplasser: Holdeplass[], a: Sirkel, b: Sirkel): FeatureCollection<Point, { navn: string; sirkel: Merke }> {
  const features: Feature<Point, { navn: string; sirkel: Merke }>[] = holdeplasser.map((h) => {
    const sirkel: Merke = avstand(h.posisjon, a.senter) <= a.radius ? 'A' : avstand(h.posisjon, b.senter) <= b.radius ? 'B' : '';
    return { type: 'Feature', id: h.id, properties: { navn: h.navn, sirkel }, geometry: { type: 'Point', coordinates: h.posisjon } };
  });
  return { type: 'FeatureCollection', features };
}
