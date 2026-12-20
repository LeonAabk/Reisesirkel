import { graphql, type Henter } from './entur';
import type { LngLat } from './omrade';
import { avstand, gangMinutter, type Sirkel } from './sirkel';

export interface Linje {
  kode: string; // f.eks. B23, R10
  type: string; // bus, rail, water ...
}

export interface Reise {
  avgang: Date; // når første buss/tog går (sanntid)
  planlagtAvgang: Date;
  ankomst: Date; // når man er fremme ved holdeplassen i Til-sirkelen
  fra: string;
  til: string;
  linjer: Linje[];
  bytter: number;
  forsinkelseMin: number; // positiv = forsinket
  innstilt: boolean;
  sanntid: boolean;
  avvik: string[];
}

interface EnturSted {
  latitude: number;
  longitude: number;
  name: string;
}

interface EnturEtappe {
  mode: string;
  expectedStartTime: string;
  aimedStartTime: string;
  expectedEndTime: string;
  realtime: boolean;
  fromPlace: EnturSted;
  toPlace: EnturSted;
  line: { publicCode: string | null; transportMode: string } | null;
  fromEstimatedCall: { cancellation: boolean } | null;
  situations: Array<{ summary: Array<{ value: string; language: string }> }>;
}

export interface EnturTur {
  legs: EnturEtappe[];
}

export const SØKEVINDU_MIN = 240;
const ANTALL = 12;

// GraphQL-navn kan bare ha a–z, A–Z, 0–9 og _.
export const REISE_SPØRRING = `query ($fra: Location!, $til: Location!, $antall: Int!, $vindu: Int!, $gang: Duration!) {
  trip(from: $fra, to: $til, numTripPatterns: $antall, searchWindow: $vindu, maximumTransfers: 1,
       includeRealtimeCancellations: true,
       modes: { accessMode: foot, egressMode: foot, directMode: null },
       maxAccessEgressDurationForMode: [{ streetMode: foot, duration: $gang }]) {
    tripPatterns {
      legs {
        mode expectedStartTime aimedStartTime expectedEndTime realtime
        fromPlace { latitude longitude name }
        toPlace { latitude longitude name }
        line { publicCode transportMode }
        fromEstimatedCall { cancellation }
        situations { summary { value language } }
      }
    }
  }
}`;

/** Variablene til søket: fra midten av A til midten av B, med gang bare innenfor sirklene. */
export function søkVariabler(a: Sirkel, b: Sirkel) {
  const sted = ([lng, lat]: LngLat) => ({ coordinates: { latitude: lat, longitude: lng } });
  // Entur regner gange langs veiene og legger på tid for å gå på, så grensen må være
  // romsligere enn vårt anslag. Stopp utenfor sirklene fjernes uansett i tolkReiser.
  const gang = Math.max(10, Math.ceil(Math.max(gangMinutter(a.radius), gangMinutter(b.radius)) * 1.5) + 3);
  return { fra: sted(a.senter), til: sted(b.senter), antall: ANTALL, vindu: SØKEVINDU_MIN, gang: `PT${gang}M` };
}

// Litt slakk på sirkelkanten, så et stopp akkurat på streken ikke faller bort.
const SLAKK = 1.05;
const inni = (s: Sirkel, p: EnturSted) => avstand(s.senter, [p.longitude, p.latitude]) <= s.radius * SLAKK;

function norskTekst(sit: EnturEtappe['situations'][number]): string | undefined {
  return (sit.summary.find((t) => t.language === 'no' || t.language === 'nob') ?? sit.summary[0])?.value;
}

/**
 * Gjør Entur-turene om til reiser. Bare turer med buss/tog/båt der man går på
 * inni A og går av inni B tas med. Sortert etter når man er fremme.
 */
export function tolkReiser(turer: EnturTur[], a: Sirkel, b: Sirkel): Reise[] {
  const reiser: Reise[] = [];
  for (const tur of turer) {
    const kjøring = tur.legs.filter((l) => l.line && l.mode !== 'foot');
    if (!kjøring.length) continue;
    const første = kjøring[0];
    const siste = kjøring[kjøring.length - 1];
    if (!inni(a, første.fromPlace) || !inni(b, siste.toPlace)) continue;

    const avgang = new Date(første.expectedStartTime);
    const planlagtAvgang = new Date(første.aimedStartTime);
    const avvik = [...new Set(kjøring.flatMap((l) => l.situations.map(norskTekst).filter((t): t is string => !!t)))];
    reiser.push({
      avgang,
      planlagtAvgang,
      ankomst: new Date(siste.expectedEndTime),
      fra: første.fromPlace.name,
      til: siste.toPlace.name,
      linjer: kjøring.map((l) => ({ kode: l.line!.publicCode || '', type: l.line!.transportMode || l.mode })),
      bytter: kjøring.length - 1,
      forsinkelseMin: Math.round((avgang.getTime() - planlagtAvgang.getTime()) / 60_000),
      innstilt: kjøring.some((l) => l.fromEstimatedCall?.cancellation),
      sanntid: første.realtime,
      avvik,
    });
  }
  return reiser.sort((x, y) => x.ankomst.getTime() - y.ankomst.getTime() || x.avgang.getTime() - y.avgang.getTime());
}

/** Fjerner reiser som allerede har gått. Innstilte beholdes så man ser dem. */
export function kommende(reiser: Reise[], nå: Date): Reise[] {
  return reiser.filter((r) => r.avgang.getTime() >= nå.getTime() - 30_000);
}

export async function hentReiser(a: Sirkel, b: Sirkel, hent: Henter = fetch): Promise<Reise[]> {
  const data = await graphql<{ trip: { tripPatterns: EnturTur[] } }>(REISE_SPØRRING, søkVariabler(a, b), hent);
  return tolkReiser(data.trip.tripPatterns, a, b);
}

// ---------- Tekster ----------

const klokke = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' });

export function kl(d: Date): string {
  return klokke.format(d);
}

/** «nå», «om 7 min» eller «kl. 14:05» (når det er en time eller mer til). */
export function når(avgang: Date, nå: Date): string {
  const min = Math.floor((avgang.getTime() - nå.getTime()) / 60_000);
  if (min <= 0) return 'nå';
  if (min < 60) return `om ${min} min`;
  return `kl. ${kl(avgang)}`;
}

export function varighet(fra: Date, til: Date): string {
  const min = Math.round((til.getTime() - fra.getTime()) / 60_000);
  if (min < 60) return `${min} min`;
  const t = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${t} t ${rest} min` : `${t} t`;
}

export function forsinkelseTekst(r: Reise): string {
  if (r.innstilt) return 'Innstilt';
  if (r.forsinkelseMin >= 2) return `${r.forsinkelseMin} min forsinket`;
  if (r.forsinkelseMin <= -2) return `${-r.forsinkelseMin} min tidlig`;
  return '';
}

/** Overskrift når første avgang er langt frem i tid. */
export function nesteAvgangTekst(reiser: Reise[], nå: Date): string | null {
  const første = reiser.find((r) => !r.innstilt);
  if (!første) return null;
  return første.avgang.getTime() - nå.getTime() >= 60 * 60_000 ? `Neste avgang kl. ${kl(første.avgang)}` : null;
}
