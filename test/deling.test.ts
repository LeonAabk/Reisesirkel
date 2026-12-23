import { describe, expect, it, vi } from 'vitest';
import { delLenke, lagLenke, lesLenke } from '../src/deling';

const par = {
  A: { senter: [11.0786, 60.7907] as [number, number], radius: 400 },
  B: { senter: [10.9392, 60.8846] as [number, number], radius: 3000 },
};
const SIDE = 'https://aabakstudio.com/Reisesirkel/?v=1#gammel';

describe('lenken', () => {
  it('har begge sirklene etter #, og ikke noe annet fra adressen', () => {
    expect(lagLenke(par, SIDE)).toBe('https://aabakstudio.com/Reisesirkel/#a=60.7907,11.0786,400&b=60.8846,10.9392,3000');
  });

  it('gir de samme sirklene tilbake, avrundet til ca. 1 meter', () => {
    const rar = { A: { senter: [11.078612345, 60.79] as [number, number], radius: 312.7 }, B: par.B };
    expect(lesLenke(new URL(lagLenke(rar, SIDE)).hash)).toEqual({ A: { senter: [11.07861, 60.79], radius: 313 }, B: par.B });
  });

  it('tåler at en app har kodet kommaene', () => {
    expect(lesLenke('#a=60.7907%2C11.0786%2C400&b=60.8846%2C10.9392%2C3000')).toEqual(par);
  });

  it('gjør for store og for små sirkler gyldige', () => {
    const p = lesLenke('#a=60.7907,11.0786,99999&b=60.8846,10.9392,1');
    expect([p?.A.radius, p?.B.radius]).toEqual([3000, 100]);
  });

  it.each([
    ['tom', ''],
    ['bare én sirkel', '#a=60.7907,11.0786,400'],
    ['utenfor området (Oslo)', '#a=59.91,10.75,400&b=60.8846,10.9392,400'],
    ['tekst i stedet for tall', '#a=x,11.0786,400&b=60.8846,10.9392,400'],
    ['manglende tall', '#a=60.7907,11.0786&b=60.8846,10.9392,400'],
    ['tomt tall', '#a=60.7907,11.0786,&b=60.8846,10.9392,400'],
    ['noe helt annet', '#%E0%A4%A'],
  ])('gir null når lenken er ødelagt: %s', (_, hash) => {
    expect(lesLenke(hash)).toBeNull();
  });
});

describe('delLenke', () => {
  it('bruker delemenyen på mobil', async () => {
    const del = vi.fn(async () => {});
    const kopier = vi.fn(async () => {});
    expect(await delLenke('L', { del, kopier })).toBe('delt');
    expect(kopier).not.toHaveBeenCalled();
  });

  it('kopierer når det ikke finnes en delemeny, eller når den feiler', async () => {
    const kopier = vi.fn(async () => {});
    expect(await delLenke('L', { kopier })).toBe('kopiert');
    expect(await delLenke('L', { del: async () => Promise.reject(new Error('nei')), kopier })).toBe('kopiert');
    expect(kopier).toHaveBeenCalledWith('L');
  });

  it('gjør ingenting når man lukker delemenyen', async () => {
    const kopier = vi.fn(async () => {});
    expect(await delLenke('L', { del: async () => Promise.reject(new DOMException('', 'AbortError')), kopier })).toBe('avbrutt');
    expect(kopier).not.toHaveBeenCalled();
  });

  it('sier fra når kopieringen ikke er lov', async () => {
    expect(await delLenke('L', { kopier: async () => Promise.reject(new Error('nei')) })).toBe('feilet');
  });
});
