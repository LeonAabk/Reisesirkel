import { describe, expect, it } from 'vitest';
import { arkHøyder, begrensHøyde, snapTil } from '../src/ark';

describe('arkHøyder', () => {
  it('liten er ca. en tredjedel av skjermen, stor går nesten til toppen', () => {
    expect(arkHøyder(740)).toEqual({ liten: 237, stor: 664 });
  });
});

describe('begrensHøyde', () => {
  it('holder høyden mellom liten og stor, med litt gummi forbi kantene', () => {
    const h = { liten: 200, stor: 600 };
    expect(begrensHøyde(400, h)).toBe(400);
    expect(begrensHøyde(700, h)).toBeLessThan(640);
    expect(begrensHøyde(700, h)).toBeGreaterThan(600);
    expect(begrensHøyde(100, h)).toBeLessThan(200);
    expect(begrensHøyde(100, h)).toBeGreaterThan(150);
  });
});

describe('snapTil', () => {
  const h = { liten: 200, stor: 600 };

  it('uten fart: nærmeste', () => {
    expect(snapTil(350, 0, h)).toBe('liten');
    expect(snapTil(450, 0, h)).toBe('stor');
  });

  it('raskt sveip vinner over posisjon (positiv fart = oppover)', () => {
    expect(snapTil(250, 0.8, h)).toBe('stor');
    expect(snapTil(550, -0.8, h)).toBe('liten');
  });

  it('langsom bevegelse teller ikke som sveip', () => {
    expect(snapTil(250, 0.2, h)).toBe('liten');
  });
});
