import { describe, expect, it, vi } from 'vitest';
import ekte from './fixtures/hamar-brumunddal.json';
import ekteKall from './fixtures/hamar-brumunddal-kall.json';
import {
  alleVariabler,
  forsinkelseTekst,
  hentReiser,
  kommende,
  nesteAvgangTekst,
  når,
  REISE_SPØRRING,
  slåSammen,
  søkVariabler,
  tipsTekst,
  tolkReiser,
  varighet,
  type EnturTur,
  type Reise,
  type Utvalg,
} from '../src/reiser';
import type { Sirkel } from '../src/sirkel';

// Fra = Hamar stasjon, Til = Brumunddal sentrum
const A: Sirkel = { senter: [11.0786, 60.7907], radius: 400 };
const B: Sirkel = { senter: [10.9392, 60.8846], radius: 400 };

// Holdeplassene som lyser opp inni sirklene (samme ID-er som stopPlacesByBbox gir).
const ID_HAMAR_SKYSS = 'NSR:StopPlace:10559';
const ID_HAMAR_STASJON = 'NSR:StopPlace:60045'; // hovedstopp for tog + buss
const ID_BRUMUNDDAL = 'NSR:StopPlace:9679';
const utvalg: Utvalg = { a: A, b: B, idsA: new Set([ID_HAMAR_SKYSS, ID_HAMAR_STASJON]), idsB: new Set([ID_BRUMUNDDAL]) };

const sted = (name: string, latitude: number, longitude: number, id: string, forelder?: string) => ({
  name,
  latitude,
  longitude,
  quay: { stopPlace: { id, parent: forelder ? { id: forelder } : null } },
});
const HAMAR = sted('Hamar skysstasjon', 60.791352, 11.080487, ID_HAMAR_SKYSS);
const HAMAR_TOG = sted('Hamar stasjon', 60.7912, 11.0748, 'NSR:StopPlace:219', ID_HAMAR_STASJON); // tog-delen av stasjonen
const BRUMUNDDAL = sted('Brumunddal sentrum', 60.883048, 10.941568, ID_BRUMUNDDAL);
const STANGE = sted('Stange stasjon', 60.7155, 11.1907, 'NSR:StopPlace:708'); // langt utenfor begge
const OTTESTAD = sted('Ottestad', 60.758, 11.135, 'NSR:StopPlace:1'); // byttepunkt
// Ca. 150 m utenfor Fra-sirkelen (550 m fra midten), og ikke blant stoppene som lyser opp.
const LIKE_UTENFOR = sted('Vikingskipet', 60.7907, 11.0887, 'NSR:StopPlace:2');

type Sted = ReturnType<typeof sted>;

function etappe(fra: Sted, til: Sted, kode: string, start: string, slutt: string, ekstra: Partial<EnturTur['legs'][number]> = {}) {
  return {
    mode: 'bus',
    expectedStartTime: start,
    aimedStartTime: start,
    expectedEndTime: slutt,
    realtime: true,
    fromPlace: fra,
    toPlace: til,
    line: { publicCode: kode, transportMode: 'bus' },
    fromEstimatedCall: { cancellation: false },
    situations: [],
    ...ekstra,
  };
}
const gå = (fra: Sted, til: Sted) => ({ ...etappe(fra, til, '', 't', 't'), mode: 'foot', line: null, fromEstimatedCall: null });
const kl8 = (min: number) => `2026-12-21T08:${String(min).padStart(2, '0')}:00+01:00`;

describe('søket', () => {
  it('går fra midten av A til midten av B, og lar Entur gå litt forbi kanten så vi kan gi tips', () => {
    const v = søkVariabler(A, { ...B, radius: 800 });
    expect(v.fra).toEqual({ coordinates: { latitude: 60.7907, longitude: 11.0786 } });
    expect(v.til).toEqual({ coordinates: { latitude: 60.8846, longitude: 10.9392 } });
    expect(v.gang).toBe('PT33M'); // 800 + 500 m = 20 min, * 1,5 = 30 + 3
    expect(søkVariabler({ ...A, radius: 300 }, { ...B, radius: 300 }).gang).toBe('PT23M'); // 800 m = 13 min -> 20 + 3
    expect(v.vindu).toBe(240);
  });

  it('ber aldri om mer enn 45 min gange, som er Enturs grense (ellers feiler hele søket)', () => {
    expect(søkVariabler({ ...A, radius: 1500 }, B).gang).toBe('PT45M');
    expect(søkVariabler({ ...A, radius: 3000 }, { ...B, radius: 3000 }).gang).toBe('PT45M');
    expect(søkVariabler({ ...A, radius: 1200 }, B).gang).toBe('PT44M');
  });

  it('har bare gyldige GraphQL-variabelnavn', () => {
    const navn = [...REISE_SPØRRING.matchAll(/\$([^\s:,)]+)/g)].map((m) => m[1]);
    for (const n of [...navn, ...Object.keys(alleVariabler(utvalg))]) expect(n).toMatch(/^[_A-Za-z][_0-9A-Za-z]*$/);
    expect([...new Set(navn)].sort()).toEqual(Object.keys(alleVariabler(utvalg)).sort());
  });

  const svarMed = (kall: object) =>
    vi.fn(async () => new Response(JSON.stringify({ data: { trip: ekte.data.trip, ...kall } }))) as unknown as typeof fetch;

  it('viser både søkets reiser og de koblede avgangene med én forespørsel, sortert etter avgang', async () => {
    const hent = svarMed(ekteKall);
    const { reiser } = await hentReiser(utvalg, hent);
    expect(hent).toHaveBeenCalledTimes(1);
    expect(reiser).toHaveLength(6 + 4);
    const tider = reiser.map((r) => r.avgang.getTime());
    expect(tider).toEqual([...tider].sort((x, y) => x - y));
  });

  it('gir søkets reiser alene når det ikke går noe fra stoppene', async () => {
    const { reiser } = await hentReiser(utvalg, svarMed({ avganger: [{ estimatedCalls: [] }], ankomster: [] }));
    expect(reiser).toHaveLength(6);
    expect(reiser[0]).toMatchObject({ fra: 'Hamar skysstasjon', til: 'Brumunddal sentrum', bytter: 0, innstilt: false });
  });
});

describe('slåSammen', () => {
  const lag = (id: string, fra: string, avgang: number, ankomst: number, kilde: string) =>
    ({ id, fra, til: 'T', avgang: new Date(avgang), ankomst: new Date(ankomst), avvik: [kilde] }) as unknown as Reise;
  const kilder = (r: Reise[]) => r.map((x) => `${x.id}:${x.avvik[0]}`);

  it('viser samme tur én gang, og beholder søkets versjon (med rute) når stoppene er de samme', () => {
    expect(kilder(slåSammen([lag('1', 'X', 5, 9, 'søk')], [lag('1', 'X', 5, 9, 'koblet')]))).toEqual(['1:søk']);
  });

  it('bruker den koblede når Entur har valgt et annet stopp enn det nærmest midten', () => {
    expect(kilder(slåSammen([lag('1', 'Y', 5, 9, 'søk')], [lag('1', 'X', 5, 9, 'koblet')]))).toEqual(['1:koblet']);
  });

  it('viser turen som innstilt når bare den koblede vet at stoppet i B er innstilt', () => {
    const søk = { ...lag('1', 'X', 5, 9, 'søk'), innstilt: false };
    const koblet = { ...lag('1', 'X', 5, 9, 'koblet'), innstilt: true };
    expect(slåSammen([søk], [koblet])[0].innstilt).toBe(true);
  });

  it('sorterer etter avgang, og så etter ankomst', () => {
    const r = slåSammen([lag('sen', 'X', 7, 8, ''), lag('treg', 'X', 5, 30, '')], [lag('rask', 'X', 5, 10, '')]);
    expect(r.map((x) => x.id)).toEqual(['rask', 'treg', 'sen']);
  });
});

describe('tolkReiser', () => {
  it('tar bare med turer som går fra et stopp som lyser opp i A til et i B', () => {
    const turer = [
      { legs: [gå(HAMAR, HAMAR), etappe(HAMAR, BRUMUNDDAL, 'B23', kl8(0), kl8(30))] },
      { legs: [etappe(STANGE, BRUMUNDDAL, '100', kl8(5), kl8(40))] },
      { legs: [etappe(HAMAR, STANGE, '100', kl8(5), kl8(40))] },
      { legs: [gå(HAMAR, BRUMUNDDAL)] },
    ];
    expect(tolkReiser(turer, utvalg).reiser.map((r) => r.linjer[0].kode)).toEqual(['B23']);
  });

  it('godtar tog fra en del av en stasjon når hovedstoppet lyser opp', () => {
    const turer = [{ legs: [etappe(HAMAR_TOG, BRUMUNDDAL, 'RE10', kl8(0), kl8(12), { line: { publicCode: 'RE10', transportMode: 'rail' } })] }];
    expect(tolkReiser(turer, utvalg).reiser).toHaveLength(1);
  });

  it('bruker stoppene som lyser opp, ikke posisjonen: et stopp inni sirkelen som ikke lyser opp teller ikke', () => {
    const turer = [{ legs: [etappe(HAMAR, BRUMUNDDAL, 'B23', kl8(0), kl8(30))] }];
    const utenSkyss = { ...utvalg, idsA: new Set([ID_HAMAR_STASJON]) };
    expect(tolkReiser(turer, utenSkyss).reiser).toHaveLength(0);
  });

  it('gir tips om avganger fra stopp like utenfor (opptil 500 m), samlet per stopp', () => {
    const turer = [
      { legs: [etappe(LIKE_UTENFOR, BRUMUNDDAL, '100', kl8(5), kl8(40))] },
      { legs: [etappe(LIKE_UTENFOR, BRUMUNDDAL, '100', kl8(35), kl8(59))] },
      { legs: [etappe(STANGE, BRUMUNDDAL, 'R10', kl8(10), kl8(30))] }, // for langt unna for tips
      { legs: [etappe(HAMAR, BRUMUNDDAL, 'B23', kl8(0), kl8(30))] },
    ];
    const { reiser, utenfor } = tolkReiser(turer, utvalg);
    expect(reiser).toHaveLength(1);
    expect(utenfor).toEqual([{ navn: 'Vikingskipet', sirkel: 'A', meterUtenfor: 150, antall: 2 }]);
  });

  it('tipser ikke om en tur som allerede står i listen fra et stopp inni sirkelen', () => {
    const turer = [
      { legs: [etappe(LIKE_UTENFOR, BRUMUNDDAL, '100', kl8(5), kl8(40), { serviceJourney: { id: 'SJ:1' } })] },
      { legs: [etappe(LIKE_UTENFOR, BRUMUNDDAL, '100', kl8(35), kl8(59), { serviceJourney: { id: 'SJ:2' } })] },
    ];
    expect(tolkReiser(turer, utvalg, new Set(['SJ:1'])).utenfor).toMatchObject([{ antall: 1 }]);
  });

  it('teller bytter, sorterer etter avgang og finner forsinkelse, innstilling og avvik', () => {
    const turer = [
      { legs: [etappe(HAMAR, BRUMUNDDAL, 'B23', kl8(0), kl8(40))] },
      {
        legs: [
          etappe(HAMAR, OTTESTAD, 'B21', kl8(10), kl8(15), { aimedStartTime: kl8(6) }),
          etappe(OTTESTAD, BRUMUNDDAL, 'R10', kl8(20), kl8(35), {
            line: { publicCode: 'R10', transportMode: 'rail' },
            fromEstimatedCall: { cancellation: true },
            situations: [{ summary: [{ value: 'Signalfeil', language: 'no' }] }],
          }),
        ],
      },
    ];
    const [direkte, bytte] = tolkReiser(turer, utvalg).reiser;
    expect(bytte.linjer).toEqual([{ kode: 'B21', type: 'bus' }, { kode: 'R10', type: 'rail' }]);
    expect(bytte).toMatchObject({ bytter: 1, forsinkelseMin: 4, innstilt: true, avvik: ['Signalfeil'], fra: 'Hamar skysstasjon', til: 'Brumunddal sentrum' });
    expect(direkte.bytter).toBe(0);
  });
  it('tar med etappene til kartet: stopp, linje og en ID som holder seg når listen oppdateres', () => {
    const turer = [
      {
        legs: [
          { ...gå(HAMAR, HAMAR), mode: 'foot' },
          etappe(HAMAR, OTTESTAD, 'B21', kl8(10), kl8(15), { serviceJourney: { id: 'SJ:1' }, pointsOnLink: { points: '_p~iF~ps|U_ulLnnqC' } }),
          etappe(OTTESTAD, BRUMUNDDAL, 'R10', kl8(20), kl8(35), { serviceJourney: { id: 'SJ:2' }, pointsOnLink: null }),
        ],
      },
    ];
    const [r] = tolkReiser(turer, utvalg).reiser;
    expect(r.id).toBe('SJ:1+SJ:2');
    expect(r.etapper).toHaveLength(2); // gange tas ikke med
    expect(r.etapper[0]).toMatchObject({ kode: 'B21', type: 'bus', fra: { navn: 'Hamar skysstasjon', punkt: [11.080487, 60.791352] }, til: { navn: 'Ottestad' } });
    expect(r.etapper[0].linje).toEqual([[-120.2, 38.5], [-120.95, 40.7]]);
    // Uten linje fra Entur: rett strek mellom stoppene.
    expect(r.etapper[1].linje).toEqual([[11.135, 60.758], [10.941568, 60.883048]]);
  });
});

describe('tipsTekst', () => {
  it('sier hvor mange, hvilket stopp og hvor langt utenfor hvilken sirkel', () => {
    expect(tipsTekst({ navn: 'Vienkrysset E6', sirkel: 'A', meterUtenfor: 50, antall: 1 })).toBe('Også 1 avgang fra Vienkrysset E6, ca. 50 m utenfor Fra-sirkelen.');
    expect(tipsTekst({ navn: 'Brumunddal stasjon', sirkel: 'B', meterUtenfor: 160, antall: 4 })).toBe('Også 4 avganger til Brumunddal stasjon, ca. 160 m utenfor Til-sirkelen.');
  });
});

describe('tekster', () => {
  const nå = new Date('2026-12-21T08:00:00+01:00');
  const om = (min: number) => new Date(nå.getTime() + min * 60_000);
  const reise = (r: Partial<Reise>): Reise => ({
    avgang: om(5), planlagtAvgang: om(5), ankomst: om(30), fra: '', til: '', linjer: [], bytter: 0,
    forsinkelseMin: 0, innstilt: false, sanntid: true, avvik: [], ...r,
  });

  it('når: nå, om N min, eller klokkeslett når det er en time eller mer', () => {
    expect(når(om(0), nå)).toBe('nå');
    expect(når(om(7), nå)).toBe('om 7 min');
    expect(når(om(59), nå)).toBe('om 59 min');
    expect(når(om(65), nå)).toBe('kl. 09:05');
  });

  it('varighet', () => {
    expect(varighet(nå, om(24))).toBe('24 min');
    expect(varighet(nå, om(60))).toBe('1 t');
    expect(varighet(nå, om(95))).toBe('1 t 35 min');
  });

  it('forsinkelse: innstilt vinner, under 2 min vises ikke', () => {
    expect(forsinkelseTekst(reise({ innstilt: true, forsinkelseMin: 5 }))).toBe('Innstilt');
    expect(forsinkelseTekst(reise({ forsinkelseMin: 4 }))).toBe('4 min forsinket');
    expect(forsinkelseTekst(reise({ forsinkelseMin: 1 }))).toBe('');
    expect(forsinkelseTekst(reise({ forsinkelseMin: -3 }))).toBe('3 min tidlig');
  });

  it('«Neste avgang kl.» bare når første ikke-innstilte avgang er en time eller mer unna', () => {
    expect(nesteAvgangTekst([reise({ avgang: om(20) })], nå)).toBeNull();
    expect(nesteAvgangTekst([reise({ avgang: om(10), innstilt: true }), reise({ avgang: om(125) })], nå)).toBe('Neste avgang kl. 10:05');
    expect(nesteAvgangTekst([], nå)).toBeNull();
  });

  it('kommende tar bort avganger som har gått', () => {
    expect(kommende([reise({ avgang: om(-5) }), reise({ avgang: om(3) })], nå)).toHaveLength(1);
  });
});
