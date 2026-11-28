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

const SUPPLIER_ORG_CODE = 'SUP-KE-81847';
const SUPPLIER_NAME = 'trovalabs';

const medicines = [
  // Antimalarials
  { sku: 'TRV-AM-001', name: 'Artemether-Lumefantrine 20/120mg (ALu)', category: 'Antimalarials', depot_stock: 850, unit: 'packs', nearest_expiry: '2027-06-30' },
  { sku: 'TRV-AM-002', name: 'Artemether-Lumefantrine 80/480mg (ALu)', category: 'Antimalarials', depot_stock: 420, unit: 'packs', nearest_expiry: '2027-04-15' },
  { sku: 'TRV-AM-003', name: 'Quinine Sulfate 300mg Tablets', category: 'Antimalarials', depot_stock: 300, unit: 'packs', nearest_expiry: '2026-12-31' },
  { sku: 'TRV-AM-004', name: 'Artesunate 200mg Rectal Capsules', category: 'Antimalarials', depot_stock: 180, unit: 'packs', nearest_expiry: '2027-02-28' },
  { sku: 'TRV-AM-005', name: 'Sulfadoxine-Pyrimethamine 500/25mg (SP)', category: 'Antimalarials', depot_stock: 600, unit: 'packs', nearest_expiry: '2027-08-01' },

  // Antibiotics
  { sku: 'TRV-AB-001', name: 'Amoxicillin Dispersible Tabs 250mg (DT)', category: 'Antibiotics', depot_stock: 1200, unit: 'packs', nearest_expiry: '2027-05-20' },
  { sku: 'TRV-AB-002', name: 'Amoxicillin-Clavulanate 500/125mg', category: 'Antibiotics', depot_stock: 480, unit: 'packs', nearest_expiry: '2027-03-10' },
  { sku: 'TRV-AB-003', name: 'Ciprofloxacin 500mg Tablets', category: 'Antibiotics', depot_stock: 360, unit: 'packs', nearest_expiry: '2027-07-15' },
  { sku: 'TRV-AB-004', name: 'Metronidazole 400mg Tablets', category: 'Antibiotics', depot_stock: 720, unit: 'packs', nearest_expiry: '2027-06-01' },
  { sku: 'TRV-AB-005', name: 'Ceftriaxone 1g Powder for Injection', category: 'Antibiotics', depot_stock: 240, unit: 'vials', nearest_expiry: '2027-01-31' },

  // Maternal & Reproductive Health
  { sku: 'TRV-MH-001', name: 'Oxytocin 10 IU/mL Injection', category: 'Maternal Health', depot_stock: 500, unit: 'vials', nearest_expiry: '2026-12-15' },
  { sku: 'TRV-MH-002', name: 'Magnesium Sulfate 50% Injection 10mL', category: 'Maternal Health', depot_stock: 320, unit: 'vials', nearest_expiry: '2027-03-01' },
  { sku: 'TRV-MH-003', name: 'Misoprostol 200mcg Tablets', category: 'Maternal Health', depot_stock: 800, unit: 'tabs', nearest_expiry: '2027-09-30' },
  { sku: 'TRV-MH-004', name: 'Ferrous Sulfate + Folic Acid 200mg/0.4mg', category: 'Maternal Health', depot_stock: 1500, unit: 'packs', nearest_expiry: '2027-11-30' },
  { sku: 'TRV-MH-005', name: 'Medroxyprogesterone Acetate 150mg/mL', category: 'Maternal Health', depot_stock: 220, unit: 'vials', nearest_expiry: '2027-04-30' },

  // IV Fluids & Infusions
  { sku: 'TRV-IV-001', name: 'Normal Saline (NaCl 0.9%) 500mL Bag', category: 'IV Fluids', depot_stock: 650, unit: 'bags', nearest_expiry: '2027-10-01' },
  { sku: 'TRV-IV-002', name: 'Ringers Lactate 500mL Bag', category: 'IV Fluids', depot_stock: 480, unit: 'bags', nearest_expiry: '2027-10-01' },
  { sku: 'TRV-IV-003', name: 'Dextrose 5% in Water 500mL Bag', category: 'IV Fluids', depot_stock: 350, unit: 'bags', nearest_expiry: '2027-08-15' },
  { sku: 'TRV-IV-004', name: 'ORS Sachets (Low-Osmolarity)', category: 'IV Fluids', depot_stock: 2000, unit: 'sachets', nearest_expiry: '2028-01-01' },

  // Vaccines & Cold Chain
  { sku: 'TRV-VC-001', name: 'Pentavalent Vaccine (DTP-HepB-Hib)', category: 'Vaccines', depot_stock: 150, unit: 'vials', nearest_expiry: '2026-11-30' },
  { sku: 'TRV-VC-002', name: 'Measles-Rubella (MR) Vaccine', category: 'Vaccines', depot_stock: 200, unit: 'vials', nearest_expiry: '2027-01-15' },
  { sku: 'TRV-VC-003', name: 'Oral Polio Vaccine (OPV)', category: 'Vaccines', depot_stock: 180, unit: 'vials', nearest_expiry: '2026-12-20' },

  // Diabetes & Chronic Conditions
  { sku: 'TRV-DC-001', name: 'Metformin 500mg Tablets', category: 'Diabetes & Chronic', depot_stock: 900, unit: 'packs', nearest_expiry: '2027-12-01' },
  { sku: 'TRV-DC-002', name: 'Glibenclamide 5mg Tablets', category: 'Diabetes & Chronic', depot_stock: 600, unit: 'packs', nearest_expiry: '2027-10-15' },
  { sku: 'TRV-DC-003', name: 'Amlodipine 5mg Tablets', category: 'Diabetes & Chronic', depot_stock: 750, unit: 'packs', nearest_expiry: '2027-11-01' },
  { sku: 'TRV-DC-004', name: 'Lisinopril 10mg Tablets', category: 'Diabetes & Chronic', depot_stock: 540, unit: 'packs', nearest_expiry: '2028-02-01' },

  // Supplies & Consumables
  { sku: 'TRV-SC-001', name: 'Zinc Sulfate 20mg Dispersible Tablets', category: 'Supplies', depot_stock: 1800, unit: 'packs', nearest_expiry: '2028-03-01' },
  { sku: 'TRV-SC-002', name: 'Mebendazole 500mg Chewable Tablets', category: 'Supplies', depot_stock: 950, unit: 'packs', nearest_expiry: '2027-07-01' },
  { sku: 'TRV-SC-003', name: 'Paracetamol 500mg Tablets', category: 'Supplies', depot_stock: 2400, unit: 'packs', nearest_expiry: '2027-09-01' },
  { sku: 'TRV-SC-004', name: 'Ibuprofen 400mg Tablets', category: 'Supplies', depot_stock: 1100, unit: 'packs', nearest_expiry: '2027-08-01' },
  { sku: 'TRV-SC-005', name: 'Cotrimoxazole 480mg Tablets (Co-trim)', category: 'Supplies', depot_stock: 870, unit: 'packs', nearest_expiry: '2027-05-01' },
];

// Clear existing catalog for this supplier first, then bulk insert in one query
await sql`DELETE FROM supplier_catalog WHERE supplier_org_code = ${SUPPLIER_ORG_CODE}`;
console.log(`Cleared existing catalog items for ${SUPPLIER_ORG_CODE}, inserting ${medicines.length} medicines...`);

// Build a single bulk INSERT
const values = medicines.flatMap(med => [
  med.sku, med.name, med.category, med.depot_stock, med.unit,
  med.nearest_expiry, med.depot_stock < 100 ? 'near-expiry' : 'healthy',
  SUPPLIER_ORG_CODE, SUPPLIER_NAME
]);

// Use tagged template with dynamic values via parameterized rows
for (let i = 0; i < medicines.length; i += 5) {
  const batch = medicines.slice(i, i + 5);
  for (const med of batch) {
    const expiryRisk = med.depot_stock < 100 ? 'near-expiry' : 'healthy';
    await sql`
      INSERT INTO supplier_catalog (sku, name, category, depot_stock, unit, nearest_expiry, expiry_risk, supplier_org_code, supplier_name)
      VALUES (${med.sku}, ${med.name}, ${med.category}, ${med.depot_stock}, ${med.unit}, ${med.nearest_expiry}, ${expiryRisk}, ${SUPPLIER_ORG_CODE}, ${SUPPLIER_NAME})
      ON CONFLICT DO NOTHING
    `;
  }
  console.log(`  Inserted batch ${Math.floor(i/5)+1} (items ${i+1}–${Math.min(i+5, medicines.length)})`);
  await new Promise(r => setTimeout(r, 300)); // small pause between batches
}

const count = await sql`SELECT COUNT(*) as n FROM supplier_catalog WHERE supplier_org_code = ${SUPPLIER_ORG_CODE}`;
console.log(`✅ ${count[0].n} medicines now in trovalabs catalog (${SUPPLIER_ORG_CODE})`);
console.log('Categories:', [...new Set(medicines.map(m => m.category))].join(', '));
