# Ändringslogg – LB Maskinservice

Appen (`index.html`/`sw.js`) och backend (`apps-script/Code.gs`) versioneras var för sig.
Ändringar i `Code.gs` måste klistras in i kalkylarkets Apps Script för att gälla.

## App v1.1.0 · Backend v3 – 2026-12-16

### App
- **Att göra** överst på startsidan: det som är försenat, aldrig gjort eller snart dags,
  grupperat per uppgift ("Olja kedja – Rodd 1, 2, 3 · 6 d försenad"), mest akut först.
  Tryck på en rad för att bocka av uppgiften på flera maskiner på en gång.
- **Felanmälan:** knappen *Felanmäl* på varje maskin. Man kan markera maskinen *ur drift*.
  Öppna fel visas överst på startsidan och på maskinrutan tills någon markerar dem åtgärdade.
- **Historik per maskin:** senaste loggningarna med kommentarer, felanmälningar och åtgärder.
- **Instruktioner:** ⓘ-knapp vid uppgifter som har en instruktion (kolumn *Instruktion* i
  fliken Uppgifter). Visas också överst när man bockar av från Att göra.
- Tidsangivelser visar nu när uppgiften förfaller ("om 5 d", "3 d försenad").

### Backend (Code.gs)
- Ny flik **Fel** (skapas vid första felanmälan). Nya API-anrop `fault` och `fix`.
- ntfy-notis direkt vid felanmälan (stängs av med `notis_felanmälan` = FALSE i Config).
  Morgonpåminnelsen tar med öppna fel.
- `getData` skickar även instruktioner, historik och fel.

## Driftsättning – 2026-12-16

- **Code.gs driftsätts automatiskt.** En GitHub Action skickar `apps-script/Code.gs` till
  kalkylarkets Apps Script och gör en ny version av webbappen (samma URL) varje gång filen
  ändras på `main`. Ingen mer inklistring för hand när engångsinställningen i
  `apps-script/AUTODEPLOY.md` är gjord. Arbetsflödet kontrollerar efteråt att webbappen
  svarar.

## App v1.0.1 · Backend v2 (uppdaterad) – 2026-12-16

### App
- **Prickar per uppgift i maskinrutorna.** Varje ruta visar nu en liten prick per uppgift
  (röd/gul/grön/grå) under maskinnumret. Den stora pricken i hörnet visar fortfarande
  maskinens *sämsta* uppgift – därför kunde en maskin som servats idag ändå lysa rött om
  t.ex. Olja kedja var försenad.
- Förklarande text ovanför färgförklaringen.

### Backend (Code.gs)
- **Status-fliken visade `#ERROR!` i alla celler.** Formlerna skrevs med komma som
  avgränsare, men arket har svensk språkinställning (sv_SE) som kräver semikolon.
  `buildStatus()` läser nu arkets språkinställning och skriver formlerna rätt.
  Decimaltalet `0.8` är ersatt med heltalsräkning så att det fungerar oavsett språk.
  → Kör *Maskinservice → Bygg om Status-fliken* efter uppdatering.

## Backend v2 – 2026-11-18

- **Dagliga påminnelser via ntfy.** Varje morgon skickas en push med det som är dags idag
  och det som är försenat. Inställningar i fliken **Config** (ämne, klockslag, länk, om
  försenade ska påminnas varje dag, reservmejl).
- Menyval: *Aktivera daglig påminnelse*, *Skicka påminnelse nu (test)*, *Stäng av påminnelse*.
- **Omförsök + mejlreserv.** ntfy.sh blockerar ibland Googles IP-adresser
  ("Adressen ej tillgänglig"). Scriptet försöker upp till 4 gånger och mejlar
  påminnelsen om ntfy ändå inte svarar.
- **JSON-API** (`doGet ?action=getData`, `doPost` log/undo) för PWA:n på GitHub Pages.
- Loggning tar emot ID och tidsstämpel från appen, så bockar från offlinekön får rätt
  tid och dubbelloggas inte.

## App v1.0.0 – 2026-11-18

- Första versionen som installerbar PWA på GitHub Pages med Lerumsboxen-ikon.
- Maskinöversikt med status per maskin, uppgiftslista per maskin och "Alla"-läge
  för att logga en uppgift på alla maskiner av samma typ.
- Ångra i 8 sekunder efter loggning.
- Offlinekö: bockar sparas lokalt och skickas när nätet är tillbaka.

## Backend v1 – 2026-11-17

- Ny struktur i kalkylarket: **Maskiner**, **Uppgifter**, **Logg** och **Status**
  (ersätter den gamla TRUE/FALSE-checklistan i Blad1, som lämnas orörd).
