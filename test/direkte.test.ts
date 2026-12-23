import { describe, expect, it, vi } from 'vitest';
import ekte from './fixtures/hamar-brumunddal-kall.json';
import { DIREKTE_FELT, direkteVariabler, kobleDirekte, medVeilinjer, type EnturAnkomst, type EnturAvgang } from '../src/direkte';
import type { Utvalg } from '../src/reiser';

const u: Utvalg = {
  a: { senter: [11.0786, 60.7907], radius: 400 },
  b: { senter: [10.9392, 60.8846], radius: 400 },
  idsA: new Set(['A1', 'A2', 'NSR:StopPlace:60045', 'NSR:StopPlace:10559']),
  idsB: new Set(['B1', 'B2', 'NSR:StopPlace:9679']),
};

const stopp = (id: string, lengde: number, bredde: number, forelder?: string) => ({
  latitude: bredde,
  longitude: lengde,
  stopPlace: { id, name: `Stopp ${id}`, parent: forelder ? { id: forelder } : null },
});
const A1 = stopp('A1', 11.0787, 60.7908); // nærmest midten av A
const A2 = stopp('A2', 11.083, 60.792);
const B1 = stopp('B1', 10.9393, 60.8847); // nærmest midten av B
const B2 = stopp('B2', 10.943, 60.886);
const kl = (t: string) => `2026-12-23T${t}:00+01:00`;

const avgang = (quay: EnturAvgang['quay'], plass: number, tid: string, ekstra: Partial<EnturAvgang> = {}): EnturAvgang => ({
  date: '2026-12-23',
  realtime: true,
  cancellation: false,
  stopPositionInPattern: plass,
  quay,
  forBoarding: true,
  aimedDepartureTime: tid,
  expectedDepartureTime: tid,
  serviceJourney: { id: 'T1', line: { publicCode: 'B23', transportMode: 'bus' } },
  situations: [],
  ...ekstra,
});
const ankomst = (quay: EnturAnkomst['quay'], plass: number, tid: string, ekstra: Partial<EnturAnkomst> = {}): EnturAnkomst => ({
  date: '2026-12-23',
  realtime: true,
  cancellation: false,
  stopPositionInPattern: plass,
  quay,
  forAlighting: true,
  expectedArrivalTime: tid,
  serviceJourney: { id: 'T1' },
  ...ekstra,
});
const koble = (a: EnturAvgang[], b: EnturAnkomst[]) => kobleDirekte([{ estimatedCalls: a }], [{ estimatedCalls: b }], u);

describe('kobleDirekte', () => {
  it('kobler en buss som går fra et stopp i A og senere kommer til et stopp i B', () => {
    const r = koble([avgang(A1, 3, kl('10:00'))], [ankomst(B1, 9, kl('10:25'))]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 'T1', fra: 'Stopp A1', til: 'Stopp B1', bytter: 0, linjer: [{ kode: 'B23', type: 'bus' }] });
    expect(r[0].avgang).toEqual(new Date(kl('10:00')));
    expect(r[0].ankomst).toEqual(new Date(kl('10:25')));
  });

  it('tar ikke med bussen når den kommer til B før den går fra A', () => {
    expect(koble([avgang(A1, 9, kl('10:25'))], [ankomst(B1, 3, kl('10:00'))])).toEqual([]);
  });

  it('viser samme buss én gang, på nærmest midten av A og av nærmest midten av B', () => {
    const r = koble(
      [avgang(A2, 3, kl('10:00')), avgang(A1, 4, kl('10:02'))],
      [ankomst(B2, 9, kl('10:25')), ankomst(B1, 10, kl('10:27'))],
    );
    expect(r.map((x) => [x.fra, x.til])).toEqual([['Stopp A1', 'Stopp B1']]);
  });

  it('bruker et annet stopp i A når bussen har vært i B før den kommer til det nærmeste', () => {
    const r = koble([avgang(A2, 3, kl('10:00')), avgang(A1, 20, kl('11:00'))], [ankomst(B1, 9, kl('10:25'))]);
    expect(r.map((x) => x.fra)).toEqual(['Stopp A2']);
  });

  it('kobler ikke samme tur-ID fra to ulike dager', () => {
    expect(koble([avgang(A1, 3, kl('10:00'))], [ankomst(B1, 9, kl('10:25'), { date: '2026-12-24' })])).toEqual([]);
  });

  it('kobler en tur over midnatt', () => {
    const r = koble([avgang(A1, 3, kl('23:50'))], [ankomst(B1, 9, '2026-12-24T00:10:00+01:00')]);
    expect(r[0].ankomst.getTime() - r[0].avgang.getTime()).toBe(20 * 60_000);
  });

  it('teller et stopp under en togstasjon når hovedstoppet lyser opp, men ikke andre stopp', () => {
    const tog = stopp('NSR:StopPlace:219', 11.0748, 60.7912, 'NSR:StopPlace:60045');
    expect(koble([avgang(tog, 1, kl('10:00'))], [ankomst(B1, 2, kl('10:25'))])).toHaveLength(1);
    expect(koble([avgang(stopp('X', 11.0787, 60.7908), 1, kl('10:00'))], [ankomst(B1, 2, kl('10:25'))])).toEqual([]);
  });

  it('hopper over stopp der man ikke kan gå på i A eller av i B', () => {
    expect(koble([avgang(A1, 3, kl('10:00'), { forBoarding: false })], [ankomst(B1, 9, kl('10:25'))])).toEqual([]);
    expect(koble([avgang(A1, 3, kl('10:00'))], [ankomst(B1, 9, kl('10:25'), { forAlighting: false })])).toEqual([]);
  });

  it('hopper over null i stopPlaces-listen', () => {
    expect(kobleDirekte([null, { estimatedCalls: [avgang(A1, 3, kl('10:00'))] }], [{ estimatedCalls: [ankomst(B1, 9, kl('10:25'))] }, null], u)).toHaveLength(1);
  });

  it('tar forsinkelse, sanntid og avvik fra avgangen i A', () => {
    const [r] = koble(
      [avgang(A1, 3, kl('10:07'), { aimedDepartureTime: kl('10:00'), situations: [{ summary: [{ value: 'Delay', language: 'en' }, { value: 'Forsinket', language: 'no' }] }] })],
      [ankomst(B1, 9, kl('10:30'))],
    );
    expect(r).toMatchObject({ forsinkelseMin: 7, sanntid: true, innstilt: false, avvik: ['Forsinket'] });
  });

  it('er innstilt når stoppet i A eller B er innstilt, men velger et stopp som ikke er det', () => {
    const inn = { cancellation: true };
    expect(koble([avgang(A1, 3, kl('10:00'), inn)], [ankomst(B1, 9, kl('10:25'))])[0].innstilt).toBe(true);
    expect(koble([avgang(A1, 3, kl('10:00'))], [ankomst(B1, 9, kl('10:25'), inn)])[0].innstilt).toBe(true);
    const [r] = koble([avgang(A1, 3, kl('10:00'), inn), avgang(A2, 4, kl('10:02'))], [ankomst(B1, 9, kl('10:25'))]);
    expect(r).toMatchObject({ innstilt: false, fra: 'Stopp A2' });
  });

  it('etappen har rett strek og turId, så ruten kan hentes ved trykk', () => {
    const [r] = koble([avgang(A1, 3, kl('10:00'))], [ankomst(B1, 9, kl('10:25'))]);
    expect(r.etapper).toHaveLength(1);
    expect(r.etapper[0]).toMatchObject({ turId: 'T1', linje: [[11.0787, 60.7908], [10.9393, 60.8847]] });
  });

  it('kobler ekte svar fra Entur, uten bussen som går andre veien', () => {
    const r = kobleDirekte(ekte.avganger, ekte.ankomster, u);
    expect(r.map((x) => x.linjer[0].kode).sort()).toEqual(['100', 'B23', 'B23', 'B26']);
  });
});

describe('direkteVariabler', () => {
  it('ber om 4 timer avganger og 5 timer ankomster, med ID-ene som lister', () => {
    expect(direkteVariabler(u)).toMatchObject({ idsA: [...u.idsA], idsB: [...u.idsB], sekunderA: 14_400, sekunderB: 18_000 });
  });

  it('sender alle variablene feltene bruker', () => {
    const brukt = new Set([...DIREKTE_FELT.matchAll(/\$(\w+)/g)].map((m) => m[1]));
    expect([...brukt].sort()).toEqual(Object.keys(direkteVariabler(u)).sort());
  });
});

describe('medVeilinjer', () => {
  const [reise] = koble([avgang(stopp('A1', -120.2, 38.5), 3, kl('10:00'))], [ankomst(stopp('B1', -120.95, 40.7), 9, kl('10:25'))]);

  it('bytter ut den rette streken med veien fra Entur', async () => {
    const svar = { data: { serviceJourney: { pointsOnLink: { points: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' } } } };
    const hent = vi.fn(async (..._: Parameters<typeof fetch>) => new Response(JSON.stringify(svar)));
    const full = await medVeilinjer(reise, hent);
    expect(JSON.parse(String(hent.mock.calls[0][1]?.body)).variables).toEqual({ tur: 'T1' });
    expect(full.id).toBe(reise.id);
    expect(full.etapper[0].linje).toEqual([[-120.2, 38.5], [-120.2, 38.5], [-120.95, 40.7], [-120.95, 40.7]]);
    expect(full.etapper[0].turId).toBeUndefined();
  });

  it('gir reisen uendret når Entur feiler', async () => {
    expect(await medVeilinjer(reise, async () => new Response('', { status: 500 }))).toBe(reise);
  });
});
