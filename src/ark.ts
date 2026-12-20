// Avgangslisten på mobil er et «ark» som kan dras opp (stor) og ned (liten).

export type Tilstand = 'liten' | 'stor';
export interface Høyder {
  liten: number;
  stor: number;
}

/** Plass øverst til raden med lagrede reiser når arket er stort. */
const TOPP = 76;

export function arkHøyder(skjermhøyde: number): Høyder {
  return { liten: Math.round(skjermhøyde * 0.32), stor: skjermhøyde - TOPP };
}

/** Høyden mens man drar. Forbi kantene gir det etter, men bare litt (som gummi). */
export function begrensHøyde(h: number, { liten, stor }: Høyder): number {
  if (h > stor) return stor + (h - stor) * 0.3;
  if (h < liten) return liten - (liten - h) * 0.3;
  return h;
}

const SVEIP = 0.5; // px per ms

/** Hvor arket skal legge seg når man slipper. `fart` er px/ms, positiv oppover. */
export function snapTil(h: number, fart: number, { liten, stor }: Høyder): Tilstand {
  if (fart > SVEIP) return 'stor';
  if (fart < -SVEIP) return 'liten';
  return h - liten < stor - h ? 'liten' : 'stor';
}

const påMobil = () => !window.matchMedia('(min-width: 720px)').matches;

/**
 * Gjør panelet om til et ark på mobil. Dra i håndtaket eller overskriften,
 * eller trykk på håndtaket for å bytte mellom liten og stor.
 */
export class Ark {
  private tilstand: Tilstand = 'liten';
  private håndtak: HTMLButtonElement;

  constructor(private rot: HTMLElement) {
    this.håndtak = rot.querySelector('.ark-håndtak')!;
    rot.addEventListener('pointerdown', (e) => this.start(e));
    this.håndtak.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.sett(this.tilstand === 'liten' ? 'stor' : 'liten');
      }
    });
    rot.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.tilstand === 'stor') {
        this.sett('liten');
        this.håndtak.focus();
      }
    });
    window.addEventListener('resize', () => this.sett(this.tilstand, false));
    this.sett('liten', false);
  }

  sett(t: Tilstand, animert = true) {
    this.tilstand = t;
    this.rot.classList.toggle('animert', animert);
    this.rot.dataset.ark = t;
    if (påMobil()) this.rot.style.height = `${arkHøyder(window.innerHeight)[t]}px`;
    else this.rot.style.removeProperty('height');
    this.håndtak.setAttribute('aria-expanded', String(t === 'stor'));
    this.håndtak.setAttribute('aria-label', t === 'stor' ? 'Vis mindre av listen' : 'Vis flere avganger');
    if (t === 'liten') this.rot.querySelector('#avganger-innhold')?.scrollTo({ top: 0 });
  }

  private start(e: PointerEvent) {
    if (!påMobil() || e.button !== 0) return;
    const mål = e.target as HTMLElement;
    if (!mål.closest('.ark-håndtak, .avganger-hode')) return;

    const høyder = arkHøyder(window.innerHeight);
    const startY = e.clientY;
    const startH = this.rot.getBoundingClientRect().height;
    const spor: Array<{ t: number; y: number }> = [{ t: e.timeStamp, y: e.clientY }];
    let flyttet = false;
    this.rot.classList.remove('animert');
    this.rot.setPointerCapture(e.pointerId);

    const flytt = (ev: PointerEvent) => {
      if (Math.abs(ev.clientY - startY) > 6) flyttet = true;
      if (!flyttet) return;
      this.rot.style.height = `${begrensHøyde(startH + (startY - ev.clientY), høyder)}px`;
      spor.push({ t: ev.timeStamp, y: ev.clientY });
      if (spor.length > 5) spor.shift();
    };
    const slutt = (ev: PointerEvent) => {
      this.rot.removeEventListener('pointermove', flytt);
      this.rot.removeEventListener('pointerup', slutt);
      this.rot.removeEventListener('pointercancel', slutt);
      if (!flyttet) {
        // Et trykk på håndtaket bytter; et trykk på overskriften gjør ingenting.
        if (mål.closest('.ark-håndtak')) this.sett(this.tilstand === 'liten' ? 'stor' : 'liten');
        return;
      }
      const først = spor[0];
      const dt = ev.timeStamp - først.t;
      const fart = dt > 0 ? (først.y - ev.clientY) / dt : 0;
      this.sett(snapTil(this.rot.getBoundingClientRect().height, fart, høyder));
    };
    this.rot.addEventListener('pointermove', flytt);
    this.rot.addEventListener('pointerup', slutt);
    this.rot.addEventListener('pointercancel', slutt);
  }
}
