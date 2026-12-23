import { describe, expect, it } from 'vitest';
import { delOpp, framme, gangFraSøk, gåTid, medGange, rekker, type ReiseMedGange } from '../src/gange';
import type { EnturTur, Reise } from '../src/reiser';
import { flytt, gangtid, type Sirkel } from '../src/sirkel';

const nå = new Date('2026-12-21T07:30:00+01:00');
const om = (min: number) => new Date(nå.getTime() + min * 60_000);
const a: Sirkel = { senter: [11.0786, 60.7907], radius: 600 };
const b: Sirkel = { senter: [10.9392, 60.8846], radius: 600 };
const stoppA = flytt(a.senter, 500, 90);
const stoppB = flytt(b.senter, 200, 0);

const reise = (r: Partial<ReiseMedGange> = {}): ReiseMedGange => ({
  id: 'x', avgang: om(19), planlagtAvgang: om(19), ankomst: om(43), fra: 'Skysstasjonen', til: 'Sentrum', linjer: [], bytter: 0,
  forsinkelseMin: 0, innstilt: false, sanntid: true, avvik: [], gangFra: 7, gangTil: 4,
  etapper: [{ kode: 'B1', type: 'bus', fra: { navn: 'Skysstasjonen', punkt: stoppA }, til: { navn: 'Sentrum', punkt: stoppB }, linje: [] }],
  ...r,
});

const etappe = (fra: string, til: string, start: number, slutt: number, buss: boolean) =>
  ({
    mode: buss ? 'bus' : 'foot', expectedStartTime: om(start).toISOString(), aimedStartTime: om(start).toISOString(), expectedEndTime: om(slutt).toISOString(),
    realtime: true, fromPlace: { name: fra, latitude: 0, longitude: 0 }, toPlace: { name: til, latitude: 0, longitude: 0 },
    line: buss ? { publicCode: 'B1', transportMode: 'bus' } : null, fromEstimatedCall: null, situations: [],
  }) satisfies EnturTur['legs'][number];

describe('gangtid', () => {
  it('rundes opp og er aldri under ett minutt', () => {
    expect(gangtid(a.senter, a.senter)).toBe(1);
    expect(gangtid(a.senter, stoppA)).toBe(8); // 500 m × 1,3 / 83 = 7,8
  });
});

describe('gangFraSøk', () => {
  it('bruker Enturs gangtid før første og etter siste buss, men ikke gange ved bytte', () => {
    const m = gangFraSøk([
      { legs: [etappe('Origin', 'S1', 0, 6.2, false), etappe('S1', 'S2', 7, 15, true), etappe('S2', 'S3', 15, 18, false), etappe('S3', 'S4', 20, 30, true), etappe('S4', 'Destination', 30, 33, false)] },
    ]);
    expect([...m.fra]).toEqual([['S1', 7]]);
    expect([...m.til]).toEqual([['S4', 3]]);
  });

  it('beholder den lengste når samme stopp har flere, og tåler turer uten gange eller buss', () => {
    const m = gangFraSøk([
      { legs: [etappe('Origin', 'S1', 0, 9, false), etappe('S1', 'S2', 9, 15, true)] },
      { legs: [etappe('Origin', 'S1', 0, 5, false), etappe('S1', 'S2', 9, 15, true)] },
      { legs: [etappe('Origin', 'Destination', 0, 5, false)] },
    ]);
    expect(m.fra.get('S1')).toBe(9);
    expect(m.til.size).toBe(0);
  });
});

describe('medGange', () => {
  const { gangFra: _f, gangTil: _t, ...uten } = reise();
  it('bruker Enturs tid når stoppet er med i søket, ellers luftlinjen', () => {
    const r: Reise = uten;
    expect(medGange(r, { a, b }, { fra: new Map([['Skysstasjonen', 11]]), til: new Map() })).toMatchObject({ gangFra: 11, gangTil: 4 });
    expect(medGange(r, { a, b }, { fra: new Map(), til: new Map() })).toMatchObject({ gangFra: 8, gangTil: 4 });
  });
});

describe('når man må gå', () => {
  it('trekker gangtiden fra avgangen (med forsinkelse) og legger den til ankomsten', () => {
    expect(gåTid(reise())).toEqual(om(12));
    expect(gåTid(reise({ avgang: om(24), forsinkelseMin: 5 }))).toEqual(om(17));
    expect(framme(reise())).toEqual(om(47));
  });

  it('ett minutt over tiden er fortsatt «gå nå», mer er for sent', () => {
    expect(rekker(reise({ avgang: om(7) }), nå)).toBe(true);
    expect(rekker(reise({ avgang: om(6) }), nå)).toBe(true);
    expect(rekker(reise({ avgang: om(5) }), nå)).toBe(false);
  });

  it('sorterer etter når man må gå, og legger dem man ikke rekker for seg selv', () => {
    const d = delOpp([reise({ id: 'sen', avgang: om(3) }), reise({ id: 'nær', avgang: om(19), gangFra: 1 }), reise({ id: 'langt', avgang: om(20), gangFra: 12 })], nå);
    expect(d.rekker.map((r) => r.id)).toEqual(['langt', 'nær']);
    expect(d.forSent.map((r) => r.id)).toEqual(['sen']);
  });
});
