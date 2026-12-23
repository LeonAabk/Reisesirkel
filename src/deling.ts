// Del reisen som lenke. Sirklene ligger etter # i adressen, så de aldri sendes til serveren.
import { gyldigPar, type Sirkelpar } from './lagring';
import type { Sirkel } from './sirkel';

const tall = (n: number) => String(Number(n.toFixed(5))); // 5 desimaler er ca. 1 meter
const skrivSirkel = ({ senter: [lng, lat], radius }: Sirkel) => `${tall(lat)},${tall(lng)},${Math.round(radius)}`;

/** «…/Reisesirkel/#a=60.7907,11.0786,400&b=60.8846,10.9392,400» (bredde, lengde, radius i meter). */
export function lagLenke(par: Sirkelpar, side: string): string {
  const url = new URL(side);
  return `${url.origin}${url.pathname}#a=${skrivSirkel(par.A)}&b=${skrivSirkel(par.B)}`;
}

function lesSirkel(tekst: string | null) {
  const deler = tekst?.split(',') ?? [];
  if (deler.length !== 3 || deler.some((d) => !/^\d+(\.\d+)?$/.test(d))) return null;
  const [lat, lng, radius] = deler.map(Number);
  return { senter: [lng, lat], radius };
}

/** Sirklene fra en lenke, eller null når den mangler, er ødelagt eller peker utenfor området. */
export function lesLenke(hash: string): Sirkelpar | null {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  return gyldigPar({ A: lesSirkel(p.get('a')), B: lesSirkel(p.get('b')) });
}

export interface Delemåter {
  del?: (lenke: string) => Promise<void>; // telefonens delemeny
  kopier: (lenke: string) => Promise<void>;
}

export async function delLenke(lenke: string, { del, kopier }: Delemåter): Promise<'delt' | 'kopiert' | 'avbrutt' | 'feilet'> {
  if (del) {
    try {
      await del(lenke);
      return 'delt';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'avbrutt';
    }
  }
  try {
    await kopier(lenke);
    return 'kopiert';
  } catch {
    return 'feilet';
  }
}
