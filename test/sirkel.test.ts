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
  ramme,
  pikselRadius,
  tastaturSteg,
  tilPosisjon,
  snudd,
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

describe('ramme', () => {
  it('rommer begge sirklene helt', () => {
    const a: Sirkel = { senter: hamar, radius: 300 };
    const b: Sirkel = { senter: [10.94, 60.88], radius: 500 };
    const [sv, nø] = ramme([a, b]);
    for (const s of [a, b])
      for (const r of [0, 90, 180, 270]) {
        const [lng, lat] = flytt(s.senter, s.radius, r);
        expect(lng).toBeGreaterThanOrEqual(sv[0] - 1e-9);
        expect(lng).toBeLessThanOrEqual(nø[0] + 1e-9);
        expect(lat).toBeGreaterThanOrEqual(sv[1] - 1e-9);
        expect(lat).toBeLessThanOrEqual(nø[1] + 1e-9);
      }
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

describe('pikselRadius', () => {
  it('regner om meter til skjermpiksler ut fra zoom og breddegrad', () => {
    // Ved zoom 12,5 i Hamar er en piksel ca. 7 m (512-piksel fliser).
    expect(pikselRadius(300, 60.79, 12.5)).toBeGreaterThan(38);
    expect(pikselRadius(300, 60.79, 12.5)).toBeLessThan(48);
    // Ett zoomnivå ut halverer størrelsen.
    expect(pikselRadius(300, 60.79, 11.5)).toBeCloseTo(pikselRadius(300, 60.79, 12.5) / 2, 5);
  });
});

describe('tastaturSteg', () => {
  it('piltaster flytter 50 m, med Shift 250 m', () => {
    expect(tastaturSteg('ArrowUp', false)).toEqual({ type: 'flytt', retning: 0, meter: 50 });
    expect(tastaturSteg('ArrowRight', true)).toEqual({ type: 'flytt', retning: 90, meter: 250 });
    expect(tastaturSteg('ArrowDown', false)).toEqual({ type: 'flytt', retning: 180, meter: 50 });
    expect(tastaturSteg('ArrowLeft', false)).toEqual({ type: 'flytt', retning: 270, meter: 50 });
  });

  it('+ og − endrer størrelsen med 50 m', () => {
    expect(tastaturSteg('+', false)).toEqual({ type: 'størrelse', meter: 50 });
    expect(tastaturSteg('=', false)).toEqual({ type: 'størrelse', meter: 50 });
    expect(tastaturSteg('-', false)).toEqual({ type: 'størrelse', meter: -50 });
  });

  it('andre taster gjør ingenting', () => {
    expect(tastaturSteg('a', false)).toBeNull();
    expect(tastaturSteg('Enter', false)).toBeNull();
  });
});

describe('tilPosisjon', () => {
  it('flytter midten dit man står og beholder størrelsen', () => {
    expect(tilPosisjon({ senter: [11, 60.8], radius: 400 }, [11.07, 60.79])).toEqual({ senter: [11.07, 60.79], radius: 400 });
  });

  it('gir null når man står utenfor området', () => {
    expect(tilPosisjon({ senter: [11, 60.8], radius: 400 }, [10.75, 59.91])).toBeNull(); // Oslo
  });
});

describe('snudd', () => {
  it('bytter Fra og Til', () => {
    const A = { senter: [11, 60.8] as [number, number], radius: 300 };
    const B = { senter: [11.1, 60.9] as [number, number], radius: 500 };
    expect(snudd({ A, B })).toEqual({ A: B, B: A });
  });
});
