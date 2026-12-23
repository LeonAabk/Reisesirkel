import { describe, expect, it } from 'vitest';
import type { ReiseMedGange } from '../src/gange';
import { delOpp } from '../src/gange';
import { alleVariabler } from '../src/reiser';
import { dagvalg, forslag, medKlokke, osloDato, osloKlokke, osloTid, passer, søkStart, trengerSanntid, utløpt } from '../src/tidspunkt';

const kveld = new Date('2026-12-23T23:44:00+01:00');
const kl = (t: string, dag = '24') => new Date(`2026-12-${dag}T${t}:00+01:00`);

describe('norsk tid', () => {
  it('virker uansett tidssone på enheten, også ved sommertid', () => {
    expect(osloTid('2026-12-24', '08:15')).toEqual(kl('08:15'));
    expect(osloTid('2026-07-01', '08:15')).toEqual(new Date('2026-07-01T08:15:00+02:00'));
    expect(osloTid('2027-03-28', '01:30')).toEqual(new Date('2027-03-28T01:30:00+01:00'));
    expect(osloTid('2027-03-28', '03:30')).toEqual(new Date('2027-03-28T03:30:00+02:00'));
    expect([osloDato(new Date('2026-12-23T23:30:00Z')), osloKlokke(new Date('2026-12-23T23:30:00Z'))]).toEqual(['2026-12-24', '00:30']);
  });
});

describe('valgene', () => {
  it('dagene: i dag, i morgen og så ukedager', () => {
    const d = dagvalg(kveld);
    expect(d).toHaveLength(7);
    expect(d.slice(0, 2)).toEqual([{ dato: '2026-12-23', tekst: 'I dag' }, { dato: '2026-12-24', tekst: 'I morgen' }]);
    expect(d[2].dato).toBe('2026-12-25');
    expect(d[2].tekst).toMatch(/^Fredag 25\./);
  });

  it('forslaget er et helt kvarter fram i tid', () => {
    expect(forslag('gå', kveld).tid).toEqual(kl('00:00'));
    expect(forslag('framme', kveld).tid).toEqual(kl('00:45'));
  });

  it('et klokkeslett som har vært, betyr i morgen, men en valgt dag gjelder', () => {
    expect(medKlokke('framme', '08:15', null, kveld).tid).toEqual(kl('08:15'));
    expect(medKlokke('framme', '23:55', null, kveld).tid).toEqual(kl('23:55', '23'));
    expect(medKlokke('framme', '23:55', '2026-12-26', kveld).tid).toEqual(kl('23:55', '26'));
  });

  it('går ut når tidspunktet er passert, og trenger sanntid bare de siste to timene', () => {
    expect(utløpt({ modus: 'gå', tid: kl('00:00') }, kveld)).toBe(false);
    expect(utløpt({ modus: 'gå', tid: kl('00:00') }, kl('00:00'))).toBe(true);
    expect(trengerSanntid(null, kveld)).toBe(true);
    expect(trengerSanntid({ modus: 'framme', tid: kl('01:00') }, kveld)).toBe(true);
    expect(trengerSanntid({ modus: 'framme', tid: kl('08:15') }, kveld)).toBe(false);
  });
});

describe('søket med tidspunkt', () => {
  const s = { senter: [11.07, 60.79] as [number, number], radius: 300 };
  const u = { a: s, b: s, idsA: new Set(['a']), idsB: new Set(['b']) };

  it('uten plan utelates tiden, så Entur bruker nå', () => {
    expect(søkStart(null)).toBeUndefined();
    expect(JSON.parse(JSON.stringify(alleVariabler(u)))).not.toHaveProperty('tid');
  });

  it('«være framme» søker i de 4 timene før, «gå tidligst» i de 4 etter', () => {
    const tid = kl('08:15');
    expect(alleVariabler(u, { modus: 'framme', tid })).toMatchObject({ tid: tid.toISOString(), arriveBy: true, start: kl('04:15').toISOString() });
    expect(alleVariabler(u, { modus: 'gå', tid })).toMatchObject({ tid: tid.toISOString(), arriveBy: false, start: tid.toISOString() });
  });

  const reise = (id: string, avgang: string, ankomst: string) =>
    ({ id, avgang: kl(avgang), ankomst: kl(ankomst), gangFra: 10, gangTil: 5 }) as ReiseMedGange;

  it('regner med gangen i begge ender', () => {
    const framme = { modus: 'framme', tid: kl('08:15') } as const;
    expect(passer(reise('x', '07:40', '08:10'), framme)).toBe(true);
    expect(passer(reise('x', '07:41', '08:11'), framme)).toBe(false);
    const gå = { modus: 'gå', tid: kl('08:15') } as const;
    expect(passer(reise('x', '08:25', '08:50'), gå)).toBe(true);
    expect(passer(reise('x', '08:24', '08:50'), gå)).toBe(false);
  });

  it('den siste man rekker står først når man skal være framme', () => {
    const r = [reise('tidlig', '06:40', '07:10'), reise('sen', '07:40', '08:10')];
    expect(delOpp(r, kveld, true).rekker.map((x) => x.id)).toEqual(['sen', 'tidlig']);
    expect(delOpp(r, kveld).rekker.map((x) => x.id)).toEqual(['tidlig', 'sen']);
  });
});
