import { describe, expect, it } from 'vitest';
import { erInnenfor, START } from '../src/omrade';
import { erStøy, velgStil } from '../src/kartstil';

describe('området', () => {
  it('starter i Hamar', () => {
    expect(erInnenfor(START)).toBe(true);
  });

  it.each([
    ['Moelv', [10.70, 60.93]],
    ['Brumunddal', [10.94, 60.88]],
    ['Løten', [11.34, 60.82]],
    ['Stange', [11.19, 60.72]],
    ['Tangen', [11.28, 60.60]],
  ] as const)('dekker %s', (_navn, punkt) => {
    expect(erInnenfor([...punkt])).toBe(true);
  });

  it.each([
    ['Oslo', [10.75, 59.91]],
    ['Lillehammer', [10.47, 61.12]],
    ['Kongsvinger', [12.0, 60.19]],
  ] as const)('dekker ikke %s', (_navn, punkt) => {
    expect(erInnenfor([...punkt])).toBe(false);
  });
});

describe('kartstilen', () => {
  it('velger mørk stil i mørk modus', () => {
    expect(velgStil(true)).toContain('/dark');
    expect(velgStil(false)).toContain('/positron');
  });

  it.each(['aeroway-runway', 'airport', 'highway-shield-non-us', 'road_shield_us', 'boundary_2', 'label_country_1', 'place_state', 'road_oneway'])(
    'skjuler støylaget %s',
    (id) => expect(erStøy(id)).toBe(true),
  );

  it.each(['water', 'highway_major_inner', 'railway', 'railway_transit', 'label_town', 'place_village', 'highway-name-minor', 'building'])(
    'beholder %s',
    (id) => expect(erStøy(id)).toBe(false),
  );
});
