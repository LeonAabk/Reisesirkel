import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import type { LngLat } from './omrade';
import type { Reise } from './reiser';
import { avstand } from './sirkel';

/** Leser Googles linjeformat (5 desimaler), som Entur bruker i pointsOnLink. */
export function dekodLinje(tekst: string): LngLat[] {
  const punkter: LngLat[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const neste = () => {
    let resultat = 0;
    let skift = 0;
    let b: number;
    do {
      b = tekst.charCodeAt(i++) - 63;
      resultat |= (b & 0x1f) << skift;
      skift += 5;
    } while (b >= 0x20);
    return resultat & 1 ? ~(resultat >> 1) : resultat >> 1;
  };
  while (i < tekst.length) {
    lat += neste();
    lng += neste();
    punkter.push([lng / 1e5, lat / 1e5]);
  }
  return punkter;
}

const MAKS_AVVIK = 400; // meter, på- og av-stoppet til sammen

/**
 * Delen av bussens vei mellom to stopp. Velger det beste paret der på kommer før av, så det
 * blir riktig også når bussen er innom samme sted to ganger. Finnes ingen slik del: rett strek.
 */
export function kuttLinje(linje: LngLat[], fra: LngLat, til: LngLat): LngLat[] {
  let på = 0;
  let påAvstand = Infinity;
  let best = { sum: Infinity, på: 0, av: 0 };
  linje.forEach((p, i) => {
    if (i > 0) {
      const sum = påAvstand + avstand(p, til);
      if (sum < best.sum) best = { sum, på, av: i };
    }
    const d = avstand(p, fra);
    if (d <= påAvstand) {
      på = i;
      påAvstand = d;
    }
  });
  return best.sum <= MAKS_AVVIK ? [fra, ...linje.slice(best.på, best.av + 1), til] : [fra, til];
}

export type Rolle = 'på' | 'bytte' | 'av';
export interface Stoppegenskaper {
  rolle: Rolle;
  navn: string;
  tekst: string;
}

/** Strekene og stoppene for én reise, klart for et GeoJSON-lag. */
export function ruteData(r: Reise): FeatureCollection<LineString | Point> {
  const streker: Feature<LineString>[] = r.etapper.map((e) => ({
    type: 'Feature',
    properties: { type: e.type },
    geometry: { type: 'LineString', coordinates: e.linje },
  }));
  const stopp: Feature<Point, Stoppegenskaper>[] = [];
  const punkt = (p: LngLat, egenskaper: Stoppegenskaper): Feature<Point, Stoppegenskaper> => ({
    type: 'Feature',
    properties: egenskaper,
    geometry: { type: 'Point', coordinates: p },
  });
  r.etapper.forEach((e, i) => {
    if (i === 0) stopp.push(punkt(e.fra.punkt, { rolle: 'på', navn: e.fra.navn, tekst: `${e.fra.navn} · på ${e.kode}` }));
    else stopp.push(punkt(e.fra.punkt, { rolle: 'bytte', navn: e.fra.navn, tekst: `${e.fra.navn} · bytt til ${e.kode}` }));
  });
  const siste = r.etapper[r.etapper.length - 1];
  if (siste) stopp.push(punkt(siste.til.punkt, { rolle: 'av', navn: siste.til.navn, tekst: `${siste.til.navn} · av` }));
  return { type: 'FeatureCollection', features: [...streker, ...stopp] };
}

/** Rammen rundt hele ruten: [sørvest, nordøst]. */
export function ruteRamme(r: Reise): [LngLat, LngLat] {
  const alle = r.etapper.flatMap((e) => [e.fra.punkt, e.til.punkt, ...e.linje]);
  const lng = alle.map((p) => p[0]);
  const lat = alle.map((p) => p[1]);
  return [
    [Math.min(...lng), Math.min(...lat)],
    [Math.max(...lng), Math.max(...lat)],
  ];
}

/** Én ramme rundt to rammer, f.eks. ruten og sirklene. */
export function samletRamme(a: [LngLat, LngLat], b: [LngLat, LngLat]): [LngLat, LngLat] {
  return [
    [Math.min(a[0][0], b[0][0]), Math.min(a[0][1], b[0][1])],
    [Math.max(a[1][0], b[1][0]), Math.max(a[1][1], b[1][1])],
  ];
}
