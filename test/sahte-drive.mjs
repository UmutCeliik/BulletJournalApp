// Google servislerinin testlik taklidi: köprü kodu olduğu gibi burada çalışır.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
export function fakeDrive(key, seed = {}) {
  const props = {}, byId = {};
  const it = a => { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; };
  const file = (dir, name, text) => { const f = { id: randomUUID(), name, text, trash: false, getId: () => f.id, getName: () => f.name, isTrashed: () => f.trash, setTrashed: v => { f.trash = v; dir.files = dir.files.filter(x => x !== f); },
    getBlob: () => ({ getDataAsString: () => f.text }), setContent: t => { f.text = t; }, makeCopy: (n, d) => file(d, n, f.text) }; dir.files.push(f); byId[f.id] = f; return f; };
  const folder = name => { const d = { name, files: [], dirs: [], isTrashed: () => false, getFoldersByName: n => it(d.dirs.filter(x => x.name === n)), getFilesByName: n => it(d.files.filter(x => x.name === n)), getFiles: () => it([...d.files]),
    createFolder: n => { const x = folder(n); d.dirs.push(x); return x; }, createFile: (n, t) => file(d, n, t) }; return d; };
  const root = folder('root');
  if (Object.keys(seed).length) { const b = root.createFolder('BulletJournal'); for (const [n, t] of Object.entries(seed)) b.createFile(n, t); }
  const clock = { day: '2026-12-22', time: '08:03' }, mails = [], triggers = [];
  const ctx = vm.createContext({ DriveApp: { getRootFolder: () => root, getFileById: id => { if (!byId[id]) throw new Error('No item with the given ID'); return byId[id]; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, Utilities: { getUuid: randomUUID, formatDate: (d, z, p) => p === 'HH:mm' ? clock.time : clock.day }, Session: { getScriptTimeZone: () => 'x', getEffectiveUser: () => ({ getEmail: () => 'ben@example.com' }) },
    MailApp: { sendEmail: m => mails.push(m) }, ScriptApp: { getProjectTriggers: () => [...triggers], deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1), newTrigger: f => ({ timeBased: () => ({ everyMinutes: n => ({ create: () => triggers.push({ getHandlerFunction: () => f, n }) }) }) }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ t, setMimeType() { return this; } }) } });
  vm.runInContext(readFileSync(new URL('../drive-koprusu.gs', import.meta.url), 'utf8').replace('__ANAHTAR__', key), ctx);
  return { root, clock, mails, triggers, run: f => vm.runInContext(f + '()', ctx), post: body => ctx.doPost({ postData: { contents: body } }).t };
}
