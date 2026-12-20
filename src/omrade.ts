// Området siden dekker: Hamar, Stange, Løten og Ringsaker.
// Grensen er en rektangel litt romsligere enn kommunene, så man kan dra kartet
// akkurat forbi kanten uten å havne langt utenfor.

export type LngLat = [lng: number, lat: number];

export const OMRADE = {
  sørvest: [10.5, 60.45] as LngLat,
  nordøst: [11.75, 61.25] as LngLat,
};

/** Litt nord for Hamar sentrum, så byen og ikke Mjøsa fyller skjermen første gang. */
export const START: LngLat = [11.072, 60.8005];
export const START_ZOOM = 12.5;
export const MIN_ZOOM = 8.5;
export const MAX_ZOOM = 18;

export function erInnenfor([lng, lat]: LngLat): boolean {
  return (
    lng >= OMRADE.sørvest[0] &&
    lng <= OMRADE.nordøst[0] &&
    lat >= OMRADE.sørvest[1] &&
    lat <= OMRADE.nordøst[1]
  );
}
