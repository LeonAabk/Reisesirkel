# Alle avganger mellom sirklene – design (kort)

Godkjent av Leon 2026-12-23.

## Hvorfor
Listen viser bare reisene Entur selv velger ut (høyst 12, nesten alltid fra stoppene nærmest midten av sirklene). Leon vil se alle avganger mellom stoppene som lyser opp i A og B, sortert etter tid. Reisesirkel skal senere pitches til Entur og lignende, så listen må være til å stole på i en demo.

## Mål
- Alle direkte avganger fra et stopp som lyser opp i A til et stopp som lyser opp i B, de neste 4 timene.
- Reiser med ett bytte vises fortsatt (fra Entur-søket som i dag).
- Hver reise vises én gang.
- Sortert etter avgangstid (når bussen/toget går), ikke ankomst som i dag.

## Ikke mål
- Finne alle byttereiser selv (Entur velger fortsatt ut dem).
- Endre utseendet på listen, tipsene eller kartet.

## Anti-mål
- Mange forespørsler per oppdatering, eller flere MB med data når sirklene er store.
- Samme buss vist flere ganger fordi den stopper på flere holdeplasser i en sirkel.

## Rammer
- Ingen server. Entur JourneyPlanner v3 fra nettleseren, header `ET-Client-Name`.
- GraphQL-variabelnavn uten æøå.
- Oppdatering hvert 30. sekund som i dag, med én forespørsel.

## Fremgangsmåter
1. **Valgt: avganger i A + ankomster i B, koblet på bussens ID.** `estimatedCalls` (avganger) for stoppene i A og (ankomster) for stoppene i B, bare lette felt. En reise er en `serviceJourney` som går fra et stopp i A og senere kommer til et stopp i B. Slås sammen med det vanlige `trip`-søket (for byttereiser og tips) i samme GraphQL-forespørsel.
2. Forkastet: ett `trip`-søk per stopp. Mange forespørsler, og Entur velger fortsatt ut.
3. Forkastet: avganger i A med hele bussruten (`serviceJourney.estimatedCalls`). Testet tidligere og virker, men gir flere MB med store sirkler.

## Bestemt
- Stopper samme buss på flere holdeplasser i A, vises den én gang, fra stoppet nærmest midten av A. Av på stoppet nærmest midten av B (Claudes valg: kortest å gå).
- En direkte reise fra `trip`-søket med samme `serviceJourney` som en koblet reise vises bare én gang.
- Tipsene om stopp like utenfor sirkelen kommer fra `trip`-søket som før.
- Togstasjoner: stopp som lyser opp kan være foreldre; avganger fra deres underliggende stopp skal telle.

## Overlatt til byggeren (Claude)
- Datamengde måles live først (lite og stort sirkelpar). Blir den for stor: lavere `numberOfDepartures` eller kortere tidsrom, og si fra til Leon.
- Hvordan `Reise` fylles for koblede reiser (rute på kartet, sanntid, innstilt, avvik) så resten av siden virker som før.
