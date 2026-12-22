// Bullet Journal için Google Drive köprüsü.
// Senin hesabında çalışır; defteri Drive'daki "BulletJournal" klasöründe tutar.
// Yalnızca aşağıdaki anahtarı bilen cihazlara cevap verir. Anahtarı paylaşma.
const ANAHTAR = '__ANAHTAR__';

function doGet() { return ContentService.createTextOutput('Bullet Journal köprüsü çalışıyor.'); }

function doPost(e) {
  let out;
  const lock = LockService.getScriptLock();
  try {
    const q = JSON.parse(e.postData.contents);
    if (!ANAHTAR || ANAHTAR.length < 32 || q.key !== ANAHTAR) out = { error: 'Anahtar yanlış' };
    else { lock.waitLock(25000); out = esitle_(q); }
  } catch (err) { out = { error: String(err && err.message || err) }; }
  finally { lock.releaseLock(); }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function esitle_(q) {
  const props = PropertiesService.getScriptProperties(), push = q.push || [];
  let rev = props.getProperty('rev'), file = dosya_(props);
  if (file && !push.length && q.rev && q.rev === rev) return { rev: rev };
  const db = {};
  if (file) JSON.parse(file.getBlob().getDataAsString('UTF-8') || '[]').forEach(function (r) { db[r.id] = r; });
  let changed = !file;
  const add = function (r) { if (r && r.id && r.kind && (!db[r.id] || yeni_(r, db[r.id]))) { db[r.id] = r; changed = true; } };
  if (!file) eskiler_().forEach(add); // masaüstü sürümünün Drive'daki defterleri
  push.forEach(add);
  const list = Object.keys(db).sort().map(function (k) { return db[k]; });
  if (changed) {
    const text = JSON.stringify(list);
    if (file) { yedek_(file, props); file.setContent(text); }
    else { file = klasor_().createFile('defter.json', text, 'application/json'); props.setProperty('dosya', file.getId()); }
    rev = Utilities.getUuid(); props.setProperty('rev', rev);
  }
  return { rev: rev, records: list };
}

function yeni_(a, b) { return a.updated !== b.updated ? a.updated > b.updated : duz_(a) > duz_(b); }
function duz_(r) { return JSON.stringify(Object.keys(r).sort().map(function (k) { return [k, r[k]]; })); }

function klasor_() {
  const it = DriveApp.getRootFolder().getFoldersByName('BulletJournal');
  while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) return f; }
  return DriveApp.getRootFolder().createFolder('BulletJournal');
}
function dosya_(props) {
  const id = props.getProperty('dosya');
  if (id) { try { const f = DriveApp.getFileById(id); if (!f.isTrashed()) return f; } catch (e) { if (!/not found|bulunamadı|no item/i.test(String(e))) throw e; } }
  const it = klasor_().getFilesByName('defter.json');
  while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) { props.setProperty('dosya', f.getId()); return f; } }
  return null;
}
function eskiler_() {
  let all = [];
  const it = klasor_().getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (/^cihaz-.*\.json$/.test(f.getName()) && !f.isTrashed()) try { all = all.concat(JSON.parse(f.getBlob().getDataAsString('UTF-8'))); } catch (e) {}
  }
  return all;
}
// Her günün ilk değişikliğinden önce tam kopya alır, son 30 kopyayı tutar.
function yedek_(file, props) {
  const day = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  if (props.getProperty('yedek') === day) return;
  const top = klasor_(), it = top.getFoldersByName('yedekler'), dir = it.hasNext() ? it.next() : top.createFolder('yedekler');
  file.makeCopy(day + '.json', dir);
  props.setProperty('yedek', day);
  const old = [], fs = dir.getFiles();
  while (fs.hasNext()) { const f = fs.next(); if (/^\d{4}-\d\d-\d\d\.json$/.test(f.getName())) old.push(f); }
  old.sort(function (a, b) { return a.getName() < b.getName() ? 1 : -1; }).slice(30).forEach(function (f) { f.setTrashed(true); });
}
