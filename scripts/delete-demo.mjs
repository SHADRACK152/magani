import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const envText = readFileSync(resolve(__dir, '..', '.env'), 'utf8');
for (const line of envText.split('\n')) {
  const m = line.match(/^([^#=]+)=(.*)/);
  if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
}

const { neon } = await import('@neondatabase/serverless');
const sql = neon(process.env.DATABASE_URL);

// Delete demo organizations and their related data
const deleted = await sql`DELETE FROM organizations WHERE is_demo = TRUE RETURNING org_code, name`;
console.log('Deleted demo orgs:', deleted.map(r => `${r.org_code} (${r.name})`).join(', '));

// Delete demo stock radar items (linked to demo clinic names)
const radarDeleted = await sql`DELETE FROM stock_radar_items WHERE clinic_name IN ('Kombewa Rural Dispensary', 'Giwa Primary Health Centre', 'Nyakach Dispensary') RETURNING id`;
console.log('Deleted demo radar items:', radarDeleted.map(r => r.id).join(', ') || 'none');

console.log('Done. Only real registered organizations remain.');
