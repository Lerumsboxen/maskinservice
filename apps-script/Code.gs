/**
 * Lerumsboxen – Maskinservice
 * Apps Script bunden till kalkylarket "Maskinservice".
 *
 * Flikar som skapas av setup():
 *   Maskiner  – Typ | Nr | Aktiv | Notering
 *   Uppgifter – Typ | Uppgift | Intervall (dagar) | Ordning
 *   Logg      – Tidsstämpel | Typ | Nr | Uppgift | Utförd av | Kommentar | Logg-ID
 *   Status    – en rad per maskin × uppgift med senast utförd, dagar sedan och status (formler)
 *
 * Originalfliken (Blad1) lämnas orörd.
 */

const TZ = 'Europe/Stockholm';
const SH = { MACHINES: 'Maskiner', TASKS: 'Uppgifter', LOG: 'Logg', STATUS: 'Status' };
const VERSION = 'v2';

// ---------- JSON-API (anropas från PWA:n på GitHub Pages) ----------
// GET  ?action=getData
// POST (Content-Type: text/plain) {"action":"log","items":[{type,nr,task,id?,ts?}],"by":"..","comment":".."}
// POST {"action":"undo","ids":["..."]}

function doGet(e) {
  const action = e && e.parameter && e.parameter.action;
  if (action === 'getData') return json_(safe_(() => getData()));
  return json_({ ok: true, app: 'LB Maskinservice API', version: VERSION });
}

function doPost(e) {
  return json_(safe_(() => {
    const body = JSON.parse(e.postData.contents || '{}');
    if (body.action === 'log') return logTasks(body.items, body.by, body.comment);
    if (body.action === 'undo') return undoLog(body.ids || []);
    throw new Error('Okänd action: ' + body.action);
  }));
}

function safe_(fn) {
  try { return { ok: true, data: fn() }; }
  catch (err) { return { ok: false, error: String(err && err.message || err) }; }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Maskinservice')
    .addItem('Första installation (skapa flikar)', 'setup')
    .addItem('Bygg om Status-fliken', 'buildStatus')
    .addSeparator()
    .addItem('Aktivera daglig påminnelse (ntfy)', 'enableReminder')
    .addItem('Skicka påminnelse nu (test)', 'sendReminderNow')
    .addItem('Stäng av påminnelse', 'disableReminder')
    .addToUi();
}

// ---------- Påminnelser via ntfy ----------

const CONFIG_DEFAULTS = [
  ['ntfy_server', 'https://ntfy.sh', 'Lämna som den är om ni inte kör egen ntfy-server'],
  ['ntfy_topic', '', 'Ämnet som telefonerna prenumererar på i ntfy-appen. Håll det hemligt.'],
  ['tid', 7, 'Klockslag (heltimme) för daglig påminnelse. Kör "Aktivera daglig påminnelse" igen efter ändring.'],
  ['app_url', 'https://lerumsboxen.github.io/maskinservice/', 'Öppnas när man trycker på notisen'],
  ['påminn_försenade', true, 'TRUE = påminn varje morgon så länge något är försenat. FALSE = bara den dag det blir dags.'],
  ['mejl_reserv', '', 'Hit mejlas påminnelsen om ntfy inte går att nå. Tomt = ditt eget Google-konto.'],
];

function config_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('Config');
  if (!sh) {
    sh = ss.insertSheet('Config');
    sh.getRange(1, 1, 1, 3).setValues([['Nyckel', 'Värde', 'Beskrivning']]);
    styleHeader_(sh, 3, [160, 340, 520]);
    sh.setFrozenRows(1);
  }
  const have = rows_(sh).map(r => String(r[0]));
  CONFIG_DEFAULTS.forEach(d => {
    if (have.indexOf(d[0]) !== -1) return;
    const row = d.slice();
    if (row[0] === 'ntfy_topic') row[1] = 'lerumsboxen-maskinservice-' + Utilities.getUuid().slice(0, 8);
    sh.appendRow(row);
  });
  const cfg = {};
  rows_(sh).forEach(r => { if (r[0] !== '') cfg[String(r[0])] = r[1]; });
  return cfg;
}

function enableReminder() {
  const cfg = config_();
  disableReminder(true);
  const hour = Math.max(0, Math.min(23, parseInt(cfg.tid, 10) || 7));
  ScriptApp.newTrigger('dailyReminder').timeBased().everyDays(1).atHour(hour).inTimezone(TZ).create();
  ui_('Daglig påminnelse aktiverad',
    `Skickas varje dag ca kl ${hour}:00 till ntfy-ämnet:\n\n${cfg.ntfy_topic}\n\n` +
    'Installera appen "ntfy" på telefonen → + → skriv in ämnet exakt så → Prenumerera.\n' +
    'Testa sedan med "Skicka påminnelse nu".');
}

function disableReminder(silent) {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'dailyReminder').forEach(t => ScriptApp.deleteTrigger(t));
  if (silent !== true) ui_('Påminnelse avstängd', 'Inga fler dagliga notiser skickas.');
}

function sendReminderNow() {
  const r = dailyReminder(true);
  const what = r.real ? 'Påminnelse skickad' : 'Inget är dags idag, så en testnotis skickades';
  ui_('Test', r.via === 'mejl'
    ? what + ' – men ntfy gick inte att nå, så den mejlades i stället. Prova igen om en stund (se Körningslogg).'
    : what + ' via ntfy – kolla telefonen.');
}

/** Körs dagligen av triggern. Returnerar {real, via}. */
function dailyReminder(isTest) {
  const cfg = config_();
  if (!cfg.ntfy_topic) throw new Error('ntfy_topic saknas i Config-fliken');
  const d = getData();
  const repeat = cfg['påminn_försenade'] !== false && String(cfg['påminn_försenade']).toUpperCase() !== 'FALSE';
  const today = dayNum_(new Date());

  const dueToday = {}, overdue = {};
  let never = 0;
  d.machines.forEach(m => d.tasks.filter(t => t.type === m.type && t.interval > 0).forEach(t => {
    const l = d.last[[m.type, m.nr, t.task].join('|')];
    if (!l) { never++; return; }
    const age = today - dayNum_(new Date(l.iso));
    const k = t.task + ' – ' + m.type;
    if (age === t.interval) (dueToday[k] = dueToday[k] || []).push(m.nr);
    else if (age > t.interval && repeat) (overdue[k] = overdue[k] || []).push(m.nr);
  }));

  const fmtGroup = g => Object.keys(g).map(k => `• ${k} ${g[k].join(', ')}`).join('\n');
  const parts = [];
  if (Object.keys(dueToday).length) parts.push('Dags idag:\n' + fmtGroup(dueToday));
  if (Object.keys(overdue).length) parts.push('Försenat:\n' + fmtGroup(overdue));
  const n = [dueToday, overdue].reduce((a, g) => a + Object.keys(g).reduce((b, k) => b + g[k].length, 0), 0);

  if (!n) {
    let via = '';
    if (isTest === true) via = ntfy_(cfg, 'Maskinservice – test', `Notiser fungerar ✓\nInget är dags idag.${never ? `\n(${never} uppgifter har aldrig loggats och räknas inte.)` : ''}`, 'white_check_mark', 3);
    return { real: false, via: via };
  }
  const via = ntfy_(cfg, `Maskinservice: ${n} åtgärd${n > 1 ? 'er' : ''}`, parts.join('\n\n'), 'wrench', Object.keys(overdue).length ? 4 : 3);
  return { real: true, via: via };
}

function ntfy_(cfg, title, message, tag, priority) {
  const server = String(cfg.ntfy_server || 'https://ntfy.sh').replace(/\/+$/, '');
  const body = { topic: String(cfg.ntfy_topic), title: title, message: message, tags: [tag], priority: priority };
  if (cfg.app_url) {
    body.click = String(cfg.app_url);
    body.actions = [{ action: 'view', label: 'Öppna appen', url: String(cfg.app_url) }];
  }
  // Googles utgående IP-adresser blockeras ibland av ntfy.sh ("Adressen ej tillgänglig").
  // Varje nytt försök går ofta via en annan IP, så vi provar några gånger.
  let lastErr = '';
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = UrlFetchApp.fetch(server, {
        method: 'post', contentType: 'application/json; charset=utf-8',
        payload: JSON.stringify(body), muteHttpExceptions: true,
      });
      const code = res.getResponseCode();
      if (code < 300) return 'ntfy';
      lastErr = 'HTTP ' + code + ': ' + res.getContentText().slice(0, 200);
      if (code >= 400 && code < 500 && code !== 429) break; // fel i anropet – ingen idé att försöka igen
    } catch (e) {
      lastErr = String(e && e.message || e);
    }
    Logger.log('ntfy försök ' + attempt + ' misslyckades: ' + lastErr);
    if (attempt < 4) Utilities.sleep(attempt * 3000);
  }
  // Reserv: mejla så att påminnelsen inte försvinner.
  const to = String(cfg.mejl_reserv || Session.getEffectiveUser().getEmail() || '');
  if (to) {
    MailApp.sendEmail(to, title, message + (cfg.app_url ? '\n\nÖppna appen: ' + cfg.app_url : '') +
      '\n\n(Skickat som mejl eftersom ntfy inte gick att nå: ' + lastErr + ')');
    return 'mejl';
  }
  throw new Error('ntfy gick inte att nå: ' + lastErr);
}

/** Kalenderdag i Stockholmstid som heltal (för "dagar sedan"). */
function dayNum_(d) {
  const s = Utilities.formatDate(d, TZ, 'yyyy-MM-dd').split('-').map(Number);
  return Math.round(Date.UTC(s[0], s[1] - 1, s[2]) / 864e5);
}

function ui_(title, msg) {
  try { SpreadsheetApp.getUi().alert(title, msg, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { Logger.log(title + ': ' + msg); }
}

/** Returnerar allt appen behöver: maskiner, uppgifter och senast utförd per maskin×uppgift. */
function getData() {
  const ss = SpreadsheetApp.getActive();
  const machines = rows_(ss.getSheetByName(SH.MACHINES))
    .filter(r => r[0] !== '' && r[2] !== false)
    .map(r => ({ type: String(r[0]), nr: String(r[1]), note: String(r[3] || '') }));

  const tasks = rows_(ss.getSheetByName(SH.TASKS))
    .filter(r => r[0] !== '' && r[1] !== '')
    .map(r => ({ type: String(r[0]), task: String(r[1]), interval: Number(r[2]) || 0, order: Number(r[3]) || 0 }))
    .sort((a, b) => a.order - b.order);

  // Senaste loggpost per Typ|Nr|Uppgift
  const last = {};
  rows_(ss.getSheetByName(SH.LOG)).forEach(r => {
    const ts = r[0];
    if (!(ts instanceof Date)) return;
    const key = [r[1], r[2], r[3]].join('|');
    if (!last[key] || ts > last[key].ts) last[key] = { ts: ts, by: String(r[4] || ''), id: String(r[6] || '') };
  });
  const lastOut = {};
  Object.keys(last).forEach(k => {
    lastOut[k] = { iso: last[k].ts.toISOString(), label: fmt_(last[k].ts), by: last[k].by, id: last[k].id };
  });

  return { machines: machines, tasks: tasks, last: lastOut, now: new Date().toISOString(), version: VERSION };
}

/**
 * Loggar en eller flera utförda uppgifter.
 * items: [{type, nr, task, id?, ts?}] – id/ts sätts av appen så att offline-köade
 * bockar får rätt tid och inte dubbelloggas om de skickas igen.
 */
function logTasks(items, by, comment) {
  if (!items || !items.length) throw new Error('Inget att logga');
  if (!by) throw new Error('Ange ditt namn');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(SH.LOG);
    const existing = new Set(sh.getLastRow() > 1 ? sh.getRange(2, 7, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : []);
    const now = new Date();
    const out = [];
    items.forEach(it => {
      const id = it.id ? String(it.id) : Utilities.getUuid().slice(0, 8);
      let ts = it.ts ? new Date(it.ts) : now;
      if (isNaN(ts) || ts > now) ts = now;
      const res = { key: [it.type, it.nr, it.task].join('|'), id: id, iso: ts.toISOString(), label: fmt_(ts), by: by };
      if (existing.has(id)) { out.push(res); return; } // redan loggad
      res.row = [ts, it.type, String(it.nr), it.task, by, comment || '', id];
      out.push(res);
    });
    const rows = out.filter(o => o.row).map(o => o.row);
    if (rows.length) {
      const start = sh.getLastRow() + 1;
      sh.getRange(start, 1, rows.length, 7).setValues(rows);
      sh.getRange(start, 1, rows.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    }
    return out.map(o => { delete o.row; return o; });
  } finally {
    lock.releaseLock();
  }
}

/** Ångra: tar bort loggrader med angivna ID:n. */
function undoLog(ids) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(SH.LOG);
    const n = sh.getLastRow() - 1;
    if (n < 1) return 0;
    const col = sh.getRange(2, 7, n, 1).getValues().map(r => String(r[0]));
    let removed = 0;
    for (let i = col.length - 1; i >= 0; i--) {
      if (ids.indexOf(col[i]) !== -1) { sh.deleteRow(i + 2); removed++; }
    }
    return removed;
  } finally {
    lock.releaseLock();
  }
}

// ---------- Setup ----------

function setup() {
  const ss = SpreadsheetApp.getActive();

  const machines = [];
  for (let i = 1; i <= 8; i++) machines.push(['Rodd', i, true, '']);
  for (let i = 1; i <= 3; i++) machines.push(['Ski-Erg', i, true, '']);
  for (let i = 1; i <= 6; i++) machines.push(['Air Bike', i, true, '']);

  // Intervall är förslag – ändra fritt i fliken.
  const tasks = [
    ['Rodd', 'Olja kedja', 30, 1],
    ['Rodd', 'Tvätt', 7, 2],
    ['Rodd', 'Ytskiktsmedel', 30, 3],
    ['Rodd', 'Kontrollera batteri', 90, 4],
    ['Rodd', 'Rengör fläkt', 90, 5],
    ['Ski-Erg', 'Kontrollera snören', 30, 1],
    ['Ski-Erg', 'Tvätta golv', 7, 2],
    ['Ski-Erg', 'Tvätta stativ', 30, 3],
    ['Ski-Erg', 'Kontrollera batteri', 90, 4],
    ['Ski-Erg', 'Rengör fläkt', 90, 5],
    ['Air Bike', 'Olja kedja', 30, 1],
    ['Air Bike', 'Tvätt', 7, 2],
    ['Air Bike', 'Ytskiktsmedel', 30, 3],
    ['Air Bike', 'Kontrollera batteri', 90, 4],
  ];

  makeSheet_(ss, SH.MACHINES, ['Typ', 'Nr', 'Aktiv', 'Notering'], machines, [120, 60, 70, 300]);
  const m = ss.getSheetByName(SH.MACHINES);
  if (m.getLastRow() > 1) m.getRange(2, 3, m.getLastRow() - 1, 1).insertCheckboxes();

  makeSheet_(ss, SH.TASKS, ['Typ', 'Uppgift', 'Intervall (dagar)', 'Ordning'], tasks, [120, 220, 130, 80]);
  makeSheet_(ss, SH.LOG, ['Tidsstämpel', 'Typ', 'Nr', 'Uppgift', 'Utförd av', 'Kommentar', 'Logg-ID'], [], [150, 100, 50, 200, 140, 260, 90]);
  ss.getSheetByName(SH.LOG).getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');

  buildStatus();
  ss.setActiveSheet(ss.getSheetByName(SH.STATUS));
}

/** Bygger Status-fliken: en rad per aktiv maskin × uppgift, med formler mot Logg. */
function buildStatus() {
  const ss = SpreadsheetApp.getActive();
  const machines = rows_(ss.getSheetByName(SH.MACHINES)).filter(r => r[0] !== '' && r[2] !== false);
  const tasks = rows_(ss.getSheetByName(SH.TASKS)).filter(r => r[0] !== '' && r[1] !== '')
    .sort((a, b) => (Number(a[3]) || 0) - (Number(b[3]) || 0));

  const data = [];
  machines.forEach(m => tasks.filter(t => String(t[0]) === String(m[0])).forEach(t => data.push([m[0], m[1], t[1], t[2]])));

  let sh = ss.getSheetByName(SH.STATUS);
  if (!sh) sh = ss.insertSheet(SH.STATUS, 0);
  sh.clear();
  sh.getRange(1, 1, 1, 8).setValues([['Typ', 'Nr', 'Uppgift', 'Intervall', 'Senast utförd', 'Dagar sedan', 'Status', 'Utförd av']]);
  if (data.length) {
    sh.getRange(2, 1, data.length, 4).setValues(data);
    const f = [];
    for (let i = 0; i < data.length; i++) {
      const r = i + 2;
      const crit = `${SH.LOG}!$B:$B,$A${r},${SH.LOG}!$C:$C,$B${r},${SH.LOG}!$D:$D,$C${r}`;
      f.push([
        `=IFERROR(1/(1/MAXIFS(${SH.LOG}!$A:$A,${crit})),"")`,
        `=IF(E${r}="","",INT(NOW()-E${r}))`,
        `=IF(E${r}="","Aldrig",IF(OR(D${r}="",D${r}=0),"OK",IF(F${r}>D${r},"Försenad",IF(F${r}*5>=D${r}*4,"Snart","OK"))))`,
        `=IFERROR(INDEX(FILTER(${SH.LOG}!$E:$E,${SH.LOG}!$A:$A=E${r},${SH.LOG}!$B:$B=$A${r},${SH.LOG}!$C:$C=$B${r},${SH.LOG}!$D:$D=$C${r}),1),"")`,
      ]);
    }
    // Arket kan ha svensk språkinställning (semikolon som argumentavgränsare) – anpassa formlerna.
    const sep = /^(en|ja|zh|ko|he|th|ms|hi)/i.test(ss.getSpreadsheetLocale() || 'en') ? ',' : ';';
    if (sep !== ',') f.forEach(row => row.forEach((x, j) => { row[j] = x.replace(/,/g, sep); }));
    sh.getRange(2, 5, f.length, 4).setFormulas(f);
    sh.getRange(2, 5, f.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');

    const rng = sh.getRange(2, 7, data.length, 1);
    const rule = (txt, bg, fg) => SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(txt).setBackground(bg).setFontColor(fg).setRanges([rng]).build();
    sh.setConditionalFormatRules([
      rule('Försenad', '#f8d7da', '#842029'),
      rule('Snart', '#fff3cd', '#664d03'),
      rule('OK', '#d1e7dd', '#0f5132'),
      rule('Aldrig', '#e9ecef', '#495057'),
    ]);
  }
  styleHeader_(sh, 8, [100, 50, 200, 80, 150, 100, 100, 140]);
  sh.setFrozenRows(1);
  if (sh.getFilter()) sh.getFilter().remove();
  sh.getRange(1, 1, Math.max(2, data.length + 1), 8).createFilter();
}

// ---------- Helpers ----------

function makeSheet_(ss, name, header, data, widths) {
  let sh = ss.getSheetByName(name);
  if (sh) return sh; // rör inte befintlig flik (skyddar redan inmatad data)
  sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, header.length).setValues([header]);
  if (data.length) sh.getRange(2, 1, data.length, header.length).setValues(data);
  styleHeader_(sh, header.length, widths);
  sh.setFrozenRows(1);
  return sh;
}

function styleHeader_(sh, n, widths) {
  sh.getRange(1, 1, 1, n).setFontWeight('bold').setBackground('#111').setFontColor('#fff');
  (widths || []).forEach((w, i) => sh.setColumnWidth(i + 1, w));
}

function rows_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
}

function fmt_(d) {
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd HH:mm');
}
