import * as maplibregl from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { ruteData, type Stoppegenskaper } from './rute';
import type { Reise } from './reiser';

const TOM: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Ruten for avgangen man har trykket på: strek langs veien og stopp for på, bytte og av. */
export class Rutelag {
  private data: FeatureCollection = TOM;
  private lapper: maplibregl.Marker[] = [];

  constructor(
    private kart: maplibregl.Map,
    private mørk: () => boolean,
  ) {
    this.kart.on('style.load', () => this.leggTilLag());
    if (this.kart.isStyleLoaded()) this.leggTilLag();
  }

  vis(r: Reise) {
    this.data = ruteData(r);
    this.oppdater();
    this.fjernLapper();
    // Navnene er små lapper over sirkelmerkene, så de aldri gjemmes bak A eller B.
    for (const f of this.data.features) {
      if (f.geometry.type !== 'Point') continue;
      const e = f.properties as Stoppegenskaper;
      const el = document.createElement('div');
      el.className = `rute-lapp ${e.rolle}`;
      el.setAttribute('aria-hidden', 'true'); // listen sier det samme for skjermlesere
      el.textContent = e.tekst;
      this.lapper.push(
        new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -12] })
          .setLngLat(f.geometry.coordinates as [number, number])
          .addTo(this.kart),
      );
    }
  }

  skjul() {
    this.data = TOM;
    this.oppdater();
    this.fjernLapper();
  }

  private fjernLapper() {
    for (const m of this.lapper) m.remove();
    this.lapper = [];
  }

  private oppdater() {
    this.kart.getSource<maplibregl.GeoJSONSource>('rute')?.setData(this.data);
  }

  private leggTilLag() {
    if (this.kart.getSource('rute')) return;
    const mørk = this.mørk();
    const strek = mørk ? '#f5f5f4' : '#1c1917';
    const kant = mørk ? '#1c1917' : '#ffffff';
    this.kart.addSource('rute', { type: 'geojson', data: this.data });
    const erStrek: maplibregl.FilterSpecification = ['==', ['geometry-type'], 'LineString'];
    const erStopp: maplibregl.FilterSpecification = ['==', ['geometry-type'], 'Point'];
    const rund = { 'line-cap': 'round', 'line-join': 'round' } as const;
    this.kart.addLayer({ id: 'rute-kant', type: 'line', source: 'rute', filter: erStrek, layout: rund, paint: { 'line-color': kant, 'line-width': 8 } });
    this.kart.addLayer({ id: 'rute-strek', type: 'line', source: 'rute', filter: erStrek, layout: rund, paint: { 'line-color': strek, 'line-width': 4.5 } });
    this.kart.addLayer({
      id: 'rute-stopp',
      type: 'circle',
      source: 'rute',
      filter: erStopp,
      paint: { 'circle-radius': 6, 'circle-color': kant, 'circle-stroke-color': strek, 'circle-stroke-width': 3 },
    });
  }
}
