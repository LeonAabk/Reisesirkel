import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre finner arbeideren sin ved siden av egen fil, men Vite pakker den sammen
// med resten. Derfor gir vi den adressen til en egen kopi som Vite legger i assets/.
import arbeiderUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import './style.css';
import { MAX_ZOOM, MIN_ZOOM, OMRADE, START, START_ZOOM } from './omrade';
import { erStøy, velgStil } from './kartstil';

maplibregl.setWorkerUrl(arbeiderUrl);

const mørkModus =window.matchMedia('(prefers-color-scheme: dark)');

const kart = new maplibregl.Map({
  container: 'kart',
  style: velgStil(mørkModus.matches),
  center: START,
  zoom: START_ZOOM,
  minZoom: MIN_ZOOM,
  maxZoom: MAX_ZOOM,
  maxBounds: [OMRADE.sørvest, OMRADE.nordøst],
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  attributionControl: false,
});

kart.touchZoomRotate.disableRotation();
kart.keyboard.disableRotation();

kart.addControl(
  new maplibregl.AttributionControl({
    compact: true,
    customAttribution: 'Rutedata: <a href="https://entur.no" target="_blank" rel="noopener">Entur</a>',
  }),
);
kart.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

function skjulStøy() {
  for (const lag of kart.getStyle().layers ?? []) {
    if (erStøy(lag.id)) kart.setLayoutProperty(lag.id, 'visibility', 'none');
  }
}

kart.on('style.load', skjulStøy);

// Kildene vises som en liten «i»-knapp, ellers dekker teksten bunnen på mobil.
kart.once('load', () => {
  document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
});

mørkModus.addEventListener('change', (e) => kart.setStyle(velgStil(e.matches)));
