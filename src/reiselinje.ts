import { Pencil, Plus, createElement, type IconNode } from 'lucide';
import {
  aktivReise,
  giNyttNavn,
  hentLagredeReiser,
  lagreReise,
  MAKS_NAVN,
  slettReise,
  type Lager,
  type LagretReise,
} from './lagring';
import type { Sirkler } from './sirkellag';

function ikon(node: IconNode) {
  return createElement(node, { width: 16, height: 16, 'stroke-width': 2, 'aria-hidden': 'true' });
}

/**
 * Raden øverst med lagrede reiser som knapper. Trykk på en reise flytter
 * sirklene dit. «Lagre reise» lagrer sirklene slik de står nå.
 */
export class Reiselinje {
  private knapper: HTMLElement;
  private skjema: HTMLFormElement;
  private felt: HTMLInputElement;
  private slett: HTMLButtonElement;
  private endrer: string | null = null; // id til reisen som får nytt navn, null = ny reise

  constructor(
    rot: HTMLElement,
    private lager: Lager,
    private sirkler: Sirkler,
    private velg: (r: LagretReise) => void,
  ) {
    this.knapper = document.createElement('div');
    this.knapper.className = 'reiseknapper';

    this.skjema = document.createElement('form');
    this.skjema.className = 'reiseskjema';
    this.skjema.hidden = true;
    this.skjema.innerHTML = `
      <label class="sr-only" for="reisenavn">Navn på reisen</label>
      <input id="reisenavn" type="text" maxlength="${MAKS_NAVN}" placeholder="F.eks. Hjem → skolen" autocomplete="off" enterkeyhint="done" />
      <button type="submit" class="hoved">Lagre</button>
      <button type="button" class="slett">Slett</button>
      <button type="button" class="avbryt">Avbryt</button>`;
    this.felt = this.skjema.querySelector('input')!;
    this.slett = this.skjema.querySelector('.slett')!;

    this.skjema.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.endrer) giNyttNavn(this.lager, this.endrer, this.felt.value);
      else lagreReise(this.lager, this.felt.value, this.sirkler.hent('A'), this.sirkler.hent('B'));
      this.lukk();
    });
    this.slett.addEventListener('click', () => {
      if (this.endrer) slettReise(this.lager, this.endrer);
      this.lukk();
    });
    this.skjema.querySelector('.avbryt')!.addEventListener('click', () => this.lukk());
    this.skjema.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.lukk();
    });

    rot.replaceChildren(this.knapper, this.skjema);
    this.sirkler.vedEndring(() => this.tegn());
    this.tegn();
  }

  private åpne(reise?: LagretReise) {
    this.endrer = reise?.id ?? null;
    this.felt.value = reise?.navn ?? '';
    this.slett.hidden = !reise;
    this.knapper.hidden = true;
    this.skjema.hidden = false;
    this.felt.focus();
    this.felt.select(); // skriv rett over det gamle navnet
  }

  private lukk() {
    this.endrer = null;
    this.skjema.hidden = true;
    this.knapper.hidden = false;
    this.tegn();
  }

  tegn() {
    if (!this.skjema.hidden) return;
    const reiser = hentLagredeReiser(this.lager);
    const aktiv = aktivReise(reiser, this.sirkler.hent('A'), this.sirkler.hent('B'));
    this.knapper.replaceChildren();

    for (const r of reiser) {
      const knapp = document.createElement('button');
      knapp.type = 'button';
      knapp.className = 'reise';
      knapp.textContent = r.navn;
      knapp.setAttribute('aria-pressed', String(r === aktiv));
      knapp.addEventListener('click', () => this.velg(r));
      this.knapper.append(knapp);

      if (r === aktiv) {
        const endre = document.createElement('button');
        endre.type = 'button';
        endre.className = 'endre';
        endre.setAttribute('aria-label', `Gi nytt navn til eller slett «${r.navn}»`);
        endre.append(ikon(Pencil));
        endre.addEventListener('click', () => this.åpne(r));
        this.knapper.append(endre);
      }
    }

    // Står sirklene allerede på en lagret reise, trengs ikke «Lagre».
    if (!aktiv) {
      const lagre = document.createElement('button');
      lagre.type = 'button';
      lagre.className = 'lagre';
      lagre.append(ikon(Plus), document.createTextNode('Lagre reise'));
      lagre.addEventListener('click', () => this.åpne());
      this.knapper.append(lagre);
    }
  }
}
