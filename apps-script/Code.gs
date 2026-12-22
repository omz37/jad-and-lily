// Paste into Extensions > Apps Script of the RSVP Google Sheet, then deploy as a Web App
// (execute as: Me, access: Anyone). Put the /exec URL in RSVP_URL in js/app.js.
//
// One row per guest, keyed by the slug of the link (?g=sarah → "sarah"), or by the typed name
// on the generic page. No guest list needed: the row is created automatically.
//   - The guest opens the link      → row created with Response "Opened" (Opens + 1)
//   - The guest answers             → Response "Yes" / "No" (Changes + 1)
//   - Opening again never erases an answer.
const SHEET = 'RSVP';
const HEADERS = ['Updated at', 'Slug', 'Name', 'Response', 'Language', 'Changes', 'Opens'];
const COL = { updated: 1, slug: 2, name: 3, response: 4, lang: 5, changes: 6, opens: 7 };

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActive();
    const sh = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEADERS);
      sh.setFrozenRows(1);
    }

    // Leading = + - @ would make Sheets read the cell as a formula.
    const clean = (v, n) => String(v || '').slice(0, n).replace(/^[=+\-@]/, "'$&");
    const slug = clean(d.slug, 80), name = clean(d.name, 120);
    const kind = d.response === 'yes' ? 'Yes' : d.response === 'no' ? 'No' : d.response === 'opened' ? 'Opened' : '';
    const lang = ['en', 'fr', 'ar'].includes(d.lang) ? d.lang : 'en';
    if (!kind || (!slug && !name)) return out({ ok: false, error: 'bad request' });

    const key = slug || name;
    const last = sh.getLastRow();
    const keys = last > 1
      ? sh.getRange(2, COL.slug, last - 1, 2).getValues().map((r) => String(r[0] || r[1]))
      : [];
    const i = keys.indexOf(key);
    const now = new Date();

    if (i < 0) {
      // New guest.
      sh.appendRow([now, slug, name, kind, lang, kind === 'Opened' ? 0 : 1, 1]);
      return out({ ok: true });
    }

    const row = i + 2;
    const cur = sh.getRange(row, 1, 1, HEADERS.length).getValues()[0];
    const changes = Number(cur[COL.changes - 1]) || 0;
    const opens = Number(cur[COL.opens - 1]) || 0;

    if (kind === 'Opened') {
      // Only count the visit; keep the answer as it is.
      sh.getRange(row, COL.opens).setValue(opens + 1);
    } else {
      sh.getRange(row, 1, 1, HEADERS.length)
        .setValues([[now, slug, name || cur[COL.name - 1], kind, lang, changes + 1, opens || 1]]);
    }
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
