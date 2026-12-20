import { describe, expect, it, vi } from 'vitest';
import { ENTUR_URL, KLIENT } from '../src/entur';
import { antallTekst, hentHoldeplasser, inni, LAGRINGSNØKKEL, somKartpunkter, tolk, type Holdeplass } from '../src/holdeplasser';
import type { Sirkel } from '../src/sirkel';

const RÅ = [
  { id: 'NSR:StopPlace:1', name: 'Hamar stasjon', latitude: 60.7907, longitude: 11.0786, transportMode: ['rail', 'bus'] },
  { id: 'NSR:StopPlace:2', name: 'Stortorget', latitude: 60.7948, longitude: 11.0705, transportMode: ['bus'] },
  { id: 'NSR:StopPlace:3', name: 'Ajer', latitude: 60.8115, longitude: 11.0655, transportMode: ['bus'] },
  { id: 'NSR:StopPlace:4', name: 'Stafsberg lufthavn', latitude: 60.818, longitude: 11.068, transportMode: ['air'] },
  { id: 'NSR:StopPlace:5', name: 'Uten posisjon', latitude: null, longitude: null, transportMode: ['bus'] },
];

function falskHenter(data: unknown, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(data), { status })) as unknown as typeof fetch;
}

function falskLager(start: Record<string, string> = {}) {
  const m = new Map(Object.entries(start));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe('tolk', () => {
  it('tar bort fly og stopp uten posisjon, og snur til [lng, lat]', () => {
    const h = tolk(RÅ);
    expect(h.map((x) => x.navn)).toEqual(['Hamar stasjon', 'Stortorget', 'Ajer']);
    expect(h[0].posisjon).toEqual([11.0786, 60.7907]);
  });
});

describe('hentHoldeplasser', () => {
  it('spør Entur med klientnavn og lagrer svaret', async () => {
    const hent = falskHenter({ data: { stopPlacesByBbox: RÅ } });
    const lager = falskLager();
    const h = await hentHoldeplasser(hent, lager, 1000);
    expect(h).toHaveLength(3);
    const [url, init] = (hent as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe(ENTUR_URL);
    expect(init.headers['ET-Client-Name']).toBe(KLIENT);
    expect(JSON.parse(lager.m.get(LAGRINGSNØKKEL)!).tid).toBe(1000);
  });

  it('sender bare gyldige GraphQL-variabelnavn (ingen æøå)', async () => {
    const hent = falskHenter({ data: { stopPlacesByBbox: RÅ } });
    await hentHoldeplasser(hent, falskLager());
    const body = JSON.parse((hent as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
    const iSpørring = [...body.query.matchAll(/\$([^\s:,)]+)/g)].map((m) => m[1]);
    for (const navn of [...iSpørring, ...Object.keys(body.variables)]) expect(navn).toMatch(/^[_A-Za-z][_0-9A-Za-z]*$/);
  });

  it('bruker lagret svar som er under en uke gammelt', async () => {
    const lagret: Holdeplass[] = [{ id: 'x', navn: 'Lagret', posisjon: [11, 60.8], typer: ['bus'] }];
    const lager = falskLager({ [LAGRINGSNØKKEL]: JSON.stringify({ tid: 0, data: lagret }) });
    const hent = falskHenter({});
    expect(await hentHoldeplasser(hent, lager, 6 * 86_400_000)).toEqual(lagret);
    expect(hent).not.toHaveBeenCalled();
  });

  it('henter på nytt når lagret svar er over en uke gammelt eller ødelagt', async () => {
    for (const verdi of [JSON.stringify({ tid: 0, data: [{ id: 'x' }] }), '{ikke json']) {
      const hent = falskHenter({ data: { stopPlacesByBbox: RÅ } });
      const h = await hentHoldeplasser(hent, falskLager({ [LAGRINGSNØKKEL]: verdi }), 8 * 86_400_000);
      expect(hent).toHaveBeenCalledOnce();
      expect(h).toHaveLength(3);
    }
  });

  it('kaster feil når Entur svarer med feil', async () => {
    await expect(hentHoldeplasser(falskHenter({}, 503), falskLager())).rejects.toThrow('503');
    await expect(hentHoldeplasser(falskHenter({ errors: [{ message: 'nei' }] }), falskLager())).rejects.toThrow('nei');
  });
});

describe('antallTekst', () => {
  it('er tom før holdeplassene er lastet, gir råd når det er 0, og teller ellers', () => {
    expect(antallTekst(null)).toBe('');
    expect(antallTekst(0)).toBe(' · ingen stopp, gjør større');
    expect(antallTekst(4)).toBe(' · 4 stopp');
  });
});

describe('inni sirkler', () => {
  const h = tolk(RÅ);
  const a: Sirkel = { senter: [11.0786, 60.7907], radius: 300 };
  const b: Sirkel = { senter: [11.0655, 60.8115], radius: 300 };

  it('finner holdeplassene inni en sirkel', () => {
    expect(inni(h, a).map((x) => x.navn)).toEqual(['Hamar stasjon']);
    expect(inni(h, { ...a, radius: 800 }).map((x) => x.navn)).toEqual(['Hamar stasjon', 'Stortorget']);
  });

  it('merker kartpunktene med A, B eller tomt, og A vinner når sirklene overlapper', () => {
    const navnOgMerke = (s: Sirkel, t: Sirkel) =>
      somKartpunkter(h, s, t).features.map((f) => `${f.properties.navn}:${f.properties.sirkel}`);
    expect(navnOgMerke(a, b)).toEqual(['Hamar stasjon:A', 'Stortorget:', 'Ajer:B']);
    expect(navnOgMerke(a, { ...a, radius: 800 })).toEqual(['Hamar stasjon:A', 'Stortorget:B', 'Ajer:']);
  });
});
