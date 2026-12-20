import type * as maplibregl from 'maplibre-gl';
import { ArrowDownUp, LocateFixed, createElement, type IconNode } from 'lucide';

function knapp(node: IconNode, tekst: string, klikk: (k: HTMLButtonElement) => void) {
  const k = document.createElement('button');
  k.type = 'button';
  k.className = 'kartknapp';
  k.title = tekst;
  k.setAttribute('aria-label', tekst);
  k.append(createElement(node, { width: 20, height: 20, 'stroke-width': 2, 'aria-hidden': 'true' }));
  k.addEventListener('click', () => klikk(k));
  return k;
}

/** «Her er jeg» og «Snu reisen», som en egen gruppe under zoomknappene. */
export class Kartknapper implements maplibregl.IControl {
  private rot = document.createElement('div');

  constructor(herErJeg: (k: HTMLButtonElement) => void, snu: () => void) {
    this.rot.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    this.rot.append(
      knapp(LocateFixed, 'Flytt Fra-sirkelen dit du er', herErJeg),
      knapp(ArrowDownUp, 'Snu reisen: bytt Fra og Til', snu),
    );
  }

  onAdd() {
    return this.rot;
  }

  onRemove() {
    this.rot.remove();
  }
}
