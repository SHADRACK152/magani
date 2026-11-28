import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const folderId = '1yzjchjj5GMOLUcM-bXeISxjlqzgCXSly';
const embedUrl = `https://drive.google.com/embeddedfolderview?id=${folderId}#list`;
const res = await fetch(embedUrl, {
  headers: { 'User-Agent': 'Mozilla/5.0' }
});
const html = await res.text();
console.log('Embed HTML length:', html.length);

const entryRegex = /id="entry-([a-zA-Z0-9_-]+)"[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
const found = {};
for (const m of html.matchAll(entryRegex)) {
  const id = m[1];
  const title = m[2].trim();
  console.log('Found entry:', title, '->', id);
  found[title] = id;
}

if (Object.keys(found).length > 0) {
  const outDir = resolve('public/data/synthetic');
  mkdirSync(outDir, { recursive: true });
  for (const [name, id] of Object.entries(found)) {
    const dlUrl = `https://drive.google.com/uc?export=download&id=${id}`;
    const fRes = await fetch(dlUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const buf = await fRes.arrayBuffer();
    const text = new TextDecoder('utf-8').decode(buf).replace(/^\uFEFF/, '');
    console.log(`Downloaded ${name}: ${text.length} chars, header:`, text.split('\n')[0]?.slice(0, 140));
    if (!text.startsWith('<!DOCTYPE') && !text.startsWith('<html')) {
      writeFileSync(resolve(outDir, name), text, 'utf8');
    }
  }
}
