// Delt mellom reiser.ts og direkte.ts, så de slipper å importere hverandre.

export const SØKEVINDU_MIN = 240;

export interface Avvik {
  summary: Array<{ value: string; language: string }>;
}

export function norskTekst(sit: Avvik): string | undefined {
  return (sit.summary.find((t) => t.language === 'no' || t.language === 'nob') ?? sit.summary[0])?.value;
}

// Et stopp er med når det er et av stoppene som lyser opp. Togstasjoner har ett hovedstopp
// (det som lyser opp) og egne deler for tog og buss, så vi sjekker også forelderen.
export function stoppLyserOpp(sp: { id: string; parent: { id: string } | null } | null | undefined, ids: Set<string>): boolean {
  return !!sp && (ids.has(sp.id) || (!!sp.parent && ids.has(sp.parent.id)));
}
