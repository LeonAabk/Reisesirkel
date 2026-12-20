import { describe, expect, it, vi } from 'vitest';
import ekte from './fixtures/hamar-brumunddal.json';
import {
  forsinkelseTekst,
  hentReiser,
  kommende,
  nesteAvgangTekst,
  når,
  REISE_SPØRRING,
  søkVariabler,
  tolkReiser,
  varighet,
  type EnturTur,
  type Reise,
} from '../src/reiser';
import type { Sirkel } from '../src/sirkel';

// Fra = Hamar stasjon, Til = Brumunddal sentrum
const A: Sirkel = { senter: [11.0786, 60.7907], radius: 400 };
const B: Sirkel = { senter: [10.9392, 60.8846], radius: 400 };

const sted = (name: string, latitude: number, longitude: number) => ({ name, latitude, longitude });
const HAMAR = sted('Hamar skysstasjon', 60.791352, 11.080487);
const BRUMUNDDAL = sted('Brumunddal sentrum', 60.883048, 10.941568);
const STANGE = sted('Stange stasjon', 60.7155, 11.1907); // utenfor begge
const OTTESTAD = sted('Ottestad', 60.758, 11.135); // byttepunkt

function etappe(fra: typeof HAMAR, til: typeof HAMAR, kode: string, start: string, slutt: string, ekstra: Partial<EnturTur['legs'][number]> = {}) {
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
const gå = (fra: typeof HAMAR, til: typeof HAMAR) => ({ ...etappe(fra, til, '', 't', 't'), mode: 'foot', line: null, fromEstimatedCall: null });

describe('søket', () => {
  it('går fra midten av A til midten av B, med gang begrenset til sirklene', () => {
    const v = søkVariabler(A, { ...B, radius: 800 });
    expect(v.fra).toEqual({ coordinates: { latitude: 60.7907, longitude: 11.0786 } });
    expect(v.til).toEqual({ coordinates: { latitude: 60.8846, longitude: 10.9392 } });
    expect(v.gang).toBe('PT23M'); // 800 m = 13 min, * 1,5 = 19,5 -> 20 + 3
    expect(søkVariabler({ ...A, radius: 300 }, { ...B, radius: 300 }).gang).toBe('PT11M'); // minst 10 min
    expect(v.vindu).toBe(240);
  });

  it('har bare gyldige GraphQL-variabelnavn', () => {
    const navn = [...REISE_SPØRRING.matchAll(/\$([^\s:,)]+)/g)].map((m) => m[1]);
    for (const n of [...navn, ...Object.keys(søkVariabler(A, B))]) expect(n).toMatch(/^[_A-Za-z][_0-9A-Za-z]*$/);
  });

  it('henter og tolker et ekte svar fra Entur', async () => {
    const hent = vi.fn(async () => new Response(JSON.stringify(ekte))) as unknown as typeof fetch;
    const reiser = await hentReiser(A, B, hent);
    expect(reiser).toHaveLength(6);
    expect(reiser[0]).toMatchObject({ fra: 'Hamar skysstasjon', til: 'Brumunddal sentrum', bytter: 0, innstilt: false });
    expect(reiser.map((r) => r.linjer[0].kode)).toEqual(['B26', 'B23', '100', 'B23', 'B26', '100']);
  });
});

describe('tolkReiser', () => {
  it('tar bort turer der man går på eller av utenfor sirklene, og turer uten buss/tog', () => {
    const turer = [
      { legs: [gå(HAMAR, HAMAR), etappe(HAMAR, BRUMUNDDAL, 'B23', '2026-12-21T08:00:00+01:00', '2026-12-21T08:30:00+01:00')] },
      { legs: [etappe(STANGE, BRUMUNDDAL, '100', '2026-12-21T08:05:00+01:00', '2026-12-21T08:40:00+01:00')] },
      { legs: [etappe(HAMAR, STANGE, '100', '2026-12-21T08:05:00+01:00', '2026-12-21T08:40:00+01:00')] },
      { legs: [gå(HAMAR, BRUMUNDDAL)] },
    ];
    expect(tolkReiser(turer, A, B).map((r) => r.linjer[0].kode)).toEqual(['B23']);
  });

  it('teller bytter, sorterer etter ankomst og finner forsinkelse, innstilling og avvik', () => {
    const turer = [
      { legs: [etappe(HAMAR, BRUMUNDDAL, 'B23', '2026-12-21T08:00:00+01:00', '2026-12-21T08:40:00+01:00')] },
      {
        legs: [
          etappe(HAMAR, OTTESTAD, 'B21', '2026-12-21T08:10:00+01:00', '2026-12-21T08:15:00+01:00', { aimedStartTime: '2026-12-21T08:06:00+01:00' }),
          etappe(OTTESTAD, BRUMUNDDAL, 'R10', '2026-12-21T08:20:00+01:00', '2026-12-21T08:35:00+01:00', {
            line: { publicCode: 'R10', transportMode: 'rail' },
            fromEstimatedCall: { cancellation: true },
            situations: [{ summary: [{ value: 'Signalfeil', language: 'no' }] }],
          }),
        ],
      },
    ];
    const [først, sist] = tolkReiser(turer, A, B);
    expect(først.linjer).toEqual([{ kode: 'B21', type: 'bus' }, { kode: 'R10', type: 'rail' }]);
    expect(først).toMatchObject({ bytter: 1, forsinkelseMin: 4, innstilt: true, avvik: ['Signalfeil'], fra: 'Hamar skysstasjon', til: 'Brumunddal sentrum' });
    expect(sist.bytter).toBe(0);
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
