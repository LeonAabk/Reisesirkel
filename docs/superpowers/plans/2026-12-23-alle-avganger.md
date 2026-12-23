# Alle avganger mellom sirklene – implementeringsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Listen viser alle direkte avganger mellom stoppene som lyser opp i A og B (pluss byttereisene fra Entur), én gang hver, sortert etter avgangstid.

**Architecture:** Samme GraphQL-forespørsel som i dag får to felt til: avganger (`estimatedCalls`, departures) fra stoppene i A og ankomster (arrivals) til stoppene i B. `src/direkte.ts` kobler dem på tur-ID + dato. Resultatet slås sammen med `trip`-søket (søkets versjon vinner ved lik ID) og sorteres etter avgang. Ruten for koblede reiser hentes først når man trykker på dem.

**Tech Stack:** Vite 8, TypeScript 7, Vitest 5, Entur JourneyPlanner v3 (GraphQL), MapLibre.

**Spec:** `docs/superpowers/specs/2026-12-23-alle-avganger-design.md`

## Global Constraints
- Ingen server, ingen nye avhengigheter. Én Entur-forespørsel per oppdatering (hvert 30. sekund).
- GraphQL-variabelnavn bare `[_A-Za-z][_0-9A-Za-z]*` (ingen æøå).
- Direkte avganger: de neste 4 timene (`SØKEVINDU_MIN` = 240). Ankomster: 5 timer (240 + 60).
- Samme buss vises én gang: på ved stoppet nærmest midten av A, av ved stoppet nærmest midten av B.
- Sortering: avgang, deretter ankomst.
- Rediger aldri filer med æøå via PowerShell. Kode og tekst på norsk bokmål.

## Review Focus
1. **Ingen avganger i det hele tatt** (kveld, glissent område): tomme `estimatedCalls` skal gi søkets reiser alene, uten feil. Test i Task 3.
2. **Over midnatt:** tur med `date` 2026-12-23 som går 23:50 og kommer 00:10 skal kobles (nøkkelen er tur-ID + `date`, ikke klokkeslett). Test i Task 2.
3. **`null` i `stopPlaces`-listen** (stopp som er lagt ned): skal hoppes over. Test i Task 2.
4. **Store sirkler (3 000 m):** svaret må ikke bli flere MB. Måles i Task 1, sjekkes live i Task 5.
5. **Valgt avgang overlever oppdateringen:** koblet reise har `id` = tur-ID, lik søkets ID for samme direkte tur. Test i Task 3.

---

### Task 1: Mål Entur live (ingen produktkode)

Skallet når ikke `api.entur.io`. Bruk den innebygde nettleseren på `https://aabakstudio.com/Reisesirkel/` og `fetch` i `javascript_tool` (siden har allerede CORS mot Entur, header `ET-Client-Name: aabakstudio-reisesirkel`).

**Files:**
- Create: `test/fixtures/hamar-brumunddal-kall.json`

- [ ] **Step 1:** Kjør avgangs-/ankomstfeltene fra Task 2 (`DIREKTE_FELT`) for lite par: idsA `NSR:StopPlace:10559`, `NSR:StopPlace:60045`, idsB `NSR:StopPlace:9679`. Returner bare tall: bytes, antall kall per side, antall koblede turer.
- [ ] **Step 2:** Bekreft: (a) `NSR:StopPlace:60045` (forelder) gir kall der `quay.stopPlace.parent.id` er 60045; (b) `stopPlaces(ids:)` tar `[String]`; (c) `serviceJourney(id:) { pointsOnLink { points } }` gir en linje.
- [ ] **Step 3:** Stort par: 3 000/3 000 m rundt Hamar stasjon og Brumunddal sentrum, ID-er regnet ut fra `localStorage['reisesirkel:holdeplasser:v1']`. Returner bytes og tid.
- [ ] **Step 4:** Lagre et slanket ekte utvalg (≤ 6 turer som finnes på begge sider + 3 som bare finnes på én) som `test/fixtures/hamar-brumunddal-kall.json` på formen `{ "avganger": [{ "estimatedCalls": [...] }], "ankomster": [...] }`.

**Beslutning:** Stort par > 1,5 MB eller > 3 s → senk `ANTALL_KALL` (start 200) til det holder, og skriv tallet i spec-en under «Overlatt». Gir forelderen ingen kall → stopp og si fra til Leon.

---

### Task 2: Koble avganger i A med ankomster i B

**Files:**
- Create: `src/felles.ts` – flyttet hit fra `src/reiser.ts`: `SØKEVINDU_MIN`, `norskTekst`, og `stoppLyserOpp(sp: { id: string; parent: { id: string } | null } | null | undefined, ids: Set<string>): boolean` (dagens `lyserOpp` kaller den). Hindrer at `reiser.ts` og `direkte.ts` importerer hverandre (`REISE_SPØRRING` bruker `DIREKTE_FELT` når modulen lastes).
- Create: `src/direkte.ts` – importerer bare *typer* fra `src/reiser.ts`.
- Modify: `src/reiser.ts` (bruk `felles.ts`, eksporter fortsatt `SØKEVINDU_MIN`; legg til valgfritt `turId?: string` på `Etappe`)
- Test: `test/direkte.test.ts`

**Interfaces:**
- Consumes: `import type { Reise, Etappe, Utvalg }` fra `src/reiser.ts`; `SØKEVINDU_MIN`, `stoppLyserOpp`, `norskTekst` fra `src/felles.ts`; `avstand` fra `src/sirkel.ts`.
- Produces:
  - `interface EnturKall { date: string; aimedDepartureTime: string; expectedDepartureTime: string; aimedArrivalTime: string; expectedArrivalTime: string; realtime: boolean; cancellation: boolean; forBoarding: boolean; forAlighting: boolean; stopPositionInPattern: number; quay: { latitude: number; longitude: number; stopPlace: { id: string; name: string; parent: { id: string } | null } }; serviceJourney: { id: string; line: { publicCode: string | null; transportMode: string } }; situations?: Array<{ summary: Array<{ value: string; language: string }> }> }`
  - `type EnturStoppKall = { estimatedCalls: EnturKall[] } | null`
  - `const ANTALL_KALL = 200`
  - `const DIREKTE_FELT: string` – GraphQL-tekst for `avganger: stopPlaces(ids: $idsA) { estimatedCalls(timeRange: $sekunderA, numberOfDepartures: $antallKall, arrivalDeparture: departures, includeCancelledTrips: true) {…} }` og `ankomster: stopPlaces(ids: $idsB) { … arrivalDeparture: arrivals … }`. `situations` bare på avganger.
  - `function direkteVariabler(u: Utvalg): { idsA: string[]; idsB: string[]; sekunderA: number; sekunderB: number; antallKall: number }`
  - `function kobleDirekte(avganger: EnturStoppKall[], ankomster: EnturStoppKall[], u: Utvalg): Reise[]`

- [ ] **Step 1: Skriv feilende tester** (lag kall med en `kall(...)`-hjelper som i `test/reiser.test.ts`):
  - `kobler en buss som går fra et stopp i A og senere kommer til et stopp i B` → 1 reise: `fra`/`til` = stoppnavn, `bytter: 0`, `id` = tur-ID, `avgang` = A `expectedDepartureTime`, `ankomst` = B `expectedArrivalTime`.
  - `tar ikke med bussen når den kommer til B før den går fra A` (B `stopPositionInPattern` < A) → `[]`.
  - `viser samme buss én gang, på nærmest midten av A og av nærmest midten av B` (2 stopp i hver sirkel).
  - `kobler ikke samme tur-ID fra to ulike dager`.
  - `kobler en tur over midnatt` (`date` 2026-12-23, ankomst 2026-12-24T00:10).
  - `teller et stopp under en togstasjon når hovedstoppet lyser opp` (parent 60045).
  - `hopper over stopp der man ikke kan gå på i A eller av i B`.
  - `hopper over null i stopPlaces-listen`.
  - `tar innstilt, forsinkelse, sanntid og avvik fra avgangen i A`.
  - `etappen har rett strek og turId, så ruten kan hentes ved trykk` → `etapper[0].linje` = [på-punkt, av-punkt], `turId` = tur-ID.
  - `direkteVariabler: 4 timer avganger, 5 timer ankomster, ID-ene som lister, gyldige navn` → `sekunderA` 14400, `sekunderB` 18000.
  - `kobler ekte svar fra Entur` (fixture fra Task 1) → antall = turene som finnes på begge sider.
- [ ] **Step 2:** `npx vitest run test/direkte.test.ts` → FAIL (modulen finnes ikke).
- [ ] **Step 3:** Implementer. Nøkkel `${serviceJourney.id}|${date}`. Per tur: sorter A-kallene etter avstand til A-midten; ta det første som har et B-kall med høyere `stopPositionInPattern`; blant de B-kallene, ta det nærmest B-midten. `innstilt` = A `cancellation`, `sanntid` = A `realtime`, `forsinkelseMin` som i `tolkReiser`.
- [ ] **Step 4:** `npx vitest run` → alle grønne (95 + nye).
- [ ] **Step 5:** `git add src/felles.ts src/direkte.ts src/reiser.ts test/direkte.test.ts test/fixtures/hamar-brumunddal-kall.json && git commit -m "Koble alle avganger i Fra med ankomster i Til"`

---

### Task 3: Én forespørsel, slå sammen og sorter etter avgang

**Files:**
- Modify: `src/reiser.ts`
- Test: `test/reiser.test.ts`

**Interfaces:**
- Consumes: `DIREKTE_FELT`, `direkteVariabler`, `kobleDirekte`, `EnturStoppKall` fra Task 2.
- Produces:
  - `REISE_SPØRRING` med `$idsA: [String]!, $idsB: [String]!, $sekunderA: Int!, $sekunderB: Int!, $antallKall: Int!` og `DIREKTE_FELT` ved siden av `trip`.
  - `function alleVariabler(u: Utvalg)` = `{ ...søkVariabler(u.a, u.b), ...direkteVariabler(u) }`
  - `function slåSammen(fraSøk: Reise[], direkte: Reise[]): Reise[]` – søkets reiser beholdes, direkte legges til når `id` ikke finnes fra før, sortert etter `avgang`, så `ankomst`.
  - `hentReiser(u, hent)` uendret signatur og returtype.

- [ ] **Step 1: Skriv/endre tester:**
  - Endre `teller bytter, sorterer etter ankomst …` til å sjekke sortering etter avgang (avgang, så ankomst).
  - `henter og tolker et ekte svar fra Entur`: oppdater forventet linjerekkefølge til avgangsrekkefølgen fixturen gir, og sjekk at `avgang` stiger.
  - `har bare gyldige GraphQL-variabelnavn`: bruk `alleVariabler(utvalg)`.
  - `slåSammen beholder søkets versjon ved lik ID og legger til resten`.
  - `hentReiser gjør én forespørsel og viser både søkets og de koblede reisene` (mock med `trip` fra `hamar-brumunddal.json` + `avganger`/`ankomster` fra `hamar-brumunddal-kall.json`; `hent` kalt 1 gang).
  - `tomme avganger og ankomster gir søkets reiser alene`.
  - `en koblet direkte tur har samme id som søkets versjon av samme tur`.
- [ ] **Step 2:** `npx vitest run test/reiser.test.ts` → FAIL.
- [ ] **Step 3:** Implementer. `hentReiser` sender `alleVariabler(u)`, kjører `tolkReiser` på `trip`, `kobleDirekte` på de to feltene, og returnerer `{ reiser: slåSammen(...), utenfor }`. Sorteringen i `tolkReiser` blir også avgang først.
- [ ] **Step 4:** `npx vitest run && npm run build` → grønt.
- [ ] **Step 5:** `git commit -am "Vis alle avganger mellom sirklene, sortert etter når de går"`

---

### Task 4: Ruten på kartet for koblede reiser

**Files:**
- Modify: `src/rute.ts`, `src/direkte.ts`, `src/main.ts`
- Test: `test/rute.test.ts`, `test/direkte.test.ts`

**Interfaces:**
- Consumes: `Etappe.turId`, `dekodLinje`, `graphql`.
- Produces:
  - `function kuttLinje(linje: LngLat[], fra: LngLat, til: LngLat): LngLat[]` (i `src/rute.ts`)
  - `async function medVeilinjer(r: Reise, hent?: Henter): Promise<Reise>` (i `src/direkte.ts`) – henter `serviceJourney(id: $tur) { pointsOnLink { points } }` for hver etappe med `turId`, kutter med `kuttLinje`, returnerer ny `Reise`. Ved feil: returnerer `r` uendret.

- [ ] **Step 1: Tester:**
  - `kuttLinje tar delen mellom punktene nærmest på- og av-stoppet, med stoppene som endepunkter`.
  - `kuttLinje gir rett strek når linjen er tom eller av-punktet ligger før på-punktet`.
  - `medVeilinjer bytter ut den rette streken med veien fra Entur` (mock `hent`, kalt én gang per `turId`).
  - `medVeilinjer gir reisen uendret når Entur feiler`.
- [ ] **Step 2:** `npx vitest run test/rute.test.ts test/direkte.test.ts` → FAIL.
- [ ] **Step 3:** Implementer. I `main.ts`: hold `valgtId` i `vedValg`. Etter `rutelag.vis(r)`, hvis en etappe har `turId`: `medVeilinjer(r).then((full) => { if (valgtId === r.id) { rutelag.vis(full); visBeggeSirkler(true, ruteRamme(full)); } })`.
- [ ] **Step 4:** `npx vitest run && npm run build` → grønt.
- [ ] **Step 5:** `git commit -am "Vis veien bussen kjører også for de nye avgangene"`

---

### Task 5: Ut på nett, sjekk og Obsidian (Leons arbeidsflyt)

- [ ] **Step 1:** `npx vitest run && npm run build` → alt grønt.
- [ ] **Step 2:** `git push origin main`. Vent til «Publiser» er grønn (`gh run list -R LeonAabk/Reisesirkel -L 1`).
- [ ] **Step 3:** Innebygd nettleser, `https://aabakstudio.com/Reisesirkel/?v=<n>`: bekreft ny versjon. Sjekk (a) Hamar stasjon ↔ Brumunddal, (b) Leons test Solvang/Sundalskrysset ↔ skysstasjonen, (c) 3 000/3 000 m. Listen stiger etter avgangstid, ingen dubletter, trykk på en ny avgang gir vei på kartet. 375 px og PC, lys og mørk. Rett feil før neste steg.
- [ ] **Step 4:** Obsidian: hent `Reisesirkel.md` og `AI_Kontekst_Reisesirkel.md`, skriv til nye unike filnavn under `/mnt/user-data/outputs/vault/`, skriv tilbake med `device_commit_files` og forventet `mtimeMs`, og sjekk størrelsen. Innhold: punkt 8 [x] med commit-hasher, at listen nå sorteres etter avgang, hvordan koblingen virker, målt datamengde, og ny regel 3 i kontekstpakken.
- [ ] **Step 5:** Kort rapport til Leon (og at han bør kjøre `git pull` i `C:\Users\leona\Code\Reisesirkel`). Vent på klarsignal.
