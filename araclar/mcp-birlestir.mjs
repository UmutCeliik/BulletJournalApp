// core.js + mcp-govde.mjs → tek dosyalık bullet-journal-mcp.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const at = p => new URL('../' + p, import.meta.url);
export const build = () => '// Otomatik üretildi: node araclar/mcp-birlestir.mjs\n' + readFileSync(at('araclar/mcp-govde.mjs'), 'utf8').replace(/^import .*$/m, m => m + '\n' + readFileSync(at('core.js'), 'utf8').replace(/^export /gm, ''));
if (process.argv[1]?.endsWith('mcp-birlestir.mjs')) writeFileSync(at('bullet-journal-mcp.mjs'), build());
