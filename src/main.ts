import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre finner arbeideren sin ved siden av egen fil, men Vite pakker den sammen
// med resten. Derfor gir vi den adressen til en egen kopi som Vite legger i assets/.
import arbeiderUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import '@fontsource-variable/inter/wght.css'; // Inter lagret på siden selv, ingen Google-oppslag
import './style.css';
import { MAX_ZOOM, MIN_ZOOM, OMRADE, START, START_ZOOM } from './omrade';
import { erStøy, velgStil } from './kartstil';
import { Sirkler } from './sirkellag';
import { hentHoldeplasser, inni, type Holdeplass } from './holdeplasser';
import { medVeilinjer } from './direkte';
import { hentReiser, type Reise } from './reiser';
import { Avgangsliste } from './avgangsliste';
import { Tidsvelger } from './tidsvelger';
import { trengerSanntid, type Plan } from './tidspunkt';
import { Holdeplasslag } from './holdeplasslag';
import { hentSisteSirkler, lagreSisteSirkler } from './lagring';
import { delLenke, lagLenke, lesLenke } from './deling';
import { Reiselinje } from './reiselinje';
import { ramme, snudd, tilPosisjon } from './sirkel';
import { Kartknapper } from './kartknapper';
import { Rutelag } from './rutelag';
import { ruteRamme, samletRamme } from './rute';
import { Ark, arkHøyder } from './ark';

maplibregl.setWorkerUrl(arbeiderUrl);

const mørkModus = window.matchMedia('(prefers-color-scheme: dark)');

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
  'top-right', // nederst ligger avgangslisten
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

// Første gang: «Fra» ved Hamar stasjon og «Til» ved Volljordet og Voll, begge godt inne på skjermen.
// Senere: der sirklene sto sist. Åpnes siden fra en delt lenke, gjelder den.
let fraLenke = lesLenke(location.hash);
const husket = hentSisteSirkler(localStorage);
const sirkler = new Sirkler(
  kart,
  fraLenke ?? husket ?? {
    A: { senter: [11.0786, 60.7907], radius: 300 },
    B: { senter: [11.0618, 60.8138], radius: 300 },
  },
  () => mørkModus.matches,
);

/** Zoomer kartet så begge sirklene synes, og eventuelt også en rute. */
function visBeggeSirkler(animert: boolean, rute?: Parameters<typeof samletRamme>[0]) {
  const sirkelramme = ramme([sirkler.hent('A'), sirkler.hent('B')]);
  // Ekstra plass øverst til raden med lagrede reiser, nederst til teksten under
  // sirkelen og på sidene så teksten (ca. 220 px bred) ikke kuttes.
  const smal = window.innerWidth < 500;
  kart.fitBounds(rute ? samletRamme(sirkelramme, rute) : sirkelramme, {
    padding: { top: 90, bottom: 60, left: smal ? 100 : 130, right: smal ? 100 : 130 },
    maxZoom: 15,
    duration: animert ? 600 : 0,
  });
}
kart.once('load', () => visBeggeSirkler(false));

let lagreVent: number | undefined;
sirkler.vedEndring((navn, s) => {
  // En delt lenke overskriver ikke mottakerens egne sirkler før noe flyttes.
  // (Vi får også beskjed når kartet lastes, uten at sirkelen er flyttet.)
  if (fraLenke) {
    const l = fraLenke[navn];
    if (l.radius === s.radius && l.senter[0] === s.senter[0] && l.senter[1] === s.senter[1]) return;
    fraLenke = null;
    history.replaceState(null, '', location.pathname + location.search); // adressen stemmer ikke lenger
  }
  window.clearTimeout(lagreVent);
  lagreVent = window.setTimeout(() => lagreSisteSirkler(localStorage, { A: sirkler.hent('A'), B: sirkler.hent('B') }), 400);
});

new Reiselinje(document.getElementById('reiser')!, localStorage, sirkler, (r) => {
  sirkler.sett('A', r.A);
  sirkler.sett('B', r.B);
  visBeggeSirkler(true);
}, delReisen);

// En ny delt lenke limt inn mens siden er åpen.
window.addEventListener('hashchange', () => {
  const par = lesLenke(location.hash);
  if (!par) return;
  window.clearTimeout(lagreVent);
  fraLenke = par;
  sirkler.sett('A', par.A);
  sirkler.sett('B', par.B);
  visBeggeSirkler(true);
});

async function delReisen(): Promise<boolean> {
  const lenke = lagLenke({ A: sirkler.hent('A'), B: sirkler.hent('B') }, location.href);
  // Delemenyen er best på telefon. På PC er det enklere å få lenken kopiert.
  const mobil = window.matchMedia('(pointer: coarse)').matches && !!navigator.share;
  const svar = await delLenke(lenke, {
    del: mobil ? (url) => navigator.share({ title: 'Reisesirkel', url }) : undefined,
    kopier: (url) => navigator.clipboard.writeText(url),
  });
  if (svar === 'feilet') visMelding('Fikk ikke kopiert lenken. Prøv igjen, eller bruk en annen nettleser.');
  return svar === 'kopiert';
}

const holdeplasslag = new Holdeplasslag(kart, sirkler, () => mørkModus.matches);
const melding = document.getElementById('melding')!;

let meldingVent: number | undefined;
function visMelding(tekst: string) {
  melding.textContent = tekst;
  melding.hidden = false;
  window.clearTimeout(meldingVent);
  meldingVent = window.setTimeout(() => (melding.hidden = true), 6000);
}

// ---------- Her er jeg og Snu reisen ----------

function herErJeg(knapp: HTMLButtonElement) {
  if (!navigator.geolocation) {
    visMelding('Nettleseren din kan ikke finne posisjonen.');
    return;
  }
  knapp.disabled = true;
  knapp.setAttribute('aria-busy', 'true');
  const ferdig = () => {
    knapp.disabled = false;
    knapp.removeAttribute('aria-busy');
  };
  navigator.geolocation.getCurrentPosition(
    (p) => {
      ferdig();
      const ny = tilPosisjon(sirkler.hent('A'), [p.coords.longitude, p.coords.latitude]);
      if (!ny) {
        visMelding('Du er utenfor Hamar, Stange, Løten og Ringsaker, så Fra-sirkelen ble stående.');
        return;
      }
      sirkler.sett('A', ny);
      visBeggeSirkler(true);
      skjulHjelp();
    },
    (e) => {
      ferdig();
      visMelding(
        e.code === e.PERMISSION_DENIED
          ? 'Siden fikk ikke lov til å se hvor du er. Du kan slå det på i nettleserens innstillinger.'
          : 'Fant ikke posisjonen din. Prøv igjen, eller dra Fra-sirkelen selv.',
      );
    },
    { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
  );
}

function snuReisen() {
  const ny = snudd({ A: sirkler.hent('A'), B: sirkler.hent('B') });
  sirkler.sett('A', ny.A);
  sirkler.sett('B', ny.B);
}

kart.addControl(new Kartknapper(herErJeg, snuReisen), 'top-right');

// ---------- Forklaring første gang ----------

const HJELP_NØKKEL = 'reisesirkel:hjelp-sett:v1';
const hjelp = document.getElementById('hjelp')!;
function skjulHjelp() {
  if (hjelp.hidden) return;
  hjelp.hidden = true;
  try {
    localStorage.setItem(HJELP_NØKKEL, '1');
  } catch {
    // Privat modus o.l.: da vises forklaringen igjen neste gang, og det er greit.
  }
}
if (!localStorage.getItem(HJELP_NØKKEL)) hjelp.hidden = false;
hjelp.querySelector('button')!.addEventListener('click', skjulHjelp);
sirkler.vedBrukerflytt(skjulHjelp);

// ---------- Avganger ----------

const panel = document.getElementById('avganger')!;
let plan: Plan | null = null; // null = nå. Lagres ikke, så siden åpner aldri med et gammelt tidspunkt.
const tidsvelger = new Tidsvelger((p) => {
  plan = p;
  forespørsel++; // et svar som er på vei, gjelder det gamle tidspunktet
  nyttSøk();
});
const avgangsliste = new Avgangsliste(document.getElementById('avganger-innhold')!, tidsvelger);
const ark = new Ark(panel);
const rutelag = new Rutelag(kart, () => mørkModus.matches);

// Trykk på en avgang: vis ruten og zoom til den. Listen legger seg ned så kartet synes.
let valgtId: string | null = null;
avgangsliste.vedValg((r) => {
  valgtId = r?.id ?? null;
  if (!r) {
    rutelag.skjul();
    return;
  }
  rutelag.vis(r);
  ark.sett('liten');
  visBeggeSirkler(true, ruteRamme(r));
  if (!r.etapper.some((e) => e.turId)) return;
  // Vis veien bussen kjører så snart den er hentet, hvis reisen fortsatt er valgt.
  medVeilinjer(r).then((full) => {
    if (valgtId !== r.id || full === r) return;
    rutelag.vis(full);
    visBeggeSirkler(true, ruteRamme(full));
  });
});
const OPPDATER_HVERT = 30_000;
let holdeplasser: Holdeplass[] | null = null;
let forespørsel = 0;
let sisteReiser: Reise[] | null = null;
let ventetid: number | undefined;

async function oppdaterAvganger() {
  if (!holdeplasser) return;
  const a = sirkler.hent('A');
  const b = sirkler.hent('B');
  // Samme stopp som lyser opp på kartet, så listen og kartet alltid stemmer overens.
  const idsA = new Set(inni(holdeplasser, a).map((h) => h.id));
  const idsB = new Set(inni(holdeplasser, b).map((h) => h.id));
  const mangler = [idsA.size ? '' : 'Fra-sirkelen', idsB.size ? '' : 'Til-sirkelen'].filter(Boolean);
  if (mangler.length) {
    forespørsel++;
    sisteReiser = null;
    avgangsliste.vis({ type: 'mangler-stopp', hvilke: mangler.join(' og ') });
    return;
  }
  const denne = ++forespørsel;
  const brukt = plan;
  if (!sisteReiser) avgangsliste.vis({ type: 'laster' });
  try {
    const { reiser, utenfor } = await hentReiser({ a, b, idsA, idsB }, fetch, plan);
    if (denne !== forespørsel) return; // sirklene er flyttet siden, et nyere svar kommer
    sisteReiser = reiser;
    avgangsliste.vis({ type: 'reiser', reiser, utenfor, oppdatert: new Date(), plan: brukt });
  } catch {
    if (denne !== forespørsel) return;
    // Har vi avganger fra før, beholder vi dem til neste forsøk.
    if (!sisteReiser) avgangsliste.vis({ type: 'feil' });
  }
}

/** Sirklene eller tidspunktet er endret: glem de gamle avgangene og spør på nytt. */
function nyttSøk(vent = 0) {
  avgangsliste.velg(null);
  sisteReiser = null;
  window.clearTimeout(ventetid);
  ventetid = window.setTimeout(oppdaterAvganger, vent);
}

// Når sirklene flyttes, venter vi til man har sluppet før vi spør Entur.
sirkler.vedEndring(() => nyttSøk(600));

window.setInterval(() => {
  if (document.visibilityState === 'visible' && trengerSanntid(plan, new Date())) oppdaterAvganger();
}, OPPDATER_HVERT);
window.setInterval(() => {
  if (!tidsvelger.sjekkUtløpt()) avgangsliste.tegn();
}, 15_000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !tidsvelger.sjekkUtløpt()) oppdaterAvganger();
});

// Kartet skal sentrere i den delen som ikke dekkes av listen:
// over den på mobil, til høyre for den på PC.
// Ut fra den lille høyden, så kartet ikke hopper når listen dras opp.
function settKartpadding() {
  const påSiden = window.matchMedia('(min-width: 720px)').matches;
  kart.setPadding(
    påSiden
      ? { top: 0, bottom: 0, right: 0, left: panel.offsetWidth + 16 }
      : { top: 0, left: 0, right: 0, bottom: arkHøyder(window.innerHeight).liten },
  );
}
settKartpadding();
window.addEventListener('resize', settKartpadding);

async function lastHoldeplasser() {
  melding.hidden = true;
  try {
    holdeplasser = await hentHoldeplasser();
    holdeplasslag.sett(holdeplasser);
    oppdaterAvganger();
  } catch {
    melding.innerHTML = 'Fikk ikke hentet holdeplassene. <button type="button">Prøv igjen</button>';
    melding.querySelector('button')!.addEventListener('click', lastHoldeplasser);
    melding.hidden = false;
  }
}
lastHoldeplasser();

mørkModus.addEventListener('change', (e) => {
  kart.setStyle(velgStil(e.matches));
  sirkler.oppdaterFarger();
});
