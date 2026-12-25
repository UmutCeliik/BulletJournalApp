// Defterin çekirdeği: kayıtlar, taşıma kuralları, birleştirme, tarih anlama.
// Tarayıcı, Claude Code betiği ve testler aynı kodu kullanır.

export const MON = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
export const DAY = ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
export const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const D = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1, 12); };
export const addD = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); };
export const addM = (s, n) => { const d = D(s.slice(0, 7)); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
export const dayName = d => `${D(d).getDate()} ${MON[D(d).getMonth()]}`;
export const monName = m => `${MON[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
export const lower = s => s.toLocaleLowerCase('tr');
const EPOCH = 1e12; // eski sürümde sıra numarası aynı zamanda giriş anıydı

export const createdOf = r => r.created || (r.order > EPOCH ? r.order : 0);
export const closedOf = r => r.closed || (r.status && r.status !== 'open' && r.updated > EPOCH ? r.updated : 0);

/* etiketler: metindeki #kelime; büyük/küçük ve ı/i farkı gözetilmez */
const TAG = /(^|[\s(])#([\p{L}\p{N}_-]*\p{L}[\p{L}\p{N}_-]*)/gu;
export const tagKey = t => lower(t).replace(/ı/g, 'i');
export const tagsOf = t => [...String(t).matchAll(TAG)].map(m => m[2]);
export const tagSplit = t => { const out = []; let i = 0; for (const m of t.matchAll(TAG)) { const s = m.index + m[1].length; out.push([t.slice(i, s)], [t.slice(s, s + 1 + m[2].length), m[2]]); i = s + 1 + m[2].length; } out.push([t.slice(i)]); return out; };

export function span(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return '1 dk’dan kısa';
  if (m < 60) return m + ' dk';
  if (m < 1440) return Math.floor(m / 60) + ' sa' + (m % 60 ? ` ${m % 60} dk` : '');
  const h = Math.round(m / 60); return Math.floor(h / 24) + ' gün' + (h % 24 && h < 24 * 7 ? ` ${h % 24} sa` : '');
}

/* Yorum: kind comment, entry = işin ilk kaydının kimliği; iş taşınsa da yorumlar onunla kalır.
   type 'task' olan yorum alt iştir; status ve closed taşır.
   Defter: book 'is' ise iş defteri, yoksa özel defter. Yorum ve işaretler bağlı oldukları kaydın defterindedir.
   Bekleyen iş: wait (neyi bekliyor), waitUntil (geri döneceği gün), waitSince; back dönünce gösterilen not.
   due son tarih, top hangi günün 3 işinden biri olduğu. kind focus: odak oturumu (entry, start, mins, end).
   Kayıt alanları: id, kind (entry|comment|collection|habit|mark|setting), updated, deleted, order, text,
   type (task|event|note), status (open|done|migrated|scheduled|cancelled), priority,
   log (day:|month:|future:|col:), from, to, root, carry, auto, on, created (giriş anı), closed (bitiş/taşınma anı) */

/* ---- tekrarlayan işler ----
   Kural: kind 'repeat'; every + unit (day|week|month), start (ilk gün), days (hafta günleri, 0 pazar),
   until (son gün), since (bu günden önce üretme), paused. Günü gelince rep alanlı bir kayıt olarak sayfaya yazılır;
   gün bitince hâlâ açıksa status 'failed' olur ve taşınmaz. */
const dayNo = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
export function occurs(r, d) {
  if (d < r.start || (r.until && d > r.until)) return false;
  const a = dayNo(r.start), n = dayNo(d);
  if (r.unit === 'day') return (n - a) % r.every === 0;
  if (r.unit === 'week') return (Math.floor((n + 3) / 7) - Math.floor((a + 3) / 7)) % r.every === 0 && r.days.includes((n + 4) % 7);
  const [y, m, g] = d.split('-').map(Number), [y0, m0, g0] = r.start.split('-').map(Number);
  return ((y - y0) * 12 + m - m0) % r.every === 0 && g === Math.min(g0, new Date(Date.UTC(y, m, 0)).getUTCDate()); // 31'i olmayan ayda son gün
}
export function upcoming(r, from, n = 1) {
  const out = []; let d = from > r.start ? from : r.start;
  for (let i = 0; i < 366 * 12 && out.length < n && !(r.until && d > r.until); i++, d = addD(d, 1)) if (occurs(r, d)) out.push(d);
  return out;
}
const WEEK = [1, 2, 3, 4, 5, 6, 0];
export function describe(r) {
  const n = r.every;
  if (r.unit === 'day') return n === 1 ? 'Her gün' : `${n} günde bir`;
  if (r.unit === 'week') {
    const g = WEEK.filter(x => r.days.includes(x)), t = g.length === 7 ? 'her gün' : g.join() === '1,2,3,4,5' ? 'hafta içi' : g.join() === '6,0' ? 'hafta sonu' : g.map(x => DAY[x]).join(', ').replace(/, ([^,]*)$/, ' ve $1');
    if (n === 1 && /^ha/.test(t)) return 'Her ' + t; if (n === 1 && g.length === 7) return 'Her gün';
    return `${n === 1 ? 'Her hafta' : n + ' haftada bir'} ${t}`;
  }
  const g = +r.start.slice(8);
  return n % 12 === 0 ? `${n === 12 ? 'Her yıl' : n / 12 + ' yılda bir'} ${dayName(r.start)}` : `${n === 1 ? 'Her ay' : n + ' ayda bir'}, ayın ${g}. günü`;
}

const newer = (a, b) => a.updated !== b.updated ? a.updated > b.updated : canon(a) > canon(b);
const canon = r => JSON.stringify(Object.keys(r).sort().map(k => [k, r[k]]));
const rid = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

export class Book {
  constructor(records = [], now = Date.now) { this.now = now; this.db = new Map(records.map(r => [r.id, r])); this.dirty = new Set(); this.cache = new Map(); this.space = null; /* ozel | is | null: ikisi birden */ }
  get today() { return iso(new Date(this.now())); }
  get(id) { return this.db.get(id); }
  all(kind) { return this.raw(kind).filter(r => !this.space || (r.book === 'is') === (this.space === 'is')); }
  /* sonuç, bir sonraki değişikliğe kadar saklanır; dönen dizi değiştirilmemeli */
  raw(kind) {
    if (!this.cache.has(kind)) this.cache.set(kind, this.scan(kind));
    return this.cache.get(kind);
  }
  scan(kind) {
    return [...this.db.values()].filter(r => r.kind === kind && !r.deleted)
      .sort((a, b) => (a.order || 0) - (b.order || 0) || (a.id < b.id ? -1 : 1));
  }
  log(l) { return this.all('entry').filter(r => r.log === l); }
  mine(r) { if (this.space === 'is') r.book = 'is'; return r; }
  put(r) { this.cache.clear(); this.db.set(r.id, r); this.dirty.add(r.id); return r; }
  touch(r, sys) { this.cache.clear(); r.updated = sys ? r.updated + 1 : Math.max(this.now(), r.updated + 1); this.dirty.add(r.id); }
  takeDirty() { const d = [...this.dirty].map(id => this.db.get(id)); this.dirty.clear(); return d; }
  get autoCarry() { return this.db.get('set:autoCarry')?.on !== false; }

  /* dışarıdan gelenleri birleştirir; aynı kayıtta son değişiklik kalır */
  merge(list) {
    let n = 0;
    for (const r of list) {
      if (!r || !r.id || !r.kind) continue;
      const old = this.db.get(r.id);
      if (!old || newer(r, old)) { this.db.set(r.id, { ...r }); this.cache.clear(); this.dirty.add(r.id); n++; }
    }
    if (n) this.settle();
    return n;
  }
  settle() { this.reconcile(); this.rollover(); }

  /* Klasik taşıma: eskisi ">" olur, yenisi hedef sayfaya yazılır. Kimlik kök+hedef olduğundan
     iki cihaz aynı işi taşısa bile tek kopya oluşur. */
  carry(r, log) {
    const key = log.slice(log.indexOf(':') + 1), id = `${r.root || r.id}@${key}${log.startsWith('month:') ? 'm' : ''}`;
    if (id === r.id) return;
    const at = D(key).setHours(0, 0, 0, 0), c = this.db.get(id);
    if (!c) this.put({ id, kind: 'entry', updated: at, order: r.order, created: createdOf(r), text: r.text, type: r.type, status: 'open',
      priority: !!r.priority, log, from: r.id, root: r.root || r.id, carry: (r.carry || 0) + 1, auto: true, ...this.keep(r), ...(r.back ? { back: r.back } : {}) });
    else if (c.deleted || c.status === 'done' || c.status === 'cancelled') {
      Object.assign(c, { deleted: false, status: 'open', closed: 0, text: r.text, auto: false }); this.touch(c);
    }
    Object.assign(r, { status: 'migrated', to: id, closed: at }); this.touch(r, true);
  }
  /* günü gelen tekrarları yazar, günü geçip yapılmayanları işaretler (defter kapalıyken geçen günler dahil) */
  repeats() {
    const today = this.today, mid = d => D(d).setHours(0, 0, 0, 0);
    for (const q of this.raw('repeat')) {
      if (q.paused) continue;
      for (let d = q.since > q.start ? q.since : q.start; d <= today; d = addD(d, 1)) {
        const id = `${q.id}#${d}`; if (this.db.has(id) || !occurs(q, d)) continue;
        this.put({ id, kind: 'entry', updated: mid(d), order: mid(d), created: mid(d), text: q.text, type: 'task', status: 'open', priority: !!q.priority, log: 'day:' + d, rep: q.id, auto: true, ...(q.book ? { book: q.book } : {}) });
      }
    }
    for (const r of this.raw('entry')) if (r.rep && r.status === 'open' && r.log.slice(4) < today) { r.status = 'failed'; r.closed = mid(addD(r.log.slice(4), 1)); this.touch(r, true); }
  }
  /* bir tekrarın geçmişi: yapılan, yapılmayan, atlanan */
  results(q) {
    const all = this.raw('entry').filter(r => r.rep === q.id).sort((a, b) => a.log < b.log ? -1 : 1), n = s => all.filter(r => r.status === s).length;
    let streak = 0; for (let i = all.length - 1; i >= 0; i--) { if (all[i].status === 'done') streak++; else if (all[i].status === 'failed') break; }
    return { all, done: n('done'), failed: n('failed'), skipped: n('cancelled'), streak };
  }
  keep(r) { return { ...(r.book ? { book: r.book } : {}), ...(r.due ? { due: r.due } : {}) }; }
  unwait(r) { if (r.wait) Object.assign(r, { wait: '', waitUntil: '', waitSince: 0 }); }
  rollover() {
    this.repeats();
    for (const f of this.raw('focus')) if (!f.end && this.now() >= f.start + f.mins * 6e4) { f.end = f.start + f.mins * 6e4; this.touch(f, true); }
    // geri dönüş günü gelen bekleyen iş bugüne yazılır
    for (const r of this.raw('entry')) if (r.wait && r.status === 'open' && r.waitUntil && r.waitUntil <= this.today) {
      r.back = r.wait; this.unwait(r); if (r.log === 'day:' + this.today) this.touch(r, true); else this.carry(r, 'day:' + this.today);
    }
    if (!this.autoCarry) return;
    const today = this.today, month = today.slice(0, 7);
    for (const r of this.raw('entry')) {
      if (r.status !== 'open' || r.rep || r.wait) continue;
      const [k, key] = r.log.split(':');
      if (k === 'day' && key < today && r.type === 'task') this.carry(r, 'day:' + today);
      else if (k === 'month' && key < month && r.type === 'task') this.carry(r, 'month:' + month);
      else if (k === 'future' && key <= month) this.carry(r, 'month:' + (r.type === 'task' ? month : key));
    }
  }
  /* başka cihazda çoktan bitmiş işin burada otomatik oluşmuş kopyasını kaldırır */
  reconcile() {
    const shut = new Set();
    for (const r of this.db.values()) if (r.kind === 'entry' && !r.deleted && !r.auto && (r.status === 'done' || r.status === 'cancelled')) shut.add(r.root || r.id);
    for (const r of this.db.values()) if (r.kind === 'entry' && r.auto && !r.deleted && r.status === 'open' && (shut.has(r.root || r.id) || this.db.get(r.from)?.wait)) { r.deleted = true; this.touch(r, true); }
    for (const r of this.raw('entry')) { const q = r.rep && this.db.get(r.rep); if (q && (q.book || '') !== (r.book || '')) { r.book = q.book || ''; this.touch(r, true); } }
    // iş taşınırken başka cihazda defteri değiştiyse kopya kaynağını izler
    for (const r of this.raw('entry')) { const f = r.auto && this.db.get(r.from); if (f && (f.book || '') !== (r.book || '')) { r.book = f.book || ''; this.touch(r, true); } }
  }

  checkLog(l) {
    const [k, v] = String(l).split(':');
    if (k === 'day' && /^\d{4}-\d\d-\d\d$/.test(v) && iso(D(v)) === v) return;
    if ((k === 'month' || k === 'future') && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)) return;
    if (k === 'col' && this.db.get(v)?.kind === 'collection' && !this.db.get(v).deleted) return;
    throw new Error('Böyle bir sayfa yok: ' + l);
  }
  next(kind) { return Math.max(this.now(), ...[...this.db.values()].filter(r => r.kind === kind).map(r => (r.order || 0) + 1)); }
  need(id, kind) { const r = this.db.get(id); if (!r || (kind && r.kind !== kind)) throw new Error('Kayıt bulunamadı'); return r; }

  apply(o) {
    const now = this.now(), text = String(o.text ?? '').trim();
    const out = this[`op_${o.op}`]?.(o, text, now);
    if (!out) throw new Error('Bilinmeyen işlem');
    this.settle();
    return out;
  }
  op_add(o, text, now) {
    if (!text) throw new Error('Metin boş olamaz');
    if (!['task', 'event', 'note'].includes(o.type || 'task')) throw new Error('Geçersiz tür');
    this.checkLog(o.log);
    return this.put(this.mine({ id: rid(), kind: 'entry', updated: now, order: this.next('entry'), created: now, text, type: o.type || 'task', status: 'open', priority: !!o.priority, log: o.log, ...(o.due ? { due: this.day(o.due) } : {}) }));
  }
  op_set(o, text, now) {
    const r = this.need(o.id, 'entry');
    if (o.text !== undefined && !text) throw new Error('Metin boş olamaz');
    if (o.status !== undefined) {
      if (!['open', 'done', 'cancelled'].includes(o.status)) throw new Error('Geçersiz durum');
      if (r.status === 'migrated' || r.status === 'scheduled') throw new Error('Bu kayıt taşınmış, yeni sayfasındaki kopyasını değiştir');
      if (r.status !== o.status) { r.closed = o.status === 'open' ? 0 : now; r.created = createdOf(r); }
      r.status = o.status;
      if (o.status !== 'open') { this.unwait(r); this.stopFocus(this.first(r).id); }
    }
    if (o.text !== undefined) r.text = text;
    if (o.type !== undefined) { if (!['task', 'event', 'note'].includes(o.type)) throw new Error('Geçersiz tür'); r.type = o.type; }
    if (o.priority !== undefined) r.priority = !!o.priority;
    r.auto = false; this.touch(r); return r;
  }
  op_move(o, text, now) {
    const r = this.need(o.id, 'entry'); this.checkLog(o.log);
    if (r.deleted || r.status !== 'open') throw new Error('Yalnızca açık kayıtlar taşınabilir');
    if (r.rep) throw new Error('Tekrarlayan iş başka güne taşınmaz');
    if (r.log === o.log) return r;
    const [k, v] = o.log.split(':'); this.unwait(r);
    const c = this.put({ id: rid(), kind: 'entry', updated: now, order: this.next('entry'), created: createdOf(r), text: r.text, type: r.type, status: 'open', priority: !!r.priority, log: o.log, from: r.id, carry: (r.carry || 0) + 1, ...this.keep(r) });
    Object.assign(r, { status: k === 'future' || (k === 'month' && v > this.today.slice(0, 7)) ? 'scheduled' : 'migrated', to: c.id, closed: now, auto: false });
    this.touch(r); return c;
  }
  day(d) { try { this.checkLog('day:' + d); } catch { throw new Error('Tarihi kontrol et'); } return d; }
  task(id) { const r = this.need(id, 'entry'); if (r.type !== 'task' || r.deleted || r.status !== 'open') throw new Error('Yalnızca açık işlerde olur'); return r; }
  op_wait(o, text, now) {
    const r = this.task(o.id); if (r.rep) throw new Error('Tekrarlayan iş beklemeye alınmaz');
    if (o.until && this.day(o.until) <= this.today) throw new Error('Geri dönüş günü bugünden sonra olmalı');
    this.op_comment({ id: r.id }, 'Beklemeye alındı: ' + (text || 'cevap bekleniyor'), now);
    Object.assign(r, { wait: text || 'cevap bekleniyor', waitUntil: o.until || '', waitSince: now, back: '', top: '', auto: false });
    this.stopFocus(this.first(r).id); this.touch(r); return r;
  }
  op_resume(o, text, now) {
    const r = this.task(o.id), back = r.wait; if (!back) return r;
    this.unwait(r); r.auto = false; this.touch(r);
    const c = r.log === 'day:' + this.today ? r : this.op_move({ id: r.id, log: 'day:' + this.today }, '', now);
    c.back = back; this.touch(c); return c;
  }
  op_due(o) { const r = this.task(o.id); if (r.rep) throw new Error('Tekrarlayan işin son tarihi kendi günüdür'); r.due = o.date ? this.day(o.date) : ''; r.auto = false; this.touch(r); return r; }
  tops(d, book) { return this.raw('entry').filter(r => r.top === d && r.log === 'day:' + d && r.status !== 'migrated' && r.status !== 'scheduled' && (r.book === 'is') === (book === 'is')); }
  op_top(o, text, now) {
    let r = this.need(o.id, 'entry'); if (!o.on) { r.top = ''; this.touch(r); return r; }
    r = this.task(o.id); if (r.top === this.today && r.log === 'day:' + this.today) return r;
    if (this.tops(this.today, r.book).length >= 3) throw new Error('Günün 3 işi dolu, önce birini çıkar');
    if (r.wait) r = this.op_resume({ id: r.id }, '', now);
    if (r.log !== 'day:' + this.today) r = this.op_move({ id: r.id, log: 'day:' + this.today }, '', now);
    r.top = this.today; r.auto = false; this.touch(r); return r;
  }
  /* odak oturumu: aynı anda tek oturum; süresi dolunca kendiliğinden biter */
  running() { return this.raw('focus').find(f => !f.end); }
  stopFocus(entry) {
    for (const f of this.raw('focus').filter(f => !f.end && (!entry || f.entry === entry))) {
      f.end = Math.min(this.now(), f.start + f.mins * 6e4); if (f.end - f.start < 6e4) f.deleted = true; this.touch(f);
    }
  }
  op_focus(o, text, now) {
    const r = this.task(o.id), mins = Math.floor(+o.mins); if (!(mins >= 1 && mins <= 240)) throw new Error('Süre 1 ile 240 dakika arasında olmalı');
    this.stopFocus(); return this.put({ id: rid(), kind: 'focus', updated: now, entry: this.first(r).id, start: now, mins, end: 0 });
  }
  op_unfocus() { this.stopFocus(); return { ok: true }; }
  sessions(r) { const root = this.first(r).id; return this.raw('focus').filter(f => f.entry === root); }
  focusMs(list) { return list.reduce((t, f) => t + ((f.end || Math.min(this.now(), f.start + f.mins * 6e4)) - f.start), 0); }
  /* bu defterde verilen aralıkta başlayan oturumlar */
  focusIn(a, b) { return this.raw('focus').filter(f => f.start >= a && f.start < b && (!this.space || (this.db.get(f.entry)?.book === 'is') === (this.space === 'is'))); }
  /* pazartesiyle başlayan haftanın özeti */
  week(mon) {
    const a = D(mon).setHours(0, 0, 0, 0), end = addD(mon, 7), b = D(end).setHours(0, 0, 0, 0), t = this.today, now = t >= mon && t < end;
    const tasks = this.all('entry').filter(r => r.type === 'task'), open = tasks.filter(r => r.status === 'open' && !r.rep);
    return { now, from: mon, to: addD(mon, 6), done: tasks.filter(r => r.status === 'done' && closedOf(r) >= a && closedOf(r) < b).sort((x, y) => closedOf(x) - closedOf(y)),
      failed: tasks.filter(r => r.status === 'failed' && r.log.slice(4) >= mon && r.log.slice(4) < end), focus: this.focusMs(this.focusIn(a, b)),
      open: now ? open.filter(r => !r.wait && r.log.startsWith('day:') && r.log.slice(4) <= t).sort((x, y) => (y.carry || 0) - (x.carry || 0)) : [], wait: now ? open.filter(r => r.wait) : [],
      next: this.all('entry').filter(r => r.status === 'open' && !r.wait && ((r.type === 'event' && r.log >= 'day:' + end && r.log < 'day:' + addD(end, 7)) || (r.type === 'task' && r.due >= end && r.due < addD(end, 7)))).sort((x, y) => (x.due || x.log.slice(4)) < (y.due || y.log.slice(4)) ? -1 : 1) };
  }
  /* etiket → kayıtlar; yorumlardaki etiket de işi bulur */
  tags() {
    const last = new Map(), out = new Map(), add = (t, r) => { const k = tagKey(t); if (!out.has(k)) out.set(k, { name: t, items: new Set() }); out.get(k).items.add(r); };
    for (const r of this.all('entry')) {
      if (r.status === 'migrated' || r.status === 'scheduled') continue;
      if (r.log.startsWith('col:') && (!this.db.get(r.log.slice(4)) || this.db.get(r.log.slice(4)).deleted)) continue;
      last.set(this.first(r).id, r); tagsOf(r.text).forEach(t => add(t, r));
    }
    for (const c of this.raw('comment')) if (last.has(c.entry)) tagsOf(c.text).forEach(t => add(t, last.get(c.entry)));
    return out;
  }
  op_delete(o) { const r = this.need(o.id); r.deleted = true; r.auto = false; this.touch(r); if (r.kind === 'repeat') this.fitToday(r); return r; }
  op_restore(o) { const r = this.need(o.id); r.deleted = false; r.auto = false; this.touch(r); if (r.kind === 'repeat') { r.since = this.today; this.fitToday(r); } return r; }
  /* kural ekler ya da değiştirir; değişiklik geçmişi etkilemez */
  op_repeat(o, text, now) {
    const old = o.id ? this.need(o.id, 'repeat') : null, day = d => { try { this.checkLog('day:' + d); } catch { throw new Error('Tarihi kontrol et'); } return d; };
    if (o.paused !== undefined && old) { old.paused = !!o.paused; if (!old.paused) old.since = this.today; this.touch(old); this.fitToday(old); return old; }
    const v = { text, every: Math.floor(+o.every), unit: o.unit, start: day(o.start), until: o.until ? day(o.until) : '', days: o.unit === 'week' ? [...new Set((o.days || []).map(Number))].filter(d => d >= 0 && d <= 6).sort() : [], priority: !!o.priority };
    if (!text) throw new Error('Ne tekrarlanacak, yaz');
    if (!(v.every >= 1 && v.every <= 999)) throw new Error('Aralık 1 ile 999 arasında olmalı');
    if (!['day', 'week', 'month'].includes(v.unit)) throw new Error('Geçersiz aralık');
    if (v.unit === 'week' && !v.days.length) throw new Error('En az bir gün seç');
    if (v.until && v.until < v.start) throw new Error('Bitiş, başlangıçtan önce olamaz');
    const r = old || this.mine({ id: rid(), kind: 'repeat', updated: now, order: this.next('repeat'), created: now });
    Object.assign(r, v, { since: this.today }); if (old) this.touch(r); else this.put(r);
    this.fitToday(r); return r;
  }
  /* bugünün dokunulmamış satırını kuralın yeni hâline uydurur */
  fitToday(q) {
    const r = this.db.get(`${q.id}#${this.today}`); if (!r || !r.auto || r.status !== 'open') return;
    const on = !q.deleted && !q.paused && occurs(q, this.today);
    if (!!r.deleted !== !on || r.text !== q.text || !!r.priority !== !!q.priority) { r.deleted = !on; r.text = q.text; r.priority = !!q.priority; this.touch(r); }
  }
  op_addCollection(o, text, now) { return this.named('collection', text, now); }
  op_addHabit(o, text, now) { return this.named('habit', text, now); }
  named(kind, text, now) { if (!text) throw new Error('Ad boş olamaz'); return this.put(this.mine({ id: rid(), kind, updated: now, order: this.next(kind), created: now, text })); }
  op_rename(o, text) { const r = this.need(o.id); if (!text) throw new Error('Ad boş olamaz'); r.text = text; this.touch(r); return r; }
  op_comment(o, text, now) {
    const c = this.chain(this.need(o.id, 'entry').id), last = c[c.length - 1];
    if (!text) throw new Error('Yorum boş olamaz');
    if (last.status !== 'open') throw new Error('Bu iş kapanmış, yorum eklemek için yeniden aç');
    return this.put({ id: rid(), kind: 'comment', updated: now, order: this.next('comment'), created: now, text, entry: c[0].id, ...(o.type === 'task' ? { type: 'task', status: 'open' } : {}) });
  }
  /* alt işi kapatır/açar ya da yorumla alt iş arasında çevirir */
  op_sub(o, text, now) {
    const r = this.need(o.id, 'comment'), c = this.chain(r.entry);
    if (c[c.length - 1]?.status !== 'open') throw new Error('Ana iş kapanmış, değiştirmek için yeniden aç');
    if (o.type !== undefined) Object.assign(r, o.type === 'task' ? { type: 'task', status: r.status || 'open' } : { type: '', status: '', closed: 0 });
    if (o.status !== undefined) {
      if (r.type !== 'task' || !['open', 'done'].includes(o.status)) throw new Error('Geçersiz durum');
      if (r.status !== o.status) r.closed = o.status === 'done' ? now : 0;
      r.status = o.status;
    }
    this.touch(r); return r;
  }
  subs(r) { const s = this.comments(r).filter(c => c.type === 'task'); return { all: s.length, done: s.filter(c => c.status === 'done').length }; }
  /* kaydı tüm geçmişiyle, koleksiyonu içindekilerle, id yoksa defterdeki her şeyi diğer deftere aktarır */
  op_book(o) {
    const to = o.to === 'is' ? 'is' : '', set = r => { if ((r.book || '') !== to) { r.book = to; this.touch(r); } };
    if (!o.id) { for (const r of this.db.values()) if (/^(entry|collection|habit|repeat)$/.test(r.kind) && !!r.book !== !!to) set(r); return { all: true }; }
    const r = this.need(o.id); set(r);
    if (r.kind === 'repeat') for (const e of this.raw('entry')) if (e.rep === r.id) set(e);
    if (r.kind === 'collection') for (const e of this.raw('entry')) if (e.log === 'col:' + r.id) set(e);
    if (r.kind === 'entry') {
      const c = this.chain(r.id); c.forEach(x => { if (!x.log.startsWith('col:')) set(x); });
      if (r.log.startsWith('col:')) { r.log = 'day:' + this.today; r.auto = false; this.touch(r); } // koleksiyonu öteki defterde kaldı
    }
    return r;
  }
  op_mark(o) {
    this.need(o.id, 'habit'); this.checkLog('day:' + o.date);
    const id = o.id + '|' + o.date, r = this.db.get(id) || { id, kind: 'mark', updated: 0 };
    r.on = !!o.on; this.put(r); this.touch(r); return r;
  }
  op_mail(o) {
    const id = 'set:mail', r = this.db.get(id) || { id, kind: 'setting', updated: 0, on: false, hour: 8, lead: 30, days: 3, evening: 20, books: 'ikisi' };
    for (const k of ['on', 'hour', 'lead', 'days', 'evening', 'books', 'tz', 'url']) if (o[k] !== undefined) r[k] = o[k];
    this.put(r); this.touch(r); return r;
  }
  op_autoCarry(o) { const id = 'set:autoCarry', r = this.db.get(id) || { id, kind: 'setting', updated: 0 }; r.on = !!o.on; this.put(r); this.touch(r); return r; }

  comments(r) { const root = this.first(r).id; return this.raw('comment').filter(c => c.entry === root); }
  first(r) { const seen = new Set(); while (r.from && this.db.get(r.from) && !seen.has(r.id)) { seen.add(r.id); r = this.db.get(r.from); } return r; }
  /* bir işin ilk girişinden bugüne tüm durakları */
  chain(id) {
    let r = this.db.get(id) && this.first(this.db.get(id)); const seen = new Set(), out = [];
    while (r && !seen.has(r.id)) { seen.add(r.id); out.push(r); r = r.to && this.db.get(r.to); }
    return out;
  }
  /* bir ayın işlerini, taşındıkları son yere kadar izleyip toplar */
  review(m) {
    const now = this.today.slice(0, 7), next = m >= now ? addM(m, 1) : now, open = new Map();
    const mine = this.all('entry').filter(r => r.type === 'task' && (r.log.startsWith('day:' + m) || r.log === 'month:' + m));
    for (const s of mine) {
      const c = this.chain(s.id), r = c[c.length - 1];
      if (!r || r.deleted || r.rep || r.wait || r.status !== 'open' || /^(col|future):/.test(r.log)) continue;
      if (r.log.startsWith('day:') && r.log.slice(4) > this.today && r.log.slice(4, 11) > m) continue;
      open.set(r.id, r);
    }
    const done = mine.filter(r => r.status === 'done'), marks = this.raw('mark').filter(k => k.on && k.id.split('|')[1].startsWith(m)).map(k => k.id.split('|')[0]);
    const took = done.filter(r => !r.rep).map(r => closedOf(r) - createdOf(r)).filter(t => t >= 0).sort((a, b) => a - b);
    return { target: (next > now ? 'future:' : 'month:') + next, open: [...open.values()].sort((a, b) => (b.carry || 0) - (a.carry || 0)), done,
      dropped: mine.filter(r => r.status === 'cancelled'), failed: mine.filter(r => r.status === 'failed'), median: took.length ? took[took.length >> 1] : null,
      habits: this.all('habit').map(h => ({ text: h.text, n: marks.filter(x => x === h.id).length })).filter(h => h.n) };
  }
}

/* ---- yazarken anlama: "* yarın 14:00 diş hekimi" ---- */
const TOK = 'a-zçğıöşüâîû0-9';
export function parseLine(input, today, log, type0 = 'task') {
  let text = input.trim(), type = type0, marked = type0 !== 'task', priority = false, m;
  while ((m = text.match(/^([*\-–•oO])\s+(?=\S)/))) {
    if (m[1] === '*') priority = true; else { type = m[1] === '•' ? 'task' : /o/i.test(m[1]) ? 'event' : 'note'; marked = true; }
    text = text.slice(m[0].length); if (m[1] !== '*') break;
  }
  const plain = { text, type, priority, log, smart: false };
  if (log.startsWith('col:')) return plain;
  const dl = type === 'task' ? readDue(lower(text), today) : null, due = dl ? dl.due : '';
  if (dl) text = (text.slice(0, dl.cut[0]) + ' ' + text.slice(dl.cut[1])).replace(/\s+/g, ' ').trim();
  const low = lower(text); let day = null, cut = null;
  const tryRe = (re, f) => {
    if (day) return; const x = low.match(re); if (!x) return;
    const d = f(x); if (!d) return; day = d; const i = x.index + x[1].length; cut = [i, x.index + x[0].length];
  };
  const S = `(^|[^${TOK}])`, E = `(?![${TOK}'’])`, wd = 'pazartesi|salı|çarşamba|perşembe|cumartesi|cuma|pazar';
  const nextWd = (w, extra = 0) => { const t = DAY.findIndex(x => lower(x) === w), n = (t - D(today).getDay() + 7) % 7 || 7; return addD(today, n + extra); };
  const thisWeekStart = addD(today, -((D(today).getDay() + 6) % 7));
  const valid = (y, mo, d) => { const s = `${y}-${pad(mo)}-${pad(d)}`; return mo >= 1 && mo <= 12 && d >= 1 && iso(D(s)) === s ? s : null; };
  const near = (mo, d) => { const y = +today.slice(0, 4), s = valid(y, mo, d); return s && s >= today ? s : valid(y + 1, mo, d); };
  tryRe(new RegExp(`${S}(öbür gün|ertesi gün|yarın|bugün)${E}`), x => addD(today, x[2] === 'bugün' ? 0 : x[2] === 'yarın' || x[2] === 'ertesi gün' ? 1 : 2));
  tryRe(new RegExp(`${S}(\\d{1,3}) (gün|hafta) sonra${E}`), x => addD(today, x[2] * (x[3] === 'hafta' ? 7 : 1)));
  tryRe(new RegExp(`${S}haftaya (${wd})(?: günü)?${E}`), x => addD(thisWeekStart, 7 + (DAY.findIndex(d => lower(d) === x[2]) + 6) % 7));
  tryRe(new RegExp(`${S}haftaya${E}`), () => addD(today, 7));
  tryRe(new RegExp(`${S}(\\d{1,2}) (${MON.map(lower).join('|')})(?: (20\\d\\d))?${E}`), x => { const mo = MON.findIndex(y => lower(y) === x[3]) + 1; return x[4] ? valid(+x[4], mo, +x[2]) : near(mo, +x[2]); });
  tryRe(new RegExp(`${S}(\\d{1,2})\\.(\\d{1,2})(?:\\.(20\\d\\d))?${E}(?!\\.)`), x => x[4] ? valid(+x[4], +x[3], +x[2]) : (/^\d\d$/.test(x[3]) ? near(+x[3], +x[2]) : null));
  tryRe(new RegExp(`${S}(${wd}) günü${E}`), x => nextWd(x[2]));
  // tek başına gün adı yalnızca sonda ya da saatten önceyse tarih sayılır ("pazar alışverişi" değil)
  tryRe(new RegExp(`${S}(${wd})(?=\\s*$|\\s+\\d{1,2}:\\d\\d)`), x => nextWd(x[2]));
  const rep = !due && readRepeat(low, today, log, S, E, wd);
  if (rep && type !== 'event' && type !== 'note') {
    const t = (text.slice(0, rep.cut[0]) + ' ' + text.slice(rep.cut[1])).replace(/\s+/g, ' ').trim();
    if (t) return { text: t.charAt(0).toLocaleUpperCase('tr') + t.slice(1), type, priority, log, smart: true, literal: plain, repeat: rep.rule };
  }
  const time = (low.match(/(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)(?![\d'’])/) || []);
  if (cut) { const t = (text.slice(0, cut[0]) + ' ' + text.slice(cut[1])).replace(/\s+/g, ' ').trim(); if (t) text = t.charAt(0).toLocaleUpperCase('tr') + t.slice(1); else day = null; }
  if (time[0] && !marked && !due) type = 'event';
  if (due) text = text.charAt(0).toLocaleUpperCase('tr') + text.slice(1);
  const to = day ? 'day:' + day : log, smart = !!due || (day && to !== log) || type !== plain.type;
  return smart ? { text, type, priority, log: to, smart: true, literal: plain, ...(due ? { due } : {}) } : { ...plain, text: day ? text : plain.text };
}
/* "cumaya kadar", "25 aralığa kadar", "ay sonuna kadar" → son tarih */
function readDue(low, today) {
  const S = `(^|[^${TOK}])`, wd = ['pazara', 'pazartesiye', 'salıya', 'çarşambaya', 'perşembeye', 'cumaya', 'cumartesiye'], md = ['ocağa', 'şubata', 'marta', 'nisana', 'mayısa', 'hazirana', 'temmuza', 'ağustosa', 'eylüle', 'ekime', 'kasıma', 'aralığa'];
  const ok = (y, m, d) => { const s = `${y}-${pad(m)}-${pad(d)}`; return m >= 1 && m <= 12 && d >= 1 && iso(D(s)) === s ? s : null; }, near = (m, d) => { const y = +today.slice(0, 4), s = ok(y, m, d); return s && s >= today ? s : ok(y + 1, m, d); };
  const next = i => addD(today, (i - D(today).getDay() + 7) % 7 || 7), last = m => addD(addM(m, 1) + '-01', -1);
  const rules = [
    [`(bugüne|yarına|haftaya|hafta sonuna|ay sonuna)`, x => ({ bugüne: today, yarına: addD(today, 1), haftaya: addD(today, 7), 'hafta sonuna': addD(today, (7 - D(today).getDay()) % 7), 'ay sonuna': last(today.slice(0, 7)) })[x[2]]],
    [`(${wd.join('|')})`, x => next(wd.indexOf(x[2]))], [`(${DAY.map(lower).sort((a, b) => b.length - a.length).join('|')}) gününe`, x => next(DAY.findIndex(d => lower(d) === x[2]))],
    [`(\\d{1,2}) (${md.join('|')})`, x => near(md.indexOf(x[3]) + 1, +x[2])], [`(\\d{1,2}) (${MON.map(lower).join('|')})[’'][a-zçğıöşü]+`, x => near(MON.findIndex(m => lower(m) === x[3]) + 1, +x[2])],
    [`(\\d{1,2})\\.(\\d{2})(?:\\.(20\\d\\d))?(?:[’'][a-zçğıöşü]+)?`, x => x[4] ? ok(+x[4], +x[3], +x[2]) : near(+x[3], +x[2])],
    [`ayın (\\d{1,2})[’'][a-zçğıöşü]+`, x => { const m = today.slice(0, 7), s = ok(+m.slice(0, 4), +m.slice(5), +x[2]); if (s && s >= today) return s; const n = addM(m, 1); return ok(+n.slice(0, 4), +n.slice(5), +x[2]); }],
  ];
  for (const [re, f] of rules) {
    const x = low.match(new RegExp(`${S}${re} kadar(?![${TOK}'’])`)), due = x && f(x), i = x && x.index + x[1].length, cut = x && [i, x.index + x[0].length];
    if (due && (low.slice(0, cut[0]) + low.slice(cut[1])).trim()) return { due, cut };
  }
  return null;
}
/* "her pazartesi", "2 günde bir", "her ayın 5'i", "3 ayda bir" */
function readRepeat(low, today, log, S, E, wd) {
  const from = log.startsWith('day:') && log.slice(4) > today ? log.slice(4) : today, idx = w => DAY.findIndex(d => lower(d) === w);
  const first = f => { let d = from; for (let i = 0; i < 800; i++, d = addD(d, 1)) if (f(d)) return d; return from; };
  const all = [1, 2, 3, 4, 5, 6, 0], wdOf = d => D(d).getDay(), list = `(?:${wd})(?:(?:\\s*,\\s*|\\s+ve\\s+)(?:${wd}))*`;
  const wk = (every, days) => ({ every, unit: 'week', days, start: first(d => days.includes(wdOf(d))) });
  const names = s => [...s.matchAll(new RegExp(wd, 'g'))].map(m => idx(m[0]));
  const rules = [
    [`(\\d{1,3}) haftada bir (${list})(?: günü| günleri)?`, x => wk(+x[2], names(x[3]))],
    [`(?:her )?(\\d{1,3}) (gün|hafta|ay|yıl)(?:de|da) bir`, x => { const n = +x[2]; return n < 1 ? null : x[3] === 'gün' ? { every: n, unit: 'day', days: [], start: from } : x[3] === 'hafta' ? wk(n, [wdOf(from)]) : { every: n * (x[3] === 'yıl' ? 12 : 1), unit: 'month', days: [], start: from }; }],
    [`(?:her )?hafta içi(?: her gün)?`, x => /her/.test(x[0]) ? wk(1, all.slice(0, 5)) : null],
    [`her hafta sonu`, () => wk(1, [6, 0])],
    [`her (?:hafta )?(${list})(?: günü| günleri)?`, x => wk(1, names(x[2]))],
    [`her ayın (\\d{1,2})(?:[’'][a-zçğıöşü]+)?(?: günü)?`, x => +x[2] >= 1 && +x[2] <= 31 ? { every: 1, unit: 'month', days: [], start: first(d => +d.slice(8) === +x[2]) } : null],
    [`her gün`, () => ({ every: 1, unit: 'day', days: [], start: from })],
    [`her hafta`, () => wk(1, [wdOf(from)])], [`her ay`, () => ({ every: 1, unit: 'month', days: [], start: from })], [`her yıl`, () => ({ every: 12, unit: 'month', days: [], start: from })],
  ];
  for (const [re, f] of rules) { const x = low.match(new RegExp(S + re + E)), rule = x && f(x); if (rule) return { rule, cut: [x.index + x[1].length, x.index + x[0].length] }; }
  return null;
}
export const timeOf = t => { const m = t.match(/(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/); return m ? +m[1] * 60 + +m[2] : null; };
