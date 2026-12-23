// Alt lagres bare på enheten (localStorage). Ingen konto, ingenting sendes noe sted.
import { erInnenfor, type LngLat } from './omrade';
import { avstand, begrensRadius, type Sirkel } from './sirkel';

export type Lager = Pick<Storage, 'getItem' | 'setItem'>;

export interface Sirkelpar {
  A: Sirkel;
  B: Sirkel;
}

export interface LagretReise extends Sirkelpar {
  id: string;
  navn: string;
}

export const NØKKEL_SIRKLER = 'reisesirkel:sirkler:v1';
export const NØKKEL_REISER = 'reisesirkel:reiser:v1';
export const MAKS_NAVN = 40;

function les(lager: Lager, nøkkel: string): unknown {
  try {
    return JSON.parse(lager.getItem(nøkkel) ?? 'null');
  } catch {
    return null;
  }
}

function skriv(lager: Lager, nøkkel: string, verdi: unknown) {
  try {
    lager.setItem(nøkkel, JSON.stringify(verdi));
  } catch {
    // Privat modus eller full lagring: siden virker fortsatt, den husker bare ikke.
  }
}

/** Sjekker og retter en sirkel fra lagringen. Ugyldig → null. */
function gyldigSirkel(x: unknown): Sirkel | null {
  const s = x as Sirkel | null;
  if (!s || !Array.isArray(s.senter) || s.senter.length !== 2) return null;
  const [lng, lat] = s.senter;
  if (typeof lng !== 'number' || typeof lat !== 'number' || typeof s.radius !== 'number') return null;
  if (!erInnenfor([lng, lat])) return null;
  return { senter: [lng, lat] as LngLat, radius: begrensRadius(s.radius) };
}

export function gyldigPar(x: unknown): Sirkelpar | null {
  const p = x as Sirkelpar | null;
  const A = gyldigSirkel(p?.A);
  const B = gyldigSirkel(p?.B);
  return A && B ? { A, B } : null;
}

// ---------- Hvor sirklene sto sist ----------

export function lagreSisteSirkler(lager: Lager, par: Sirkelpar) {
  skriv(lager, NØKKEL_SIRKLER, par);
}

export function hentSisteSirkler(lager: Lager): Sirkelpar | null {
  return gyldigPar(les(lager, NØKKEL_SIRKLER));
}

// ---------- Lagrede reiser ----------

export function hentLagredeReiser(lager: Lager): LagretReise[] {
  const liste = les(lager, NØKKEL_REISER);
  if (!Array.isArray(liste)) return [];
  const ut: LagretReise[] = [];
  for (const r of liste) {
    const par = gyldigPar(r);
    if (par && typeof r.id === 'string' && typeof r.navn === 'string') ut.push({ id: r.id, navn: r.navn, ...par });
  }
  return ut;
}

function rensNavn(navn: string) {
  return navn.trim().replace(/\s+/g, ' ').slice(0, MAKS_NAVN);
}

let teller = 0;
function nyId() {
  return `${Date.now().toString(36)}-${(teller++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function lagreReise(lager: Lager, navn: string, A: Sirkel, B: Sirkel): LagretReise {
  const reiser = hentLagredeReiser(lager);
  const reise: LagretReise = { id: nyId(), navn: rensNavn(navn) || `Reise ${reiser.length + 1}`, A, B };
  skriv(lager, NØKKEL_REISER, [...reiser, reise]);
  return reise;
}

export function giNyttNavn(lager: Lager, id: string, navn: string) {
  const rent = rensNavn(navn);
  if (!rent) return;
  skriv(lager, NØKKEL_REISER, hentLagredeReiser(lager).map((r) => (r.id === id ? { ...r, navn: rent } : r)));
}

export function slettReise(lager: Lager, id: string) {
  skriv(lager, NØKKEL_REISER, hentLagredeReiser(lager).filter((r) => r.id !== id));
}

// Sirklene regnes som «på» en lagret reise når midtene er innenfor 25 m og radiusen innenfor 10 m.
const likSirkel = (x: Sirkel, y: Sirkel) => avstand(x.senter, y.senter) <= 25 && Math.abs(x.radius - y.radius) <= 10;

export function aktivReise(reiser: LagretReise[], A: Sirkel, B: Sirkel): LagretReise | undefined {
  return reiser.find((r) => likSirkel(r.A, A) && likSirkel(r.B, B));
}
