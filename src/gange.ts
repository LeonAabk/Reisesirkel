import type { EnturTur, Reise, Utvalg } from './reiser';
import { gangtid } from './sirkel';

// Når man må gå hjemmefra, og når man er framme. «Hjemme» er midten av Fra-sirkelen,
// og «framme» er midten av Til-sirkelen.

export interface ReiseMedGange extends Reise {
  gangFra: number; // minutter fra midten av A til stoppet
  gangTil: number; // minutter fra stoppet til midten av B
}

/** Gangtider langs veiene, som Entur har regnet ut i reisesøket. Nøkkelen er navnet på stoppet. */
export interface MåltGange {
  fra: Map<string, number>;
  til: Map<string, number>;
}

/**
 * Entur kjenner veiene, så gangtiden derfra er bedre enn luftlinje (jernbane, elver, Mjøsa).
 * Har samme stopp flere gangtider, gjelder den lengste, så man ikke kommer for sent.
 */
export function gangFraSøk(turer: EnturTur[]): MåltGange {
  const målt: MåltGange = { fra: new Map(), til: new Map() };
  const noter = (m: Map<string, number>, stopp: string, etapper: EnturTur['legs']) => {
    if (!etapper.length) return;
    const ms = etapper.reduce((sum, l) => sum + Date.parse(l.expectedEndTime) - Date.parse(l.expectedStartTime), 0);
    m.set(stopp, Math.max(m.get(stopp) ?? 1, Math.ceil(ms / 60_000)));
  };
  for (const { legs } of turer) {
    const første = legs.findIndex((l) => l.line);
    if (første < 0) continue;
    const siste = legs.map((l) => !!l.line).lastIndexOf(true);
    noter(målt.fra, legs[første].fromPlace.name, legs.slice(0, første));
    noter(målt.til, legs[siste].toPlace.name, legs.slice(siste + 1));
  }
  return målt;
}

/** Legger til gangtidene. Mangler stoppet i søket, regnes de ut fra luftlinjen. */
export function medGange(r: Reise, u: Pick<Utvalg, 'a' | 'b'>, målt: MåltGange): ReiseMedGange {
  const på = r.etapper[0].fra;
  const av = r.etapper[r.etapper.length - 1].til;
  return {
    ...r,
    gangFra: målt.fra.get(r.fra) ?? gangtid(u.a.senter, på.punkt),
    gangTil: målt.til.get(r.til) ?? gangtid(av.punkt, u.b.senter),
  };
}

const MIN = 60_000;

/** Når man må gå for å rekke avgangen. */
export function gåTid(r: ReiseMedGange): Date {
  return new Date(r.avgang.getTime() - r.gangFra * MIN);
}

/** Når man er framme i midten av Til-sirkelen. */
export function framme(r: ReiseMedGange): Date {
  return new Date(r.ankomst.getTime() + r.gangTil * MIN);
}

// Gangtiden er et anslag, så ett minutt over tiden regnes fortsatt som «gå nå».
const SLINGRING = MIN;

export function rekker(r: ReiseMedGange, nå: Date): boolean {
  return gåTid(r).getTime() >= nå.getTime() - SLINGRING;
}

/**
 * De man rekker, sortert etter når man må gå, og resten for seg selv, sortert etter avgang.
 * Skal man være framme til et tidspunkt, er den siste man kan ta mest nyttig, så da står den først.
 */
export function delOpp(reiser: ReiseMedGange[], nå: Date, sisteFørst = false) {
  const vei = sisteFørst ? -1 : 1;
  return {
    rekker: reiser.filter((r) => rekker(r, nå)).sort((x, y) => vei * (gåTid(x).getTime() - gåTid(y).getTime()) || x.ankomst.getTime() - y.ankomst.getTime()),
    forSent: reiser.filter((r) => !rekker(r, nå)),
  };
}
