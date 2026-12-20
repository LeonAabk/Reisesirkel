// Rolig kartstil: vi bruker OpenFreeMap sine dempede stiler (lys: positron, mørk: dark)
// og skjuler lag som bare er støy for den som skal ta buss eller tog.

export const STIL_LYS = 'https://tiles.openfreemap.org/styles/positron';
export const STIL_MØRK = 'https://tiles.openfreemap.org/styles/dark';

export function velgStil(mørk: boolean): string {
  return mørk ? STIL_MØRK : STIL_LYS;
}

const STØY = [
  /^aeroway/,
  /^airport$/,
  /shield/,
  /^road_oneway/,
  /^boundary/,
  /^label_(other|state|country)/,
  /^place_(other|state|country)/,
  /^landcover_(ice|glacier)/,
];

/** Lag vi skjuler. Veier, jernbane, vann, bebyggelse og stedsnavn beholdes. */
export function erStøy(lagId: string): boolean {
  return STØY.some((mønster) => mønster.test(lagId));
}
