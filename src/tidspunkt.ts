import type { ReiseMedGange } from './gange';
import { framme, gåTid } from './gange';
import { SØKEVINDU_MIN } from './felles';

// Velge når man vil reise. Uten plan (null) gjelder «nå».

export type Modus = 'gå' | 'framme';

export interface Plan {
  modus: Modus; // gå tidligst da, eller være framme innen da
  tid: Date;
}

const MIN = 60_000;
const SONE = 'Europe/Oslo';

// ---------- Norsk tid, også når enheten står på en annen tidssone ----------

const deler = new Intl.DateTimeFormat('en-GB', {
  timeZone: SONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function osloDeler(d: Date) {
  const p = Object.fromEntries(deler.formatToParts(d).map((x) => [x.type, x.value]));
  return { dato: `${p.year}-${p.month}-${p.day}`, klokke: `${p.hour}:${p.minute}` };
}

export const osloDato = (d: Date) => osloDeler(d).dato;
export const osloKlokke = (d: Date) => osloDeler(d).klokke;

/** Tidspunktet for «2026-12-24» og «08:15» i Norge. */
export function osloTid(dato: string, klokke: string): Date {
  const mål = Date.parse(`${dato}T${klokke}:00Z`);
  let t = mål;
  // Trekk fra avviket til norsk tid. To runder, så det stemmer også rundt sommertid.
  for (let i = 0; i < 2; i++) {
    const o = osloDeler(new Date(t));
    t += mål - Date.parse(`${o.dato}T${o.klokke}:00Z`);
  }
  return new Date(t);
}

function plussDager(dato: string, n: number): string {
  const d = new Date(`${dato}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ---------- Valgene ----------

const DAGER = 7;
const ukedag = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** I dag, i morgen og de neste dagene. */
export function dagvalg(nå: Date): Array<{ dato: string; tekst: string }> {
  const idag = osloDato(nå);
  return Array.from({ length: DAGER }, (_, i) => {
    const dato = plussDager(idag, i);
    const tekst = i === 0 ? 'I dag' : i === 1 ? 'I morgen' : ukedag.format(new Date(`${dato}T12:00:00Z`));
    return { dato, tekst: tekst[0].toUpperCase() + tekst.slice(1) };
  });
}

/** Forslaget når man slår på et tidspunkt: neste hele kvarter, og en time til når man skal være framme. */
export function forslag(modus: Modus, nå: Date): Plan {
  const kvarter = 15 * MIN;
  const fra = nå.getTime() + (modus === 'framme' ? 60 : 5) * MIN;
  return { modus, tid: new Date(Math.ceil(fra / kvarter) * kvarter) };
}

/**
 * Tidspunktet for et klokkeslett. Har man ikke valgt en senere dag, gjelder neste gang
 * klokken er så mye: kl. 08:15 om kvelden betyr i morgen.
 */
export function medKlokke(modus: Modus, klokke: string, valgtDato: string | null, nå: Date): Plan {
  const idag = osloDato(nå);
  if (valgtDato && valgtDato > idag) return { modus, tid: osloTid(valgtDato, klokke) };
  const tid = osloTid(idag, klokke);
  return { modus, tid: tid.getTime() > nå.getTime() ? tid : osloTid(plussDager(idag, 1), klokke) };
}

/** Tidspunktet er passert, så «nå» gjelder igjen (siden har f.eks. ligget åpen til neste dag). */
export const utløpt = (p: Plan, nå: Date) => p.tid.getTime() <= nå.getTime();

/** Langt fram i tid endrer ikke avgangene seg, så da trengs ikke nye svar hvert halve minutt. */
export const trengerSanntid = (p: Plan | null, nå: Date) => !p || p.tid.getTime() - nå.getTime() < 120 * MIN;

// ---------- Søket ----------

/** Når avgangene skal hentes fra. Skal man være framme, er det timene før som teller. */
export function søkStart(p: Plan | null): string | undefined {
  if (!p) return undefined;
  return new Date(p.tid.getTime() - (p.modus === 'framme' ? SØKEVINDU_MIN * MIN : 0)).toISOString();
}

export function passer(r: ReiseMedGange, p: Plan | null): boolean {
  if (!p) return true;
  return p.modus === 'framme' ? framme(r) <= p.tid : gåTid(r) >= p.tid;
}
