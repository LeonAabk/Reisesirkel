import type * as maplibregl from 'maplibre-gl';
import { inni, somKartpunkter, type Holdeplass } from './holdeplasser';
import { FARGER, type Navn, type Sirkler } from './sirkellag';

const KILDE = 'holdeplasser';

/**
 * Viser holdeplassene på kartet. De inni en sirkel får sirkelens farge og navn,
 * de utenfor er små grå prikker (bare synlige når man har zoomet inn).
 */
export class Holdeplasslag {
  private holdeplasser: Holdeplass[] = [];

  constructor(
    private kart: maplibregl.Map,
    private sirkler: Sirkler,
    private mørk: () => boolean,
  ) {
    this.kart.on('style.load', () => this.leggTilLag());
    if (this.kart.isStyleLoaded()) this.leggTilLag();
    this.sirkler.vedEndring(() => this.oppdater());
  }

  sett(holdeplasser: Holdeplass[]) {
    this.holdeplasser = holdeplasser;
    this.oppdater();
  }

  private leggTilLag() {
    if (this.kart.getSource(KILDE)) return;
    const mørk = this.mørk();
    const farge = (n: Navn) => (mørk ? FARGER[n].mørk : FARGER[n].lys);
    const bakgrunn = mørk ? '#1c1917' : '#ffffff';

    this.kart.addSource(KILDE, { type: 'geojson', data: this.data() });
    this.kart.addLayer({
      id: 'holdeplass-ute',
      type: 'circle',
      source: KILDE,
      minzoom: 11.5,
      filter: ['==', ['get', 'sirkel'], ''],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11.5, 2, 16, 4.5],
        'circle-color': mørk ? '#78716c' : '#a8a29e',
        'circle-stroke-color': bakgrunn,
        'circle-stroke-width': 1,
      },
    });
    this.kart.addLayer({
      id: 'holdeplass-inni',
      type: 'circle',
      source: KILDE,
      filter: ['!=', ['get', 'sirkel'], ''],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 16, 7],
        'circle-color': ['match', ['get', 'sirkel'], 'A', farge('A'), farge('B')],
        'circle-stroke-color': bakgrunn,
        'circle-stroke-width': 2,
      },
    });
    this.kart.addLayer({
      id: 'holdeplass-navn',
      type: 'symbol',
      source: KILDE,
      minzoom: 12.5,
      filter: ['!=', ['get', 'sirkel'], ''],
      layout: {
        'text-field': ['get', 'navn'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 12,
        'text-anchor': 'top',
        'text-offset': [0, 0.7],
        'text-max-width': 9,
      },
      paint: {
        'text-color': mørk ? '#e7e5e4' : '#292524',
        'text-halo-color': bakgrunn,
        'text-halo-width': 1.5,
      },
    });
  }

  private data() {
    return somKartpunkter(this.holdeplasser, this.sirkler.hent('A'), this.sirkler.hent('B'));
  }

  private oppdater() {
    this.kart.getSource<maplibregl.GeoJSONSource>(KILDE)?.setData(this.data());
    if (!this.holdeplasser.length) return;
    for (const navn of ['A', 'B'] as Navn[]) this.sirkler.settAntall(navn, inni(this.holdeplasser, this.sirkler.hent(navn)).length);
  }
}
