import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const files = {
  'country.csv': '1dA50V5SwZ8gdS-qYV4xTZ1U0PEta2dq5',
  'date.csv': '1jYOFBeukpRcZ3iNEQ0mTSH5hdUy7xZ-T',
  'health_system.csv': '165caMd4dLLUOQzdLT-kku13AWA5yGAuG',
  'fact_health_performance.csv': '1AinGb0tk5EHkWk93rRJgJjKXN8dlDiV-',
  'workforce.csv': '1r4fkWv9cvaYdFRI1z0D1LY5YtSiieDEo',
};

const outDir = resolve('public/data/synthetic');
mkdirSync(outDir, { recursive: true });

await Promise.all(
  Object.entries(files).map(async ([name, id]) => {
    const dlUrl = `https://drive.google.com/uc?export=download&id=${id}`;
    const fRes = await fetch(dlUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(25000),
    });
    const buf = await fRes.arrayBuffer();
    const text = new TextDecoder('utf-8').decode(buf).replace(/^\uFEFF/, '');
    const lines = text.trim().split('\n');
    console.log(`${name}: ${lines.length} lines | header: ${lines[0]?.slice(0, 100)}`);
    if (!text.startsWith('<!DOCTYPE') && !text.startsWith('<html')) {
      writeFileSync(resolve(outDir, name), text, 'utf8');
    } else {
      console.error(`ERROR: ${name} returned HTML`);
    }
  })
);
