# LB Maskinservice

Servicechecklista för maskinerna på Lerumsboxen. Varje utförd uppgift loggas med datum, tid och namn i Google-kalkylarket **Maskinservice**.

**App:** https://lerumsboxen.github.io/maskinservice/

## Installera på telefonen
- **iPhone (Safari):** öppna länken → Dela → *Lägg till på hemskärmen*
- **Android (Chrome):** öppna länken → ⋮ → *Installera app*

Appen fungerar även offline. Bockar som görs utan nät läggs i kö och skickas automatiskt när nätet är tillbaka.

## Uppbyggnad
| Fil | Vad |
|---|---|
| `index.html` | Hela appen (en fil) |
| `manifest.webmanifest`, `sw.js`, `icons/` | PWA: installation, ikon, offline |
| `apps-script/Code.gs` | Backend – driftsätts automatiskt till kalkylarkets Apps Script |
| `.github/workflows/apps-script.yml` | Skickar `Code.gs` till Apps Script vid push till `main` |

### Kalkylarket
- **Maskiner**: Typ, Nr, Aktiv, Notering
- **Uppgifter**: Typ, Uppgift, Intervall (dagar), Ordning, Instruktion (visas via ⓘ i appen)
- **Logg**: en rad per utförd uppgift (skrivs av appen)
- **Fel**: felanmälningar från appen – öppna fel visas överst tills de markeras åtgärdade
- **Status**: översikt per maskin × uppgift (formler)

Ändringar i Maskiner/Uppgifter syns i appen direkt. Kör *Maskinservice → Bygg om Status-fliken* för att uppdatera Status-fliken.

## Backend (en gång)
1. Kalkylarket → *Tillägg → Apps Script* → klistra in `apps-script/Code.gs`.
2. Ladda om arket → *Maskinservice → Första installation*.
3. *Driftsätt → Ny driftsättning → Webbapp*, Kör som: **Jag**, Åtkomst: **Alla**.
4. Kopiera `/exec`-URL:en och klistra in den i `API_URL` överst i scriptet i `index.html`.

Vid ändringar i `Code.gs`: driftsätts automatiskt av GitHub när ändringen hamnar på `main`
(engångsinställning i [apps-script/AUTODEPLOY.md](apps-script/AUTODEPLOY.md)). Manuellt alternativ:
klistra in koden och välj *Driftsätt → Hantera driftsättningar → Redigera → Ny version* (då behålls samma URL).

## Ny version av appen
Bumpa `APP_VERSION` i `index.html` och `CACHE` i `sw.js`, annars kan telefonerna visa den gamla versionen.

## Påminnelser (ntfy)
Varje morgon skickas en push med det som är dags idag och det som är försenat.
1. Kalkylarket → *Maskinservice → Aktivera daglig påminnelse (ntfy)*. Fliken **Config** skapas med ett hemligt ämnesnamn.
2. Installera appen **ntfy** (App Store / Google Play) → **+** → skriv in ämnet från Config → Prenumerera.
3. Testa med *Maskinservice → Skicka påminnelse nu (test)*.

Inställningar (klockslag, om försenade ska påminnas varje dag, länk) ändras i Config. Ändrar du klockslaget: kör *Aktivera daglig påminnelse* igen.

Se [CHANGELOG.md](CHANGELOG.md) för vad som ändrats i varje version.
