import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { Book, iso, parseLine, tagsOf, occurs, upcoming, describe, createdOf, closedOf, span } from '../core.js';
import { build } from '../araclar/mcp-birlestir.mjs';
import { fakeDrive } from './sahte-drive.mjs';
const eq = assert.equal, KEY = 'k'.repeat(40);
const mk = t => { const c = { t: new Date(t).getTime() }; const b = new Book([], () => c.t); b.at = t => { c.t = new Date(t).getTime(); b.settle(); }; return b; };
const page = (b, l) => b.log(l).map(r => `${r.text}=${r.status}`).join();
const add = (b, text, log, type) => { b.now = (f => () => f())(b.now); return b.apply({ op: 'add', text, log, type }); };

test('gün devri, giriş ve bitiş zamanı', () => {
  const b = mk('2026-12-22T09:14'); add(b, 'a', 'day:2026-12-22'); const x = add(b, 'b', 'day:2026-12-22'); add(b, 'n', 'day:2026-12-22', 'note');
  b.at('2026-12-22T11:32'); b.apply({ op: 'set', id: x.id, status: 'done' });
  eq(new Date(createdOf(x)).getHours(), 9); eq(span(closedOf(x) - createdOf(x)), '2 sa 18 dk');
  b.at('2026-12-28T08:00');
  eq(page(b, 'day:2026-12-22'), 'a=migrated,b=done,n=open'); eq(page(b, 'day:2026-12-28'), 'a=open'); eq(page(b, 'day:2026-12-25'), '');
  const c = b.log('day:2026-12-28')[0]; eq(createdOf(c), new Date('2026-12-22T09:14').getTime());
  b.at('2026-12-28T10:00'); b.apply({ op: 'set', id: c.id, status: 'done' }); eq(closedOf(c), b.now());
  b.apply({ op: 'set', id: c.id, status: 'open' }); eq(closedOf(c), 0);
  eq(b.chain(c.id).length, 2);
});
test('taşıma kapalı, ay ve gelecek', () => {
  let b = mk('2026-12-22T10:00'); add(b, 'a', 'day:2026-12-22'); b.apply({ op: 'autoCarry', on: false }); b.at('2026-12-23T10:00'); eq(page(b, 'day:2026-12-22'), 'a=open');
  b = mk('2026-12-22T10:00'); add(b, 'm', 'month:2026-12'); add(b, 'f', 'future:2027-01'); add(b, 'e', 'future:2027-01', 'event'); b.at('2027-01-01T08:00');
  eq(page(b, 'month:2027-01'), 'm=open,f=open,e=open');
});
test('elle taşıma ve ay değerlendirmesi', () => {
  const b = mk('2026-12-22T10:00'), a = add(b, 'a', 'day:2026-12-22'); add(b, 'z', 'month:2026-12');
  eq(b.review('2026-12').open.length, 2);
  const c = b.apply({ op: 'move', id: a.id, log: b.review('2026-12').target }); eq(a.status, 'scheduled'); eq(createdOf(c), createdOf(a));
  eq(b.review('2026-12').open.length, 1); assert.throws(() => b.apply({ op: 'move', id: a.id, log: 'day:2026-12-23' }));
  b.at('2027-01-02T09:00'); const v = b.review('2026-12'); eq(v.open.length, 2); eq(v.target, 'month:2027-01');
  assert.throws(() => b.apply({ op: 'add', text: 'x', log: 'day:2026-02-31' }));
});
test('iki cihaz: bitmiş iş geri gelmez', () => {
  const g = fakeDrive(KEY), a = mk('2026-12-22T10:00'), b = mk('2026-12-22T10:01');
  const sync = x => { const r = JSON.parse(g.post(JSON.stringify({ key: KEY, push: x.takeDirty() }))); assert.ok(!r.error, r.error); x.merge(r.records); };
  const x = add(a, 'x', 'day:2026-12-22'); add(b, 'y', 'day:2026-12-22'); for (const s of [a, b, a, b]) sync(s); eq(page(a, 'day:2026-12-22'), page(b, 'day:2026-12-22'));
  a.at('2026-12-22T23:00'); a.apply({ op: 'set', id: a.get(x.id).id, status: 'done' });
  b.at('2026-12-23T09:00'); eq(page(b, 'day:2026-12-23'), 'x=open,y=open');
  a.at('2026-12-23T09:05'); for (const s of [a, b, a, b, a]) sync(s);
  for (const s of [a, b]) { eq(page(s, 'day:2026-12-22'), 'x=done,y=migrated'); eq(page(s, 'day:2026-12-23'), 'y=open'); }
});
test('yorumlar işle birlikte taşınır, kapanınca durur', () => {
  const b = mk('2026-12-22T10:00'), a = add(b, 'PoC', 'day:2026-12-22'); b.apply({ op: 'comment', id: a.id, text: 'bir' });
  b.at('2026-12-23T09:00'); const c = b.log('day:2026-12-23')[0]; b.apply({ op: 'comment', id: c.id, text: 'iki' });
  const m = b.apply({ op: 'move', id: c.id, log: 'day:2026-12-24' }); b.apply({ op: 'comment', id: a.id, text: 'üç' });
  eq(b.comments(m).map(x => x.text).join(), 'bir,iki,üç');
  b.apply({ op: 'set', id: m.id, status: 'done' }); assert.throws(() => b.apply({ op: 'comment', id: m.id, text: 'geç' }), /kapanmış/); eq(b.comments(m).length, 3);
  b.apply({ op: 'set', id: m.id, status: 'open' }); b.apply({ op: 'comment', id: m.id, text: 'dört' }); eq(b.comments(a).length, 4);
});
test('alt işler', () => {
  const b = mk('2026-12-22T10:00'), a = add(b, 'PoC', 'day:2026-12-22'), x = b.apply({ op: 'comment', id: a.id, text: 'erişim', type: 'task' }), n = b.apply({ op: 'comment', id: a.id, text: 'not' });
  assert.throws(() => b.apply({ op: 'sub', id: n.id, status: 'done' })); b.at('2026-12-23T09:00'); b.apply({ op: 'sub', id: x.id, status: 'done' }); eq(x.closed, b.now());
  const c = b.log('day:2026-12-23')[0]; eq(c.text, 'PoC'); assert.deepEqual(b.subs(c), { all: 1, done: 1 }); eq(page(b, 'day:2026-12-23'), 'PoC=open'); // alt iş kendi başına taşınmaz
  b.apply({ op: 'sub', id: n.id, type: 'task' }); eq(b.subs(c).all, 2); b.apply({ op: 'sub', id: x.id, status: 'open' }); eq(x.closed, 0); b.apply({ op: 'sub', id: x.id, type: '' }); eq(b.subs(c).all, 1);
  b.apply({ op: 'set', id: c.id, status: 'done' }); assert.throws(() => b.apply({ op: 'sub', id: n.id, status: 'done' }), /Ana iş/);
});
const rep = (b, text, every, unit, start, x = {}) => b.apply({ op: 'repeat', text, every, unit, start, ...x });
test('tekrar: günü geçen yapılmadı olur, taşınmaz', () => {
  const b = mk('2026-12-25T10:00'), q = rep(b, 'ilaç', 2, 'day', '2026-12-25'), p = 'day:2026-12-'; eq(page(b, p + 25), 'ilaç=open');
  b.apply({ op: 'set', id: b.log(p + 25)[0].id, status: 'done' }); b.at('2026-12-27T23:59'); eq(page(b, p + 26), ''); eq(page(b, p + 27), 'ilaç=open');
  b.at('2026-12-31T08:00'); eq(page(b, p + 27), 'ilaç=failed'); eq(page(b, p + 29), 'ilaç=failed'); eq(page(b, p + 31), 'ilaç=open'); // defter günlerce kapalıydı
  const r = b.results(q); assert.deepEqual([r.done, r.failed, r.streak], [1, 2, 0]); const f = b.log(p + 27)[0]; eq(closedOf(f), new Date('2026-12-28T00:00').getTime());
  assert.throws(() => b.apply({ op: 'move', id: b.log(p + 31)[0].id, log: 'day:2027-01-01' })); b.apply({ op: 'set', id: f.id, status: 'done' }); b.apply({ op: 'set', id: b.log(p + 29)[0].id, status: 'cancelled' }); assert.deepEqual([b.results(q).failed, b.results(q).streak], [0, 2]);
  b.apply({ op: 'autoCarry', on: false }); b.at('2027-01-01T08:00'); eq(page(b, p + 31), 'ilaç=failed'); eq(b.review('2026-12').failed.length, 1); eq(b.review('2026-12').open.length, 0);
  b.apply({ op: 'set', id: b.log(p + 31)[0].id, status: 'done' }); b.apply({ op: 'set', id: b.log(p + 31)[0].id, status: 'open' }); eq(page(b, p + 31), 'ilaç=failed');
});
test('tekrar: aralıklar', () => {
  const q = o => ({ days: [], until: '', ...o });
  assert.deepEqual(upcoming(q({ every: 1, unit: 'month', start: '2026-12-31' }), '2026-12-25', 4), ['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
  assert.deepEqual(upcoming(q({ every: 2, unit: 'week', days: [1, 4], start: '2026-12-24' }), '2026-12-25', 3), ['2027-01-04', '2027-01-07', '2027-01-18']);
  assert.deepEqual(upcoming(q({ every: 12, unit: 'month', start: '2024-02-29' }), '2026-12-25', 2), ['2027-02-28', '2028-02-29']);
  assert.deepEqual(upcoming(q({ every: 3, unit: 'day', start: '2026-12-25', until: '2026-12-30' }), '2026-12-25', 9), ['2026-12-25', '2026-12-28']);
  eq(describe(q({ every: 1, unit: 'week', days: [4, 1], start: 'x' })), 'Her hafta Pazartesi ve Perşembe'); eq(describe(q({ every: 3, unit: 'month', start: '2026-12-05' })), '3 ayda bir, ayın 5. günü');
});
test('tekrar: düzenleme, duraklatma, silme geçmişe dokunmaz', () => {
  const b = mk('2026-12-20T10:00'), q = rep(b, 'su', 1, 'day', '2026-12-01'); eq(b.results(q).all.length, 1); // geçmişe yapılmadı yazmaz
  b.at('2026-12-22T10:00'); eq(b.results(q).failed, 2); b.apply({ op: 'repeat', id: q.id, text: 'su iç', every: 1, unit: 'week', days: [5], start: '2026-12-22' }); eq(page(b, 'day:2026-12-22'), ''); eq(page(b, 'day:2026-12-21'), 'su=failed');
  b.at('2026-12-25T10:00'); eq(page(b, 'day:2026-12-25'), 'su iç=open'); b.apply({ op: 'repeat', id: q.id, paused: true }); eq(page(b, 'day:2026-12-25'), '');
  b.at('2027-01-08T10:00'); eq(b.results(q).failed, 2); b.apply({ op: 'repeat', id: q.id, paused: false }); eq(page(b, 'day:2027-01-08'), 'su iç=open'); eq(page(b, 'day:2027-01-01'), '');
  b.apply({ op: 'delete', id: q.id }); eq(page(b, 'day:2027-01-08'), ''); b.apply({ op: 'restore', id: q.id }); eq(page(b, 'day:2027-01-08'), 'su iç=open'); b.apply({ op: 'book', id: q.id, to: 'is' }); eq(b.log('day:2027-01-08')[0].book, 'is');
  for (const o of [{ every: 0 }, { unit: 'x' }, { unit: 'week', days: [] }, { start: '2026-02-30' }, { until: '2020-01-01' }, { text: ' ' }]) assert.throws(() => rep(b, 'a', 1, 'day', '2027-01-08', o), JSON.stringify(o));
});
test('tekrar: iki cihazda tek kayıt, geç gelen "bitti" kazanır', () => {
  const g = fakeDrive(KEY), a = mk('2026-12-25T09:00'), b = mk('2026-12-25T09:00'), sync = x => x.merge(JSON.parse(g.post(JSON.stringify({ key: KEY, push: x.takeDirty() }))).records);
  const q = rep(a, 'spor', 1, 'day', '2026-12-25'); for (const s of [a, b, a]) sync(s); a.at('2026-12-25T20:00'); a.apply({ op: 'set', id: a.log('day:2026-12-25')[0].id, status: 'done' });
  b.at('2026-12-26T08:00'); eq(page(b, 'day:2026-12-25'), 'spor=failed'); a.at('2026-12-26T09:00'); for (const s of [b, a, b, a]) sync(s);
  for (const s of [a, b]) { eq(page(s, 'day:2026-12-25'), 'spor=done'); eq(page(s, 'day:2026-12-26'), 'spor=open'); } eq(b.results(q).all.length, 2);
});
test('tekrar: mail köprüsü aynı günleri bulur', () => {
  const g = fakeDrive(KEY), b = mk('2026-12-25T07:00'); rep(b, 'Rapor 15:00', 1, 'day', '2026-12-25'); b.apply({ op: 'mail', on: true }); g.post(JSON.stringify({ key: KEY, push: b.takeDirty() }));
  g.clock.day = '2026-12-27'; g.clock.time = '08:05'; g.run('postaci'); eq(g.mails[0].subject, 'Bugün: 1 iş'); assert.doesNotMatch(g.mails[0].htmlBody, /gündür/); g.clock.time = '14:40'; g.run('postaci'); eq(g.mails.length, 2);
  let s = 7; const rnd = n => (s = s * 48271 % 2147483647) % n;
  for (let i = 0; i < 400; i++) { const d = n => iso(new Date(Date.UTC(2026, 0, 1 + n, 12))), q = { every: 1 + rnd(5), unit: ['day', 'week', 'month'][rnd(3)], days: [rnd(7), rnd(7)], start: d(rnd(400)), until: rnd(3) ? '' : d(500) }, x = d(rnd(900)); eq(g.run(`tekrar_.bind(null, ${JSON.stringify(q)}, '${x}')`), occurs(q, x), JSON.stringify(q) + x); }
});
test('tekrar: yazarken anlama', () => { // 2026-12-25 cuma
  const T = '2026-12-25', f = x => { const p = parseLine(x, T, 'day:' + T); return p.repeat ? `${p.text}|${describe(p.repeat)}|${p.repeat.start}` : 'yok'; };
  for (const [i, w] of [['her gün ilaç al', 'İlaç al|Her gün|2026-12-25'], ['her pazartesi rapor gönder', 'Rapor gönder|Her hafta Pazartesi|2026-12-28'], ['çiçekleri sula 3 günde bir', 'Çiçekleri sula|3 günde bir|2026-12-25'],
    ["her ayın 5'i kira öde", 'Kira öde|Her ay, ayın 5. günü|2027-01-05'], ['her salı ve perşembe spor', 'Spor|Her hafta Salı ve Perşembe|2026-12-29'], ['2 haftada bir çarşamba toplantı notu', 'Toplantı notu|2 haftada bir Çarşamba|2026-12-30'],
    ['3 ayda bir filtre değiştir', 'Filtre değiştir|3 ayda bir, ayın 25. günü|2026-12-25'], ['her hafta içi 09:00 mailleri oku', '09:00 mailleri oku|Her hafta içi|2026-12-25'], ['yılda bir muayene', 'yok'], ['her yıl muayene', 'Muayene|Her yıl 25 Aralık|2026-12-25'],
    ['her günkü işler', 'yok'], ['her şeyi topla', 'yok'], ['her gün', 'yok'], ['- her gün fikir', 'yok']]) eq(f(i), w, i);
});
test('beklemede: listeden çıkar, günü gelince döner', () => {
  const b = mk('2026-12-22T10:00'), a = add(b, 'onay', 'day:2026-12-22'), z = add(b, 'süresiz', 'day:2026-12-22'); b.apply({ op: 'due', id: a.id, date: '2026-12-30' });
  b.apply({ op: 'wait', id: a.id, text: 'güvenlik ekibi', until: '2026-12-25' }); b.apply({ op: 'wait', id: z.id, text: '' }); eq(b.comments(a)[0].text, 'Beklemeye alındı: güvenlik ekibi');
  b.at('2026-12-24T09:00'); eq(page(b, 'day:2026-12-24'), ''); eq(a.status, 'open'); b.apply({ op: 'autoCarry', on: false });
  b.at('2026-12-27T09:00'); const c = b.log('day:2026-12-27')[0]; assert.deepEqual([c.text, c.back, c.due, !!c.wait, a.status], ['onay', 'güvenlik ekibi', '2026-12-30', false, 'migrated']); eq(b.log('day:2026-12-27').length, 1);
  const r = b.apply({ op: 'resume', id: z.id }); eq(r.log, 'day:2026-12-27'); eq(r.back, 'cevap bekleniyor'); assert.throws(() => b.apply({ op: 'wait', id: r.id, text: 'x', until: '2026-12-27' }));
  b.apply({ op: 'wait', id: r.id, text: 'x' }); b.apply({ op: 'set', id: r.id, status: 'done' }); eq(r.wait, '');
});
test('beklemede: eski cihaz işi geri getirmez', () => {
  const g = fakeDrive(KEY), a = mk('2026-12-22T10:00'), b = mk('2026-12-22T10:00'), sync = x => x.merge(JSON.parse(g.post(JSON.stringify({ key: KEY, push: x.takeDirty() }))).records);
  const r = add(a, 'x', 'day:2026-12-22'); for (const s of [a, b]) sync(s); a.at('2026-12-22T20:00'); a.apply({ op: 'wait', id: r.id, text: 'cevap', until: '2026-12-25' });
  b.at('2026-12-23T08:00'); a.at('2026-12-23T09:00'); for (const s of [b, a, b, a]) sync(s); for (const s of [a, b]) { eq(page(s, 'day:2026-12-23'), ''); eq(s.get(r.id).wait, 'cevap'); }
  a.at('2026-12-25T09:00'); b.at('2026-12-25T09:00'); for (const s of [a, b, a, b]) sync(s); for (const s of [a, b]) eq(page(s, 'day:2026-12-25'), 'x=open');
});
test('günün 3 işi ve odak', () => {
  const b = mk('2026-12-22T10:00'), l = 'day:2026-12-22', x = ['a', 'b', 'c', 'd'].map(t => add(b, t, l)); for (const i of [0, 1, 2]) b.apply({ op: 'top', id: x[i].id, on: true });
  assert.throws(() => b.apply({ op: 'top', id: x[3].id, on: true }), /dolu/); b.apply({ op: 'top', id: x[0].id, on: false }); b.apply({ op: 'top', id: add(b, 'ay', 'month:2026-12').id, on: true }); eq(b.tops('2026-12-22').length, 3); eq(page(b, l).split(',').length, 5);
  b.apply({ op: 'focus', id: x[1].id, mins: 25 }); b.at('2026-12-22T10:10'); b.apply({ op: 'focus', id: x[2].id, mins: 50 }); eq(b.focusMs(b.sessions(x[1])), 6e5); // yenisi eskisini durdurur
  b.at('2026-12-22T10:10:30'); b.apply({ op: 'unfocus' }); eq(b.sessions(x[2]).length, 0); // dakikadan kısa sayılmaz
  b.apply({ op: 'focus', id: x[2].id, mins: 50 }); b.at('2026-12-22T15:00'); eq(b.running(), undefined); eq(b.focusMs(b.sessions(x[2])), 50 * 6e4); // bilgisayar kapalı kalsa da süresinde biter
  b.apply({ op: 'focus', id: x[2].id, mins: 50 }); b.at('2026-12-22T15:20'); b.apply({ op: 'set', id: x[2].id, status: 'done' }); eq(b.focusMs(b.sessions(x[2])), 70 * 6e4);
  b.at('2026-12-23T09:00'); eq(b.tops('2026-12-23').length, 0); eq(b.focusMs(b.sessions(b.log('day:2026-12-23').find(r => r.text === 'b'))), 6e5); eq(b.focusMs(b.focusIn(new Date('2026-12-22T00:00').getTime(), new Date('2026-12-23T00:00').getTime())), 80 * 6e4);
});
test('hafta ve etiketler', () => {
  const b = mk('2026-12-22T10:00'), a = add(b, 'Kurulum #Vitrin', 'day:2026-12-22'), c = add(b, 'erişim', 'day:2026-12-22'); add(b, 'Sunum 10:00', 'day:2026-12-29', 'event'); b.apply({ op: 'comment', id: c.id, text: 'bkz #vitrin-poc ve #VITRIN' });
  b.apply({ op: 'wait', id: add(b, 'w', 'day:2026-12-22').id, text: 'Ali' }); b.apply({ op: 'set', id: a.id, status: 'done' }); b.at('2026-12-25T10:00'); const w = b.week('2026-12-21');
  assert.deepEqual([w.done.length, w.open.map(r => r.text), w.wait.length, w.next.length], [1, ['erişim'], 1, 1]); eq(b.week('2026-12-14').done.length, 0);
  const t = b.tags(); assert.deepEqual([...t.keys()].sort(), ['vitrin', 'vitrin-poc']); eq(t.get('vitrin').items.size, 2); assert.deepEqual(tagsOf('#1 a#b (#iş) #2026-plan'), ['iş', '2026-plan']);
});
test('son tarih anlama', () => { // 2026-12-22 salı
  const T = '2026-12-22', L = 'day:' + T;
  for (const [i, w] of [['raporu cumaya kadar bitir', 'Raporu bitir|2026-12-25|2026-12-22'], ['15 ocağa kadar vergi', 'Vergi|2027-01-15|2026-12-22'], ["5 ocak'a kadar form", 'Form|2027-01-05|2026-12-22'], ['yarın başla ay sonuna kadar taslak', 'Başla taslak|2026-12-31|2026-12-23'],
    ["ayın 5'ine kadar kira", 'Kira|2027-01-05|2026-12-22'], ['30.12’ye kadar teklif', 'Teklif|2026-12-30|2026-12-22'], ['pazartesi gününe kadar oku', 'Oku|2026-12-28|2026-12-22'], ['hafta sonuna kadar temizlik', 'Temizlik|2026-12-27|2026-12-22'],
    ['sonuna kadar izle', 'sonuna kadar izle|undefined|2026-12-22'], ['cumaya kadar', 'cumaya kadar|undefined|2026-12-22'], ["17:00'ye kadar bitir", "17:00'ye kadar bitir|undefined|2026-12-22"]]) { const p = parseLine(i, T, L); eq(`${p.text}|${p.due}|${p.log.slice(4)}`, w, i); }
});
test('mail: akşam uyarısı, bekleyen ve son tarih', () => {
  const g = fakeDrive(KEY), b = mk('2026-12-22T07:00'), l = 'day:2026-12-22'; rep(b, 'spor', 1, 'day', '2026-12-22'); const a = add(b, 'önemli', l); add(b, 'sıradan', l); b.apply({ op: 'top', id: a.id, on: true });
  b.apply({ op: 'wait', id: add(b, 'bekleyen', l).id, text: 'x', until: '2026-12-24' }); const d = add(b, 'teklif', 'month:2026-12'); b.apply({ op: 'due', id: d.id, date: '2026-12-23' }); b.apply({ op: 'mail', on: true });
  const sync = () => g.post(JSON.stringify({ key: KEY, push: b.takeDirty() })); sync(); g.clock.time = '08:05'; g.run('postaci'); assert.match(g.mails[0].htmlBody, /teklif.*son gün yarın/); assert.doesNotMatch(g.mails[0].htmlBody, /bekleyen/); eq(g.mails[0].subject, 'Bugün: 3 iş');
  g.clock.time = '19:50'; g.run('postaci'); eq(g.mails.length, 1); g.clock.time = '20:00'; g.run('postaci'); g.run('postaci'); eq(g.mails.length, 2); eq(g.mails[1].subject, 'Akşam: 2 iş hâlâ açık'); assert.doesNotMatch(g.mails[1].htmlBody, /sıradan/);
  g.clock.day = '2026-12-24'; g.clock.time = '08:00'; g.run('postaci'); assert.match(g.mails[2].htmlBody, /bekleyen/); b.apply({ op: 'mail', evening: -1 }); sync(); g.clock.time = '20:10'; g.run('postaci'); eq(g.mails.length, 3);
});
test('özel ve iş defteri ayrıdır', () => {
  const b = mk('2026-12-22T10:00'); b.space = 'ozel'; const o = add(b, 'ev', 'day:2026-12-22'); b.space = 'is'; add(b, 'poc', 'day:2026-12-22'); const k = b.apply({ op: 'addCollection', text: 'Müşteri' }); const m = add(b, 'madde', 'col:' + k.id);
  eq(page(b, 'day:2026-12-22'), 'poc=open'); b.at('2026-12-23T09:00'); eq(page(b, 'day:2026-12-23'), 'poc=open'); b.space = 'ozel'; eq(page(b, 'day:2026-12-23'), 'ev=open'); // görünmeyen defter de devreder
  const c = b.log('day:2026-12-23')[0]; b.apply({ op: 'comment', id: c.id, text: 'y' }); b.apply({ op: 'book', id: c.id, to: 'is' }); eq(page(b, 'day:2026-12-22'), ''); b.space = 'is'; eq(b.log('day:2026-12-23').length, 2); eq(b.comments(c).length, 1); eq(o.book, 'is');
  b.apply({ op: 'book', id: m.id, to: 'ozel' }); b.space = 'ozel'; eq(page(b, 'day:2026-12-23'), 'madde=open'); b.apply({ op: 'book', to: 'is' }); eq(b.all('entry').length, 0);
});
test('defter değişikliği eski kopyaya yenilmez', () => {
  const g = fakeDrive(KEY), a = mk('2026-12-22T10:00'), b = mk('2026-12-22T10:00'), sync = x => x.merge(JSON.parse(g.post(JSON.stringify({ key: KEY, push: x.takeDirty() }))).records);
  const r = add(a, 'x', 'day:2026-12-22'); for (const s of [a, b]) sync(s); a.at('2026-12-22T20:00'); a.apply({ op: 'book', id: r.id, to: 'is' });
  b.at('2026-12-23T08:00'); a.at('2026-12-23T09:00'); for (const s of [b, a, b, a, b, a]) sync(s);
  for (const s of [a, b]) { s.space = 'is'; eq(page(s, 'day:2026-12-23'), 'x=open'); s.space = 'ozel'; eq(page(s, 'day:2026-12-23'), ''); }
});
test('köprü: anahtar, eski defter, yedek', () => {
  const old = JSON.stringify([{ id: 'e1', kind: 'entry', updated: 1797930000000, order: 1797920000000, text: 'exe kaydı', type: 'task', status: 'done', log: 'day:2026-12-22' }]);
  const g = fakeDrive(KEY, { 'cihaz-abc.json': old, 'cihaz-yarim.json': '[{' }), post = o => JSON.parse(g.post(JSON.stringify(o)));
  eq(post({ key: 'yanlış' }).error, 'Anahtar yanlış');
  const r = post({ key: KEY }); eq(r.records[0].text, 'exe kaydı'); eq(closedOf(r.records[0]), 1797930000000); eq(createdOf(r.records[0]), 1797920000000);
  assert.deepEqual(post({ key: KEY, rev: r.rev }), { rev: r.rev });
  for (let i = 1; i <= 35; i++) { g.clock.day = `2027-01-${String(i).padStart(2, '0')}`; post({ key: KEY, push: [{ id: 'n', kind: 'entry', updated: i, text: 't' + i }] }); }
  eq(g.root.dirs[0].dirs[0].files.length, 30);
  const s = fakeDrive('__ANAHTAR__'.slice(0, 5)); assert.ok(JSON.parse(s.post(JSON.stringify({ key: '__ANA' }))).error);
});
test('mail: sabah özeti ve hatırlatma, birer kez', () => {
  const g = fakeDrive(KEY), b = mk('2026-12-22T07:00'), sync = () => { const r = JSON.parse(g.post(JSON.stringify({ key: KEY, push: b.takeDirty() }))); b.merge(r.records); };
  add(b, 'Fatura <b>öde</b>', 'day:2026-12-22'); add(b, 'Toplantı 15:00', 'day:2026-12-22', 'event'); add(b, 'fikir', 'day:2026-12-22', 'note'); add(b, 'yarınki', 'day:2026-12-23'); b.space = 'is'; add(b, 'Sunum', 'day:2026-12-22'); b.space = null; sync();
  g.run('postaci'); eq(g.mails.length, 0); // kapalıyken susar
  g.run('kur'); g.run('kur'); eq(g.triggers.length, 1); eq(g.mails.length, 2); sync(); eq(b.get('set:mailDurum').adres, 'ben@example.com'); g.mails.length = 0;
  b.apply({ op: 'mail', on: true, url: 'https://x.github.io/' }); sync();
  g.clock.time = '07:55'; g.run('postaci'); eq(g.mails.length, 0);
  g.clock.time = '08:05'; g.run('postaci'); g.run('postaci'); eq(g.mails.length, 1); eq(g.mails[0].subject, 'Bugün: 2 iş, 1 etkinlik'); eq(g.mails[0].to, 'ben@example.com');
  assert.match(g.mails[0].htmlBody, /Fatura &lt;b&gt;/); assert.doesNotMatch(g.mails[0].htmlBody, /fikir|yarınki/); assert.match(g.mails[0].htmlBody, /İş, açık işler/);
  g.clock.time = '14:25'; g.run('postaci'); eq(g.mails.length, 1); g.clock.time = '14:35'; g.run('postaci'); g.run('postaci'); eq(g.mails.length, 2); eq(g.mails[1].subject, 'Toplantı 15:00'); assert.match(g.mails[1].htmlBody, /25 dakika/);
  b.apply({ op: 'mail', books: 'is' }); sync(); g.clock.day = '2026-12-23'; g.clock.time = '08:00'; g.run('postaci'); eq(g.mails[2].subject, 'Bugün: 1 iş'); // uygulama açılmasa da dünkü iş gelir
  b.apply({ op: 'mail', on: false }); sync(); g.clock.day = '2026-12-24'; g.run('postaci'); eq(g.mails.length, 3);
});
test('mail: etkinliğe 3, 2, 1 gün kala', () => {
  const g = fakeDrive(KEY), b = mk('2026-12-28T07:00'), sync = () => { const r = JSON.parse(g.post(JSON.stringify({ key: KEY, push: b.takeDirty() }))); b.merge(r.records); }, subj = () => g.mails.splice(0).map(m => m.subject);
  const e = add(b, 'Diş hekimi 14:00', 'day:2027-01-02', 'event'); add(b, 'görev', 'day:2027-01-02'); add(b, 'uzak', 'day:2027-02-02', 'event'); b.apply({ op: 'mail', on: true, hour: -1 }); sync();
  const day = (d, t = '09:05') => { g.clock.day = d; g.clock.time = t; g.run('postaci'); g.run('postaci'); return subj(); };
  assert.deepEqual(day('2026-12-29'), []); assert.deepEqual(day('2026-12-30', '08:50'), []);
  assert.deepEqual(day('2026-12-30'), ['3 gün kala: Diş hekimi 14:00']); // ay ve yıl sınırını geçer
  add(b, 'sonradan', 'day:2027-01-01', 'event'); sync(); assert.deepEqual(day('2026-12-30', '10:00'), []);
  g.clock.day = '2026-12-31'; g.clock.time = '09:00'; g.run('postaci'); assert.match(g.mails[1].htmlBody, /2 Ocak Cumartesi, 2 gün kala/); assert.deepEqual(subj(), ['1 gün kala: sonradan', '2 gün kala: Diş hekimi 14:00']);
  assert.deepEqual(day('2027-01-01'), ['1 gün kala: Diş hekimi 14:00']); assert.deepEqual(day('2027-01-02'), []); assert.deepEqual(day('2027-01-02', '13:35'), ['Diş hekimi 14:00', 'görev'].slice(0, 1));
  b.apply({ op: 'mail', days: 0 }); sync(); assert.deepEqual(day('2027-02-01'), []); b.apply({ op: 'mail', days: 3 }); b.apply({ op: 'delete', id: e.id }); sync();
});
test('yazarken anlama', () => { // 2026-12-22 salı
  const T = '2026-12-22', L = 'day:' + T;
  for (const [i, w] of [['süt al', 'süt al|task|2026-12-22'], ['yarın 14:00 diş hekimi', '14:00 diş hekimi|event|2026-12-23'], ['raporu cuma günü gönder', 'Raporu gönder|task|2026-12-25'],
    ['pazar alışverişi yap', 'pazar alışverişi yap|task|2026-12-22'], ['annemi ara pazar', 'Annemi ara|task|2026-12-27'], ['15 ocak vergi', 'Vergi|task|2027-01-15'], ['kira 05.01', 'Kira|task|2027-01-05'],
    ['3 gün sonra su filtresi', 'Su filtresi|task|2026-12-25'], ['haftaya salı toplantı 10:30', 'Toplantı 10:30|event|2026-12-29'], ['öbür gün İzmir bileti', 'İzmir bileti|task|2026-12-24'],
    ["17:00'ye kadar raporu bitir", "17:00'ye kadar raporu bitir|task|2026-12-22"], ['• 14:00 çorbayı ısıt', '14:00 çorbayı ısıt|task|2026-12-22'], ['- yarın', 'yarın|note|2026-12-22'], ['sürüm 2.5 çıktı', 'sürüm 2.5 çıktı|task|2026-12-22'],
    ['31 şubat', '31 şubat|task|2026-12-22'], ['salı pazarına git', 'salı pazarına git|task|2026-12-22'], ['yarınki toplantı', 'yarınki toplantı|task|2026-12-22']]) {
    const p = parseLine(i, T, L); eq(`${p.text}|${p.type}|${p.log.slice(4)}`, w, i);
  }
  eq(parseLine('yarın al', T, 'col:x').log, 'col:x'); eq(parseLine('* o maç', T, L).priority, true);
});
test('Claude Code betiği', async () => {
  eq(readFileSync(new URL('../bullet-journal-mcp.mjs', import.meta.url), 'utf8'), build(), 'node araclar/mcp-birlestir.mjs çalıştır');
  const g = fakeDrive(KEY), srv = createServer((q, r) => { // Google gibi önce yönlendirir
    if (q.method === 'GET') return r.end(srv.last); let b = ''; q.on('data', d => b += d).on('end', () => { srv.last = g.post(b); r.writeHead(302, { location: '/son' }).end(); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const p = spawn('node', [new URL('../bullet-journal-mcp.mjs', import.meta.url).pathname, `http://127.0.0.1:${srv.address().port}/exec`, KEY]); let out = '';
  p.stdout.on('data', d => out += d);
  const c = (id, name, a) => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: a } });
  p.stdin.end([JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }), '{"jsonrpc":"2.0","method":"notifications/initialized"}', c(2, 'koleksiyonlar', { yeni_ad: 'Kitaplar' }), c(3, 'kayit_ekle', { metin: 'Dune', sayfa: 'koleksiyon:kitaplar', tur: 'not' }), c(4, 'kayit_ekle', { metin: 'İlacı al' }), c(5, 'ara', { metin: 'ilacı' }), c(6, 'aliskanlik_isaretle', { ad: 'Su' }), c(7, 'kayit_ekle', { metin: 'z', sayfa: 'koleksiyon:yok' })].join('\n') + '\n');
  await new Promise(r => p.on('close', r)); srv.close();
  const L = out.trim().split('\n').map(JSON.parse); eq(L.length, 7); assert.match(L[4].result.content[0].text, /"girildi": "\d{4}-/); eq(L[6].result.isError, true); eq(JSON.parse(L[1].result.content[0].text)[0], 'Kitaplar');
});
