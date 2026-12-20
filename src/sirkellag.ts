import * as maplibregl from 'maplibre-gl';
import type { LngLat } from './omrade';
import { antallTekst } from './holdeplasser';
import { gangTekst, håndtak, polygon, radiusTil, type Sirkel } from './sirkel';

export type Navn = 'A' | 'B';

export const FARGER: Record<Navn, { lys: string; mørk: string; tekst: string }> = {
  A: { lys: '#2563eb', mørk: '#60a5fa', tekst: 'Fra' },
  B: { lys: '#B45309', mørk: '#F59E4B', tekst: 'Til' },
};

interface Tilstand {
  sirkel: Sirkel;
  midt: maplibregl.Marker;
  kant: maplibregl.Marker;
  gang: HTMLElement;
  antall: HTMLElement;
}

/**
 * Tegner sirklene A og B. Man flytter en sirkel ved å dra merket i midten,
 * og endrer størrelsen ved å dra det runde håndtaket på kanten.
 */
export class Sirkler {
  private tilstand = {} as Record<Navn, Tilstand>;
  private lyttere: Array<(navn: Navn, s: Sirkel) => void> = [];

  constructor(
    private kart: maplibregl.Map,
    start: Record<Navn, Sirkel>,
    private mørk: () => boolean,
  ) {
    for (const navn of ['A', 'B'] as Navn[]) this.lagMerker(navn, start[navn]);
    this.kart.on('style.load', () => this.leggTilLag());
    if (this.kart.isStyleLoaded()) this.leggTilLag();
  }

  hent(navn: Navn): Sirkel {
    return this.tilstand[navn].sirkel;
  }

  sett(navn: Navn, s: Sirkel) {
    this.tilstand[navn].sirkel = s;
    this.oppdater(navn);
  }

  /** Viser hvor mange holdeplasser som er inni sirkelen (null = ikke lastet ennå). */
  settAntall(navn: Navn, n: number | null) {
    const el = this.tilstand[navn].antall;
    el.textContent = antallTekst(n);
    el.classList.toggle('tom', n === 0);
  }

  vedEndring(f: (navn: Navn, s: Sirkel) => void) {
    this.lyttere.push(f);
  }

  /** Farger på nytt, f.eks. når mørk modus slås av eller på. */
  oppdaterFarger() {
    for (const navn of ['A', 'B'] as Navn[]) {
      const farge = this.farge(navn);
      const t = this.tilstand[navn];
      t.midt.getElement().style.setProperty('--farge', farge);
      t.kant.getElement().style.setProperty('--farge', farge);
    }
  }

  private farge(navn: Navn) {
    return this.mørk() ? FARGER[navn].mørk : FARGER[navn].lys;
  }

  private lagMerker(navn: Navn, sirkel: Sirkel) {
    const midtEl = document.createElement('button');
    midtEl.type = 'button';
    midtEl.className = 'sirkel-midt';
    // Gangtiden står under «Fra»/«Til» i midten, så den aldri havner utenfor skjermen.
    midtEl.innerHTML = `<span class="bokstav">${navn}</span><span class="etikett">${FARGER[navn].tekst} · <span class="gang"></span><span class="antall"></span></span>`;
    midtEl.setAttribute('aria-label', `${FARGER[navn].tekst}-sirkel ${navn}. Dra for å flytte.`);

    const kantEl = document.createElement('div');
    kantEl.className = 'sirkel-kant';
    kantEl.innerHTML = `<span class="greip" aria-hidden="true"></span>`;
    kantEl.setAttribute('aria-label', `Endre størrelsen på sirkel ${navn}`);

    // Bokstaven (44 px) skal sitte midt på senteret, etiketten henger under.
    const midt = new maplibregl.Marker({ element: midtEl, draggable: true, anchor: 'top', offset: [0, -22] })
      .setLngLat(sirkel.senter)
      .addTo(this.kart);
    const kant = new maplibregl.Marker({ element: kantEl, draggable: true }).setLngLat(håndtak(sirkel)).addTo(this.kart);

    const gang = midtEl.querySelector<HTMLElement>('.gang')!;
    const antall = midtEl.querySelector<HTMLElement>('.antall')!;
    this.tilstand[navn] = { sirkel, midt, kant, gang, antall };

    midt.on('drag', () => {
      const p = midt.getLngLat();
      this.tilstand[navn].sirkel = { ...this.tilstand[navn].sirkel, senter: [p.lng, p.lat] };
      this.oppdater(navn, 'midt');
    });
    kant.on('drag', () => {
      const p = kant.getLngLat();
      const s = this.tilstand[navn].sirkel;
      this.tilstand[navn].sirkel = { ...s, radius: radiusTil(s, [p.lng, p.lat] as LngLat) };
      this.oppdater(navn, 'kant');
    });
    // Når man slipper håndtaket, hopper det tilbake til kanten rett øst for midten.
    kant.on('dragend', () => this.oppdater(navn));
    for (const m of [midt, kant]) {
      m.on('dragstart', () => m.getElement().classList.add('drar'));
      m.on('dragend', () => m.getElement().classList.remove('drar'));
    }
  }

  private leggTilLag() {
    for (const navn of ['A', 'B'] as Navn[]) {
      const kilde = `sirkel-${navn}`;
      if (this.kart.getSource(kilde)) continue;
      this.kart.addSource(kilde, { type: 'geojson', data: polygon(this.tilstand[navn].sirkel) });
      const farge = this.farge(navn);
      this.kart.addLayer({ id: `${kilde}-fyll`, type: 'fill', source: kilde, paint: { 'fill-color': farge, 'fill-opacity': 0.12 } });
      this.kart.addLayer({ id: `${kilde}-kant`, type: 'line', source: kilde, paint: { 'line-color': farge, 'line-width': 2.5 } });
    }
    this.oppdaterFarger();
    for (const navn of ['A', 'B'] as Navn[]) this.oppdater(navn);
  }

  private oppdater(navn: Navn, drar?: 'midt' | 'kant') {
    const t = this.tilstand[navn];
    const kilde = this.kart.getSource<maplibregl.GeoJSONSource>(`sirkel-${navn}`);
    kilde?.setData(polygon(t.sirkel));
    if (drar !== 'midt') t.midt.setLngLat(t.sirkel.senter);
    if (drar !== 'kant') t.kant.setLngLat(håndtak(t.sirkel));
    t.gang.textContent = gangTekst(t.sirkel.radius);
    for (const f of this.lyttere) f(navn, t.sirkel);
  }
}
