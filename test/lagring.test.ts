import { describe, expect, it } from 'vitest';
import {
  aktivReise,
  giNyttNavn,
  hentLagredeReiser,
  hentSisteSirkler,
  lagreReise,
  lagreSisteSirkler,
  MAKS_NAVN,
  NØKKEL_REISER,
  NØKKEL_SIRKLER,
  slettReise,
} from '../src/lagring';
import type { Sirkel } from '../src/sirkel';

function falskLager(start: Record<string, string> = {}) {
  const m = new Map(Object.entries(start));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

const A: Sirkel = { senter: [11.0786, 60.7907], radius: 300 };
const B: Sirkel = { senter: [10.9392, 60.8846], radius: 500 };

describe('siste sirkler', () => {
  it('lagres og hentes igjen', () => {
    const lager = falskLager();
    lagreSisteSirkler(lager, { A, B });
    expect(hentSisteSirkler(lager)).toEqual({ A, B });
  });

  it('gir null når ingenting er lagret, når det er ødelagt eller utenfor området', () => {
    expect(hentSisteSirkler(falskLager())).toBeNull();
    expect(hentSisteSirkler(falskLager({ [NØKKEL_SIRKLER]: '{ødelagt' }))).toBeNull();
    const oslo = JSON.stringify({ A: { senter: [10.75, 59.91], radius: 300 }, B });
    expect(hentSisteSirkler(falskLager({ [NØKKEL_SIRKLER]: oslo }))).toBeNull();
    const rart = JSON.stringify({ A: { senter: ['x', 1], radius: 300 }, B });
    expect(hentSisteSirkler(falskLager({ [NØKKEL_SIRKLER]: rart }))).toBeNull();
  });

  it('retter en radius utenfor grensene', () => {
    const lager = falskLager({ [NØKKEL_SIRKLER]: JSON.stringify({ A: { ...A, radius: 99_999 }, B }) });
    expect(hentSisteSirkler(lager)!.A.radius).toBe(3000);
  });
});

describe('lagrede reiser', () => {
  it('lagrer med navn, og trimmer og forkorter navnet', () => {
    const lager = falskLager();
    const r = lagreReise(lager, '  Hjem → skolen  ', A, B);
    expect(r.navn).toBe('Hjem → skolen');
    expect(hentLagredeReiser(lager)).toEqual([r]);
    expect(lagreReise(lager, 'x'.repeat(100), A, B).navn).toHaveLength(MAKS_NAVN);
  });

  it('tomt navn blir «Reise 1», «Reise 2» …', () => {
    const lager = falskLager();
    expect(lagreReise(lager, '   ', A, B).navn).toBe('Reise 1');
    expect(lagreReise(lager, '', A, B).navn).toBe('Reise 2');
  });

  it('kan få nytt navn og slettes', () => {
    const lager = falskLager();
    const r1 = lagreReise(lager, 'En', A, B);
    const r2 = lagreReise(lager, 'To', B, A);
    giNyttNavn(lager, r1.id, 'Hjem');
    slettReise(lager, r2.id);
    expect(hentLagredeReiser(lager).map((r) => r.navn)).toEqual(['Hjem']);
  });

  it('ødelagt lagring gir tom liste, og ugyldige reiser hoppes over', () => {
    expect(hentLagredeReiser(falskLager({ [NØKKEL_REISER]: 'nei' }))).toEqual([]);
    const blandet = JSON.stringify([{ id: '1', navn: 'God', A, B }, { id: '2', navn: 'Dårlig' }]);
    expect(hentLagredeReiser(falskLager({ [NØKKEL_REISER]: blandet })).map((r) => r.navn)).toEqual(['God']);
  });
});

describe('aktivReise', () => {
  it('finner reisen som sirklene står på nå (små avvik tåles)', () => {
    const lager = falskLager();
    const r = lagreReise(lager, 'Hjem', A, B);
    const litt = { ...A, senter: [A.senter[0] + 0.0001, A.senter[1]] as [number, number] };
    expect(aktivReise(hentLagredeReiser(lager), litt, B)?.id).toBe(r.id);
    expect(aktivReise(hentLagredeReiser(lager), B, A)).toBeUndefined();
    expect(aktivReise(hentLagredeReiser(lager), { ...A, radius: 600 }, B)).toBeUndefined();
  });
});
