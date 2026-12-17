# Julequiz 2026 – Netlify

En live julequiz med 20 spørsmål som går av seg selv. Alle spiller på sin egen mobil eller PC. Hvert riktig svar tenner et lys for Redd Barna.

Det trengs ingen quizvert underveis. En quizleder legger inn fasiten, åpner lobbyen og trykker Start. Deretter går spørsmålene automatisk: 30 sekunder per spørsmål (40 på gjettespørsmålet), og 10 sekunder med fasit og poengtavle mellom hvert.

## To innganger i samme app

| Hvem | Adresse | Hva de gjør |
|---|---|---|
| Alle deltakere | `https://<DIN_ADRESSE>.netlify.app/` | Skriver kallenavn og svarer på mobil eller PC |
| Quizlederen | `https://<DIN_ADRESSE>.netlify.app/#leder` | Logger inn med PIN, legger inn fasit, åpner lobbyen og trykker Start |

Quizledersiden fungerer også som felles skjerm. Den kan deles i Teams og viser QR-kode, spørsmål, svarfordeling, lys og poengtavle.

## Fasiten er skjult

- Fasiten står ikke i koden. Quizlederen legger den inn under «Fasit», og den lagres bare på serveren.
- Deltakerne får se riktig svar først når tiden er ute. Poengene regnes ut på serveren.
- Quizlederen bør ikke dele skjermen mens fasiten fylles inn.
- Start-knappen er låst til alle 20 svarene er fylt inn.

## Publisering

> Avklar først med KI-teamet eller IT at Netlify kan brukes, og bruk virksomhetskontoen.

Appen har en serverfunksjon. Bruk GitHub eller Netlify CLI, ikke dra-og-slipp (Netlify Drop), siden funksjonen ikke er sikker på å bli med der.

**Via GitHub (anbefalt)**
1. Lag et privat repo og last opp alle filene i denne mappen.
2. I Netlify velger du **Add new project → Import an existing project → GitHub** og deretter repoet.
3. Under **Project configuration → Environment variables** legger du inn `LEADER_PIN` med en kode bare quizlederen kjenner.
4. Trykk **Deploy**.

**Via Netlify CLI**
1. Kjør `npm install`, deretter `netlify login` og `netlify init`.
2. Kjør `netlify env:set LEADER_PIN <KODE>`.
3. Kjør `netlify deploy --build --prod`.

## Gjennomføring

1. Quizlederen åpner `/#leder`, logger inn, fyller inn fasiten og lagrer.
2. Quizlederen trykker «Åpne lobbyen» og deler skjermen eller lenken.
3. Deltakerne skanner QR-koden og skriver kallenavn.
4. Quizlederen trykker «Start quizen». Resten går av seg selv. «Vis svaret nå» og «Neste nå» kan brukes til å hoppe fram.
5. Til slutt trykker quizlederen «Slett deltakerdata».

## Testet

Hele flyten er kjørt med en quizleder og tre simulerte deltakere på en lokal kopi av serveren, med kortere tider. Fasit, poeng, lys, sene svar og sluttresultat ble riktig. Test likevel med to–tre mobiler etter at appen er publisert.

## Begrensninger

- Laget for opptil ca. 100 deltakere. Mobilene spør serveren omtrent hvert sekund, så det kan gå et sekund før et nytt spørsmål dukker opp.
- En quiz på 15 minutter med 50 deltakere gir rundt 40 000 funksjonskall. Sjekk at det er innenfor Netlify-planen.
- Det er ingen innlogging for deltakerne. Be dem bruke kallenavn.
- Spørsmålene er fra Redd Barnas nyttårsquiz 2026, kjøpt for intern bruk. Ikke gjør adressen offentlig utover arrangementet.

⚠️ Appen er laget med KI (Claude). Test den før bruk.
