/**
 * Post 44 workspace connector: lets the Post 44 workspace server read and write THIS spreadsheet.
 * No Google Cloud keys are involved; it runs as the Post's Google account.
 *
 * Setup (once): Project Settings (gear icon) > Script properties > Add script property
 *   Property: SECRET   Value: the same long phrase saved in Netlify as APPS_SCRIPT_SECRET
 *   Property: SHEET_ID (optional) Value: the Comms Queue Sheet's ID, if this script isn't attached to that Sheet
 * Deploy: Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone
 *
 * Every request must carry that secret; without it nothing is read or written.
 * It can only touch this spreadsheet. It never deletes tabs or rows.
 */
function doPost(e) {
  var out;
  try {
    var body = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || secret.length < 16 || body.secret !== secret) return reply({ ok: false, error: 'secret' });
    // Web-app executions have no active document; use a script-wide lock.
    var lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try { out = { ok: true, result: run(body) }; } finally { lock.releaseLock(); }
  } catch (err) {
    var message = String(err && err.message || err);
    out = { ok: false, error: ['no-tab','no-sheet-id'].indexOf(message) >= 0 ? message : 'failed' };
    console.error('Post 44 connector operation failed: ' + (typeof body === 'object' && body && body.op || 'unknown'));
  }
  return reply(out);
}
function doGet() { return reply({ ok: true, result: 'Post 44 workspace connector is running.' }); }

function run(b) {
  // A web app has no active spreadsheet, even when its script is container-bound.
  var ss = null;
  switch (b.op) {
    case 'assetList': {
      var folder=assetFolder(), fs=folder.getFiles(), items=[];
      while(fs.hasNext() && items.length<250){var f=fs.next();if(validGraphic(f))items.push(assetMeta(f));}
      return items.sort(function(a,b){ return a.name.localeCompare(b.name); });
    }
    case 'assetGet': {
      var folder=assetFolder(), file=DriveApp.getFileById(String(b.id));
      if(!inFolder(file,folder)||!validGraphic(file))throw new Error('invalid graphic');
      return {mime:file.getMimeType(),base64:Utilities.base64Encode(file.getBlob().getBytes())};
    }
    case 'assetUpload': {
      var folder=assetFolder(), mime=String(b.mime), name=String(b.name||'').slice(0,120);
      if(!/^(image\/(png|jpeg|webp))$/.test(mime)||!name||String(b.base64).length>5592410)throw new Error('invalid graphic');
      var bytes=Utilities.base64Decode(String(b.base64));if(bytes.length>4194304)throw new Error('too large');
      return assetMeta(folder.createFile(Utilities.newBlob(bytes,mime,name)));
    }
    case 'tabs': return sheet().getSheets().map(function (s) { return s.getName(); });
    case 'addTab': {
      ss = sheet();
      if (ss.getSheetByName(b.name)) return true;
      var sh = ss.insertSheet(String(b.name));
      sh.getRange(1, 1, 1, b.header.length).setValues([b.header.map(plain)]).setFontWeight('bold');
      sh.setFrozenRows(1);
      return true;
    }
    case 'get': {
      var rows = range(sheet(), b.range).getDisplayValues();
      while (rows.length && rows[rows.length - 1].every(function (c) { return c === ''; })) rows.pop();
      return rows;
    }
    case 'put': write(sheet(), b.range, b.values); return true;
    case 'batchPut': ss = sheet(); b.data.forEach(function (d) { write(ss, d.range, d.values); }); return true;
    case 'append': {
      var t = sheet().getSheetByName(b.tab); if (!t) throw new Error('no-tab');
      if (!b.values.length) return true;
      var start = t.getLastRow() + 1, width = b.values[0].length;
      if (start + b.values.length - 1 > t.getMaxRows()) t.insertRowsAfter(t.getMaxRows(), start + b.values.length - 1 - t.getMaxRows());
      t.getRange(start, 1, b.values.length, width).setValues(b.values.map(function(v){return v.map(plain);}));
      return true;
    }
  }
  throw new Error('unknown op');
}
function sheet() {
  // SHEET_ID (optional) names the Comms Queue Sheet. Without it, the Sheet this script is attached to is used.
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (id) { if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('no-sheet-id'); return SpreadsheetApp.openById(id); }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('no-sheet-id');
  return ss;
}
function range(ss, a1) {
  var tab = a1.split('!')[0];
  if (!ss.getSheetByName(tab)) throw new Error('no-tab');
  return ss.getRange(a1);
}
function write(ss, a1, values) {
  var r = range(ss, a1);
  ss.getSheetByName(a1.split('!')[0]).getRange(r.getRow(), r.getColumn(), values.length, values[0].length).setValues(values.map(function (v) { return v.map(plain); }));
}
// Anything that looks like a formula is stored as text, never run.
function plain(v) { v = v == null ? '' : String(v); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// DRIVE_FOLDER_ID is a folder selected by the Post owner. Neither member sharing nor file permissions are changed.
function assetFolder(){var id=PropertiesService.getScriptProperties().getProperty('DRIVE_FOLDER_ID');if(!id)throw new Error('no drive folder');return DriveApp.getFolderById(id);}
function validGraphic(f){return /^(image\/(png|jpeg|webp))$/.test(f.getMimeType())&&f.getSize()<=4194304&&!f.isTrashed();}
function assetMeta(f){return {id:f.getId(),name:f.getName(),mime:f.getMimeType(),size:f.getSize()};}
function inFolder(file,folder){var p=file.getParents();while(p.hasNext())if(p.next().getId()===folder.getId())return true;return false;}
