// Kayıtlar önce tarayıcıya (IndexedDB) yazılır, sonra Drive köprüsüyle eşitlenir.
import { Book } from './core.js';
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = t => new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
export const BRIDGE = /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/;

export class Store extends EventTarget {
  async open() {
    const r = indexedDB.open('bullet-journal', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('records', { keyPath: 'id' }); r.result.createObjectStore('meta'); };
    this.idb = await req(r);
    const t = this.idb.transaction(['records', 'meta']), m = t.objectStore('meta');
    const [recs, bridge, last, key] = await Promise.all([req(t.objectStore('records').getAll()), req(m.get('bridge')), req(m.get('last')), req(m.get('key'))]);
    Object.assign(this, { bridge, last, key, rev: null, error: '', pending: new Set(), full: !!bridge });
    this.book = new Book(recs); this.book.settle();
    this.bc = new BroadcastChannel('bullet-journal');
    this.bc.onmessage = async e => {
      if (e.data.meta) { this.bridge = await this.meta('bridge'); this.last = await this.meta('last'); }
      else { this.book.merge(e.data.list); this.book.takeDirty(); }
      this.changed();
    };
    await this.commit();
    navigator.storage?.persist?.();
  }
  changed() { this.dispatchEvent(new Event('change')); }
  meta(k, v) {
    if (v === undefined) return req(this.idb.transaction('meta').objectStore('meta').get(k));
    const t = this.idb.transaction('meta', 'readwrite'); t.objectStore('meta').put(v, k); return done(t);
  }
  async write(list) {
    if (!list.length) return;
    const t = this.idb.transaction('records', 'readwrite', { durability: 'strict' }), s = t.objectStore('records');
    list.forEach(r => s.put(r)); await done(t);
    this.bc.postMessage({ list });
  }
  async commit() {
    const list = this.book.takeDirty();
    list.forEach(r => this.pending.add(r.id));
    await this.write(list);
    if (list.length && this.bridge) { clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(), 1200); }
  }
  async call(b, push, rev, opt = {}) {
    let t;
    try { t = await (await fetch(b.url, { method: 'POST', body: JSON.stringify({ key: b.key, push, rev }), ...opt })).text(); }
    catch { throw new Error(navigator.onLine ? 'Drive köprüsüne ulaşılamadı' : 'İnternet yok'); }
    let j; try { j = JSON.parse(t); } catch { throw new Error('Drive köprüsü beklenmeyen cevap verdi'); }
    if (j.error) throw new Error(j.error);
    return j;
  }
  /* tek seferde bir eşitleme çalışır; o sırada gelen istek bir tur daha döndürür */
  async sync() {
    if (!this.bridge) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true; this.changed();
    const b = this.bridge;
    try {
      const sent = [...this.pending].map(id => this.book.get(id)).filter(Boolean), stamp = new Map(sent.map(r => [r.id, r.updated]));
      const r = await this.call(b, this.full ? [] : sent, this.full ? null : this.rev);
      if (b !== this.bridge) return;
      if (r.records) {
        this.book.merge(r.records);
        const srv = new Map(r.records.map(x => [x.id, x.updated])), list = this.book.takeDirty();
        // sunucuda olmayan ya da burada daha yeni olan her şey sıraya girer
        this.pending = new Set([...this.book.db.values()].filter(x => !srv.has(x.id) || x.updated > srv.get(x.id)).map(x => x.id));
        await this.write(list);
        if (this.pending.size) this.again = true;
      } else for (const [id, u] of stamp) if (this.book.get(id)?.updated === u) this.pending.delete(id);
      this.full = false; this.rev = r.rev; this.error = ''; this.last = Date.now();
      await this.meta('last', this.last);
    } catch (e) { this.error = e.message; this.again = false; }
    finally { this.busy = false; this.changed(); }
    if (this.again) { this.again = false; return this.sync(); }
  }
  async connect(url, key) {
    url = url.trim(); if (!BRIDGE.test(url)) throw new Error('Adres https://script.google.com/ ile başlayıp /exec ile bitmeli');
    await this.call({ url, key }, [], 'deneme');
    this.bridge = { url, key }; this.full = true; this.rev = null;
    await this.meta('bridge', this.bridge); await this.meta('key', key); this.bc.postMessage({ meta: 1 });
    await this.sync();
  }
  async disconnect() { this.bridge = null; this.error = ''; await this.meta('bridge', null); this.bc.postMessage({ meta: 1 }); this.changed(); }
  async bridgeKey() {
    if (!this.key) { this.key = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join(''); await this.meta('key', this.key); }
    return this.key;
  }
  /* sekme kapanırken bekleyenleri yolla (tarayıcı sınırı 64 KB) */
  flush() {
    if (!this.bridge || !this.pending.size || this.full) return;
    const push = [...this.pending].map(id => this.book.get(id)); if (JSON.stringify(push).length < 50000) this.call(this.bridge, push, this.rev, { keepalive: true }).catch(() => {});
  }
}
