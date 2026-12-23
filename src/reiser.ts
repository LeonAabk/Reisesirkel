import { DIREKTE_FELT, direkteVariabler, kobleDirekte, type EnturAnkomst, type EnturAvgang, type EnturStoppKall } from './direkte';
import { graphql, type Henter } from './entur';
import { medGange, gangFraSøk } from './gange';
import { norskTekst, SØKEVINDU_MIN, stoppLyserOpp } from './felles';
import type { LngLat } from './omrade';
import { avstand, gangMinutter, type Sirkel } from './sirkel';
import { dekodLinje } from './rute';
import { passer, type Plan } from './tidspunkt';

export interface Linje {
  kode: string; // f.eks. B23, R10
  type: string; // bus, rail, water ...
}

/** Én buss- eller togetappe, til tegning på kartet. */
export interface Etappe {
  kode: string;
  type: string;
  fra: { navn: string; punkt: LngLat };
  til: { navn: string; punkt: LngLat };
  linje: LngLat[]; // veien bussen/toget kjører
  turId?: string; // satt når linje bare er en rett strek, og veien kan hentes hos Entur
}

export interface Reise {
  id: string; // samme reise får samme ID når listen oppdateres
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
  etapper: Etappe[];
}

interface EnturSted {
  latitude: number;
  longitude: number;
  name: string;
  quay?: { stopPlace: { id: string; parent: { id: string } | null } | null } | null;
}

/** Sirklene og ID-ene til holdeplassene som lyser opp i dem. */
export interface Utvalg {
  a: Sirkel;
  b: Sirkel;
  idsA: Set<string>;
  idsB: Set<string>;
}

/** Avganger fra eller til et stopp like utenfor en sirkel. */
export interface Tips {
  navn: string;
  sirkel: 'A' | 'B';
  meterUtenfor: number;
  antall: number;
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
  serviceJourney?: { id: string } | null;
  pointsOnLink?: { points: string } | null;
}

export interface EnturTur {
  legs: EnturEtappe[];
}

const ANTALL = 12;

// GraphQL-navn kan bare ha a–z, A–Z, 0–9 og _.
export const REISE_SPØRRING = `query ($fra: Location!, $til: Location!, $antall: Int!, $vindu: Int!, $gang: Duration!,
    $idsA: [String]!, $idsB: [String]!, $sekunderA: Int!, $sekunderB: Int!, $antallKall: Int!,
    $tid: DateTime, $arriveBy: Boolean, $start: DateTime) {
  trip(from: $fra, to: $til, dateTime: $tid, arriveBy: $arriveBy, numTripPatterns: $antall, searchWindow: $vindu, maximumTransfers: 1,
       includeRealtimeCancellations: true,
       modes: { accessMode: foot, egressMode: foot, directMode: null },
       maxAccessEgressDurationForMode: [{ streetMode: foot, duration: $gang }]) {
    tripPatterns {
      legs {
        mode expectedStartTime aimedStartTime expectedEndTime realtime
        fromPlace { latitude longitude name quay { stopPlace { id parent { id } } } }
        toPlace { latitude longitude name quay { stopPlace { id parent { id } } } }
        line { publicCode transportMode }
        serviceJourney { id }
        pointsOnLink { points }
        fromEstimatedCall { cancellation }
        situations { summary { value language } }
      }
    }
  }${DIREKTE_FELT}
}`;

// Hvor langt utenfor en sirkel vi ser etter avganger å tipse om.
export const TIPS_METER = 500;

/** Variablene til søket: fra midten av A til midten av B. */
const MAKS_GANG_MIN = 45;

export function søkVariabler(a: Sirkel, b: Sirkel, plan: Plan | null = null) {
  const sted = ([lng, lat]: LngLat) => ({ coordinates: { latitude: lat, longitude: lng } });
  // Entur regner gange langs veiene og legger på tid for å gå på, så grensen er romslig.
  // Den rekker også stopp opptil TIPS_METER utenfor, så vi kan tipse om dem.
  // Reiser fra stopp utenfor sirklene tas uansett ut av listen i tolkReiser.
  // Entur avviser hele søket hvis vi ber om mer enn 45 min gange, så det er taket.
  const gang = Math.min(MAKS_GANG_MIN, Math.max(10, Math.ceil(gangMinutter(Math.max(a.radius, b.radius) + TIPS_METER) * 1.5) + 3));
  return { fra: sted(a.senter), til: sted(b.senter), antall: ANTALL, vindu: SØKEVINDU_MIN, gang: `PT${gang}M`, tid: plan?.tid.toISOString(), arriveBy: plan?.modus === 'framme' };
}

const lyserOpp = (p: EnturSted, ids: Set<string>) => stoppLyserOpp(p.quay?.stopPlace, ids);

function meterUtenfor(s: Sirkel, p: EnturSted) {
  return avstand(s.senter, [p.longitude, p.latitude]) - s.radius;
}

const punkt = (p: EnturSted): LngLat => [p.longitude, p.latitude];

function tilEtappe(l: EnturEtappe): Etappe {
  const linje = l.pointsOnLink?.points ? dekodLinje(l.pointsOnLink.points) : [];
  return {
    kode: l.line!.publicCode || '',
    type: l.line!.transportMode || l.mode,
    fra: { navn: l.fromPlace.name, punkt: punkt(l.fromPlace) },
    til: { navn: l.toPlace.name, punkt: punkt(l.toPlace) },
    // Mangler linjen fra Entur, tegner vi en rett strek mellom stoppene.
    linje: linje.length >= 2 ? linje : [punkt(l.fromPlace), punkt(l.toPlace)],
  };
}

/**
 * Gjør Entur-turene om til reiser. Bare turer med buss/tog/båt der man går på
 * et stopp som lyser opp i A og av på et som lyser opp i B tas med, sortert etter
 * når de går. Turer der bare den ene enden er like utenfor sin sirkel
 * blir til tips («gjør sirkelen større»), hvis de ikke er i `alleredeMed` (listen).
 */
export function tolkReiser(turer: EnturTur[], u: Utvalg, alleredeMed: Set<string> = new Set()): { reiser: Reise[]; utenfor: Tips[] } {
  const reiser: Reise[] = [];
  const tips = new Map<string, Tips>();
  for (const tur of turer) {
    const kjøring = tur.legs.filter((l) => l.line && l.mode !== 'foot');
    if (!kjøring.length) continue;
    const første = kjøring[0];
    const siste = kjøring[kjøring.length - 1];
    const fraOk = lyserOpp(første.fromPlace, u.idsA);
    const tilOk = lyserOpp(siste.toPlace, u.idsB);
    const id = kjøring.map((l) => l.serviceJourney?.id ?? `${l.line!.publicCode}@${l.aimedStartTime}`).join('+');
    if (fraOk !== tilOk && !alleredeMed.has(id)) {
      const [sirkel, sted, s] = fraOk ? (['B', siste.toPlace, u.b] as const) : (['A', første.fromPlace, u.a] as const);
      const m = meterUtenfor(s, sted);
      if (m <= TIPS_METER) {
        const nøkkel = `${sirkel}:${sted.name}`;
        const runnet = Math.max(10, Math.round(m / 10) * 10);
        const før = tips.get(nøkkel);
        tips.set(nøkkel, { navn: sted.name, sirkel, meterUtenfor: Math.min(før?.meterUtenfor ?? Infinity, runnet), antall: (før?.antall ?? 0) + 1 });
      }
    }
    if (!fraOk || !tilOk) continue;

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
      id,
      etapper: kjøring.map(tilEtappe),
    });
  }
  reiser.sort(etterAvgang);
  const utenfor = [...tips.values()].sort((x, y) => x.meterUtenfor - y.meterUtenfor);
  return { reiser, utenfor };
}

/** Fjerner reiser som allerede har gått. Innstilte beholdes så man ser dem. */
export function kommende(reiser: Reise[], nå: Date): Reise[] {
  return reiser.filter((r) => r.avgang.getTime() >= nå.getTime() - 30_000);
}

const etterAvgang = (x: Reise, y: Reise) => x.avgang.getTime() - y.avgang.getTime() || x.ankomst.getTime() - y.ankomst.getTime();

/**
 * Slår sammen reisene fra Enturs reisesøk (også med bytte) og alle de direkte avgangene.
 * Er samme tur i begge, beholdes søkets versjon, som har ruten. Har søket valgt et annet
 * stopp enn det nærmest midten av sirkelen, brukes den direkte. Det samme gjelder når bare
 * den direkte vet at stoppet i B er innstilt.
 */
export function slåSammen(fraSøk: Reise[], direkte: Reise[]): Reise[] {
  const reiser = new Map(fraSøk.map((r) => [r.id, r]));
  for (const d of direkte) {
    const s = reiser.get(d.id);
    if (!s || s.fra !== d.fra || s.til !== d.til || (d.innstilt && !s.innstilt)) reiser.set(d.id, d);
  }
  return [...reiser.values()].sort(etterAvgang);
}

export function alleVariabler(u: Utvalg, plan: Plan | null = null) {
  return { ...søkVariabler(u.a, u.b, plan), ...direkteVariabler(u, plan) };
}

interface EnturSvar {
  trip: { tripPatterns: EnturTur[] };
  avganger: EnturStoppKall<EnturAvgang>[];
  ankomster: EnturStoppKall<EnturAnkomst>[];
}

export async function hentReiser(u: Utvalg, hent: Henter = fetch, plan: Plan | null = null) {
  const data = await graphql<EnturSvar>(REISE_SPØRRING, alleVariabler(u, plan), hent);
  const direkte = kobleDirekte(data.avganger, data.ankomster, u);
  const { reiser, utenfor } = tolkReiser(data.trip.tripPatterns, u, new Set(direkte.map((d) => d.id)));
  const målt = gangFraSøk(data.trip.tripPatterns);
  return { reiser: slåSammen(reiser, direkte).map((r) => medGange(r, u, målt)).filter((r) => passer(r, plan)), utenfor };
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

export function tipsTekst(t: Tips): string {
  const avganger = t.antall === 1 ? '1 avgang' : `${t.antall} avganger`;
  const retning = t.sirkel === 'A' ? 'fra' : 'til';
  const sirkel = t.sirkel === 'A' ? 'Fra-sirkelen' : 'Til-sirkelen';
  return `Også ${avganger} ${retning} ${t.navn}, ca. ${t.meterUtenfor} m utenfor ${sirkel}.`;
}
