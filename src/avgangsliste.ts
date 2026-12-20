import { ArrowRight, Bus, createElement, Info, Ship, TrainFront, TriangleAlert, type IconNode } from 'lucide';
import { forsinkelseTekst, kl, kommende, nesteAvgangTekst, når, tipsTekst, varighet, type Reise, type Tips } from './reiser';

const IKON: Record<string, IconNode> = { bus: Bus, coach: Bus, rail: TrainFront, water: Ship };

function ikon(node: IconNode, klasse = 'ikon') {
  const el = createElement(node, { width: 16, height: 16, 'stroke-width': 2, 'aria-hidden': 'true' });
  el.classList.add(klasse);
  return el;
}

function tekst(tag: string, klasse: string, innhold: string) {
  const el = document.createElement(tag);
  el.className = klasse;
  el.textContent = innhold;
  return el;
}

export type Velger = (r: Reise | null) => void;

export type Status =
  | { type: 'laster' }
  | { type: 'mangler-stopp'; hvilke: string }
  | { type: 'feil' }
  | { type: 'reiser'; reiser: Reise[]; utenfor: Tips[]; oppdatert: Date };

/** Avgangslisten nederst på skjermen. */
export class Avgangsliste {
  private status: Status = { type: 'laster' };
  private hode: HTMLElement;
  private liste: HTMLOListElement;
  private tips: HTMLElement;
  private valgt: string | null = null;
  private velgere: Velger[] = [];

  constructor(private rot: HTMLElement) {
    this.hode = document.createElement('div');
    this.hode.className = 'avganger-hode';
    this.liste = document.createElement('ol');
    this.liste.className = 'avganger-liste';
    this.tips = document.createElement('div');
    this.tips.className = 'tips';
    rot.replaceChildren(this.hode, this.liste, this.tips);
  }

  vis(status: Status) {
    this.status = status;
    // Den valgte reisen er borte (gått, eller sirklene er flyttet): ta bort ruten.
    if (this.valgt && !(status.type === 'reiser' && status.reiser.some((r) => r.id === this.valgt))) {
      if (status.type !== 'laster') this.velg(null);
    }
    this.tegn();
  }

  /** Kalles når en avgang velges eller velges bort (null). */
  vedValg(f: Velger) {
    this.velgere.push(f);
  }

  velg(r: Reise | null) {
    const id = r?.id ?? null;
    if (id === this.valgt) return;
    this.valgt = id;
    for (const k of this.liste.querySelectorAll<HTMLButtonElement>('.avgang')) {
      k.setAttribute('aria-pressed', String(k.dataset.id === id));
    }
    for (const f of this.velgere) f(r);
  }

  /** Tegner på nytt så «om N min» holder seg riktig. */
  tegn(nå = new Date()) {
    const s = this.status;
    this.rot.setAttribute('aria-busy', String(s.type === 'laster'));
    this.liste.replaceChildren();
    this.tips.replaceChildren();

    if (s.type === 'laster') {
      this.hode.replaceChildren(tekst('h2', 'tittel', 'Henter avganger …'));
      return;
    }
    if (s.type === 'mangler-stopp') {
      this.hode.replaceChildren(tekst('h2', 'tittel', `Ingen holdeplasser i ${s.hvilke}`), tekst('p', 'hint', 'Flytt sirkelen eller gjør den større.'));
      return;
    }
    if (s.type === 'feil') {
      this.hode.replaceChildren(tekst('h2', 'tittel', 'Fikk ikke hentet avganger'), tekst('p', 'hint', 'Prøver igjen om litt.'));
      return;
    }

    const reiser = kommende(s.reiser, nå);
    const neste = nesteAvgangTekst(reiser, nå);
    this.hode.replaceChildren(
      tekst('h2', 'tittel', neste ?? (reiser.length ? 'Avganger' : 'Ingen avganger de neste 4 timene')),
      tekst('p', 'hint', `Oppdatert kl. ${kl(s.oppdatert)}`),
    );
    for (const r of reiser) this.liste.append(this.rad(r, nå));

    // Avganger fra stopp like utenfor sirklene: si fra i stedet for å skjule dem stille.
    for (const t of s.utenfor) {
      const p = document.createElement('p');
      p.append(ikon(Info), document.createTextNode(`${tipsTekst(t)} Gjør sirkelen større for å se ${t.antall === 1 ? 'den' : 'dem'}.`));
      this.tips.append(p);
    }
  }

  private rad(r: Reise, nå: Date) {
    const li = document.createElement('li');
    const knapp = document.createElement('button');
    knapp.type = 'button';
    knapp.className = 'avgang' + (r.innstilt ? ' innstilt' : '');
    knapp.dataset.id = r.id;
    knapp.setAttribute('aria-pressed', String(r.id === this.valgt));
    knapp.addEventListener('click', () => this.velg(this.valgt === r.id ? null : r));
    li.append(knapp);

    const tid = document.createElement('span');
    tid.className = 'tid';
    const hovedtid = r.innstilt ? kl(r.planlagtAvgang) : når(r.avgang, nå);
    tid.append(tekst('span', 'når', hovedtid));
    const avvikTid = forsinkelseTekst(r);
    // Klokkeslettet under, men ikke hvis det allerede står øverst («kl. 20:00»).
    const undertekst = avvikTid || (hovedtid.startsWith('kl.') ? '' : kl(r.avgang));
    if (undertekst) tid.append(tekst('span', 'klokke' + (avvikTid ? ' avvik' : ''), undertekst));

    const linjer = document.createElement('span');
    linjer.className = 'linjer';
    r.linjer.forEach((l, i) => {
      if (i > 0) linjer.append(ikon(ArrowRight, 'pil'));
      const merke = document.createElement('span');
      merke.className = `linje ${l.type}`;
      merke.append(ikon(IKON[l.type] ?? Bus), document.createTextNode(l.kode));
      linjer.append(merke);
    });

    const vei = tekst('span', 'vei', `${r.fra} → ${r.til}`);

    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.append(tekst('span', 'varighet', varighet(r.avgang, r.ankomst)));
    if (r.bytter) meta.append(tekst('span', 'bytte', r.bytter === 1 ? '1 bytte' : `${r.bytter} bytter`));

    knapp.append(tid, linjer, meta, vei);

    if (r.avvik.length) {
      const avvik = document.createElement('span');
      avvik.className = 'avviksmelding';
      avvik.append(ikon(TriangleAlert), document.createTextNode(r.avvik.join(' ')));
      knapp.append(avvik);
    }

    knapp.setAttribute(
      'aria-label',
      [
        r.linjer.map((l) => l.kode).join(' og så '),
        r.innstilt ? `innstilt, skulle gått ${kl(r.planlagtAvgang)}` : `går ${når(r.avgang, nå)}, klokken ${kl(r.avgang)}`,
        avvikTid && !r.innstilt ? avvikTid : '',
        `fra ${r.fra} til ${r.til}`,
        varighet(r.avgang, r.ankomst),
        r.bytter ? `${r.bytter} bytte` : 'direkte',
        'vis på kartet',
      ]
        .filter(Boolean)
        .join(', '),
    );
    return li;
  }
}
