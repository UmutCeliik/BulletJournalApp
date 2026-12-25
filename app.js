import { Book, MON, DAY, pad, iso, D, addD, addM, dayName, monName, lower, createdOf, closedOf, span, parseLine, tagSplit, tagKey, timeOf, occurs, upcoming, describe } from './core.js';
import { Store, BRIDGE } from './store.js';

const $ = s => document.querySelector(s), st = new Store();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const DS = ['Pz','Pt','Sa','Ça','Pe','Cu','Ct'], HC = ['--mint','--pink','--sky','--peach','--lilac','--yellow'];
const hm = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dt = ms => { const d = iso(new Date(ms)); return (d === today() ? 'bugün' : dayName(d) + (d.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + d.slice(0, 4))) + ' ' + hm(ms); };
const phone = matchMedia('(max-width:760px)');
let B, V = { p: 'gun', k: null }, edit = null, draft = {}, ntype = {}, q = '', busy = false, thread = null, ctask = false, fresh = null, seen = '', invite = null;
const today = () => B.today;

const I = {
  dot: '<circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none"/>', x: '<path d="M5.5 6.2 18.3 18M18 5.6 6 18.4"/>',
  mig: '<path d="M8 5.2 17.4 12 7.6 18.8"/>', sch: '<path d="M16.4 5.2 7 12l9.6 6.8"/>',
  ev: '<path d="M12.6 6C8.8 5.7 6 8.4 6 12s2.7 6.200 6.200 6.100S18.200 15.300 18 11.800 15.400 6.100 11.500 6.100"/>', note: '<path d="M5.500 12.300 18.500 11.700"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g>',
  prev: '<path d="M15 5 8 12l7 7"/>', next: '<path d="m9 5 7 7-7 7"/>', com: '<path d="M5 5.500h14.200v10H11l-4.300 3.800v-3.800H5z"/>',  wait: '<path d="M7 5h10M7 19h10M8.500 5c0 4 7 5.500 7 14M15.500 5c0 4-7 5.500-7 14"/>',
  fail: '<circle cx="12" cy="12" r="6.600"/><path d="M7.500 16.500l9-9"/>',
  rep: '<path d="M5 11a7 7 0 0 1 12.200-4.200L19 8.500M19 4.500v4h-4M19 13a7 7 0 0 1-12.200 4.200L5 15.500M5 19.500v-4h4"/>',
  sub: '<path d="M4 7.500 6 9.500 9.500 5.500M4 16.500 6 18.500 9.500 14.500M13 7.500h7M13 16.500h7"/>',

};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;
const glyph = r => r.wait && r.status === 'open' ? 'wait' : r.status === 'failed' ? 'fail' : r.status === 'migrated' ? 'mig' : r.status === 'scheduled' ? 'sch' : r.type === 'event' ? 'ev' : r.type === 'note' ? 'note' : r.status === 'done' ? 'x' : 'dot';
const NAME = { ozel: 'Özel', is: 'İş' }, FULL = { ozel: 'Özel defter', is: 'İş defteri' }, TO = { ozel: 'Özel deftere', is: 'İş defterine' }, other = () => B.space === 'is' ? 'ozel' : 'is', drafts = {};
const recs = k => B.all(k), byId = id => B.get(id), inLog = l => B.log(l);
const live = r => !r.log.startsWith('col:') || (byId(r.log.slice(4)) && !byId(r.log.slice(4)).deleted);
function logTitle(l) { const [k, v] = l.split(':'); return k === 'day' ? dayName(v) : k === 'col' ? byId(v)?.text || 'Koleksiyon' : monName(v); }
async function op(o) {
  let r; try { r = B.apply(o); } catch (e) { toast(e.message + '.'); return; }
  render();
  try { await st.commit(); } catch { toast('Tarayıcı kaydı yazamadı. Diskte yer olduğundan ve gizli pencerede olmadığından emin ol.'); }
  return r;
}

/* ---- parçalar ---- */
function whenText(r) {
  const c = createdOf(r), e = closedOf(r);
  if (r.status === 'done' && e) return hm(e) + ' bitti' + (c && !r.rep ? `, ${span(e - c)}` : '');
  return c && r.status === 'open' && r.type === 'task' && !r.rep && 'day:' + iso(new Date(c)) === r.log ? hm(c) + ' yazıldı' : '';
}
const fullWhen = r => { const c = createdOf(r), e = closedOf(r), t = r.type === 'task';
  if (r.rep) return [byId(r.rep) && describe(byId(r.rep)), r.status === 'done' && e && `Bitti: ${dt(e)}`, r.status === 'failed' && 'Günü geçti, yapılmadı'].filter(Boolean).join('\n');
  return [c && `Yazıldı: ${dt(c)}`, e && t && r.status !== 'open' && `${{ done: 'Bitti', cancelled: 'Bırakıldı', migrated: 'Taşındı', scheduled: 'Planlandı' }[r.status]}: ${dt(e)}`, r.status === 'done' && c && e && `Sürdü: ${span(e - c)}`].filter(Boolean).join('\n'); };
/* metindeki #etiketler tıklanır */
const rich = t => tagSplit(t).map(([s, tag]) => tag ? `<button class="tag" data-a="tag" data-t="${esc(tagKey(tag))}">${esc(s)}</button>` : esc(s)).join('');
function dueText(d) { const n = Math.round((D(d) - D(today())) / 864e5); return [n < 0 ? `son tarih ${-n} gün geçti` : n === 0 ? 'son gün bugün' : n === 1 ? 'son gün yarın' : n < 7 ? 'son gün ' + DAY[D(d).getDay()] : 'son gün ' + dayName(d), n <= 1]; }
function entry(r, o = {}) {
  const moved = r.status === 'migrated' || r.status === 'scheduled', cls = moved ? 'moved' : r.status === 'open' ? '' : r.status;
  const bullet = r.type === 'task' && (r.status === 'open' || r.status === 'done')
    ? `<button class="b" data-a="toggle" aria-label="${r.status === 'done' ? 'Yeniden aç' : 'Bitti olarak işaretle'}">${svg(glyph(r))}</button>` : `<span class="b">${svg(glyph(r))}</span>`;
  const star = `<span class="star">${r.priority ? '*' : ''}</span>`;
  if (edit === r.id) return `<div class="e" data-id="${esc(r.id)}">${star}${bullet}<textarea rows="1" data-k="edit" enterkeyhint="done" aria-label="Kaydı düzenle">${esc(r.text)}</textarea></div>`;
  let x = '';
  if (o.where) x = `<button class="where" data-a="goto" data-log="${esc(r.log)}">${esc(logTitle(r.log))}</button>`;
  else if (moved && byId(r.to) && !byId(r.to).deleted) x = `<button class="where" data-a="goto" data-log="${esc(byId(r.to).log)}">${esc(logTitle(byId(r.to).log))}</button>`;
  else if (r.carry && r.status === 'open') x = `<span class="tally ${r.carry > 2 ? 'many' : ''}">${r.carry} kez taşındı${r.carry > 2 ? ', hâlâ gerekli mi?' : ''}</span>`;
  if (r.status === 'open') {
    if (r.due) { const [t, hot] = dueText(r.due); x += `<span class="tally ${hot ? 'many' : ''}">${t}</span>`; }
    if (r.wait) x += `<span class="tally wt">${esc(r.wait)}, ${span(B.now() - r.waitSince)} oldu${r.waitUntil ? `, ${dayName(r.waitUntil)} geri gelecek` : ''}</span>`;
    else if (r.back) x += `<span class="tally wt">beklemeden döndü: ${esc(r.back)}</span>`;
  }
  if (!moved) { const f = B.focusMs(B.sessions(r)); if (f >= 6e4) x += `<span class="tally">${span(f)} odak</span>`; }
  if (r.rep) x += (r.status === 'failed' ? '<span class="tally many">Yapılmadı</span>' : '') + `<button class="where rep" data-a="tab" data-p="tekrar" aria-label="Tekrarlayan iş. Tekrarları aç">${svg('rep')}</button>`;
  const w = whenText(r); if (w) x += `<span class="when">${w}</span>`;
  return `<div class="e ${cls}${fresh === r.id ? ' fresh' : ''}" data-id="${esc(r.id)}" ${r.status === 'open' && !r.rep ? 'draggable="true"' : ''} title="${esc(fullWhen(r))}">${star}${bullet}<div class="t" data-a="edit"><span>${rich(r.text)}</span>${x}</div>${o.wait ? btn('resume', 'Cevap geldi', 's') : ''}${moved ? '' : comBtn(r)}<button class="more" data-a="menu" aria-label="Seçenekler">${svg('more')}</button></div>` + (moved ? '' : threadHtml(r, o.print));
}
/* ---- yorumlar: iş kapanana kadar altına yazılır, taşınınca onunla gider ---- */
function comBtn(r) {
  const n = B.comments(r).length, s = B.subs(r); if (!n && (r.status !== 'open' || r.type === 'note')) return '';
  const lab = n ? [s.all && `${s.all} alt işten ${s.done} tanesi bitti`, n > s.all && `${n - s.all} yorum`].filter(Boolean).join(', ') : 'Yorum ya da alt iş ekle';
  return `<button class="more com${n ? ' has' : ''}" data-a="thread" aria-expanded="${thread === B.first(r).id}" aria-label="${lab}" title="${lab}">${svg(s.all ? 'sub' : 'com')}${n ? `<span>${s.all ? `${s.done}/${s.all}` : n}</span>` : ''}</button>`;
}
function cmHtml(c, open, all) {
  const task = c.type === 'task', dn = task && c.status === 'done', ic = svg(dn ? 'x' : task ? 'dot' : 'note');
  const b = task && open && !all ? `<button class="b" data-a="ctoggle" aria-label="${dn ? 'Alt işi yeniden aç' : 'Alt işi bitir'}">${ic}</button>` : `<span class="b">${ic}</span>`;
  return `<div class="cm${dn ? ' cdone' : ''}${fresh === c.id ? ' fresh' : ''}" data-id="${esc(c.id)}">${b}${edit === c.id
    ? `<textarea rows="1" data-k="edit" enterkeyhint="done" aria-label="Metni düzenle">${esc(c.text)}</textarea>` : `<span class="ct" ${open ? 'data-a="cedit"' : ''}>${rich(c.text)}</span>`}<small title="Yazıldı: ${dt(c.created)}">${dn && c.closed ? dt(c.closed) + ' bitti' : dt(c.created)}</small>${open && !all && edit !== c.id
    ? `<button class="cdel" data-a="cturn">${task ? 'Yoruma çevir' : 'Alt işe çevir'}</button><button class="cdel" data-a="cdel">Sil</button>` : ''}</div>`;
}
function threadHtml(r, all) {
  const cs = B.comments(r), root = B.first(r).id, on = thread === root, open = r.status === 'open'; if (!cs.length && !on) return '';
  // kapalıyken: açık alt işlerin hepsi ve son iki satır
  const show = on || all ? cs : cs.filter((c, i) => i >= cs.length - 2 || (open && c.type === 'task' && c.status === 'open')), hid = cs.length - show.length, k = 'com ' + root;
  return `<div class="thread" data-id="${esc(r.id)}">${hid ? `<button class="older" data-a="thread">${hid} satır daha göster</button>` : ''}${show.map(c => cmHtml(c, open, all)).join('')}${on && !all ? (open
    ? `<div class="cm"><button class="b" data-a="ctype" title="${ctask ? 'Alt iş' : 'Yorum'} yazılıyor. Değiştirmek için tıkla" aria-label="Tür: ${ctask ? 'alt iş' : 'yorum'}">${svg(ctask ? 'dot' : 'note')}</button><textarea rows="1" data-k="${esc(k)}" enterkeyhint="done" autocomplete="off" placeholder="${ctask ? 'Alt iş yaz, Enter ile ekle' : 'Yorum yaz, Enter ile ekle'}" aria-label="${ctask ? 'Alt iş ekle' : 'Yorum ekle'}">${esc(draft[k] || '')}</textarea><button class="cdel on" data-a="ctype">${ctask ? 'Yorum yaz' : 'Alt iş yaz'}</button></div>` : '<div class="cm"><small>Ana iş kapandı. Değiştirmek için yeniden aç.</small></div>') : ''}</div>`;
}
const TY = { task: ['dot', 'görev'], event: ['ev', 'etkinlik'], note: ['note', 'not'] };
function tipHtml(log) {
  const hm_ = (draft[log] || '').match(/(?:^|\s)#([^\s#]*)$/);
  if (hm_) { const l = [...B.tags()].filter(([k]) => k.startsWith(tagKey(hm_[1])) && k !== tagKey(hm_[1])).slice(0, 6); if (l.length) return `<div class="tip">${l.map(([, t]) => `<button data-a="tagpick" data-t="${esc(t.name)}">#${esc(t.name)}</button>`).join('')}</div>`; }
  const p = parseLine(draft[log] || '', today(), log, ntype[log]); if (!p.smart) return '';
  if (p.repeat) { const q = p.repeat; return `<div class="tip"><span>${esc(describe(q))} tekrarlanacak, ilki ${dayName(q.start)}</span><button data-a="literal" title="Shift+Enter">Olduğu gibi yaz</button></div>`; }
  const w = [p.log !== log && `${dayName(p.log.slice(4))} ${DAY[D(p.log.slice(4)).getDay()]}`, p.type !== (ntype[log] || 'task') && TY[p.type][1]].filter(Boolean).join(', ');
  return `<div class="tip"><span>${[w && `${w} olarak yazılacak`, p.due && `${w ? 's' : 'S'}on tarihi ${dayName(p.due)} ${DAY[D(p.due).getDay()]}`].filter(Boolean).join(', ')}</span><button data-a="literal" title="Shift+Enter">Olduğu gibi yaz</button></div>`;
}
function adder(log, ph) {
  const t = ntype[log] || 'task';
  return `<div class="e new" data-log="${esc(log)}"><span class="star"></span><button class="b" data-a="ntype" title="Tür: ${TY[t][1]}. Değiştirmek için tıkla" aria-label="Tür: ${TY[t][1]}">${svg(TY[t][0])}</button><textarea rows="1" data-k="add ${esc(log)}" enterkeyhint="done" autocomplete="off" placeholder="${ph || 'Yaz, Enter ile ekle'}" aria-label="${esc(logTitle(log))} sayfasına ekle">${esc(draft[log] || '')}</textarea></div><div class="tipbox" data-tip="${esc(log)}">${tipHtml(log)}</div>`;
}
/* ileriki günlerde sırası gelecek tekrarlar: yalnızca gösterilir, günü gelince yazılır */
const ghosts = d => d > today() ? recs('repeat').filter(q => !q.paused && occurs(q, d)) : [];
const ghostRows = d => ghosts(d).map(q => `<div class="e ghost"><span class="star">${q.priority ? '*' : ''}</span><span class="b">${svg('rep')}</span><div class="t"><span>${esc(q.text)}</span><button class="where" data-a="tab" data-p="tekrar">${esc(describe(q))}</button></div></div>`).join('');
const list = (l, ph) => (l.startsWith('day:') ? ghostRows(l.slice(4)) : '') + inLog(l).map(r => entry(r)).join('') + adder(l, ph);
/* gün sayfası: bugünde önce 3 iş, sonra son tarihi yaklaşanlar, sonra diğerleri; bekleyenler en altta */
const waits = r => r.wait && r.status === 'open', soon = r => r.status === 'open' && r.due && r.due <= addD(today(), 2);
function dayRows(d) {
  const now = d === today(), l = inLog('day:' + d).filter(r => !(now && waits(r))), tops = l.filter(r => r.top === d && !['migrated', 'scheduled'].includes(r.status)), rest = l.filter(r => !tops.includes(r));
  if (now) rest.sort((a, b) => soon(b) - soon(a) || 0);
  const can = now && tops.length < 3 && rest.some(r => r.type === 'task' && r.status === 'open'), fin = tops.length === 3 && tops.every(r => r.status === 'done');
  const top = tops.length || can ? `<div class="top3" ${now ? 'data-drop="top"' : ''}><h2>${fin ? 'Günün 3 işi bitti' : 'Günün 3 işi'}</h2>${tops.map(r => entry(r)).join('')}${can ? `<button class="pick" data-a="picktop">${tops.length ? `${3 - tops.length} iş daha seçebilirsin` : 'Bugün en önemli 3 iş hangisi? Seç'}</button>` : ''}</div>` : '';
  return top + ghostRows(d) + rest.map(r => entry(r)).join('') + adder('day:' + d);
}
function dayExtra(d) {
  if (d !== today()) return '';
  const all = recs('entry').filter(r => r.type === 'task' && r.status === 'open' && live(r)), w = all.filter(r => r.wait).sort((a, b) => (a.waitUntil || '9') < (b.waitUntil || '9') ? -1 : 1);
  const due = all.filter(r => r.due && r.due <= addD(d, 3) && !r.wait && r.log !== 'day:' + d).sort((a, b) => a.due < b.due ? -1 : 1);
  return (due.length ? `<h2>Son tarihi yaklaşanlar</h2>${due.map(r => entry(r, { where: 1 })).join('')}` : '') + (w.length ? `<h2>Beklemede <small>${w.length}</small></h2>${w.map(r => entry(r, { wait: 1 })).join('')}` : '');
}
const head = (t, hl, sub, nav) => `<div class="head">${t ? `<h1 style="--hl:var(${hl})">${esc(t)}</h1>` : ''}${sub ? `<span class="sub">${esc(sub)}</span>` : ''}${nav ? `<span class="nav">${nav}</span>` : ''}</div>`;
const btnPrev = `<button data-a="prev" aria-label="Önceki">${svg('prev')}</button>`, btnNext = `<button data-a="next" aria-label="Sonraki">${svg('next')}</button>`;
const btn = (a, t, c = '') => `<button class="btn ${c}" data-a="${a}">${t}</button>`;
const daysIn = m => new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();

/* ---- sayfalar: [sol, sağ] ---- */
const P = {
  gun() {
    const d = V.k, t = today(), n = Math.round((D(d) - D(t)) / 864e5), mon = addD(d, -((D(d).getDay() + 6) % 7));
    const sub = DAY[D(d).getDay()] + ({ '-1': ', dün', 0: ', bugün', 1: ', yarın' }[n] || '');
    const week = [...Array(7)].map((_, i) => addD(mon, i)).map(x => { const o = inLog('day:' + x).filter(r => r.status === 'open' && r.type !== 'note' && !r.wait).length + ghosts(x).length;
      return `<button class="d${x === d ? ' sel' : ''}${x === t ? ' now' : ''}" data-a="goto" data-log="day:${x}" data-drop="day:${x}" aria-label="${dayName(x)}${o ? `, ${o} açık kayıt` : ''}" ${x === d ? 'aria-current="date"' : ''}><small>${DS[D(x).getDay()]}</small>${D(x).getDate()}${o ? `<i data-n="${'•'.repeat(Math.min(o, 4))}"></i>` : ''}</button>`; }).join('');
    const all = recs('entry').filter(r => r.type === 'task'), on = f => all.filter(r => f(r) && iso(new Date(f(r))) === d);
    const wrote = on(r => !r.from && !r.rep && createdOf(r)), fin = on(r => r.status === 'done' && closedOf(r)).sort((a, b) => closedOf(a) - closedOf(b));
    const d0 = D(d).setHours(0, 0, 0, 0), foc = B.focusMs(B.focusIn(d0, D(addD(d, 1)).setHours(0, 0, 0, 0)));
    const s = n > 0 ? '' : [wrote.length && `${wrote.length} iş yazıldı`, fin.length && `${fin.length} iş bitti`, all.filter(r => r.log === 'day:' + d && r.status === 'failed').length && `${all.filter(r => r.log === 'day:' + d && r.status === 'failed').length} iş yapılmadı`, foc >= 6e4 && `${span(foc)} odaklandın`].filter(Boolean).join(', ');
    const lng = fin.filter(r => !r.rep).reduce((a, r) => createdOf(r) && (!a || closedOf(r) - createdOf(r) > closedOf(a) - createdOf(a)) ? r : a, null);
    return [head(dayName(d), '--yellow', sub) + `<div class="rows">${dayRows(d)}</div>${dayExtra(d)}`,
      `<div class="week"><span class="nav">${btnPrev}</span>${week}<span class="nav">${btnNext}</span></div><div class="after"><svg class="trace" aria-hidden="true"></svg><div class="space"></div>${s ? `<p class="sum">${s}.${lng && closedOf(lng) - createdOf(lng) > 864e5 ? ` En uzun bekleyen: ${esc(lng.text)}, ${span(closedOf(lng) - createdOf(lng))}.` : ''}</p>` : ''}${n <= 0 && [5, 6, 0].includes(D(t).getDay()) && n > -7 ? btn('week', 'Haftalık özet') : ''}</div>`];
  },
  ay() {
    const m = V.k, dues = new Map(); let c = ''; for (const r of recs('entry')) if (r.due && r.status === 'open' && r.log !== 'day:' + r.due) dues.set(r.due, [...(dues.get(r.due) || []), r]);
    for (let i = 1; i <= daysIn(m); i++) {
      const d = `${m}-${pad(i)}`, w = D(d).getDay(), k = (w ? '' : ' sun') + (d === today() ? ' now' : '');
      const it = inLog('day:' + d).filter(r => r.type === 'event' || (r.type === 'task' && ['open', 'done', 'failed'].includes(r.status))).sort((a, b) => (b.type === 'event') - (a.type === 'event')).map(r => `<i class="${{ done: 'x', failed: 'f' }[r.status] || ''}">${esc(r.text)}</i>`).join('') + ghosts(d).map(q => `<i class="g">${esc(q.text)}</i>`).join('') + (dues.get(d) || []).map(r => `<i class="f">Son gün: ${esc(r.text)}</i>`).join('');
      c += `<span class="d${k}">${i}</span><span class="w${k}">${DS[w]}</span><button class="row${k}" data-a="goto" data-log="day:${d}" data-drop="day:${d}" aria-label="${dayName(d)} sayfasını aç">${it}</button>`;
    }
    return [head(MON[+m.slice(5) - 1], '--pink', m.slice(0, 4), btnPrev) + `<div class="cal">${c}</div>`,
      head('Ayın işleri', '--pink', '', btnNext) + list('month:' + m) + `<div class="acts foot">${btn('week', 'Haftalık özet')}${btn('review', 'Ay sonu değerlendirmesi')}${btn('print', 'PDF olarak kaydet')}</div>`];
  },
  degerlendirme() {
    const m = V.k, v = B.review(m), mon = l => MON[+l.slice(5) - 1], next = v.target.split(':')[1];
    const left = v.open.map(r => `<div class="rv" data-id="${esc(r.id)}"><div class="t0"><span class="star">${r.priority ? '*' : ''}</span><span class="b">${svg('dot')}</span><span class="t">${esc(r.text)}<span class="tally ${r.carry > 2 ? 'many' : ''}">${createdOf(r) ? span(B.now() - createdOf(r)) + ' önce yazıldı' : ''}${r.carry ? `, ${r.carry} kez taşındı` : ''}</span></span></div>
      <div class="ch">${r.log === v.target ? `<span class="where">${mon(next)} sayfasında</span>` : `<button class="btn s" data-a="rkeep" data-log="${v.target}">${mon(next)} ayına taşı</button>`}${btn('rdrop', 'Bırak', 's')}</div></div>`).join('');
    return [head(mon(m) + ' değerlendirmesi', '--pink', '', btnPrev) + (v.open.length ? `<p>${v.open.length} iş hâlâ açık. Her biri için sor: gerçekten gerekli mi?</p>${left}` : `<p>${v.done.length ? 'Açık iş kalmadı.' : 'Bu ayda henüz iş yok.'}</p>`),
      head('Biten işler', '--mint', String(v.done.length), btnNext) + `<div class="showwhen">` + (v.median !== null && v.done.length > 1 ? `<p>İşlerin yarısı yazıldıktan sonra ${span(v.median)} içinde bitti.</p>` : '') + (v.done.filter(r => !r.rep).map(r => entry(r)).join('') || (v.done.length ? '' : '<p class="empty">Bu ay biten iş yok.</p>')) + '</div>' +
      repSum(v, m) +
      (v.dropped.some(r => !r.rep) ? `<h2>Bırakılanlar</h2>${v.dropped.filter(r => !r.rep).map(r => entry(r)).join('')}` : '') + (v.habits.length ? `<h2>Alışkanlıklar</h2>${v.habits.map(h => `<div class="idx plain"><span>${esc(h.text)}</span><span>${h.n} gün</span></div>`).join('')}` : '')];
  },
  gelecek() {
    const f = i => { const m = addM(V.k, i); return `<div class="fut" data-drop="future:${m}"><h2><button data-a="goto" data-log="month:${m}">${monName(m)}</button></h2>${recs('entry').filter(r => r.type === 'event' && r.status === 'open' && r.log.startsWith('day:' + m)).sort((a, b) => a.log < b.log ? -1 : 1).map(r => entry(r, { where: 1 })).join('')}${list('future:' + m, 'Bu aya ekle')}</div>`; };
    return [head('Gelecek planı', '--mint', '', btnPrev) + f(0) + f(1) + f(2), head('', '', '', btnNext) + f(3) + f(4) + f(5)];
  },
  hafta() {
    const w = B.week(V.k), t = `${D(w.from).getDate()}${w.from.slice(5, 7) === w.to.slice(5, 7) ? '' : ' ' + MON[+w.from.slice(5, 7) - 1]} – ${dayName(w.to)}`, E = (l, o) => l.map(r => entry(r, o)).join('');
    const days = [...Array(7)].map((_, i) => addD(w.from, i)).map(d => [d, w.done.filter(r => !r.rep && iso(new Date(closedOf(r))) === d)]).filter(x => x[1].length), rp = w.done.filter(r => r.rep).length;
    const s = [`${w.done.length} iş bitti`, w.failed.length && `${w.failed.length} tekrar yapılmadı`, w.focus >= 6e4 && `${span(w.focus)} odaklandın`].filter(Boolean).join(', ');
    return [head(t, '--mint', '', btnPrev) + `<p>${s}.</p>` + (days.map(([d, l]) => `<h2>${DAY[D(d).getDay()]}</h2>${E(l)}`).join('') || '<p class="empty">Bu hafta biten iş yok.</p>') + (rp || w.failed.length ? repSum({ done: w.done, failed: w.failed, dropped: [] }) : ''),
      head(w.now ? 'Devam edenler' : 'Sonraki hafta', '--mint', '', btnNext) + (w.now ? E(w.open) || '<p class="empty">Açık iş yok.</p>' : '') + (w.wait.length ? `<h2>Beklemede</h2>${E(w.wait)}` : '') + (w.next.length ? (w.now ? '<h2>Gelecek hafta</h2>' : '') + E(w.next, { where: 1 }) : w.now ? '' : '<p class="empty">Etkinlik ya da son tarih yok.</p>') + `<div class="acts foot">${btn('report', 'Raporu kopyala', 'main')}</div><p class="empty">${FULL[B.space]} için düz metin rapor. Mail ya da mesaja yapıştırabilirsin. Yorumlar rapora girmez.</p>`];
  },
  etiket() {
    const g = B.tags().get(V.k), l = g ? recs('entry').filter(r => g.items.has(r)) : [], op_ = l.filter(r => r.status === 'open' && r.type === 'task'), dn = l.filter(r => r.status !== 'open' && r.type === 'task').reverse(), ot = l.filter(r => r.type !== 'task').reverse();
    const f = l.reduce((t, r) => t + B.focusMs(B.sessions(r)), 0), E = x => x.map(r => entry(r, { where: 1 })).join('');
    return [head('#' + (g?.name || V.k), '--peach', f >= 6e4 ? `${span(f)} odak` : '') + '<h2>Açık işler</h2>' + (E(op_) || '<p class="empty">Bu konuda açık iş yok.</p>') + (ot.length ? `<h2>Not ve etkinlikler</h2>${E(ot)}` : ''), head('Kapananlar', '--mint', String(dn.length)) + `<div class="showwhen">${E(dn) || '<p class="empty">Henüz kapanan yok.</p>'}</div>`];
  },
  tekrar() {
    const qs = recs('repeat'), f = form(), t = today();
    const rows = qs.map(q => { const x = B.results(q), n = q.paused ? null : upcoming(q, x.all.some(r => r.log === 'day:' + t && r.status !== 'open') ? addD(t, 1) : t)[0], tot = x.done + x.failed;
      return `<div class="rq${q.paused ? ' off' : ''}" data-id="${esc(q.id)}"><div class="e"><span class="star">${q.priority ? '*' : ''}</span><span class="b">${svg('rep')}</span><button class="t" data-a="redit">${esc(q.text)}</button><button class="more on" data-a="rmenu" aria-label="Seçenekler">${svg('more')}</button></div>
        <div class="rs"><span>${esc(describe(q))}. ${q.paused ? 'Duraklatıldı.' : n ? `Sıradaki: ${n === t ? 'bugün' : n === addD(t, 1) ? 'yarın' : dayName(n) + ' ' + DAY[D(n).getDay()]}.` : 'Süresi doldu.'}</span>
        ${x.all.length ? `<div class="marks">${x.all.slice(-21).map(r => `<button class="m ${r.status}" data-a="goto" data-log="${r.log}" title="${dayName(r.log.slice(4))}: ${{ done: 'yapıldı', failed: 'yapılmadı', cancelled: 'atlandı', open: 'bugün açık' }[r.status]}" aria-label="${dayName(r.log.slice(4))}, ${{ done: 'yapıldı', failed: 'yapılmadı', cancelled: 'atlandı', open: 'açık' }[r.status]}"></button>`).join('')}</div>` : ''}
        ${tot ? `<span class="rn">${[x.done && `${tot} günün ${x.done}’${ek(x.done)} yapıldı`, x.failed && `<span class="bad">${x.failed} kez yapılmadı</span>`, x.streak > 1 && `son ${x.streak} seferi aksatmadın`].filter(Boolean).join(', ')}</span>` : ''}</div></div>`; }).join('');
    const o = (k, l) => `<select id="f-${k}" data-f="${k}">${l.map(([v, x]) => `<option value="${v}" ${String(f[k]) === String(v) ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
    return [head('Tekrarlayan işler', '--mint') + (rows || '<p class="empty">Henüz tekrar yok. Sağdan ekle ya da günlük sayfaya “her pazartesi rapor” yaz.</p>'),
      head(f.id ? 'Tekrarı düzenle' : 'Yeni tekrar', '--mint') + `<div class="line" style="margin-bottom:var(--g)"><input data-k="rtext" value="${esc(draft.rtext || '')}" placeholder="Ne tekrarlanacak?" aria-label="Tekrarlanacak iş" autocomplete="off"></div>
      <div class="set"><label for="f-every">Aralık</label><span class="iv"><input id="f-every" data-f="every" type="number" min="1" max="999" inputmode="numeric" value="${esc(f.every)}">${o('unit', [['day', 'günde bir'], ['week', 'haftada bir'], ['month', 'ayda bir']])}</span>
      ${f.unit === 'week' ? `<span>Günler</span><span class="wd">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button id="f-d${d}" data-a="rday" data-d="${d}" aria-pressed="${f.days.includes(d)}" aria-label="${DAY[d]}">${DS[d]}</button>`).join('')}</span>` : ''}
      <label for="f-start">Başlangıç</label><input id="f-start" data-f="start" type="date" value="${esc(f.start)}"><label for="f-until">Bitiş</label><span class="iv"><input id="f-until" data-f="until" type="date" value="${esc(f.until)}"><small>boşsa sürer</small></span>
      <label for="f-pri">Önemli</label><input id="f-pri" data-f="priority" type="checkbox" ${f.priority ? 'checked' : ''}></div><p id="f-prev">${formPreview()}</p>
      <div class="acts">${btn('rsave', f.id ? 'Değişikliği kaydet' : 'Tekrarı ekle', 'main')}${f.id ? btn('rcancel', 'Vazgeç') : ''}</div><p class="empty">Günü gelince o günün sayfasına yazılır. Gün bitene kadar kapatmazsan “yapılmadı” olarak kaydedilir ve ertesi güne taşınmaz.</p>`];
  },
  aliskanlik() {
    const m = V.k, n = daysIn(m), hs = recs('habit'), on = new Set(recs('mark').filter(r => r.on).map(r => r.id));
    const grid = (a, b, left) => {
      const nm = left || phone.matches;
      let o = `<div class="hab" style="grid-template-columns:${nm ? '143px ' : ''}repeat(${b - a + 1},${phone.matches ? '30px' : 'minmax(0,var(--g))'})${left ? '' : ' 52px'}">` + (nm ? '<span></span>' : '');
      for (let i = a; i <= b; i++) o += `<span class="h${m + '-' + pad(i) === today() ? ' now' : ''}">${i}</span>`;
      if (!left) o += '<span></span>';
      hs.forEach((h, j) => {
        if (nm) o += `<button class="n" data-a="hmenu" data-id="${esc(h.id)}" title="${esc(h.text)}: adını değiştir veya sil">${esc(h.text)}</button>`;
        for (let i = a; i <= b; i++) { const d = `${m}-${pad(i)}`, k = on.has(h.id + '|' + d); o += `<button class="c${k ? ' on' : ''}" style="--h:var(${HC[j % 6]})" data-a="mark" data-id="${esc(h.id)}" data-d="${d}" aria-pressed="${k}" aria-label="${esc(h.text)}, ${dayName(d)}" ${d > today() ? 'disabled' : ''}></button>`; }
        if (!left) { let c = 0; for (let i = 1; i <= n; i++) c += on.has(`${h.id}|${m}-${pad(i)}`); o += `<span class="sum">${c}/${n}</span>`; }
      });
      return o + '</div>';
    };
    return [head('Alışkanlıklar', '--lilac', monName(m), btnPrev) + grid(1, 15, true) + `<div class="line" style="margin-top:var(--g)"><input data-k="habit" value="${esc(draft.habit || '')}" placeholder="Yeni alışkanlık yaz, Enter ile ekle" aria-label="Yeni alışkanlık"></div>`, head('', '', '', btnNext) + grid(16, n, false)];
  },
  dizin() {
    const cs = recs('collection'), f = q.trim(), hit = f ? recs('entry').filter(r => live(r) && [r, ...(['migrated', 'scheduled'].includes(r.status) ? [] : B.comments(r))].some(x => lower(x.text).includes(lower(f)))).reverse().slice(0, 60) : [];
    const months = [...new Set(recs('entry').filter(r => /^(day|month):/.test(r.log)).map(r => r.log.split(':')[1].slice(0, 7)))].sort().reverse();
    const tg = [...B.tags()].sort((a, b) => a[0] < b[0] ? -1 : 1);
    const row = (l, t, c) => `<button class="idx" data-a="goto" data-log="${esc(l)}" ${l.startsWith('col') ? `data-drop="${esc(l)}"` : ''}><span>${esc(t)}</span><span>${c}</span></button>`;
    const key = [['dot', 'Görev'], ['x', 'Bitti'], ['wait', 'Beklemede'], ['fail', 'Tekrarlayan iş, yapılmadı'], ['mig', 'Başka sayfaya taşındı'], ['sch', 'Gelecek bir aya planlandı'], ['ev', 'Etkinlik'], ['note', 'Not']];
    return [head('Dizin', '--peach') + `<div class="line" style="margin-bottom:var(--g)"><input data-k="search" value="${esc(q)}" placeholder="Defterde ara" aria-label="Defterde ara"></div>` +
      (f ? (hit.map(r => entry(r, { where: 1 })).join('') || `<p class="empty">“${esc(f)}” geçen kayıt yok.</p>`) : `<h2>Koleksiyonlar</h2>${cs.map(c => row('col:' + c.id, c.text, inLog('col:' + c.id).length)).join('')}<div class="line"><input data-k="col" value="${esc(draft.col || '')}" placeholder="Yeni koleksiyon: okunacak kitaplar, tatil planı…" aria-label="Yeni koleksiyon"></div><h2>Etiketler</h2>${tg.length ? `<div class="tags">${tg.map(([k, t]) => `<button class="btn s" data-a="tag" data-t="${esc(k)}">#${esc(t.name)} <small>${t.items.size}</small></button>`).join('')}</div>` : '<p class="empty">Kayda ya da yoruma #konu yaz, aynı konudakiler burada toplanır.</p>'}${months.length ? '<h2>Aylar</h2>' + months.map(m => row('month:' + m, monName(m), '')).join('') : ''}`),
      head('Anahtar', '--peach') + `<div class="key">${key.map(([i, t]) => `<span class="b">${svg(i)}</span><span>${t}</span>`).join('')}<span class="star">*</span><span>Önemli</span></div>
      <h2>Yazarken anlar</h2><p>“yarın 14:00 diş hekimi” yarının etkinliği olur.<br>“cuma günü raporu gönder” cumaya yazılır.<br>“her pazartesi rapor”, “3 günde bir çiçekleri sula”, “her ayın 5’i kira” tekrarlanır.<br>“15 ocak vergi” 15 Ocak’a yazılır.<br>“cumaya kadar teklif” cumayı son tarih yapar.<br>“#proje” yazınca kayıt o etikette toplanır.<br>“- fikir” not, “* fatura” önemli görev olur.</p>
      <h2>Taşımak</h2><p>Bir işi tutup hafta şeridindeki güne, Ay ya da Gelecek ayracına bırak.</p>
      <h2>Klavye</h2><p>N yeni satır, B bugün, D diğer defter, / arama, sol ve sağ ok sayfa çevirir.</p>`];
  },
  kol() {
    const c = byId(V.k), l = inLog('col:' + V.k), cut = phone.matches ? 1e9 : Math.max(10, Math.floor(($('#L').clientHeight - 180) / 26)), b = l.slice(cut), add = adder('col:' + V.k);
    return [head(c.text, '--peach', '', `<button data-a="cmenu" data-id="${esc(V.k)}" aria-label="Koleksiyon seçenekleri">${svg('more')}</button>`) + l.slice(0, cut).map(r => entry(r)).join('') + (b.length ? '' : add), head('') + (b.length ? b.map(r => entry(r)).join('') + add : '')];
  },
  ayar() {
    const b = st.bridge, base = new URL('.', location.href).href; let g;
    if (invite) g = `<p>Bu cihaz, bağlantıdaki deftere bağlanmak istiyor:<span class="path">${esc(invite.url)}</span></p><p>Bağlantıyı kendi defterinden sen kopyaladıysan bağlan. Başkasından geldiyse bağlanma, yazdıkların onun Drive’ına gider.</p><div class="acts">${btn('accept', 'Defterime bağlan', 'main')}${btn('refuse', 'Vazgeç')}</div>`;
    else if (b) g = `<p>${st.error ? `<span class="bad">${esc(st.error)}. Yazdıkların bu cihazda duruyor, bağlantı gelince gönderilecek.</span>` : `Bağlı. Defterin Drive’ında BulletJournal klasöründe, son 30 günün yedeği de yanında.${st.last ? ` Son eşitleme ${dt(st.last)}.` : ''}`}</p><div class="acts">${btn('sync', 'Şimdi eşitle')}${btn('unlink', 'Bağlantıyı kes')}</div>
      <h2>Telefon ve başka bilgisayar</h2><p>Bu bağlantıyı diğer cihazında aç, defterin gelsin. Bağlantı defterinin anahtarıdır, kimseye gönderme.</p><div class="acts">${btn('invite', 'Cihaz bağlantısını kopyala')}</div>`;
    else g = `<p>Şu an yalnızca bu tarayıcıda kayıtlı.</p><h2>Defterin başka cihazda bağlıysa</h2><p>O cihazda Ayarlar’dan “Cihaz bağlantısını kopyala”ya bas, bağlantıyı buraya yapıştır. Aşağıdaki adımları tekrarlama.</p><div class="line"><input data-k="join" autocomplete="off" value="${esc(draft.join || '')}" placeholder="Cihaz bağlantısı" aria-label="Cihaz bağlantısı"></div><div class="acts">${btn('join', 'Bu cihazı bağla')}</div>
      <h2>İlk kez bağlıyorsan</h2><ol>
      <li>Köprü kodunu kopyala.<br>${btn('code', 'Kodu kopyala', 'main')}</li>
      <li><a href="https://script.google.com/create" target="_blank" rel="noopener">Google Apps Script</a>’i aç, içindekileri sil, kodu yapıştır, kaydet.</li>
      <li>Dağıt (Deploy), Yeni dağıtım (New deployment), tür olarak Web uygulaması (Web app) seç. Yürüten: Ben (Me). Erişim: Herkes (Anyone).</li>
      <li>Dağıt’a bas ve Drive iznini ver. Google “doğrulanmadı” derse Gelişmiş’e basıp devam et; kod senin kendi kodun.</li>
      <li>Verdiği web uygulaması adresini buraya yapıştır:<div class="line"><input data-k="drive" value="${esc(draft.drive || '')}" placeholder="https://script.google.com/macros/s/…/exec" aria-label="Köprü adresi"></div>${btn('link', 'Drive’a bağla')}</li></ol>`;
    const cmd = b && `irm ${base}bullet-journal-mcp.mjs -OutFile "$HOME\\bullet-journal-mcp.mjs"; claude mcp add --scope user bulletjournal '--' node "$HOME\\bullet-journal-mcp.mjs" "${b.url}" "${b.key}"`;
    return [head('Ayarlar', '--sky') + '<h2>Google Drive</h2>' + g + (invite ? '' : mailHtml()),
      head('') + `<h2>Claude Code</h2><p>${b ? 'Komutu PowerShell’de bir kez çalıştır. Sonra Claude Code’a “yarına diş hekimini ekle” ya da “bu hafta ne bitirdim” diyebilirsin. Komut defterinin anahtarını içerir.' : 'Önce Drive’a bağlan, komut burada çıkacak.'}</p>${b ? `<div class="acts">${btn('copycmd', 'Komutu kopyala')}</div>` : ''}<div id="cmd" hidden>${esc(cmd)}</div>
      <h2>Gün sonu taşıma</h2><p>${B.autoCarry ? 'Açık. Bitmeyen işler ertesi gün bugüne, bitmeyen aylık işler yeni aya geçer.' : 'Kapalı. Bitmeyen işler yazıldıkları sayfada kalır.'}</p><div class="acts">${btn('auto', B.autoCarry ? 'Otomatik taşımayı kapat' : 'Otomatik taşımayı aç')}</div>
      <h2>Defterler</h2><p>Açık olan: ${FULL[B.space]}. D tuşu ya da defter düğmeleri diğerine geçirir. Tek bir kaydı aktarmak için menüsünü kullan.</p><div class="acts">${btn('allover', `Bu defterdeki her şeyi ${TO[other()]} aktar`)}</div>
      <h2>Görünüm</h2><div class="acts">${btn('paper', document.documentElement.dataset.kagit === 'siyah' ? 'Beyaz sayfaya geç' : 'Siyah sayfaya geç')}${btn('font', document.documentElement.dataset.yazi === 'el' ? 'Düz yazıya geç' : 'El yazısına geç')}</div>
      <h2>Dosya</h2><p>Masaüstü sürümündeki defterini de buradan yükleyebilirsin: %AppData%\\BulletJournal klasöründeki journal.json.</p><div class="acts">${btn('export', 'Defteri indir')}<button class="btn" data-a="import">Dosyadan yükle</button></div><input type="file" id="file" accept=".json" hidden>`];
  },
};
const mail = o => op({ op: 'mail', ...o, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, url: new URL('.', location.href).href });
function mailHtml() {
  const m = { hour: 8, lead: 30, days: 3, evening: 20, books: 'ikisi', ...byId('set:mail') }, d = byId('set:mailDurum'), h = '<h2>Mail bildirimleri</h2>';
  if (!st.bridge) return h + '<p>Mailleri Drive köprün gönderir. Önce Drive’a bağlan.</p>';
  const steps = `<ol>
    <li>Yeni köprü kodunu kopyala.<br>${btn('code', 'Kodu kopyala', 'main')}</li>
    <li><a href="https://script.google.com/home" target="_blank" rel="noopener">Apps Script</a>’te köprü projeni aç, eski kodu silip bunu yapıştır, kaydet.</li>
    <li>Üstteki işlev listesinden “kur”u seç, Çalıştır’a (Run) bas, izin isterse ver. Deneme maili gelir ve bu adımlar bir dakika içinde kaybolur.</li></ol><p>Yeniden dağıtma, adresin değişmesin.</p>`;
  if (!d) return h + `<p>Sabah özeti, yaklaşan etkinlikler ve hatırlatmalar yalnızca kendi Gmail adresine gelir. Köprünün mail gönderebilmesi için bir kez:</p>${steps}`;
  const old = (d.surum || 1) < 4 ? `<p><b>Akşam uyarısı, bekleyen işler ve son tarihler için köprü kodunu yenile:</b></p>${steps}` : '';
  const sel = (k, o) => `<select data-mail="${k}" id="mail-${k}">${o.map(([v, t]) => `<option value="${v}" ${String(m[k]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  return h + old + `<p>${m.on ? 'Açık.' : 'Kapalı.'} Mailler ${esc(d.adres || 'kendi adresin')} adresine gelir.${d.son ? ` Son mail ${dt(d.son)}.` : ''}</p>` + (m.on ? `<div class="set"><label for="mail-hour">Sabah özeti</label>${sel('hour', [[-1, 'Gönderme'], ...[5, 6, 7, 8, 9, 10, 11, 12].map(x => [x, pad(x) + ':00'])])}
    <label for="mail-days">Etkinlik yaklaşınca</label>${sel('days', [[0, 'Haber verme'], [1, '1 gün kala'], [2, '2 ve 1 gün kala'], [3, '3, 2 ve 1 gün kala'], [7, 'Son 7 gün her gün']])}
    <label for="mail-lead">Saatli kayıtlar</label>${sel('lead', [[0, 'Hatırlatma'], [15, '15 dk önce'], [30, '30 dk önce'], [60, '1 saat önce'], [120, '2 saat önce']])}
    <label for="mail-evening">Akşam uyarısı</label>${sel('evening', [[-1, 'Gönderme'], ...[17, 18, 19, 20, 21, 22].map(x => [x, x + ':00'])])}
    <label for="mail-books">Defterler</label>${sel('books', [['ikisi', 'Özel ve İş'], ['ozel', 'Yalnızca Özel'], ['is', 'Yalnızca İş']])}</div><p>Zamanlar yaklaşık 10 dakika oynayabilir.</p>` : '') + `<div class="acts">${btn('mail', m.on ? 'Mailleri kapat' : 'Mailleri aç', m.on ? '' : 'main')}</div>`;
}
/* ay değerlendirmesinde her tekrar tek satır */
function repSum(v, m) {
  const dayOf = r => m ? +r.log.slice(12) : DAY[D(r.log.slice(4)).getDay()]; const all = [...v.done, ...v.failed, ...v.dropped].filter(r => r.rep), ids = [...new Set(all.map(r => r.rep))]; if (!ids.length) return '';
  return '<h2>Tekrarlar</h2>' + ids.map(id => { const l = all.filter(r => r.rep === id), n = s => l.filter(r => r.status === s), f = n('failed').sort((a, b) => a.log < b.log ? -1 : 1).map(dayOf);
    return `<div class="rsum"><span>${esc(byId(id)?.text || l[0].text)}</span><span>${[n('done').length && `${n('done').length} kez yapıldı`, n('cancelled').length && `${n('cancelled').length} kez atlandı`].filter(Boolean).join(', ')}${f.length ? `${f.length < l.length ? ', ' : ''}<span class="bad">${f.length} kez yapılmadı (${f.join(', ')}${m ? ' ' + MON[+m.slice(5) - 1] : ''})</span>` : ''}</span></div>`; }).join('');
}
/* ---- tekrar formu ---- */
const ek = n => { const t = String(n), l = +t.slice(-1), tens = +t.slice(-2, -1); return l ? ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'][l] : n === 0 ? 'ı' : tens ? ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'][tens] : 'ü'; };
const newForm = () => ({ every: 1, unit: 'week', days: [D(today()).getDay()], start: today(), until: '', priority: false });
const form = () => draft.form ||= newForm();
function formPreview() {
  const f = form(), n = +f.every; if (!(n >= 1 && n <= 999) || !f.start || (f.unit === 'week' && !f.days.length)) return 'Aralığı ve günleri seç.';
  const q = { ...f, every: Math.floor(n) }, l = upcoming(q, today(), 4); return `<b>${esc(describe(q))}.</b> ${l.length ? `Günleri: ${l.map(dayName).join(', ')}${l.length === 4 ? '…' : '.'}` : 'Bu aralıkta gelecek gün yok.'}`;
}
function openForm(q) { draft.form = q ? { id: q.id, every: q.every || 1, unit: q.unit || 'week', days: [...(q.days || [])], start: q.start || today(), until: q.until || '', priority: !!q.priority } : newForm(); if (draft.form.unit === 'week' && !draft.form.days.length) draft.form.days = [D(today()).getDay()]; draft.rtext = q?.text || ''; }
async function saveForm() {
  const f = form(), edit = !!f.id, r = await op({ op: 'repeat', ...f, text: draft.rtext || '' });
  if (r) { openForm(); render(); toast(edit ? 'Tekrar güncellendi. Geçmişi değişmedi.' : `Eklendi. İlk günü: ${upcoming(r, today()).map(dayName)[0] || 'yok'}.`); }
}
const TABS = [['gun', 'Bugün', '--yellow'], ['ay', 'Ay', '--pink'], ['gelecek', 'Gelecek', '--mint'], ['tekrar', 'Tekrar', '--mint'], ['aliskanlik', 'Alışkanlık', '--lilac'], ['dizin', 'Dizin', '--peach'], ['ayar', 'Ayarlar', '--sky']];
const PARENT = { kol: 'dizin', etiket: 'dizin', degerlendirme: 'ay', hafta: 'ay' }, monday = d => addD(d, -((D(d).getDay() + 6) % 7));

/* ---- günün izi: soldaki her satırın yazıldığı andan bittiği ana çizgisi ---- */
function drawTrace() {
  const s = $('#R .trace'); if (!s || phone.matches) return;
  const d = V.k, t = today(), now = B.now(), t0 = D(d).setHours(0, 0, 0, 0), rows = [...document.querySelectorAll('#L .rows .e[data-id]')], top = $('#L .rows').offsetTop;
  const W = $('#R').clientWidth - parseFloat(getComputedStyle($('#R')).paddingLeft) - parseFloat(getComputedStyle($('#R')).paddingRight), H = $('#L .rows').offsetHeight;
  const day = ms => (ms - t0) / 36e5, items = rows.map(e => { const b = e.querySelector('.b'); return [byId(e.dataset.id), e.offsetTop - top + b.offsetTop + b.offsetHeight / 2]; }).filter(x => x[0]);
  let a = 7, b = 23; const see = h => { if (h >= 0 && h < 24) { a = Math.min(a, Math.floor(h)); b = Math.max(b, Math.ceil(h + .3)); } };
  items.forEach(([r]) => { if (!r.rep) see(day(createdOf(r))); if (closedOf(r)) see(day(closedOf(r))); B.sessions(r).forEach(f => see(day(f.start))); B.comments(r).forEach(c => see(day(c.created))); }); if (d === t) see(day(now)); b = Math.min(24, b);
  const X = h => (Math.min(Math.max(h, a), b) - a) / (b - a) * W, big = Math.max(H, 26 * 6);
  let o = '';
  for (let h = Math.ceil(a / 3) * 3; h <= b; h += 3) o += `<path class="ax" d="M${X(h)} -4V${big}"/><text x="${X(h)}" y="-9" text-anchor="middle">${pad(h % 24)}</text>`;
  const g = (n, x, y) => `<g transform="translate(${x - 10} ${y - 10}) scale(.833)">${I[n]}</g>`;
  if (d <= t || items.some(([r]) => timeOf(r.text) !== null)) for (const [r, y] of items) {
    const c = createdOf(r), e = closedOf(r), ch = c && !r.rep ? day(c) : -1, eh = e ? day(e) : null; let k = '';
    const tm = r.type === 'event' ? timeOf(r.text) : null;
    if (r.type === 'event') k = tm !== null ? g('ev', X(tm / 60), y) : '';
    else if (d <= t && r.type === 'note') { if (ch >= 0 && ch < 24) k = g('note', X(ch), y); }
    else if (d <= t && c && ch < 24) {
      const out = r.status !== 'open' && eh !== null, inDay = out && eh >= 0 && eh < 24, x1 = ch < 0 ? 0 : X(ch), x2 = Math.max(x1 + 3, inDay ? X(eh) : d === t ? X(day(now)) : W);
      const col = { done: '--mint', open: '--hi', failed: '--fail' }[r.status] || '--moved', end = r.status === 'open' ? (d === t ? '' : 'dot') : r.status === 'cancelled' ? 'note' : glyph(r);
      k = `<path class="hit" d="M${x1} ${y}H${x2}"/><path class="bar" style="stroke:var(${col})" d="M${x1} ${y}H${x2}"/>` + (ch >= 0 ? g('dot', x1, y) : '') + (end ? g(end, x2, y) : '');
      const lab = r.status === 'done' ? (!inDay ? dt(e) : r.rep ? hm(e) : `${hm(e)}, ${span(e - c)}`) : r.status === 'open' && ch < 0 && !r.rep ? span(now - c) + ' oldu' : '';
      if (lab) k += x2 + 14 + lab.length * 7 < W ? `<text x="${x2 + 14}" y="${y + 5}">${esc(lab)}</text>` : x1 - 14 - lab.length * 7 > 0 ? `<text x="${x1 - 12}" y="${y + 5}" text-anchor="end">${esc(lab)}</text>` : `<text x="${(x1 + x2) / 2}" y="${y + 5}" text-anchor="middle" style="fill:var(--ink)">${esc(lab)}</text>`;
    }
    for (const f of B.sessions(r)) { const h = day(f.start), e = day(f.end || now); if (h >= 0 && h < 24 && d <= t) k += `<path class="foc" d="M${X(h)} ${y}H${Math.max(X(h) + 2, X(e))}"/>`; }
    for (const c of B.comments(r)) { const h = day(c.created); if (h >= 0 && h < 24 && r.type === 'task') k += `<path d="M${X(h)} ${y - 9}v18" style="stroke-width:2.6"/>`; }
    if (k) o += `<g data-id="${esc(r.id)}">${k}</g>`;
  }
  if (d === t) { const x = X(day(now)); o += `<path class="nowl" d="M${x} -4V${big}"/>`; }
  s.setAttribute('width', W); s.setAttribute('height', big); s.style.top = top + 'px'; s.innerHTML = o;
  $('#R .space').style.height = Math.ceil((big + 26) / 26) * 26 + 'px';
}

/* yazı alanı metinle birlikte büyür, uzun kayıt alt satıra geçer */
function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
const growAll = () => document.querySelectorAll('#L textarea,#R textarea').forEach(grow);

/* ---- çizme ---- */
const field = k => [...document.querySelectorAll('#L [data-k],#R [data-k]')].find(i => i.dataset.k === k);
const draftKey = k => ({ habit: 'habit', col: 'col', drive: 'drive', join: 'join', rtext: 'rtext' })[k];
function render() {
  if (!B) return;
  if (V.p === 'kol' && !(byId(V.k) && !byId(V.k).deleted)) V = { p: 'dizin' };
  const f = document.activeElement, k = f?.dataset?.k, keep = k && { k, v: f.value, a: f.selectionStart, b: f.selectionEnd };
  const fid = !k && f?.id?.startsWith('f-') && f.id, af = !k && f?.dataset?.a && f.closest('#book,#bar') && [f.dataset.a, f.closest('[data-id]')?.dataset.id, f.dataset.d];
  const sc = [$('#L').scrollTop, $('#R').scrollTop], [l, r] = P[V.p]();
  $('#book').dataset.p = V.p;
  busy = true; $('#L').innerHTML = l; $('#R').innerHTML = r; busy = false; fresh = null;
  growAll(); drawTrace();
  $('#L').scrollTop = sc[0]; $('#R').scrollTop = sc[1];
  $('#tabs').innerHTML = TABS.map(([p, t, c]) => `<button data-a="tab" data-p="${p}" ${p === 'ay' ? `data-drop="month:${today().slice(0, 7)}"` : p === 'gelecek' ? `data-drop="future:${addM(today(), 1)}"` : p === 'gun' ? `data-drop="day:${today()}"` : ''} style="--c:var(${c})" ${p === (PARENT[V.p] || V.p) ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  if (keep) { const n = field(keep.k); if (n) { if (keep.k === 'edit') { n.value = keep.v; grow(n); drawTrace(); } n.focus({ preventScroll: true }); n.setSelectionRange(keep.a, keep.b); } }
  else if (fid) document.getElementById(fid)?.focus({ preventScroll: true });
  else if (af) [...document.querySelectorAll(`#book [data-a="${af[0]}"],#bar [data-a="${af[0]}"]`)].find(n => n.closest('[data-id]')?.dataset.id === af[1] && n.dataset.d === af[2])?.focus({ preventScroll: true });
  drawBooks(); drawSync(); drawTimer();
}
/* odak sayacı: üst çubukta geri sayar, süre dolunca haber verir */
let running = null, audio = null;
function drawTimer() {
  const f = B.running(), e = $('#timer'), r = f && B.chain(f.entry).pop();
  if (!f) {
    e.hidden = true; e.innerHTML = '';
    if (running) { const old = byId(running); running = null; if (old?.end && !old.deleted && old.end >= old.start + old.mins * 6e4 && B.now() - old.end < 3e5) focusDone(old); }
    return;
  }
  running = f.id; const s = Math.max(0, Math.ceil((f.start + f.mins * 6e4 - B.now()) / 1000)), t = `${Math.floor(s / 60)}:${pad(s % 60)}`;
  if (e.dataset.f !== f.id + r?.text || e.hidden) { e.dataset.f = f.id + r?.text; e.hidden = false; e.innerHTML = `<b></b><span>${esc(r?.text || '')}</span><button data-a="unfocus">Durdur</button><button data-a="focusend" data-id="${esc(r?.id || '')}">İş bitti</button>`; }
  e.querySelector('b').textContent = t; document.title = `${t} ${r?.text || ''}`;
}
async function second() { if (!B?.running()) return; const f = B.running(); if (B.now() >= f.start + f.mins * 6e4) { B.settle(); render(); await st.commit(); } else drawTimer(); }
function focusDone(f) {
  const r = B.chain(f.entry).pop(), t = `${f.mins} dakika doldu`; toast(`${t}: ${r?.text || ''}. Kısa bir mola ver.`, r?.status === 'open' ? () => op({ op: 'set', id: r.id, status: 'done' }) : null, 'İş bitti');
  try { for (const [i, hz] of [[0, 660], [.22, 880]]) { const o = audio.createOscillator(), g = audio.createGain(), n = audio.currentTime + i; o.frequency.value = hz; g.gain.setValueAtTime(.12, n); g.gain.exponentialRampToValueAtTime(.001, n + .5); o.connect(g).connect(audio.destination); o.start(n); o.stop(n + .5); } } catch {}
  try { if (Notification.permission === 'granted') navigator.serviceWorker.ready.then(w => w.showNotification(t, { body: r?.text, icon: 'simge-192.png', tag: 'odak' })); } catch {}
}
function startFocus(id, mins) {
  try { audio ||= new AudioContext(); audio.resume(); } catch {}
  try { if (Notification.permission === 'default') Notification.requestPermission(); } catch {}
  op({ op: 'focus', id, mins });
}
/* haftanın düz metin raporu */
function report(mon) {
  const w = B.week(mon), L = (h, l, f) => l.length ? `\n${h}\n${l.map(r => '- ' + f(r)).join('\n')}\n` : '', once = [...new Map(w.done.filter(r => !r.rep).map(r => [r.id, r])).values()];
  return `${dayName(w.from)} – ${dayName(w.to)} ${w.to.slice(0, 4)}\n` + L('Bitenler', once, r => r.text) + L('Devam edenler', w.open, r => r.text + (r.due ? ` (son tarih ${dayName(r.due)})` : '')) + L('Beklemede', w.wait, r => `${r.text} (${r.wait})`) + L('Gelecek hafta', w.next, r => `${dayName(r.due || r.log.slice(4))}: ${r.text}`);
}
/* iki defter: her biri kendi kapağı ve kayıtlarıyla */
function drawBooks() {
  document.documentElement.dataset.defter = B.space; $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--desk').trim(); if (!B.running()) document.title = FULL[B.space];
  $('#books').innerHTML = ['ozel', 'is'].map(k => { const n = B.raw('entry').filter(r => r.log === 'day:' + today() && r.status === 'open' && r.type === 'task' && !r.wait && (r.book === 'is') === (k === 'is')).length;
    return `<button data-a="space" data-space="${k}" aria-pressed="${k === B.space}" aria-label="${FULL[k]}${n ? `, bugün ${n} açık iş` : ''}">${NAME[k]}${n ? `<small>${n}</small>` : ''}</button>`; }).join('');
}
function setSpace(k) { B.space = k; localStorage.setItem('defter', k); draft = drafts[k] ||= {}; edit = thread = null; q = ''; if (V.p === 'kol' || V.p === 'etiket') V = { p: 'dizin' }; }
async function switchTo(k) {
  if (k === B.space) return;
  closeMenu(); document.activeElement?.blur(); document.querySelectorAll('.leaf,.under').forEach(x => x.remove());
  const b = $('#book'), move = !phone.matches && !matchMedia('(prefers-reduced-motion:reduce)').matches, dir = k === 'is' ? -1 : 1;
  if (move) await b.animate([{}, { transform: `translateX(${dir * 105}vw) rotate(${dir * 5}deg)` }], { duration: 230, easing: 'ease-in' }).finished;
  setSpace(k); render(); $('#L').scrollTop = $('#R').scrollTop = 0;
  if (move) b.animate([{ transform: `translateX(${-dir * 105}vw) rotate(${-dir * 5}deg)` }, {}], { duration: 300, easing: 'cubic-bezier(.2,.8,.3,1)' });
}
function drawSync() {
  $('#sync').innerHTML = !st.bridge ? `Yalnızca bu tarayıcıda. <button data-a="tab" data-p="ayar">Drive’a bağla</button>` : st.error ? `<button data-a="tab" data-p="ayar">Drive bekliyor</button>` : st.busy && !st.last ? 'Eşitleniyor' : st.pending.size ? 'Drive’a yazılıyor' : st.last ? `Drive’da kayıtlı, ${hm(st.last)}` : '';
}
function go(v, dir) {
  if (v.p === V.p && v.k === V.k) return;
  closeMenu(); edit = null; document.activeElement?.blur();
  document.querySelectorAll('.leaf,.under').forEach(x => x.remove());
  const L = $('#L'), R = $('#R'), oL = L.cloneNode(true), oR = R.cloneNode(true), ord = p => TABS.findIndex(t => t[0] === (PARENT[p] || p)) + (PARENT[p] ? .5 : 0);
  dir = dir || (v.p === V.p ? (String(v.k) > String(V.k) ? 1 : -1) : ord(v.p) > ord(V.p) ? 1 : -1);
  V = v; L.scrollTop = R.scrollTop = 0; render();
  if (phone.matches) { scrollTo(0, 0); return; }
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const leaf = document.createElement('div'); leaf.className = 'leaf' + (dir < 0 ? ' back' : '');
  const under = dir > 0 ? oL : oR; under.classList.add('under');
  leaf.append(dir > 0 ? oR : R.cloneNode(true), dir > 0 ? L.cloneNode(true) : oL);
  for (const x of [leaf, under]) { x.inert = true; [x, ...x.querySelectorAll('[id],[data-k],[data-a],[data-drop]')].forEach(e => ['id', 'data-k', 'data-a', 'data-drop'].forEach(a => e.removeAttribute(a))); }
  $('#book').append(under, leaf);
  leaf.onanimationend = e => { if (e.target === leaf) { leaf.remove(); under.remove(); } };
}
const openTab = p => (p === 'tekrar' && !draft.form?.id && !draft.rtext && openForm(), 0) || go({ p, k: { gun: today(), ay: today().slice(0, 7), gelecek: addM(today(), 1), aliskanlik: today().slice(0, 7) }[p] });
function openLog(l) {
  const [k, v] = l.split(':');
  if (k === 'day') go({ p: 'gun', k: v }); else if (k === 'month') go({ p: 'ay', k: v });
  else if (k === 'future') { const n = addM(today(), 1); go({ p: 'gelecek', k: v < n || v > addM(n, 5) ? v : n }); } else go({ p: 'kol', k: v });
}
function step(n) {
  if (V.p === 'gun') go({ p: 'gun', k: addD(V.k, n) }); else if (V.p === 'hafta') go({ p: 'hafta', k: addD(V.k, n * 7) }); else if (['ay', 'aliskanlik', 'degerlendirme'].includes(V.p)) go({ p: V.p, k: addM(V.k, n) }); else if (V.p === 'gelecek') go({ p: V.p, k: addM(V.k, n * 6) });
}

/* ---- menü, bildirim, yazdırma ---- */
let menuFrom = null, tt;
function closeMenu() { $('#menu').hidden = true; }
function openMenu(btn, html, id, wide) {
  const m = $('#menu'), r = btn.isConnected ? btn.getBoundingClientRect() : { left: parseFloat(m.style.left), bottom: parseFloat(m.style.top) };
  menuFrom = btn; m.className = wide ? 'wide' : ''; m.innerHTML = html; m.dataset.id = id; m.hidden = false;
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8)) + 'px';
  m.querySelector('button,input')?.focus();
}
const mi = (a, t, x = '') => `<button role="menuitem" data-m="${a}" ${x}>${esc(t)}</button>`;
const workMenu = r => mi('focus', 'Odaklan…') + mi(r.top === today() ? 'topoff' : 'topon', r.top === today() ? 'Günün 3 işinden çıkar' : 'Günün 3 işine al');
function entryMenu(b, r) {
  let h = ''; const t = today(), to = (l, x) => r.log === l ? '' : mi('move', x, `data-log="${l}"`);
  if (r.rep) {
    h = r.status === 'open' ? workMenu(r) + mi('com', 'Yorum ekle') + mi('subadd', 'Alt iş ekle') + '<hr>' + mi('cancel', 'Bu seferlik atla') : r.status === 'failed' ? mi('late', 'Yapmıştım, bitti say') + mi('cancel', 'Mazeretli say, atla') : r.log.slice(4) === t ? mi('reopen', 'Yeniden aç') : mi('reopen', 'Yapılmadı say');
    return openMenu(b, h + (byId(r.rep) && !byId(r.rep).deleted ? '<hr>' + mi('rule', 'Tekrarı düzenle') : '') + mi('del', 'Bu günü sil'), r.id);
  }
  if (r.status === 'open') h = (r.type === 'task' ? workMenu(r) + (r.wait ? mi('resume', 'Beklemeden çıkar') : '') + mi('wait', r.wait ? 'Beklemeyi değiştir…' : 'Beklemeye al…') + mi('due', r.due ? 'Son tarihi değiştir…' : 'Son tarih koy…') + '<hr>' : '') + (r.type === 'note' ? '' : mi('com', 'Yorum ekle') + mi('subadd', 'Alt iş ekle')) + mi('pri', r.priority ? 'Önemli işaretini kaldır' : 'Önemli yap') + '<hr>' + to('day:' + t, 'Bugüne taşı') + to('day:' + addD(t, 1), 'Yarına taşı') + mi('moves', 'Başka yere taşı…') + mi('turns', 'Dönüştür…') + '<hr>' + mi('cancel', 'Bırak');
  else if (r.status === 'cancelled' || r.status === 'done') h = mi('reopen', 'Yeniden aç');
  openMenu(b, h + mi('hist', 'Geçmişi göster') + mi('book', `${TO[other()]} aktar`) + mi('del', 'Sil'), r.id);
}
function subMenu(kind, r) {
  const t = today(), to = (l, x) => r.log === l ? '' : mi('move', x, `data-log="${l}"`);
  if (kind === 'moves') return mi('pick', 'Başka güne…') + to('month:' + t.slice(0, 7), 'Bu ayın işlerine') + mi('fut', 'Gelecek bir aya…') + (recs('collection').length ? mi('cols', 'Koleksiyona…') : '');
  return Object.entries(TY).filter(([k]) => k !== r.type).map(([k, x]) => mi('type', x[1][0].toLocaleUpperCase('tr') + x[1].slice(1) + ' yap', `data-t="${k}"`)).join('') + (r.type === 'task' ? mi('mkrep', 'Tekrarlı yap…') : '');
}
function histHtml(id) {
  const c = B.chain(id), f = c[0], l = c[c.length - 1], w = (ms, t) => `<div>${t}<small>${ms ? dt(ms) : 'zamanı bilinmiyor'}</small></div>`; let o = [[createdOf(f), w(createdOf(f), `${esc(logTitle(f.log))} sayfasına yazıldı`)]];
  for (let i = 1; i < c.length; i++) o.push([closedOf(c[i - 1]), w(closedOf(c[i - 1]), `${esc(logTitle(c[i].log))} sayfasına ${c[i - 1].status === 'scheduled' ? 'planlandı' : 'taşındı'}`)]);
  B.comments(l).forEach(x => o.push([x.created, w(x.created, x.type === 'task' ? `Alt iş yazıldı: ${esc(x.text)}` : `“${esc(x.text)}”`)], ...(x.status === 'done' ? [[x.closed, w(x.closed, `Alt iş bitti: ${esc(x.text)}`)]] : []))); o = o.sort((a, b) => a[0] - b[0]).map(x => x[1]).join('');
  if (l.status === 'done') o += w(closedOf(l), 'Bitti' + (createdOf(f) ? `, toplam ${span(closedOf(l) - createdOf(f))}` : '')); else if (l.status === 'cancelled') o += w(closedOf(l), 'Bırakıldı');
  else if (l.type === 'task' && createdOf(f)) o += `<div>Hâlâ açık<small>${span(B.now() - createdOf(f))} geçti</small></div>`;
  return `<div class="hist" style="padding:0 10px;border:0;margin:0"><b>${esc(l.text)}</b>${o}</div>` + mi('close', 'Kapat');
}
function toast(t, act, name = 'Geri al') {
  const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt);
  if (act) { const b = document.createElement('button'); b.textContent = name; b.onclick = () => { e.hidden = true; act(); }; e.append(b); }
  tt = setTimeout(() => e.hidden = true, act ? 7000 : Math.max(4500, t.length * 75));
}
async function remove(id, what) { if (await op({ op: 'delete', id })) toast(what + ' silindi.', () => op({ op: 'restore', id })); }
async function move(id, log) { const from = byId(id).log; if (from !== log && await op({ op: 'move', id, log })) toast(logTitle(log) + ' sayfasına taşındı.', () => openLog(log), 'Sayfayı aç'); }
async function copy(t, ok) { try { await navigator.clipboard.writeText(t); toast(ok); } catch { openMenu($('#tabs'), `<label style="padding:0 10px">Kopyalanamadı, buradan al:<input readonly value="${esc(t)}"></label>`, ''); $('#menu input').select(); } }

function printMonth(m) {
  const v = B.review(m), E = a => a.map(r => entry(r, { print: 1 })).join(''), days = [...Array(daysIn(m))].map((_, i) => `${m}-${pad(i + 1)}`), sec = (t, h) => h ? `<section><h2>${t}</h2>${h}</section>` : '';
  const ms = new Set(recs('mark').filter(r => r.on).map(r => r.id)), hs = recs('habit');
  const hab = v.habits.length ? `<div class="hab" style="grid-template-columns:28mm repeat(${days.length},1fr)"><span></span>${days.map((_, i) => `<span class="h">${i + 1}</span>`).join('')}${hs.map((h, j) => `<span class="n">${esc(h.text)}</span>${days.map(d => `<span class="c${ms.has(h.id + '|' + d) ? ' on' : ''}" style="--h:var(${HC[j % 6]})"></span>`).join('')}`).join('')}</div>` : '';
  const sum = [`${v.done.length} iş bitti`, v.dropped.length && `${v.dropped.length} iş bırakıldı`, v.failed.length && `${v.failed.length} iş yapılmadı`, v.open.length && `${v.open.length} iş açık`].filter(Boolean).join(', ');
  $('#print').innerHTML = `<h1 style="--hl:var(--pink)">${monName(m)}</h1><p class="psum">${FULL[B.space]}. ${sum}.</p><div class="showwhen">` + sec('Ayın işleri', E(inLog('month:' + m))) + sec('Alışkanlıklar', hab) + days.map(d => sec(`${dayName(d)} <small>${DAY[D(d).getDay()]}</small>`, E(inLog('day:' + d)))).join('') + '</div>';
  const old = document.title; document.title = `${FULL[B.space]} ${monName(m)}`;
  addEventListener('afterprint', () => { document.title = old; $('#print').innerHTML = ''; }, { once: true });
  document.fonts.ready.then(() => print());
}

$('#menu').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-m]'); if (!b) return;
  const m = $('#menu'), id = b.dataset.id || m.dataset.id, r = byId(id), a = b.dataset.m, v = m.querySelector('input')?.value;
  if (a === 'pick') return openMenu(menuFrom, `<label style="padding:0 10px">Hangi gün?<input type="date" min="${today()}" value="${addD(today(), 2)}"></label>` + mi('pickok', 'Taşı'), id);
  if (a === 'fut') return openMenu(menuFrom, [...Array(12)].map((_, i) => addM(today(), i + 1)).map(x => mi('move', monName(x), `data-log="future:${x}"`)).join(''), id);
  if (a === 'cols') return openMenu(menuFrom, recs('collection').map(c => mi('move', c.text, `data-log="col:${esc(c.id)}"`)).join(''), id);
  const lab = (t, i) => `<label style="display:block;padding:4px 10px 0">${t}${i}</label>`;
  if (a === 'moves' || a === 'turns') return openMenu(menuFrom, subMenu(a, r), id);
  if (a === 'focus') return openMenu(menuFrom, [15, 25, 50, 90].map(n => mi('fgo', n + ' dakika', `data-n="${n}"`)).join(''), id);
  if (a === 'wait') { openMenu(menuFrom, lab('Neyi ya da kimi bekliyorsun?', `<input id="w-what" value="${esc(r.wait || '')}" placeholder="güvenlik ekibinden onay">`) + lab('Hangi gün geri gelsin?', `<input id="w-until" type="date" min="${addD(today(), 1)}" value="${r.wait ? r.waitUntil : addD(today(), 3)}">`) + mi('waitok', 'Beklemeye al') + '<p class="hint">Günü boş bırakırsan sen çıkarana kadar bekler.</p>', id, true); return; }
  if (a === 'due') return openMenu(menuFrom, lab('Son tarih', `<input id="w-due" type="date" min="${today()}" value="${r.due || addD(today(), 3)}">`) + mi('dueok', 'Kaydet') + (r.due ? mi('dueoff', 'Son tarihi kaldır') : ''), id);
  const wWhat = $('#w-what')?.value, wUntil = $('#w-until')?.value, wDue = $('#w-due')?.value;
  if (a === 'hist') return openMenu(menuFrom, histHtml(id), id, true);
  if (a === 'ren') { openMenu(menuFrom, `<input aria-label="Yeni ad" value="${esc(r.text)}">` + mi('renok', 'Adı kaydet'), id); m.querySelector('input').select(); return; }
  closeMenu();
  if (a === 'allok') { const to = other(); if (await op({ op: 'book', to })) { toast(`Hepsi ${TO[to]} aktarıldı.`); switchTo(to); } }
  if (a === 'pickok' && v) move(id, 'day:' + v);
  if (a === 'move') move(id, b.dataset.log);
  if (a === 'book') { const to = other(), from = B.space; if (await op({ op: 'book', id, to })) toast(`${TO[to]} aktarıldı.`, () => op({ op: 'book', id, to: from })); }
  if (a === 'fgo') startFocus(id, +b.dataset.n);
  if (a === 'topon') { if (await op({ op: 'top', id, on: true }) && B.tops(today(), B.space).length < 3) { const n = $('#L .pick'); if (menuFrom?.dataset?.a === 'picktop' && n) pickMenu(n); } }
  if (a === 'topoff') op({ op: 'top', id, on: false });
  if (a === 'resume') op({ op: 'resume', id });
  if (a === 'waitok') { if (await op({ op: 'wait', id, text: wWhat, until: wUntil })) toast(wUntil ? `Beklemeye alındı, ${dayName(wUntil)} geri gelecek.` : 'Beklemeye alındı.', () => op({ op: 'resume', id })); }
  if (a === 'dueok' && wDue) op({ op: 'due', id, date: wDue });
  if (a === 'dueoff') op({ op: 'due', id, date: '' });
  if (a === 'late') op({ op: 'set', id, status: 'done' });
  if (a === 'rule' || a === 'redit') { openForm(byId(r.rep || id)); go({ p: 'tekrar' }); render(); field('rtext')?.focus(); }
  if (a === 'mkrep') { openForm({ text: r.text, priority: r.priority }); go({ p: 'tekrar' }); field('rtext')?.focus(); }
  if (a === 'pause') op({ op: 'repeat', id, paused: !r.paused });
  if (a === 'com' || a === 'subadd') { ctask = a === 'subadd'; openThread(r); }
  if (a === 'pri') op({ op: 'set', id, priority: !r.priority });
  if (a === 'type') op({ op: 'set', id, type: b.dataset.t });
  if (a === 'cancel') op({ op: 'set', id, status: 'cancelled' });
  if (a === 'reopen') op({ op: 'set', id, status: 'open' });
  if (a === 'renok' && v.trim()) op({ op: 'rename', id, text: v });
  if (a === 'del') remove(id, { collection: 'Koleksiyon', habit: 'Alışkanlık', repeat: 'Tekrar' }[r.kind] || 'Kayıt');
});
$('#menu').addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') { e.preventDefault(); $('#menu [data-m]')?.click(); } return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const b = [...document.querySelectorAll('#menu button')], i = b.indexOf(document.activeElement); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); e.preventDefault(); }
});

/* ---- olaylar ---- */
document.addEventListener('pointerdown', e => { if (!$('#menu').hidden && !e.target.closest('#menu')) closeMenu(); });
const book = document.body;
const pickMenu = b => openMenu(b, inLog('day:' + today()).filter(r => r.type === 'task' && r.status === 'open' && !r.wait && r.top !== today()).slice(0, 14).map(r => mi('topon', r.text, `data-id="${esc(r.id)}"`)).join(''), '', true);
function openThread(r) { thread = B.first(r).id; render(); field('com ' + thread)?.focus(); }
const ACT = {
  tag: b => go({ p: 'etiket', k: b.dataset.t }), week: () => go({ p: 'hafta', k: monday(V.p === 'gun' ? V.k : V.p === 'ay' && V.k !== today().slice(0, 7) ? V.k + '-01' : today()) }), report: () => copy(report(V.k), 'Rapor kopyalandı.'),
  picktop: b => pickMenu(b), resume: (b, id) => op({ op: 'resume', id }), unfocus: () => op({ op: 'unfocus' }), focusend: (b, id) => op({ op: 'set', id, status: 'done' }),
  tagpick: b => { const l = b.closest('[data-tip]').dataset.tip, i = field('add ' + l); i.value = draft[l] = draft[l].replace(/#[^\s#]*$/, '#' + b.dataset.t + ' '); i.focus(); i.setSelectionRange(i.value.length, i.value.length); grow(i); b.closest('[data-tip]').innerHTML = tipHtml(l); },
  space: b => switchTo(b.dataset.space),
  allover: b => openMenu(b, `<div class="hist" style="padding:0 10px">Bu defterdeki bütün kayıtlar, koleksiyonlar ve alışkanlıklar ${TO[other()]} geçecek. Orada olanlarla karışır, topluca geri alınamaz.</div>` + mi('allok', 'Hepsini aktar') + mi('close', 'Vazgeç'), '', true),
  thread: (b, id, r) => { if (thread === B.first(r).id) { thread = null; render(); } else openThread(r); },
  ctype: b => { ctask = !ctask; render(); field('com ' + thread)?.focus(); },
  ctoggle: (b, id, r) => { const st = r.status === 'done' ? 'open' : 'done'; fresh = st === 'done' ? id : null; op({ op: 'sub', id, status: st }); },
  cturn: (b, id, r) => op({ op: 'sub', id, type: r.type === 'task' ? '' : 'task' }),
  cedit: (b, id) => { edit = id; render(); const i = field('edit'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, cdel: (b, id) => remove(id, byId(id).type === 'task' ? 'Alt iş' : 'Yorum'),
  tab: b => openTab(b.dataset.p), prev: () => step(-1), next: () => step(1), goto: b => openLog(b.dataset.log),
  toggle: async (b, id, r) => {
    const close = r.status !== 'done', s = B.subs(r), left = s.all - s.done; fresh = close ? id : null;
    if (await op({ op: 'set', id, status: close ? 'done' : 'open' }) && close && left) toast(`İş bitti, ${left} alt işi açık kaldı.`, () => op({ op: 'set', id, status: 'open' }));
  },
  edit: (b, id, r) => { if (r.status === 'migrated' || r.status === 'scheduled') return; edit = id; render(); const i = field('edit'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); },
  menu: (b, id, r) => entryMenu(b, r), hmenu: (b, id) => openMenu(b, mi('ren', 'Adını değiştir') + mi('book', `${TO[other()]} aktar`) + mi('del', 'Sil'), id), cmenu: (b, id) => ACT.hmenu(b, id),
  redit: (b, id, r) => { openForm(r); render(); field('rtext').focus(); }, rcancel: () => { openForm(); render(); }, rsave: () => saveForm(),
  rday: b => { const f = form(), d = +b.dataset.d; f.days = f.days.includes(d) ? f.days.filter(x => x !== d) : [...f.days, d]; render(); },
  rmenu: (b, id, r) => openMenu(b, mi('redit', 'Düzenle') + mi('pause', r.paused ? 'Devam ettir' : 'Duraklat') + mi('book', `${TO[other()]} aktar`) + mi('del', 'Sil, geçmişi kalsın'), id),
  mark: (b, id) => op({ op: 'mark', id, date: b.dataset.d, on: b.getAttribute('aria-pressed') !== 'true' }),
  ntype: b => { const l = b.closest('[data-log]').dataset.log, t = Object.keys(TY); ntype[l] = t[(t.indexOf(ntype[l] || 'task') + 1) % 3]; render(); field('add ' + l).focus(); },
  literal: b => add(b.closest('[data-tip]').dataset.tip, true),
  auto: () => op({ op: 'autoCarry', on: !B.autoCarry }), review: () => go({ p: 'degerlendirme', k: V.k }), print: () => printMonth(V.k),
  rkeep: (b, id) => move(id, b.dataset.log), rdrop: async (b, id) => { if (await op({ op: 'set', id, status: 'cancelled' })) toast('Bırakıldı.', () => op({ op: 'set', id, status: 'open' })); },
  paper: () => { const r = document.documentElement, n = r.dataset.kagit === 'siyah' ? 'beyaz' : 'siyah'; r.dataset.kagit = n; localStorage.setItem('kagit', n); render(); },
  font: () => { const r = document.documentElement, n = r.dataset.yazi === 'el' ? 'duz' : 'el'; r.dataset.yazi = n; localStorage.setItem('yazi', n); render(); document.fonts.ready.then(() => { growAll(); drawTrace(); }); },
  mail: () => { const m = byId('set:mail'); mail({ on: !m?.on }); },
  code: async () => { const k = st.bridge?.key || await st.bridgeKey(), t = await (await fetch('drive-koprusu.gs')).text(); copy(t.replace('__ANAHTAR__', k), 'Kod kopyalandı. Şimdi Google Apps Script’e yapıştır.'); },
  link: () => link(draft.drive || ''), join: () => link(draft.join || '', null, true), sync: async () => { await st.sync(); toast(st.error ? st.error + '.' : 'Eşitlendi.'); }, unlink: async () => { await st.disconnect(); toast('Bağlantı kesildi. Defterin bu tarayıcıda ve Drive’da duruyor.'); },
  invite: () => copy(new URL('.', location.href).href + '#bagla=' + encodeURIComponent(JSON.stringify(st.bridge)), 'Cihaz bağlantısı kopyalandı.'), copycmd: () => copy($('#cmd').textContent, 'Komut kopyalandı.'),
  accept: async () => { const v = invite; invite = null; await link(v.url, v.key); }, refuse: () => { invite = null; render(); },
  export: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify([...B.db.values()], null, 1)], { type: 'application/json' })); a.download = `bullet-journal-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, import: () => $('#file').click(),
};
book.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const id = b.closest('[data-id]')?.dataset.id; ACT[b.dataset.a]?.(b, id, id && byId(id)); });
function parseInvite(t) {
  try { const v = JSON.parse(decodeURIComponent(t.split('#bagla=')[1].trim())); return BRIDGE.test(v.url) && /^[0-9a-f]{64}$/.test(v.key) ? v : null; } catch { return null; }
}
async function link(url, key, join) {
  const v = parseInvite(url); if (v) ({ url, key } = v);
  else if (join) return toast(/script\.google\.com/.test(url) ? 'Bu, köprünün adresi; anahtarı içermiyor. Bağlı cihazda “Cihaz bağlantısını kopyala” ile aldığın bağlantıyı yapıştır.' : 'Bu bir cihaz bağlantısı değil. Bağlı cihazda Ayarlar’dan “Cihaz bağlantısını kopyala”ya bas.');
  try { await st.connect(url, key || await st.bridgeKey()); draft.drive = draft.join = ''; toast(st.error ? st.error + '.' : 'Google Drive’a bağlandı.'); }
  catch (e) { toast('Bağlanamadı: ' + e.message + (/ulaşılamadı|beklenmeyen/.test(e.message) ? '. Dağıtımda erişimin “Herkes” olduğundan emin ol.' : /Anahtar/.test(e.message) ? '. Bu köprüyü başka cihazda kurduysan kodu değiştirme; o cihazdan “Cihaz bağlantısını kopyala” ile aldığın bağlantıyı yukarıya yapıştır.' : '.')); }
  render();
}
book.addEventListener('change', async e => {
  if (e.target.dataset.f === 'priority') { form().priority = e.target.checked; return; }
  const mk = e.target.dataset.mail; if (mk) return mail({ [mk]: mk === 'books' ? e.target.value : +e.target.value });
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  try { const l = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(l) || !l.every(r => r && typeof r.id === 'string' && typeof r.kind === 'string' && Number.isFinite(r.updated) && (r.kind !== 'entry' || (typeof r.log === 'string' && typeof r.text === 'string')))) throw 0; const n = B.merge(l); await st.commit(); render(); toast(n ? `${n} kayıt yüklendi.` : 'Dosyadaki her şey zaten defterde.'); }
  catch { toast('Bu dosya bir defter dosyası değil.'); }
});
async function saveEdit(i) { if (!edit) return; const id = edit, v = i.value.trim(); edit = null; if (v && v !== byId(id).text) await op({ op: byId(id).kind === 'comment' ? 'rename' : 'set', id, text: v }); else render(); }
book.addEventListener('focusout', e => { if (!busy && e.target.dataset.k === 'edit') saveEdit(e.target); });
book.addEventListener('input', e => {
  const f = e.target, k = f.dataset.k || '';
  if (f.tagName === 'TEXTAREA') {
    if (/[\r\n]/.test(f.value)) { const c = f.selectionStart; f.value = f.value.replace(/\s*[\r\n]+\s*/g, ' '); f.setSelectionRange(c, c); } // yapıştırılan satırlar tek kayıtta birleşir
    const h = f.style.height; grow(f); if (h !== f.style.height) drawTrace();
  }
  const v = f.value;
  if (f.dataset.f && f.type !== 'checkbox') { form()[f.dataset.f] = f.value; if (f.dataset.f === 'unit') { if (f.value === 'week' && !form().days.length) form().days = [D(form().start || today()).getDay()]; render(); } else $('#f-prev').innerHTML = formPreview(); return; }
  if (k.startsWith('add ')) { const l = k.slice(4); draft[l] = v; document.querySelectorAll('[data-tip]').forEach(x => { if (x.dataset.tip === l) x.innerHTML = tipHtml(l); }); }
  else if (k.startsWith('com ')) draft[k] = v;
  else if (k === 'search') { q = v; if (!e.isComposing) render(); } else if (draftKey(k)) draft[k] = v;
});
async function add(log, literal) {
  const v = draft[log] || '', p = parseLine(v, today(), log, ntype[log]), x = literal && p.literal ? p.literal : p; if (!x.text) return;
  draft[log] = ''; const i = field('add ' + log); if (i) { i.value = ''; grow(i); }
  if (x.repeat) { const q = await op({ op: 'repeat', ...x.repeat, text: x.text, priority: x.priority }); if (!q) { draft[log] = v; render(); return; } field('add ' + log)?.focus({ preventScroll: true }); return toast(`${describe(q)} tekrarlanacak.`, () => openTab('tekrar'), 'Tekrarları aç'); }
  if (!await op({ op: 'add', log: x.log, text: x.text, type: x.type, priority: x.priority, due: x.due })) { draft[log] = v; render(); return; }
  field('add ' + log)?.focus({ preventScroll: true }); field('add ' + log)?.scrollIntoView({ block: 'nearest' });
  if (x.log !== log) toast(`${dayName(x.log.slice(4))} sayfasına yazıldı.`, () => openLog(x.log), 'Sayfayı aç');
}
book.addEventListener('keydown', async e => {
  const i = e.target, k = i.dataset.k || ''; if (k.startsWith('com ') && e.key === 'Escape') { thread = null; render(); return; } if (k === 'edit' && e.key === 'Escape') { edit = null; render(); return; }
  if (e.key !== 'Enter' || e.isComposing || !k) return; e.preventDefault(); if (k === 'edit') return saveEdit(i);
  const v = i.value.trim(); if (!v) return;
  if (k.startsWith('add ')) return add(k.slice(4), e.shiftKey);
  if (k.startsWith('com ')) { draft[k] = i.value = ''; const m = v.match(/^([-–•])\s+(?=\S)/), text = m ? v.slice(m[0].length) : v, task = m ? m[1] === '•' : ctask; if (!await op({ op: 'comment', id: i.closest('[data-id]').dataset.id, text, type: task ? 'task' : '' })) draft[k] = v; field(k)?.focus({ preventScroll: true }); field(k)?.scrollIntoView({ block: 'nearest' }); }
  if (k === 'rtext') saveForm();
  if (k === 'habit') { draft.habit = i.value = ''; op({ op: 'addHabit', text: v }); }
  if (k === 'col') { draft.col = i.value = ''; const c = await op({ op: 'addCollection', text: v }); if (c) go({ p: 'kol', k: c.id }); }
  if (k === 'drive') link(v); if (k === 'join') link(v, null, true);
});
const newLine = () => { let n = document.querySelector('#L .new textarea,#R .new textarea'); if (!n) { openTab('gun'); n = $('#L .new textarea'); } n.focus(); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('#menu').hidden) { closeMenu(); menuFrom?.isConnected && menuFrom.focus(); } else document.activeElement?.blur(); return; }
  if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.altKey || e.metaKey || !$('#menu').hidden || !B) return;
  if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1); else if (/^b$/i.test(e.key)) openTab('gun'); else if (/^d$/i.test(e.key)) switchTo(other());
  else if (e.key === '/') { e.preventDefault(); openTab('dizin'); field('search')?.focus(); } else if (/^n$/i.test(e.key)) { e.preventDefault(); newLine(); }
});
/* satır ve izi birlikte parlar, sayfalar birlikte kayar */
const hot = id => document.querySelectorAll('#L .e[data-id],#R g[data-id]').forEach(x => x.classList.toggle('hot', !!id && x.dataset.id === id));
book.addEventListener('pointerover', e => { if (V.p === 'gun') hot(e.target.closest?.('.e[data-id],g[data-id]')?.dataset.id); });
for (const [a, b] of [['#L', '#R'], ['#R', '#L']]) $(a).addEventListener('scroll', () => { if (V.p === 'gun' && Math.abs($(b).scrollTop - $(a).scrollTop) > 1 && $(a).matches(':hover')) $(b).scrollTop = $(a).scrollTop; });
/* sürükleyip güne ya da ayraca bırakma */
let drag = null; const over = x => { document.querySelectorAll('.over').forEach(o => o !== x && o.classList.remove('over')); x?.classList.add('over'); };
book.addEventListener('dragstart', e => { const r = e.target.closest?.('.e[draggable]'); if (!r) return; drag = r.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', byId(drag).text); });
book.addEventListener('dragover', e => { const t = drag && e.target.closest?.('[data-drop]'); over(t); if (t) e.preventDefault(); });
book.addEventListener('drop', e => { const t = drag && e.target.closest?.('[data-drop]'); over(null); if (!t) return; e.preventDefault(); const id = drag; drag = null; if (t.dataset.drop === 'top') op({ op: 'top', id, on: true }); else move(id, t.dataset.drop); });
book.addEventListener('dragend', () => { drag = null; over(null); });

/* ---- başlangıç ---- */
document.documentElement.dataset.kagit = localStorage.getItem('kagit') || 'beyaz';
document.documentElement.dataset.yazi = localStorage.getItem('yazi') || 'duz';
function readInvite() {
  if (!location.hash.startsWith('#bagla=')) return;
  const v = parseInvite(location.hash); if (v && v.url !== st.bridge?.url) invite = v;
  history.replaceState(null, '', location.pathname); // anahtar adres çubuğunda kalmasın
}
async function tick() {
  if (!B) return;
  if (B.today !== seen) { B.settle(); await st.commit(); if (V.p === 'gun' && V.k === seen) V.k = B.today; seen = B.today; render(); } else drawTrace();
}
(async () => {
  try { await st.open(); } catch { document.body.textContent = 'Defter açılamadı. Tarayıcı bu sitenin veri saklamasına izin vermiyor; gizli pencerede olmadığından emin ol.'; return; }
  B = st.book; const want = new URLSearchParams(location.search).get('defter'); setSpace(NAME[want] ? want : NAME[localStorage.getItem('defter')] ? localStorage.getItem('defter') : 'ozel');
  if (want) history.replaceState(null, '', location.pathname + location.hash); seen = B.today; V.k = B.today; readInvite(); if (invite) V = { p: 'ayar' }; render();
  st.addEventListener('change', () => { if (V.p === 'ayar' || !st.busy) render(); else drawSync(); });
  const fit = () => { growAll(); drawTrace(); }; document.fonts.ready.then(fit); addEventListener('resize', fit); phone.addEventListener('change', render);
  setInterval(tick, 20000); setInterval(second, 1000); setInterval(() => document.visibilityState === 'visible' && st.sync(), 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { tick(); st.sync(); } else st.flush(); });
  addEventListener('online', () => st.sync()); addEventListener('hashchange', () => { readInvite(); if (invite) { V = { p: 'ayar' }; render(); } });
  if (location.search === '?ekle') { history.replaceState(null, '', location.pathname); newLine(); }
  st.sync();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
