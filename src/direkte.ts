import { graphql, type Henter } from './entur';
import { norskTekst, SØKEVINDU_MIN, stoppLyserOpp, type Avvik } from './felles';
import type { LngLat } from './omrade';
import type { Reise, Utvalg } from './reiser';
import { dekodLinje, kuttLinje } from './rute';
import { avstand, type Sirkel } from './sirkel';
import { søkStart, type Plan } from './tidspunkt';

// Reisesøket til Entur velger ut de «beste» reisene. For å få med alle direkte avganger
// henter vi alt som går fra stoppene i A og alt som kommer til stoppene i B, og kobler
// det som er samme tur.

interface EnturKall {
  date: string; // driftsdøgnet, likt for hele turen også over midnatt
  realtime: boolean;
  cancellation: boolean;
  stopPositionInPattern: number;
  quay: { latitude: number; longitude: number; stopPlace: { id: string; name: string; parent: { id: string } | null } };
}

export interface EnturAvgang extends EnturKall {
  forBoarding: boolean;
  aimedDepartureTime: string;
  expectedDepartureTime: string;
  serviceJourney: { id: string; line: { publicCode: string | null; transportMode: string } };
  situations: Avvik[];
}

export interface EnturAnkomst extends EnturKall {
  forAlighting: boolean;
  expectedArrivalTime: string;
  serviceJourney: { id: string };
}

/** Et stopp er null når det er lagt ned hos Entur. */
export type EnturStoppKall<T> = { estimatedCalls: T[] } | null;

const ANTALL_KALL = 300; // per stopp. Hamar skysstasjon har ca. 150 på 4 timer i rushet.
const ANKOMST_EKSTRA_MIN = 60; // en buss som går helt på slutten av vinduet, må rekke frem

const KALL = 'date realtime cancellation stopPositionInPattern quay { latitude longitude stopPlace { id name parent { id } } }';

export const DIREKTE_FELT = `
  avganger: stopPlaces(ids: $idsA) {
    estimatedCalls(startTime: $start, timeRange: $sekunderA, numberOfDepartures: $antallKall, arrivalDeparture: departures, includeCancelledTrips: true) {
      ${KALL} forBoarding aimedDepartureTime expectedDepartureTime
      serviceJourney { id line { publicCode transportMode } }
      situations { summary { value language } }
    }
  }
  ankomster: stopPlaces(ids: $idsB) {
    estimatedCalls(startTime: $start, timeRange: $sekunderB, numberOfDepartures: $antallKall, arrivalDeparture: arrivals, includeCancelledTrips: true) {
      ${KALL} forAlighting expectedArrivalTime
      serviceJourney { id }
    }
  }`;

export function direkteVariabler(u: Utvalg, plan: Plan | null = null) {
  return {
    start: søkStart(plan), // uten plan utelates den, og da gjelder nå
    idsA: [...u.idsA],
    idsB: [...u.idsB],
    sekunderA: SØKEVINDU_MIN * 60,
    sekunderB: (SØKEVINDU_MIN + ANKOMST_EKSTRA_MIN) * 60,
    antallKall: ANTALL_KALL,
  };
}

const punkt = (k: EnturKall): LngLat => [k.quay.longitude, k.quay.latitude];

/** Samler kallene per tur. Stoppene bussen faktisk betjener først, så de nærmest midten. */
function perTur<T extends EnturKall & { serviceJourney: { id: string } }>(stopp: EnturStoppKall<T>[], ids: Set<string>, s: Sirkel, kanBrukes: (k: T) => boolean) {
  const turer = new Map<string, T[]>();
  for (const k of stopp.flatMap((x) => x?.estimatedCalls ?? [])) {
    if (!kanBrukes(k) || !stoppLyserOpp(k.quay.stopPlace, ids)) continue;
    const nøkkel = `${k.serviceJourney.id}|${k.date}`;
    const liste = turer.get(nøkkel);
    if (liste) liste.push(k);
    else turer.set(nøkkel, [k]);
  }
  for (const liste of turer.values()) {
    liste.sort((x, y) => Number(x.cancellation) - Number(y.cancellation) || avstand(s.senter, punkt(x)) - avstand(s.senter, punkt(y)));
  }
  return turer;
}

/** Alle turer som går fra et stopp i A og senere kommer til et stopp i B, én gang hver. */
export function kobleDirekte(avganger: EnturStoppKall<EnturAvgang>[], ankomster: EnturStoppKall<EnturAnkomst>[], u: Utvalg): Reise[] {
  const fraA = perTur(avganger, u.idsA, u.a, (k) => k.forBoarding);
  const tilB = perTur(ankomster, u.idsB, u.b, (k) => k.forAlighting);
  const reiser: Reise[] = [];
  for (const [nøkkel, kallA] of fraA) {
    const kallB = tilB.get(nøkkel);
    if (!kallB) continue;
    for (const på of kallA) {
      const av = kallB.find((k) => k.stopPositionInPattern > på.stopPositionInPattern);
      if (!av) continue;
      reiser.push(tilReise(på, av));
      break;
    }
  }
  return reiser;
}

function tilReise(på: EnturAvgang, av: EnturAnkomst): Reise {
  const avgang = new Date(på.expectedDepartureTime);
  const planlagtAvgang = new Date(på.aimedDepartureTime);
  const { id, line } = på.serviceJourney;
  const linje = { kode: line.publicCode || '', type: line.transportMode };
  const fra = på.quay.stopPlace.name;
  const til = av.quay.stopPlace.name;
  return {
    id,
    avgang,
    planlagtAvgang,
    ankomst: new Date(av.expectedArrivalTime),
    fra,
    til,
    linjer: [linje],
    bytter: 0,
    forsinkelseMin: Math.round((avgang.getTime() - planlagtAvgang.getTime()) / 60_000),
    innstilt: på.cancellation || av.cancellation,
    sanntid: på.realtime,
    avvik: [...new Set(på.situations.map(norskTekst).filter((t): t is string => !!t))],
    // Veien bussen kjører hentes først når reisen velges.
    etapper: [{ ...linje, fra: { navn: fra, punkt: punkt(på) }, til: { navn: til, punkt: punkt(av) }, linje: [punkt(på), punkt(av)], turId: id }],
  };
}

const VEI_SPØRRING = 'query ($tur: String!) { serviceJourney(id: $tur) { pointsOnLink { points } } }';

/** Henter veien bussen kjører for etappene som bare har en rett strek. Feiler det, beholdes streken. */
export async function medVeilinjer(r: Reise, hent: Henter = fetch): Promise<Reise> {
  try {
    const etapper = await Promise.all(
      r.etapper.map(async ({ turId, ...e }) => {
        if (!turId) return e;
        const data = await graphql<{ serviceJourney: { pointsOnLink: { points: string } | null } | null }>(VEI_SPØRRING, { tur: turId }, hent);
        return { ...e, linje: kuttLinje(dekodLinje(data.serviceJourney?.pointsOnLink?.points ?? ''), e.fra.punkt, e.til.punkt) };
      }),
    );
    return { ...r, etapper };
  } catch {
    return r;
  }
}
