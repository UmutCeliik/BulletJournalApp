'use strict';
const $ = s => document.querySelector(s), token = location.hash.slice(1);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const MON = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
const DAY = ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
const DS = ['Pz','Pt','Sa','Ça','Pe','Cu','Ct'];
const HC = ['--mint','--pink','--sky','--peach','--lilac','--yellow'];
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const D = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1, 12); };
const addD = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); };
const addM = (s, n) => { const d = D(s.slice(0, 7)); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
const monName = m => MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4);
const dayName = d => `${D(d).getDate()} ${MON[D(d).getMonth()]}`;

let S = null;                       // sunucudan gelen defter
let V = { p: 'gun', k: null };      // açık sayfa
let edit = null, draft = {}, ntype = {}, q = '', busy = false;

/* ---- çizimler: elle atılmış imler ---- */
const I = {
  dot: '<circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none"/>',
  x: '<path d="M5.5 6.2 18.3 18M18 5.6 6 18.4"/>',
  mig: '<path d="M8 5.2 17.4 12 7.6 18.8"/>',
  sch: '<path d="M16.4 5.2 7 12l9.6 6.8"/>',
  ev: '<path d="M12.6 6C8.8 5.7 6 8.4 6 12s2.700 6.200 6.200 6.100S18.200 15.300 18 11.800 15.400 6.100 11.500 6.100"/>',
  note: '<path d="M5.500 12.300 18.500 11.700"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g>',
  prev: '<path d="M15 5 8 12l7 7"/>', next: '<path d="m9 5 7 7-7 7"/>',
};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
function glyph(r) {
  if (r.status === 'migrated') return 'mig';
  if (r.status === 'scheduled') return 'sch';
  if (r.type === 'event') return 'ev';
  if (r.type === 'note') return 'note';
  return r.status === 'done' ? 'x' : 'dot';
}

/* ---- veri ---- */
const recs = k => S.records.filter(r => r.kind === k && !r.deleted);
const byId = id => S.records.find(r => r.id === id);
const inLog = l => recs('entry').filter(r => r.log === l);
function logTitle(l) {
  const [k, v] = l.split(':');
  if (k === 'day') return dayName(v);
  if (k === 'col') return byId(v)?.text || 'Koleksiyon';
  return monName(v);
}
async function api(path, body) {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'X-Token': token }, body: body && JSON.stringify(body) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j;
}
async function op(o) {
  try {
    const j = await api('/api/op', o);
    S = j.state; render();
    return j.record;
  } catch (e) { toast(e.message === 'Failed to fetch' ? 'Uygulama kapanmış. Defteri yeniden aç.' : e.message); }
}
async function refresh() {
  try {
    const old = S?.today, n = await api('/api/state');
    S = n;
    if (!V.k || (V.p === 'gun' && V.k === old)) V.k = V.p === 'gun' ? S.today : V.k;
    render();
  } catch (e) { toast('Defter okunamadı. Uygulamayı kapatıp yeniden aç.'); }
}

/* ---- parçalar ---- */
function entry(r, o = {}) {
  const g = glyph(r), moved = r.status === 'migrated' || r.status === 'scheduled';
  const cls = moved ? 'moved' : r.status === 'done' ? 'done' : r.status === 'cancelled' ? 'cancelled' : '';
  const can = r.type === 'task' && (r.status === 'open' || r.status === 'done');
  const bullet = can
    ? `<button class="b" data-a="toggle" aria-label="${r.status === 'done' ? 'Yeniden aç' : 'Bitti olarak işaretle'}">${svg(g)}</button>`
    : `<span class="b">${svg(g)}</span>`;
  if (edit === r.id) return `<div class="e" data-id="${esc(r.id)}"><span class="star">${r.priority ? '*' : ''}</span>${bullet}<input data-k="edit" value="${esc(r.text)}" aria-label="Kaydı düzenle"></div>`;
  let extra = '';
  if (moved && r.to && byId(r.to)) extra = `<button class="where" data-a="goto" data-log="${esc(byId(r.to).log)}">${esc(logTitle(byId(r.to).log))}</button>`;
  else if (r.carry && r.status === 'open') extra = `<span class="tally ${r.carry > 2 ? 'many' : ''}" title="Bu iş ${r.carry} kez taşındı">${r.carry > 2 ? r.carry + ' kez taşındı, hâlâ gerekli mi?' : r.carry + ' kez taşındı'}</span>`;
  if (o.where) extra = `<button class="where" data-a="goto" data-log="${esc(r.log)}">${esc(logTitle(r.log))}</button>`;
  return `<div class="e ${cls}" data-id="${esc(r.id)}"><span class="star">${r.priority ? '*' : ''}</span>${bullet}<div class="t" data-a="edit"><span>${esc(r.text)}</span>${extra}</div><button class="more" data-a="menu" aria-label="Seçenekler">${svg('more')}</button></div>`;
}
const TY = { task: ['dot', 'görev'], event: ['ev', 'etkinlik'], note: ['note', 'not'] };
function adder(log, ph) {
  const t = ntype[log] || 'task';
  return `<div class="e new" data-log="${esc(log)}"><span class="star"></span><button class="b" data-a="ntype" title="Tür: ${TY[t][1]}. Değiştirmek için tıkla" aria-label="Tür: ${TY[t][1]}">${svg(TY[t][0])}</button><input data-k="add ${esc(log)}" value="${esc(draft[log] || '')}" placeholder="${ph || 'Yaz, Enter ile ekle'}" aria-label="${esc(logTitle(log))} sayfasına ekle"></div>`;
}
const list = (l, ph) => inLog(l).map(r => entry(r)).join('') + adder(l, ph);
const head = (t, hl, sub, nav) => `<div class="head"><h1 style="--hl:var(${hl})">${esc(t)}</h1>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}${nav ? `<span class="nav">${nav}</span>` : ''}</div>`;
const btnPrev = '<button data-a="prev" aria-label="Önceki sayfa">' + svg('prev') + '</button>', btnNext = '<button data-a="next" aria-label="Sonraki sayfa">' + svg('next') + '</button>';

/* ---- sayfalar: her biri [sol, sağ] döndürür ---- */
const P = {
  gun() {
    const d = V.k, y = addD(d, -1);
    const sub = x => DAY[D(x).getDay()] + (x === S.today ? ', bugün' : x === addD(S.today, -1) ? ', dün' : x === addD(S.today, 1) ? ', yarın' : '');
    return [head(dayName(y), '--sky', sub(y), btnPrev) + list('day:' + y),
            head(dayName(d), '--yellow', sub(d), btnNext) + list('day:' + d)];
  },
  ay() {
    const m = V.k, n = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
    let c = '';
    for (let i = 1; i <= n; i++) {
      const d = `${m}-${pad(i)}`, w = D(d).getDay(), k = (w ? '' : ' sun') + (d === S.today ? ' now' : '');
      const it = inLog('day:' + d).filter(r => r.type === 'event' || (r.type === 'task' && r.status !== 'migrated' && r.status !== 'scheduled' && r.status !== 'cancelled'))
        .sort((a, b) => (b.type === 'event') - (a.type === 'event'))
        .map(r => `<i class="${r.status === 'done' ? 'x' : ''}">${esc(r.text)}</i>`).join('');
      c += `<span class="d${k}">${i}</span><span class="w${k}">${DS[w]}</span><button class="row${k}" data-a="goto" data-log="day:${d}" aria-label="${dayName(d)} sayfasını aç">${it}</button>`;
    }
    return [head(MON[+m.slice(5) - 1], '--pink', m.slice(0, 4), btnPrev) + `<div class="cal">${c}</div>`,
            head('Ayın işleri', '--pink', '', btnNext) + list('month:' + m) +
        `<div class="acts foot"><button class="btn" data-a="review">Ay sonu değerlendirmesi</button><button class="btn" data-a="print">PDF olarak kaydet</button></div>`];
  },
  degerlendirme() {
    const m = V.k, v = review(m), now = S.today.slice(0, 7), next = m >= now ? addM(m, 1) : now;
    const target = next > now ? 'future:' + next : 'month:' + next;
    const mon = l => MON[+l.slice(5) - 1];
    const left = v.open.map(r => { const there = r.log === target;
      return `<div class="rv" data-id="${esc(r.id)}"><div class="t0"><span class="star">${r.priority ? '*' : ''}</span><span class="b">${svg('dot')}</span><span class="t">${esc(r.text)}${r.carry ? `<span class="tally ${r.carry > 2 ? 'many' : ''}">${r.carry} kez taşındı</span>` : ''}</span></div>
        <div class="ch">${there ? `<span class="where">${mon(next)} sayfasında</span>` : `<button class="btn s" data-a="rkeep" data-log="${target}">${mon(next)} ayına taşı</button>`}<button class="btn s" data-a="rdrop">Bırak</button></div></div>`; }).join('');
    const small = a => a.map(r => entry(r)).join('');
    return [head(mon(m) + ' değerlendirmesi', '--pink', '', btnPrev) +
        (v.open.length ? `<p>${v.open.length} iş hâlâ açık. Her biri için sor: gerçekten gerekli mi?</p>${left}` : `<p>${v.done.length ? 'Açık iş kalmadı.' : 'Bu ayda henüz iş yok.'}</p>`),
      head('Biten işler', '--mint', String(v.done.length), btnNext) + (small(v.done) || '<p class="empty">Bu ay biten iş yok.</p>') +
        (v.dropped.length ? `<h2>Bırakılanlar</h2>${small(v.dropped)}` : '') +
        (v.habits.length ? `<h2>Alışkanlıklar</h2>${v.habits.map(h => `<div class="idx plain"><span>${esc(h.text)}</span><span>${h.n} gün</span></div>`).join('')}` : '')];
  },
  gelecek() {
    const f = i => { const m = addM(V.k, i); return `<div class="fut"><h2><button data-a="goto" data-log="month:${m}">${monName(m)}</button></h2>${
      recs('entry').filter(r => r.type === 'event' && r.status === 'open' && r.log.startsWith('day:' + m)).sort((a, b) => a.log < b.log ? -1 : 1).map(r => entry(r, { where: 1 })).join('')}${list('future:' + m, 'Bu aya ekle')}</div>`; };
    return [head('Gelecek planı', '--mint', '', btnPrev) + f(0) + f(1) + f(2), head('', '--mint', '', btnNext) + f(3) + f(4) + f(5)];
  },
  aliskanlik() {
    const m = V.k, n = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(), hs = recs('habit');
    const on = new Set(recs('mark').filter(r => r.on).map(r => r.id));
    const grid = (a, b, left) => {
      let o = `<div class="hab" style="grid-template-columns:${left ? '143px ' : ''}repeat(${b - a + 1},minmax(0,var(--g)))${left ? '' : ' 52px'}">` + (left ? '<span></span>' : '');
      for (let i = a; i <= b; i++) o += `<span class="h${m + '-' + pad(i) === S.today ? ' now' : ''}">${i}</span>`;
      if (!left) o += '<span></span>';
      hs.forEach((h, j) => {
        if (left) o += `<button class="n" data-a="hmenu" data-id="${h.id}" title="${esc(h.text)}: adını değiştir veya sil">${esc(h.text)}</button>`;
        for (let i = a; i <= b; i++) { const d = `${m}-${pad(i)}`, k = on.has(h.id + '|' + d);
          o += `<button class="c${k ? ' on' : ''}" style="--h:var(${HC[j % 6]})" data-a="mark" data-id="${h.id}" data-d="${d}" aria-pressed="${k}" aria-label="${esc(h.text)}, ${dayName(d)}" ${d > S.today ? 'disabled' : ''}></button>`; }
        if (!left) { let c = 0; for (let i = 1; i <= n; i++) c += on.has(`${h.id}|${m}-${pad(i)}`); o += `<span class="sum">${c}/${n}</span>`; }
      });
      return o + '</div>';
    };
    return [head('Alışkanlıklar', '--lilac', monName(m), btnPrev) + grid(1, 15, true) +
      `<div class="line" style="margin-top:var(--g)"><input data-k="habit" value="${esc(draft.habit || '')}" placeholder="Yeni alışkanlık yaz, Enter ile ekle" aria-label="Yeni alışkanlık"></div>`,
      head('', '--lilac', '', btnNext) + grid(16, n, false)];
  },
  dizin() {
    const cs = recs('collection'), found = q.trim();
    const live = new Set(cs.map(c => 'col:' + c.id));
    const lc = s => s.toLocaleLowerCase('tr');
    const hit = found ? recs('entry').filter(r => lc(r.text).includes(lc(found)) && (!r.log.startsWith('col:') || live.has(r.log))).reverse().slice(0, 60) : [];
    const months = [...new Set(recs('entry').filter(r => /^(day|month):/.test(r.log)).map(r => r.log.split(':')[1].slice(0, 7)))].sort().reverse();
    const row = (log, t, c) => `<button class="idx" data-a="goto" data-log="${log}"><span>${esc(t)}</span><span>${c}</span></button>`;
    const key = [['dot', 'Görev'], ['x', 'Bitti'], ['mig', 'Başka sayfaya taşındı'], ['sch', 'Gelecek bir aya planlandı'], ['ev', 'Etkinlik'], ['note', 'Not']];
    return [head('Dizin', '--peach') + `<div class="line" style="margin-bottom:var(--g)"><input data-k="search" value="${esc(q)}" placeholder="Defterde ara" aria-label="Defterde ara"></div>` +
      (found ? (hit.map(r => entry(r, { where: 1 })).join('') || `<p class="empty">“${esc(found)}” geçen kayıt yok.</p>`)
        : `<h2>Koleksiyonlar</h2>${cs.map(c => row('col:' + c.id, c.text, inLog('col:' + c.id).length)).join('')}
           <div class="line"><input data-k="col" value="${esc(draft.col || '')}" placeholder="Yeni koleksiyon: okunacak kitaplar, tatil planı…" aria-label="Yeni koleksiyon"></div>
           ${months.length ? '<h2>Aylar</h2>' + months.map(m => row('month:' + m, monName(m), '')).join('') : ''}`),
      head('Anahtar', '--peach') + `<div class="key">${key.map(([i, t]) => `<span class="b">${svg(i)}</span><span>${t}</span>`).join('')}<span class="star">*</span><span>Önemli</span></div>
      <h2>Hızlı yazma</h2><p>Satırın başına koyduğun im türü belirler:<br>“o diş hekimi 14:00” etkinlik olur.<br>“- fikir” not olur.<br>“* fatura” önemli görev olur.<br>İm koymazsan görev olur.</p>
      <h2>Klavye</h2><p>Sol ve sağ ok sayfa çevirir.<br>B bugünü açar, N yeni satıra geçer, / arar.</p>`];
  },
  kol() {
    const c = byId(V.k), l = inLog('col:' + V.k), cut = Math.max(10, Math.floor(($('#L').clientHeight - 180) / 26));
    const nav = `<button data-a="cmenu" data-id="${esc(V.k)}" aria-label="Koleksiyon seçenekleri">${svg('more')}</button>`;
    const a = l.slice(0, cut), b = l.slice(cut), add = adder('col:' + V.k);
    return [head(c?.text || 'Koleksiyon', '--peach', '', nav) + a.map(r => entry(r)).join('') + (b.length ? '' : add),
      head('', '--peach') + (b.length ? b.map(r => entry(r)).join('') + add : '')];
  },
  ayar() {
    const r = S.records.find(r => r.id === 'set:autoCarry'), on = !r || r.on;
    let g;
    if (S.driveDir) g = `<p>${S.syncError ? `<span class="bad">${esc(S.syncError)}</span>` : 'Bağlı. Yazdıkların birkaç saniyede bu klasöre kaydediliyor, son 30 günün yedeği de orada.'}<span class="path">${esc(S.driveDir)}</span></p><div class="acts"><button class="btn" data-a="unlink">Bağlantıyı kes</button></div>`;
    else g = (S.driveFound ? `<p>Google Drive bu bilgisayarda bulundu:<span class="path">${esc(S.driveFound)}</span></p><div class="acts"><button class="btn main" data-a="link">Google Drive’a bağla</button></div><p>Başka bir klasör kullanacaksan yolunu yapıştır:</p>`
      : `<p>Google Drive klasörü bulunamadı. “Masaüstü için Google Drive” uygulamasını kurup hesabınla giriş yap, sonra bu sayfaya dön. Klasörün yerini biliyorsan yolunu yapıştır:</p>`) +
      `<div class="line" style="margin-bottom:var(--g)"><input data-k="drive" value="${esc(draft.drive || '')}" placeholder="G:\\Drive'ım" aria-label="Google Drive klasörünün yolu"></div>`;
    return [head('Ayarlar', '--mint') + '<h2>Google Drive</h2>' + g + '<h2>Başka bilgisayarda kullanmak</h2><p>O bilgisayara da Masaüstü için Google Drive’ı kur, bu uygulamayı aç ve aynı Drive klasörüne bağlan. Defterin kendiliğinden gelir.</p>',
      head('', '--mint') + `<h2>Gün sonu taşıma</h2><p>${on ? 'Açık. Bitmeyen günlük işler ertesi gün bugünün sayfasına, bitmeyen aylık işler yeni aya geçer. Gelecek planındaki kayıtlar ayı gelince aylık sayfaya yazılır.' : 'Kapalı. Bitmeyen işler yazıldıkları sayfada kalır, istediğini menüsünden taşırsın.'}</p><div class="acts"><button class="btn" data-a="auto">${on ? 'Otomatik taşımayı kapat' : 'Otomatik taşımayı aç'}</button></div>
      <h2>Claude Code</h2><p>Bu komutu terminalde bir kez çalıştır. Sonra Claude Code’a “yarına diş hekimini ekle” ya da “açık işlerimi özetle” diyebilirsin.</p><code class="cmd" id="cmd">claude mcp add --scope user bulletjournal -- "${esc(S.exe)}" mcp</code><div class="acts"><button class="btn" data-a="copy">Komutu kopyala</button></div>
      <h2>Hızlı ekleme</h2><p>${S.quickKey ? `Herhangi bir programdayken <b>${S.quickKey}</b> tuşlarına bas, yaz, Enter’la bugüne ekle. ${S.stay ? 'Defter kapalıyken de çalışır ve Windows ile birlikte başlar.' : 'Şu an yalnızca defter açıkken çalışır.'}` : '<span class="bad">Kısayol alınamadı: Ctrl+Alt+B ve Ctrl+Alt+J başka programlarca kullanılıyor.</span>'}</p>${S.quickKey ? `<div class="acts"><button class="btn" data-a="stay">${S.stay ? 'Yalnızca defter açıkken çalışsın' : 'Defter kapalıyken de çalışsın'}</button></div>` : ''}
      <h2>Dosyalar</h2><p>Defterin bu bilgisayardaki yeri:<span class="path">${esc(S.dataDir)}</span></p>`];
  },
};

/* bir ayın işlerini, taşındıkları son yere kadar izleyip toplar */
function review(m) {
  const all = recs('entry'), map = new Map(all.map(r => [r.id, r])), open = new Map(), next = m >= S.today.slice(0, 7) ? addM(m, 1) : S.today.slice(0, 7);
  const mine = all.filter(r => r.type === 'task' && (r.log.startsWith('day:' + m) || r.log === 'month:' + m));
  for (let r of mine) {
    for (let i = 0; i < 500 && r && r.to && (r.status === 'migrated' || r.status === 'scheduled'); i++) r = map.get(r.to);
    if (r && r.status === 'open' && !/^(col|future):/.test(r.log) && !(r.log.startsWith('day:') && r.log.slice(4) > S.today && r.log.slice(4, 11) > m)) open.set(r.id, r);
  }
  const days = recs('mark').filter(k => k.on && k.id.split('|')[1].startsWith(m)).map(k => k.id.split('|')[0]);
  return { next, open: [...open.values()].sort((a, b) => (b.carry || 0) - (a.carry || 0)),
    done: mine.filter(r => r.status === 'done'), dropped: mine.filter(r => r.status === 'cancelled'),
    habits: recs('habit').map(h => ({ text: h.text, n: days.filter(d => d === h.id).length })).filter(h => h.n) };
}

/* ---- yazdırma / PDF ---- */
function printMonth(m) {
  const n = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(), v = review(m), E = a => a.map(r => entry(r)).join('');
  const days = [...Array(n)].map((_, i) => `${m}-${pad(i + 1)}`);
  const sec = (t, h) => h ? `<section><h2>${t}</h2>${h}</section>` : '';
  const ms = new Set(recs('mark').filter(r => r.on).map(r => r.id)), hs = recs('habit');
  const hab = v.habits.length ? `<div class="hab" style="grid-template-columns:28mm repeat(${n},1fr)"><span></span>${days.map((_, i) => `<span class="h">${i + 1}</span>`).join('')}${hs.map((h, j) => `<span class="n">${esc(h.text)}</span>${days.map(d => `<span class="c${ms.has(h.id + '|' + d) ? ' on' : ''}" style="--h:var(${HC[j % 6]})"></span>`).join('')}`).join('')}</div>` : '';
  const sum = [`${v.done.length} iş bitti`, v.dropped.length && `${v.dropped.length} iş bırakıldı`, v.open.length && `${v.open.length} iş açık`].filter(Boolean).join(', ');
  $('#print').innerHTML = `<h1 style="--hl:var(--pink)">${monName(m)}</h1><p class="psum">${sum}.</p>` + sec('Ayın işleri', E(inLog('month:' + m))) + sec('Alışkanlıklar', hab) +
    days.map(d => sec(`${dayName(d)} <small>${DAY[D(d).getDay()]}</small>`, E(inLog('day:' + d)))).join('');
  const old = document.title; document.title = 'Bullet Journal ' + monName(m);
  addEventListener('afterprint', () => { document.title = old; $('#print').innerHTML = ''; }, { once: true });
  document.fonts.ready.then(() => print());
}
const TABS = [['gun', 'Bugün', '--yellow'], ['ay', 'Ay', '--pink'], ['gelecek', 'Gelecek', '--mint'], ['aliskanlik', 'Alışkanlık', '--lilac'], ['dizin', 'Dizin', '--peach'], ['ayar', 'Ayarlar', '--sky']];

/* ---- çizme ---- */
function render() {
  if (!S) return;
  if (V.p === 'kol' && !(byId(V.k) && !byId(V.k).deleted)) V = { p: 'dizin' };
  const f = document.activeElement, k = f?.dataset?.k;
  const keep = k && { k, v: f.value, a: f.selectionStart, b: f.selectionEnd };
  const sc = [$('#L').scrollTop, $('#R').scrollTop];
  const [l, r] = P[V.p]();
  busy = true; $('#L').innerHTML = l; $('#R').innerHTML = r; busy = false;
  $('#L').scrollTop = sc[0]; $('#R').scrollTop = sc[1];
  $('#tabs').innerHTML = TABS.map(([p, t, c]) => `<button data-a="tab" data-p="${p}" style="--c:var(${c})" ${p === V.p || (p === 'dizin' && V.p === 'kol') || (p === 'ay' && V.p === 'degerlendirme') ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  if (keep) { const n = field(keep.k); if (n) { if (!keep.k.startsWith('add') && !draftKey(keep.k)) n.value = keep.v; n.focus({ preventScroll: true }); n.setSelectionRange(keep.a, keep.b); } }
}
const field = k => [...document.querySelectorAll('#L input,#R input')].find(i => i.dataset.k === k);
const draftKey = k => ({ habit: 'habit', col: 'col', drive: 'drive' })[k];

function go(v, dir) {
  if (v.p === V.p && v.k === V.k) return;
  closeMenu(); edit = null; document.activeElement?.blur();
  document.querySelectorAll('.leaf,.under').forEach(x => x.remove());
  const L = $('#L'), R = $('#R'), oL = L.cloneNode(true), oR = R.cloneNode(true);
  const sub = { kol: 'dizin', degerlendirme: 'ay' }, order = p => TABS.findIndex(t => t[0] === (sub[p] || p)) + (sub[p] ? .5 : 0);
  dir = dir || (v.p === V.p ? (String(v.k) > String(V.k) ? 1 : -1) : order(v.p) > order(V.p) ? 1 : -1);
  V = v; L.scrollTop = R.scrollTop = 0; render();
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  // eski sayfa yaprağın önünde, yeni sayfa arkasında; altta kalan yarı dönüş bitene dek eski görünür
  const leaf = document.createElement('div'); leaf.className = 'leaf' + (dir < 0 ? ' back' : '');
  const under = dir > 0 ? oL : oR; under.classList.add('under');
  leaf.append(dir > 0 ? oR : R.cloneNode(true), dir > 0 ? L.cloneNode(true) : oL);
  for (const x of [leaf, under]) { x.inert = true; [x, ...x.querySelectorAll('[id],[data-k]')].forEach(e => { e.removeAttribute('id'); e.removeAttribute('data-k'); }); }
  $('#book').append(under, leaf);
  leaf.onanimationend = () => { leaf.remove(); under.remove(); };
}
function openTab(p) { go({ p, k: { gun: S.today, ay: S.today.slice(0, 7), gelecek: addM(S.today, 1), aliskanlik: S.today.slice(0, 7) }[p] }); }
function openLog(l) {
  const [k, v] = l.split(':');
  if (k === 'day') go({ p: 'gun', k: v });
  else if (k === 'month') go({ p: 'ay', k: v });
  else if (k === 'future') { const n = addM(S.today, 1); go({ p: 'gelecek', k: v < n || v > addM(n, 5) ? v : n }); }
  else go({ p: 'kol', k: v });
}
function step(n) {
  if (V.p === 'gun') go({ p: 'gun', k: addD(V.k, n) });
  else if (['ay', 'aliskanlik', 'degerlendirme'].includes(V.p)) go({ p: V.p, k: addM(V.k, n) });
  else if (V.p === 'gelecek') go({ p: V.p, k: addM(V.k, n * 6) });
}

/* ---- menü ve bildirim ---- */
let menuFrom = null;
function closeMenu() { $('#menu').hidden = true; }
function openMenu(btn, html, id) {
  const m = $('#menu'), r = btn.getBoundingClientRect();
  menuFrom = btn; m.innerHTML = html; m.dataset.id = id; m.hidden = false;
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8)) + 'px';
  m.querySelector('button,input')?.focus();
}
const mi = (a, t, x = '') => `<button role="menuitem" data-m="${a}" ${x}>${esc(t)}</button>`;
function entryMenu(btn, r) {
  let h = '';
  if (r.status === 'open') {
    h += mi('pri', r.priority ? 'Önemli işaretini kaldır' : 'Önemli yap');
    const to = (l, t) => r.log === l ? '' : mi('move', t, `data-log="${l}"`);
    h += '<hr>' + to('day:' + S.today, 'Bugüne taşı') + to('day:' + addD(S.today, 1), 'Yarına taşı') + mi('pick', 'Başka güne taşı…') +
      to('month:' + S.today.slice(0, 7), 'Bu ayın işlerine taşı') + mi('fut', 'Gelecek bir aya planla…') + (recs('collection').length ? mi('cols', 'Koleksiyona taşı…') : '');
    h += '<hr>' + Object.entries(TY).filter(([t]) => t !== r.type).map(([t, x]) => mi('type', x[1][0].toLocaleUpperCase('tr') + x[1].slice(1) + ' yap', `data-t="${t}"`)).join('');
    h += '<hr>' + mi('cancel', 'İptal et');
  } else if (r.status === 'cancelled' || r.status === 'done') h += mi('reopen', 'Yeniden aç');
  openMenu(btn, h + mi('del', 'Sil'), r.id);
}
let tt;
function toast(t, undo) {
  const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt);
  if (undo) { const b = document.createElement('button'); b.textContent = 'Geri al'; b.onclick = () => { e.hidden = true; undo(); }; e.append(b); }
  tt = setTimeout(() => e.hidden = true, undo ? 7000 : 4500);
}
async function remove(id, what) { if (await op({ op: 'delete', id })) toast(what + ' silindi.', () => op({ op: 'restore', id })); }

$('#menu').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-m]'); if (!b) return;
  const m = $('#menu'), id = m.dataset.id, r = byId(id), a = b.dataset.m;
  const move = async log => { closeMenu(); if (await op({ op: 'move', id, log })) toast(logTitle(log) + ' sayfasına taşındı.'); };
  if (a === 'pick') { openMenu(menuFrom, `<label style="padding:0 10px">Hangi gün?<input type="date" min="${S.today}" value="${addD(S.today, 2)}"></label>` + mi('pickok', 'Taşı'), id); return; }
  if (a === 'pickok') { const d = m.querySelector('input').value; return d && move('day:' + d); }
  if (a === 'fut') { openMenu(menuFrom, [1,2,3,4,5,6,7,8,9,10,11,12].map(i => addM(S.today, i)).map(x => mi('move', monName(x), `data-log="future:${x}"`)).join(''), id); return; }
  if (a === 'cols') { openMenu(menuFrom, recs('collection').map(c => mi('move', c.text, `data-log="col:${c.id}"`)).join(''), id); return; }
  if (a === 'ren') { openMenu(menuFrom, `<input id="ren" aria-label="Yeni ad" value="${esc(r.text)}">` + mi('renok', 'Adı kaydet'), id); $('#ren').select(); return; }
  if (a === 'move') return move(b.dataset.log);
  const v = m.querySelector('input')?.value;
  closeMenu();
  if (a === 'pri') op({ op: 'set', id, priority: !r.priority });
  if (a === 'type') op({ op: 'set', id, type: b.dataset.t });
  if (a === 'cancel') op({ op: 'set', id, status: 'cancelled' });
  if (a === 'reopen') op({ op: 'set', id, status: 'open' });
  if (a === 'renok' && v.trim()) op({ op: 'rename', id, text: v });
  if (a === 'del') remove(id, r.kind === 'collection' ? 'Koleksiyon' : r.kind === 'habit' ? 'Alışkanlık' : 'Kayıt');
});
$('#menu').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); $('#menu [data-m]').click(); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (e.target.tagName === 'INPUT') return;
    const b = [...document.querySelectorAll('#menu button')], i = b.indexOf(document.activeElement);
    b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); e.preventDefault();
  }
});

/* ---- olaylar ---- */
document.addEventListener('pointerdown', e => { if (!$('#menu').hidden && !e.target.closest('#menu')) closeMenu(); });
$('#book').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = b.dataset.id || b.closest('[data-id]')?.dataset.id, r = id && byId(id);
  if (a === 'tab') openTab(b.dataset.p);
  if (a === 'prev') step(-1);
  if (a === 'next') step(1);
  if (a === 'goto') { e.stopPropagation(); openLog(b.dataset.log); }
  if (a === 'toggle') op({ op: 'set', id, status: r.status === 'done' ? 'open' : 'done' });
  if (a === 'edit' && r.status !== 'migrated' && r.status !== 'scheduled') { edit = id; render(); const i = field('edit'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  if (a === 'menu') entryMenu(b, r);
  if (a === 'hmenu' || a === 'cmenu') openMenu(b, mi('ren', 'Adını değiştir') + mi('del', 'Sil'), id);
  if (a === 'mark') op({ op: 'mark', id, date: b.dataset.d, on: b.getAttribute('aria-pressed') !== 'true' });
  if (a === 'ntype') { const l = b.closest('[data-log]').dataset.log, t = Object.keys(TY); ntype[l] = t[(t.indexOf(ntype[l] || 'task') + 1) % 3]; render(); field('add ' + l).focus(); }
  if (a === 'auto') { const s = byId('set:autoCarry'); op({ op: 'autoCarry', on: !(!s || s.on) }); }
  if (a === 'review') go({ p: 'degerlendirme', k: V.k });
  if (a === 'print') printMonth(V.k);
  if (a === 'rkeep' && await op({ op: 'move', id, log: b.dataset.log })) toast(logTitle(b.dataset.log) + ' sayfasına taşındı.');
  if (a === 'rdrop' && await op({ op: 'set', id, status: 'cancelled' })) toast('Bırakıldı.', () => op({ op: 'set', id, status: 'open' }));
  if (a === 'stay') try { S = (await api('/api/stay', { on: !S.stay })).state; render(); } catch (e) { toast(e.message + '.'); }
  if (a === 'link') drive(S.driveFound);
  if (a === 'unlink') drive('');
  if (a === 'copy') { try { await navigator.clipboard.writeText($('#cmd').textContent); toast('Komut kopyalandı.'); } catch { getSelection().selectAllChildren($('#cmd')); toast('Komut seçildi, Ctrl+C ile kopyala.'); } }
});
async function drive(dir) {
  try { S = (await api('/api/drive', { dir })).state; draft.drive = ''; render(); toast(dir ? 'Google Drive’a bağlandı.' : 'Bağlantı kesildi. Defterin bu bilgisayarda duruyor.'); }
  catch (e) { toast('Bağlanamadı: ' + e.message + '.'); }
}
async function saveEdit(i) {
  if (!edit) return;
  const id = edit, v = i.value.trim(); edit = null;
  if (v && v !== byId(id).text) await op({ op: 'set', id, text: v }); else render();
}
$('#book').addEventListener('focusout', e => { if (!busy && e.target.dataset.k === 'edit') saveEdit(e.target); });
$('#book').addEventListener('input', e => {
  const k = e.target.dataset.k || '', v = e.target.value;
  if (k.startsWith('add ')) draft[k.slice(4)] = v;
  else if (k === 'search') { q = v; if (!e.isComposing) render(); }
  else if (draftKey(k)) draft[k] = v;
});
$('#book').addEventListener('keydown', async e => {
  const i = e.target, k = i.dataset.k || '';
  if (k === 'edit' && e.key === 'Escape') { edit = null; render(); return; }
  if (e.key !== 'Enter' || e.isComposing || !k) return;
  if (k === 'edit') return saveEdit(i);
  let v = i.value.trim(); if (!v) return;
  if (k.startsWith('add ')) {
    const log = k.slice(4); let type = ntype[log] || 'task', priority = false, m;
    while ((m = v.match(/^([*\-–•oO])\s+(?=\S)/))) {
      if (m[1] === '*') priority = true; else if (m[1] === '•') type = 'task'; else type = /o/i.test(m[1]) ? 'event' : 'note';
      v = v.slice(m[0].length); if (m[1] !== '*') break;
    }
    draft[log] = ''; i.value = '';
    if (!await op({ op: 'add', log, text: v, type, priority })) { draft[log] = v; render(); }
    field(k)?.scrollIntoView({ block: 'nearest' });
  }
  if (k === 'habit') { draft.habit = ''; op({ op: 'addHabit', text: v }); }
  if (k === 'col') { draft.col = ''; const c = await op({ op: 'addCollection', text: v }); if (c) go({ p: 'kol', k: c.id }); }
  if (k === 'drive') drive(v);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('#menu').hidden) { closeMenu(); menuFrom?.isConnected && menuFrom.focus(); } else document.activeElement?.blur(); return; }
  if (e.target.tagName === 'INPUT' || e.ctrlKey || e.altKey || e.metaKey || !$('#menu').hidden || !S) return;
  if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'ArrowRight') step(1);
  else if (/^b$/i.test(e.key)) openTab('gun');
  else if (e.key === '/') { e.preventDefault(); openTab('dizin'); field('search')?.focus(); }
  else if (/^n$/i.test(e.key)) { const n = document.querySelector('#R .new input') || document.querySelector('#L .new input'); if (n) { e.preventDefault(); n.focus(); } }
});

(async () => {
  await refresh();
  const es = new EventSource('/api/events?t=' + token);
  let first = true;
  es.onmessage = () => { if (first) first = false; else refresh(); };
  es.onerror = () => { if (es.readyState === 2) toast('Uygulama kapanmış. Defteri yeniden aç.'); };
})();
