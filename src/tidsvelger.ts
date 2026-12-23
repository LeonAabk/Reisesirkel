import { dagvalg, forslag, medKlokke, osloDato, osloKlokke, utløpt, type Modus, type Plan } from './tidspunkt';

/**
 * Valget av tidspunkt øverst i listen: «Nå», «Gå tidligst» eller «Være framme».
 * Dag og klokkeslett vises bare når man ikke har valgt «Nå».
 */
export class Tidsvelger {
  readonly valg = document.createElement('select');
  readonly rad = document.createElement('div');
  private dag = document.createElement('select');
  private klokke = document.createElement('input');
  private plan: Plan | null = null;
  private senereDag: string | null = null; // satt når brukeren selv har valgt en annen dag enn i dag
  private vent: number | undefined;

  constructor(private endret: (p: Plan | null) => void) {
    this.valg.className = 'tidsvalg';
    this.valg.setAttribute('aria-label', 'Når vil du reise?');
    this.valg.append(new Option('Nå', ''), new Option('Gå tidligst', 'gå'), new Option('Være framme', 'framme'));
    this.dag.setAttribute('aria-label', 'Dag');
    this.klokke.type = 'time';
    this.klokke.setAttribute('aria-label', 'Klokkeslett');
    this.rad.className = 'tidsrad';
    this.rad.append(this.dag, this.klokke);
    this.tegn();

    this.valg.addEventListener('change', () => {
      const modus = this.valg.value as Modus | '';
      if (!modus) this.sett(null);
      else this.sett(this.plan ? { ...this.plan, modus } : forslag(modus, new Date()));
    });
    this.dag.addEventListener('change', () => {
      const nå = new Date();
      this.senereDag = this.dag.value > osloDato(nå) ? this.dag.value : null;
      const ny = medKlokke(this.plan!.modus, this.klokke.value || osloKlokke(this.plan!.tid), this.senereDag, nå);
      // «I dag» med et klokkeslett som har vært: foreslå et som ikke har det.
      this.sett(!this.senereDag && osloDato(ny.tid) !== this.dag.value ? forslag(ny.modus, nå) : ny);
    });
    this.klokke.addEventListener('change', () => {
      if (!this.klokke.value || !this.plan) return; // halvferdig, venter på resten
      this.sett(medKlokke(this.plan.modus, this.klokke.value, this.senereDag, new Date()), true);
    });
    this.klokke.addEventListener('blur', () => this.tegn());
  }

  /** Går tilbake til «Nå» når tidspunktet er passert. Gir true hvis det skjedde. */
  sjekkUtløpt(nå = new Date()): boolean {
    if (!this.plan || !utløpt(this.plan, nå) || this.rad.contains(document.activeElement)) return false;
    this.sett(null);
    return true;
  }

  private sett(p: Plan | null, skriver = false) {
    this.plan = p;
    if (!p) this.senereDag = null;
    this.tegn(skriver);
    window.clearTimeout(this.vent);
    // På PC endres klokkeslettet for hvert siffer, så vi venter til man er ferdig.
    this.vent = window.setTimeout(() => this.endret(p), skriver ? 600 : 0);
  }

  private tegn(skriver = false) {
    this.valg.value = this.plan?.modus ?? '';
    this.rad.hidden = !this.plan;
    if (!this.plan) return;
    const valg = dagvalg(new Date());
    const dato = osloDato(this.plan.tid);
    this.dag.replaceChildren(...valg.map((d) => new Option(d.tekst, d.dato)));
    this.dag.value = dato;
    if (!skriver) this.klokke.value = osloKlokke(this.plan.tid);
  }
}
