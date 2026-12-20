import { describe, expect, it } from 'vitest';
import {
  avstand,
  begrensRadius,
  flytt,
  gangMinutter,
  gangTekst,
  håndtak,
  MAX_RADIUS,
  MIN_RADIUS,
  polygon,
  radiusTil,
  type Sirkel,
} from '../src/sirkel';
import type { LngLat } from '../src/omrade';

const hamar: LngLat = [11.068, 60.7945];

describe('avstand', () => {
  it('er 0 for samme punkt', () => {
    expect(avstand(hamar, hamar)).toBe(0);
  });

  it('Hamar til Brumunddal er ca. 12 km i luftlinje', () => {
    const d = avstand(hamar, [10.94, 60.88]);
    expect(d).toBeGreaterThan(11_000);
    expect(d).toBeLessThan(13_000);
  });
});

describe('flytt', () => {
  it.each([0, 90, 180, 270, 45])('havner riktig avstand unna i retning %i°', (retning) => {
    const p = flytt(hamar, 500, retning);
    expect(avstand(hamar, p)).toBeCloseTo(500, 0);
  });

  it('90° går mot øst og 0° mot nord', () => {
    expect(flytt(hamar, 500, 90)[0]).toBeGreaterThan(hamar[0]);
    expect(flytt(hamar, 500, 0)[1]).toBeGreaterThan(hamar[1]);
  });
});

describe('størrelse', () => {
  const s: Sirkel = { senter: hamar, radius: 400 };

  it('håndtaket ligger på kanten', () => {
    expect(avstand(hamar, håndtak(s))).toBeCloseTo(400, 0);
  });

  it('dra håndtaket til 800 m gir radius 800', () => {
    expect(radiusTil(s, flytt(hamar, 800, 200))).toBeCloseTo(800, 0);
  });

  it('kan ikke bli mindre enn minimum eller større enn maksimum', () => {
    expect(radiusTil(s, hamar)).toBe(MIN_RADIUS);
    expect(begrensRadius(50_000)).toBe(MAX_RADIUS);
  });
});

describe('gangtid', () => {
  it.each([
    [100, 2],
    [400, 6],
    [800, 13],
    [3000, 47],
  ])('%i m gir ca. %i min', (radius, min) => {
    expect(gangMinutter(radius)).toBe(min);
  });

  it('er minst 1 min og skrives på norsk', () => {
    expect(gangMinutter(10)).toBe(1);
    expect(gangTekst(400)).toBe('ca. 6 min gange');
  });
});

describe('polygon', () => {
  it('er en lukket ring der alle punkter ligger på kanten', () => {
    const ring = polygon({ senter: hamar, radius: 300 }, 36).geometry.coordinates[0];
    expect(ring).toHaveLength(37);
    expect(ring[0]).toEqual(ring[36]);
    for (const p of ring) expect(avstand(hamar, p as LngLat)).toBeCloseTo(300, 0);
  });
});
