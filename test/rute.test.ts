import { describe, expect, it } from 'vitest';
import { dekodLinje, ruteData, ruteRamme, samletRamme } from '../src/rute';
import type { Reise } from '../src/reiser';

describe('dekodLinje', () => {
  it('leser Googles linjeformat (som Entur bruker) til lengde/bredde', () => {
    // Eksempelet fra Googles dokumentasjon.
    expect(dekodLinje('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ]);
  });

  it('tom tekst gir ingen punkter', () => {
    expect(dekodLinje('')).toEqual([]);
  });
});

const reise = {
  id: 'x',
  etapper: [
    { kode: 'B21', type: 'bus', fra: { navn: 'Hamar', punkt: [11.08, 60.79] }, til: { navn: 'Ottestad', punkt: [11.13, 60.75] }, linje: [[11.08, 60.79], [11.1, 60.77], [11.13, 60.75]] },
    { kode: 'R10', type: 'rail', fra: { navn: 'Ottestad', punkt: [11.13, 60.75] }, til: { navn: 'Brumunddal', punkt: [10.94, 60.88] }, linje: [[11.13, 60.75], [10.94, 60.88]] },
  ],
} as unknown as Reise;

describe('ruteData', () => {
  it('gir én strek per etappe og stopp for på, bytte og av', () => {
    const d = ruteData(reise);
    const streker = d.features.filter((f) => f.geometry.type === 'LineString');
    const stopp = d.features.filter((f) => f.geometry.type === 'Point').map((f) => f.properties);
    expect(streker).toHaveLength(2);
    expect(streker[1].properties).toMatchObject({ type: 'rail' });
    expect(stopp).toEqual([
      { rolle: 'på', navn: 'Hamar', tekst: 'Hamar · på B21' },
      { rolle: 'bytte', navn: 'Ottestad', tekst: 'Ottestad · bytt til R10' },
      { rolle: 'av', navn: 'Brumunddal', tekst: 'Brumunddal · av' },
    ]);
  });

  it('ruteRamme dekker hele ruten', () => {
    expect(ruteRamme(reise)).toEqual([
      [10.94, 60.75],
      [11.13, 60.88],
    ]);
  });
});

describe('samletRamme', () => {
  it('dekker begge rammene', () => {
    expect(samletRamme([[11, 60.7], [11.1, 60.8]], [[10.9, 60.75], [11.05, 60.9]])).toEqual([
      [10.9, 60.7],
      [11.1, 60.9],
    ]);
  });
});
