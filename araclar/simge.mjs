// Derlenen .exe'ye simge ve sürüm bilgisi ekler: node simge.mjs BulletJournal.exe ../app.ico
import fs from 'node:fs';
import * as PE from 'pe-library';
import * as R from 'resedit';
const [exe, ico] = process.argv.slice(2);
const pe = PE.NtExecutable.from(fs.readFileSync(exe)), res = PE.NtExecutableResource.from(pe);
R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, R.Data.IconFile.from(fs.readFileSync(ico)).icons.map(i => i.data));
const v = R.Resource.VersionInfo.createEmpty();
v.setFileVersion(1, 0, 0, 0, 1033); v.setProductVersion(1, 0, 0, 0, 1033);
v.setStringValues({ lang: 1033, codepage: 1200 }, { ProductName: 'Bullet Journal', FileDescription: 'Bullet Journal' });
v.outputToResourceEntries(res.entries); res.outputResource(pe);
fs.writeFileSync(exe, Buffer.from(pe.generate()));
