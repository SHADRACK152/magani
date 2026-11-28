import { neon } from '@neondatabase/serverless';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// load .env manually
const __dir = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dir, '..', '.env');
const envText = readFileSync(envPath, 'utf8');
for (const line of envText.split('\n')) {
  const m = line.match(/^([^#=]+)=(.*)$/);
  if (m) process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
}

const sql = neon(process.env.DATABASE_URL);
// get column names
const cols = await sql`SELECT column_name FROM information_schema.columns WHERE table_name='organizations'`;
console.log('COLUMNS:', cols.map(c => c.column_name).join(', '));
const rows = await sql`SELECT * FROM organizations ORDER BY created_at`;
console.table(rows);
