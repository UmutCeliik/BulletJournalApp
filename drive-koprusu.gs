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

/* ---- mail bildirimleri: yalnızca bu Google hesabının kendi adresine ---- */

// Bir kez elle çalıştırılır: izinleri ister, 10 dakikalık zamanlayıcıyı kurar, deneme maili atar.
function kur() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'postaci') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('postaci').timeBased().everyMinutes(10).create();
  gonder_('Defterin mail göndermeye hazır', '<p>Bağlantı çalışıyor. Defterinde Ayarlar sayfasından bildirimleri açabilirsin.</p>', {});
}

function postaci() {
  const props = PropertiesService.getScriptProperties(), file = dosya_(props); if (!file) return;
  const list = JSON.parse(file.getBlob().getDataAsString('UTF-8') || '[]'), db = {};
  list.forEach(function (r) { db[r.id] = r; });
  const m = db['set:mail']; if (!m || !m.on) return;
  const tz = m.tz || Session.getScriptTimeZone(), gun = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), s = Utilities.formatDate(new Date(), tz, 'HH:mm').split(':'), dk = +s[0] * 60 + +s[1];
  const tasi = !db['set:autoCarry'] || db['set:autoCarry'].on !== false;
  // defter bugün açılmadıysa günü gelen tekrarlar henüz yazılmamıştır; dosyayı değiştirmeden listeye ekle
  list.slice().forEach(function (q) {
    if (q.kind !== 'repeat' || q.deleted || q.paused || (q.since || q.start) > gun || db[q.id + '#' + gun] || !tekrar_(q, gun)) return;
    list.push({ id: q.id + '#' + gun, kind: 'entry', text: q.text, type: 'task', status: 'open', priority: q.priority, log: 'day:' + gun, rep: q.id, book: q.book, order: 0 });
  });
  const uygun = list.filter(function (r) {
    if (r.kind !== 'entry' || r.deleted || r.status !== 'open' || r.type === 'note') return false;
    if (r.wait && (!r.waitUntil || r.waitUntil > gun)) return false; // hâlâ cevap bekleniyor
    return !(m.books === 'is' && r.book !== 'is' || m.books === 'ozel' && r.book === 'is');
  });
  const acik = uygun.filter(function (r) {
    if (r.log.indexOf('day:') !== 0) return !!r.wait; // dönüş günü gelmiş
    const d = r.log.slice(4); return d === gun || !!r.wait || (r.type === 'task' && !r.rep && tasi && d < gun);
  }).sort(function (a, b) { return (b.priority ? 1 : 0) - (a.priority ? 1 : 0) || (a.order || 0) - (b.order || 0); });

  if (m.lead > 0) {
    let h = JSON.parse(props.getProperty('hatirlatilan') || '{}'); if (h.gun !== gun) h = { gun: gun, ids: [] };
    acik.forEach(function (r) {
      const t = saat_(r.text), kalan = t === null ? -1 : t - dk;
      if (r.log.slice(4) !== gun || kalan < 0 || kalan > m.lead || h.ids.indexOf(r.id) >= 0) return;
      gonder_(r.text, '<p style="font-size:18px"><b>' + kac_(r.text) + '</b></p><p>' + (kalan ? kalan + ' dakika kaldı.' : 'Şimdi başlıyor.') + '</p>', m);
      h.ids.push(r.id); props.setProperty('hatirlatilan', JSON.stringify(h));
    });
  }
  // Yaklaşan etkinlikler: her gün sabah saatinde, etkinlik başına bir mail
  const kala = m.days === undefined ? 3 : m.days, saat = m.hour >= 0 ? m.hour : 9;
  if (kala > 0 && dk >= saat * 60 && dk < saat * 60 + 240) {
    let y = JSON.parse(props.getProperty('yaklasan') || '{}'); if (y.gun !== gun) y = { gun: gun, ids: [] };
    if (!y.bitti) {
      uygun.filter(function (r) { return r.type === 'event' && r.log.indexOf('day:') === 0 && fark_(gun, r.log.slice(4)) >= 1 && fark_(gun, r.log.slice(4)) <= kala; })
        .sort(function (a, b) { return a.log < b.log ? -1 : a.log > b.log ? 1 : (saat_(a.text) || 0) - (saat_(b.text) || 0); })
        .forEach(function (r) {
          if (y.ids.indexOf(r.id) >= 0) return;
          const g = r.log.slice(4), n = fark_(gun, g) + ' gün kala';
          gonder_(n + ': ' + r.text, '<p style="font-size:18px"><b>' + kac_(r.text) + '</b></p><p>' + tarih_(g) + ', ' + n + '.</p>', m);
          y.ids.push(r.id); props.setProperty('yaklasan', JSON.stringify(y));
        });
      y.bitti = true; props.setProperty('yaklasan', JSON.stringify(y)); // gün içinde yeni yazılan için aynı gün mail atılmaz
    }
  }
  const vade = uygun.filter(function (r) { return r.type === 'task' && r.due && fark_(gun, r.due) <= 3 && acik.indexOf(r) < 0; });
  const vadeYaz = function (r) { if (!r.due) return ''; const n = fark_(gun, r.due); return n < 0 ? 'son tarihi ' + -n + ' gün geçti' : n === 0 ? 'son gün bugün' : n === 1 ? 'son gün yarın' : n < 8 ? 'son gün ' + tarih_(r.due) : ''; };

  // Akşam uyarısı: kapanmamış tekrarlar ve günün 3 işi
  const aksam = m.evening === undefined ? 20 : m.evening;
  if (aksam >= 0 && dk >= aksam * 60 && dk < aksam * 60 + 180 && props.getProperty('aksam') !== gun) {
    const kalanlar = acik.filter(function (r) { return r.type === 'task' && r.log === 'day:' + gun && (r.rep || r.top === gun); });
    if (kalanlar.length) gonder_('Akşam: ' + kalanlar.length + ' iş hâlâ açık', '<ul style="margin:0;padding-left:20px">' + kalanlar.map(function (r) { return '<li style="margin:0 0 6px">' + kac_(r.text) + (r.rep ? ' <span style="color:#656b82">tekrar</span>' : ' <span style="color:#656b82">günün 3 işinden</span>') + '</li>'; }).join('') + '</ul>' + (kalanlar.some(function (r) { return r.rep; }) ? '<p>Tekrarlar gün bitince yapılmadı olarak kaydedilir.</p>' : ''), m);
    props.setProperty('aksam', gun);
  }
  if (m.hour >= 0 && dk >= m.hour * 60 && dk < m.hour * 60 + 240 && props.getProperty('sabah') !== gun) {
    if (acik.length || vade.length) {
      const isler = acik.filter(function (r) { return r.type === 'task'; }), olay = acik.filter(function (r) { return r.type === 'event'; }).sort(function (a, b) { return (saat_(a.text) === null ? 1e4 : saat_(a.text)) - (saat_(b.text) === null ? 1e4 : saat_(b.text)); });
      const satir = function (r) {
        const yas = r.type === 'task' && r.created ? Math.floor((Date.now() - r.created) / 864e5) : 0;
        return '<li style="margin:0 0 6px">' + (r.priority ? '<b style="color:#cc2b47">*</b> ' : '') + kac_(r.text) + (yas > 1 ? ' <span style="color:#656b82">' + yas + ' gündür açık</span>' : '') + (vadeYaz(r) ? ' <span style="color:#cc2b47">' + vadeYaz(r) + '</span>' : '') + '</li>';
      };
      const blok = function (ad, l) { return l.length ? '<h3 style="margin:22px 0 8px;font-size:16px">' + ad + '</h3><ul style="margin:0;padding-left:20px">' + l.map(satir).join('') + '</ul>' : ''; };
      const defter = function (l, ad) { return m.books === 'ikisi' && l.some(function (r) { return r.book === 'is'; }) && l.some(function (r) { return r.book !== 'is'; })
        ? blok('Özel, ' + ad, l.filter(function (r) { return r.book !== 'is'; })) + blok('İş, ' + ad, l.filter(function (r) { return r.book === 'is'; })) : blok(ad.charAt(0).toUpperCase() + ad.slice(1), l); };
      gonder_('Bugün: ' + [isler.length ? isler.length + ' iş' : '', olay.length ? olay.length + ' etkinlik' : '', !acik.length ? 'son tarihi yaklaşan ' + vade.length + ' iş' : ''].filter(String).join(', '), defter(olay, 'etkinlikler') + defter(isler, 'açık işler') + defter(vade, 'son tarihi yaklaşanlar'), m);
    }
    props.setProperty('sabah', gun);
  }
}

function gonder_(konu, html, m) {
  const adres = Session.getEffectiveUser().getEmail();
  const link = /^https:\/\/[^"'<>\s]+$/.test(m.url || '') ? '<p style="margin-top:26px"><a href="' + m.url + '" style="color:#3152c8">Defteri aç</a></p>' : '';
  MailApp.sendEmail({ to: adres, subject: String(konu).slice(0, 200), name: 'Bullet Journal', htmlBody: '<div style="font:16px/1.5 Arial,sans-serif;color:#1c2140;max-width:560px">' + html + link + '</div>' });
  const lock = LockService.getScriptLock();
  try { lock.waitLock(25000); esitle_({ push: [{ id: 'set:mailDurum', kind: 'setting', updated: Date.now(), adres: adres, son: Date.now(), surum: 4 }] }); } finally { lock.releaseLock(); }
}
// core.js içindeki occurs ile aynı kural
function tekrar_(r, d) {
  if (d < r.start || (r.until && d > r.until)) return false;
  const a = gunNo_(r.start), n = gunNo_(d);
  if (r.unit === 'day') return (n - a) % r.every === 0;
  if (r.unit === 'week') return (Math.floor((n + 3) / 7) - Math.floor((a + 3) / 7)) % r.every === 0 && r.days.indexOf((n + 4) % 7) >= 0;
  const p = d.split('-').map(Number), s = r.start.split('-').map(Number);
  return ((p[0] - s[0]) * 12 + p[1] - s[1]) % r.every === 0 && p[2] === Math.min(s[2], new Date(Date.UTC(p[0], p[1], 0)).getUTCDate());
}
function gunNo_(g) { const p = g.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]) / 864e5; }
function fark_(a, b) { return gunNo_(b) - gunNo_(a); }
function tarih_(g) {
  const p = g.split('-').map(Number), ay = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'], ad = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  return p[2] + ' ' + ay[p[1] - 1] + ' ' + ad[new Date(gunNo_(g) * 864e5).getUTCDay()];
}
function saat_(t) { const m = String(t).match(/(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/); return m ? +m[1] * 60 + +m[2] : null; }
function kac_(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
