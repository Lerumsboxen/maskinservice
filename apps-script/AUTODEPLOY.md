# Automatisk driftsättning av Code.gs

När `apps-script/Code.gs` ändras på `main` skickar GitHub koden till kalkylarkets Apps Script
och uppdaterar webbappens driftsättning, så `/exec`-adressen i appen är densamma.
Det sköts av `.github/workflows/apps-script.yml` med Googles verktyg **clasp**.

Det här behöver bara göras **en gång**, och bara Calle (ägaren av kalkylarket) kan göra det.

## 1. Slå på Apps Script API
Gå till <https://script.google.com/home/usersettings> och slå på **Google Apps Script API**.

## 2. Logga in med clasp på datorn
Du behöver Node.js (hämtas från <https://nodejs.org>, välj LTS). Öppna sedan Terminal (Mac)
eller PowerShell (Windows) och kör:

```
npx @google/clasp@2.4.2 login
```

En webbläsare öppnas. Logga in med Google-kontot som äger kalkylarket **Maskinservice** och
godkänn. Då skapas filen `.clasprc.json` i din hemmapp:
- **Mac:** `/Users/<ditt namn>/.clasprc.json` (visa dolda filer i Finder med Cmd+Shift+.)
- **Windows:** `C:\Users\<ditt namn>\.clasprc.json`

Filen är en inloggning – dela den inte och lägg den aldrig i repot.

## 3. Lägg in inloggningen som hemlighet på GitHub
1. Gå till <https://github.com/lerumsboxen/maskinservice/settings/secrets/actions>.
2. **New repository secret** → Name: `CLASPRC_JSON`.
3. Öppna `.clasprc.json` i en textredigerare, kopiera **hela** innehållet och klistra in som Secret.
4. **Add secret**.

## 4. Lägg in skript-ID:t
1. Kalkylarket → *Tillägg → Apps Script* → kugghjulet **Projektinställningar** → kopiera **Skript-ID**.
2. Gå till <https://github.com/lerumsboxen/maskinservice/settings/variables/actions>.
3. **New repository variable** → Name: `APPS_SCRIPT_ID`, Value: skript-ID:t → **Add variable**.

(Skript-ID:t är inte hemligt – du kan också bara skicka det till Claude.)

Driftsättnings-ID:t behövs inte: det läses ur `API_URL` i `index.html`. Vill du peka på en annan
driftsättning, lägg till variabeln `APPS_SCRIPT_DEPLOYMENT_ID`.

## 5. Provkör
1. Gå till <https://github.com/lerumsboxen/maskinservice/actions> → **Apps Script – driftsätt Code.gs**.
2. **Run workflow** → **Run workflow**.
3. Grön bock = klart. I Apps Script syns en ny version under *Driftsätt → Hantera driftsättningar*.

## Bra att veta
- Det som körs automatiskt är *push + ny version av webbappen*. **Menyval** som
  *Maskinservice → Bygg om Status-fliken* måste fortfarande köras för hand i kalkylarket när
  ändringsloggen säger det.
- Arbetsflödet hämtar först det som ligger i Apps Script och byter bara ut `Code.gs`.
  Manifest och eventuella andra filer där behålls. Men ändringar som görs direkt i
  Apps Script-redigeraren i `Code.gs` **skrivs över** – gör ändringar i repot i stället.
- Om körningen misslyckas med `invalid_grant` har inloggningen gått ut (t.ex. byte av
  Google-lösenord). Gör om steg 2 och 3.
