# LB Maskinservice – instruktioner för Claude

Servicechecklista för maskinerna på Lerumsboxen (CrossFit-gym i Stenkullen). Personalen bockar av
serviceuppgifter per maskin i en PWA; varje bock loggas med tid och namn i Google-kalkylarket
**Maskinservice**. Ägare: Calle Centerlund. **Svara och skriv UI-texter på svenska.**

## Arkitektur
- **Frontend:** `index.html` – en enda fil (HTML+CSS+JS, inga beroenden), PWA via
  `manifest.webmanifest` + `sw.js`. Hostas på GitHub Pages från `main`:
  https://lerumsboxen.github.io/maskinservice/
- **Backend:** `apps-script/Code.gs` – Apps Script bundet till kalkylarket (ID
  `1XaeEXeq1OFBMdqCzGxU1XXBG_mmxDsE3BqXFSxJLNYI`), driftsatt som webbapp (Kör som: Jag, Åtkomst: Alla).
  `API_URL` överst i scriptet i `index.html` pekar på dess `/exec`-URL.
- **API:** `GET ?action=getData` → `{ok, data:{machines, tasks, last, history, faults}}`.
  `POST` med `Content-Type: text/plain` (undviker CORS-preflight): `{"action":"log",items,by,comment}`,
  `{"action":"undo",ids}`, `{"action":"fault",id,ts,type,nr,text,down,by}` eller `{"action":"fix",id,ts,by,text}`. Alla svar är `{ok:true,data}` / `{ok:false,error}`.

## Kalkylarket
- **Maskiner:** Typ | Nr | Aktiv (kryssruta) | Notering
- **Uppgifter:** Typ | Uppgift | Intervall (dagar) | Ordning | Instruktion (visas via ⓘ i appen)
- **Logg:** Tidsstämpel | Typ | Nr | Uppgift | Utförd av | Kommentar | Logg-ID (skrivs bara av appen)
- **Fel:** Tidsstämpel | Typ | Nr | Beskrivning | Ur drift | Anmäld av | Status (Öppen/Åtgärdad) |
  Åtgärdad | Åtgärdad av | Åtgärd | Fel-ID – skapas vid första felanmälan
- **Status:** formler per maskin × uppgift, byggs av `buildStatus()`
- **Config:** nyckel/värde för ntfy-påminnelser (`ntfy_server`, `ntfy_topic`, `tid`, `app_url`,
  `påminn_försenade`, `mejl_reserv`, `notis_felanmälan`). `ntfy_topic` är hemligt – skriv aldrig in det i repot.
- **Blad1:** gamla TRUE/FALSE-checklistan – rör inte.

## Viktiga beteenden / fallgropar
- **Statusfärger:** dagar sedan senaste logg mot intervall. >intervall = Försenad (röd),
  ≥80 % = Snart (gul), annars OK (grön), aldrig loggad = grå. Maskinrutans stora prick visar
  *sämsta* uppgiften; de små prickarna visar varje uppgift.
- **Offlinekö:** appen skapar logg-ID och tidsstämpel själv, sparar i `localStorage`
  (`lb_ms_queue`, `lb_ms_undo`) och skickar när nätet finns. Servern hoppar över ID:n som redan
  finns, så omsändning dubbelloggar inte. Felanmälan/åtgärd går via samma kö (poster med `action`).
- **Arket har språkinställning sv_SE:** formler via `setFormulas` måste ha `;` som avgränsare.
  `buildStatus()` väljer avgränsare utifrån `getSpreadsheetLocale()`. Undvik decimaltal i formler.
- **ntfy.sh blockerar ibland Googles IP-adresser** ("Adressen ej tillgänglig"). `ntfy_()` försöker
  4 gånger och mejlar sedan som reserv.
- **Escaping:** generera HTML med `esc()` och skicka värden via `data-*` + `encodeURIComponent`,
  aldrig inline-`onclick` med interpolerade strängar.

## Arbetsflöde vid ändringar
1. **Frontend-ändring:** bumpa `APP_VERSION` i `index.html` **och** `CACHE` i `sw.js` (samma version),
   annars visar telefonerna gamla versionen. Uppdatera `CHANGELOG.md`.
2. **Backend-ändring:** uppdatera `apps-script/Code.gs` och `CHANGELOG.md`. När ändringen når `main`
   skickar GitHub Action `.github/workflows/apps-script.yml` (clasp) koden till Apps Script och
   uppdaterar driftsättningen (samma `/exec`-URL). Kräver engångsinställning enligt
   `apps-script/AUTODEPLOY.md` (secret `CLASPRC_JSON`; skript-ID står i arbetsflödet). Filen heter `Kod.gs` i Apps Script-projektet
   (bredvid `Index.html` och `appsscript.json`); arbetsflödet skriver repots `Code.gs` dit – är den inte gjord
   måste Calle klistra in `Code.gs` för hand (Tillägg → Apps Script) och välja *Driftsätt → Hantera
   driftsättningar → Redigera → Ny version*. Kontrollera efter push att körningen under Actions blev
   grön. Menyval (t.ex. *Maskinservice → Bygg om Status-fliken*) körs inte automatiskt – påminn om dem.
3. **Testa innan push:** `node --check` på scriptdelen av `index.html` och på `Code.gs`. För UI:
   kör sidan lokalt med en mockad `API_URL` (t.ex. Playwright med `page.route`) och ta skärmdump.
   Backendlogik kan testas i Node med `vm` och mockade `SpreadsheetApp`/`UrlFetchApp`/`Utilities`.
4. GitHub Pages publicerar från `main` – ändringar där går live inom några minuter.

## Stil
Calle föredrar enkla lösningar med en fil och få beroenden, versionsbump vid varje fix och
korta förklaringar på svenska om vad han själv behöver göra efteråt.
