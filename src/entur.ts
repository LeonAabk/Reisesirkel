// Entur JourneyPlanner v3 (åpent API, ingen nøkkel). Entur ber om en
// ET-Client-Name-header på formen «firma-app» så de vet hvem som spør.
export const ENTUR_URL = 'https://api.entur.io/journey-planner/v3/graphql';
export const KLIENT = 'aabakstudio-reisesirkel';

export type Henter = typeof fetch;

export async function graphql<T>(query: string, variables: Record<string, unknown> = {}, hent: Henter = fetch): Promise<T> {
  const svar = await hent(ENTUR_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'ET-Client-Name': KLIENT },
    body: JSON.stringify({ query, variables }),
  });
  if (!svar.ok) throw new Error(`Entur svarte ${svar.status}`);
  const json = (await svar.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (json.errors?.length) throw new Error(`Entur: ${json.errors[0].message}`);
  if (!json.data) throw new Error('Entur svarte uten data');
  return json.data;
}
