import { neon } from "@neondatabase/serverless";
import crypto from "node:crypto";
import dotenv from "dotenv";

dotenv.config();

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL environment variable is not set.");
}

export const sql = neon(databaseUrl);

export function hashPin(pin: string, salt = crypto.randomBytes(16).toString("hex")): string {
  const derived = crypto.scryptSync(pin, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(pin, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

let initializationPromise: Promise<void> | null = null;

export function ensureSchemaAndSeed(): Promise<void> {
  if (!initializationPromise) {
    initializationPromise = initializeSchemaAndSeed().catch((error) => {
      // Allow a later request to retry after a failed initialization.
      initializationPromise = null;
      throw error;
    });
  }
  return initializationPromise;
}

async function initializeSchemaAndSeed(): Promise<void> {

  await sql`
    CREATE TABLE IF NOT EXISTS organizations (
      id SERIAL PRIMARY KEY,
      org_code TEXT UNIQUE NOT NULL,
      org_type TEXT NOT NULL CHECK (org_type IN ('clinic', 'supplier', 'supervisor')),
      name TEXT NOT NULL,
      registry_code TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL CHECK (country IN ('kenya', 'nigeria')),
      county_state TEXT NOT NULL DEFAULT '',
      sub_county_lga TEXT NOT NULL DEFAULT '',
      contact_person TEXT NOT NULL DEFAULT '',
      contact_role TEXT NOT NULL DEFAULT '',
      language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'sw', 'ha')),
      pin_hash TEXT NOT NULL,
      is_demo BOOLEAN NOT NULL DEFAULT FALSE,
      supplier_lead_time_days INTEGER NOT NULL DEFAULT 10 CHECK (supplier_lead_time_days BETWEEN 1 AND 60),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    ALTER TABLE organizations
    ADD COLUMN IF NOT EXISTS supplier_lead_time_days INTEGER NOT NULL DEFAULT 10
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS stock_radar_items (
      id TEXT PRIMARY KEY,
      drug_name TEXT NOT NULL,
      clinic_name TEXT NOT NULL,
      days_left INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('warning', 'healthy')),
      suggested_peer TEXT NOT NULL,
      transfer_requested BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS access_requests (
      id SERIAL PRIMARY KEY,
      facility_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id SERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS supplier_catalog (
      id SERIAL PRIMARY KEY,
      sku TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      depot_stock INTEGER NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT 'packs',
      nearest_expiry TEXT NOT NULL DEFAULT '',
      expiry_risk TEXT NOT NULL DEFAULT 'healthy',
      supplier_org_code TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Serialize this DDL across serverless instances. IF NOT EXISTS alone can
  // race when two cold starts create the same index concurrently.
  await sql.transaction([
    sql`LOCK TABLE supplier_catalog IN ACCESS EXCLUSIVE MODE`,
    sql`CREATE UNIQUE INDEX IF NOT EXISTS supplier_catalog_sku_uidx ON supplier_catalog (sku)`,
  ]);

  // Daily medicine summary is shared by all suppliers; create it once, not
  // repeatedly from inside the supplier/catalog seed loops.
  await sql`
    ALTER TABLE supplier_catalog ADD COLUMN IF NOT EXISTS expiry_date DATE
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS daily_medicine_summary (
      summary_date DATE NOT NULL,
      drug_name TEXT NOT NULL,
      total_quantity INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (summary_date, drug_name)
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS facility_reorders (
      id SERIAL PRIMARY KEY,
      facility_org_code TEXT NOT NULL,
      facility_name TEXT NOT NULL,
      supplier_org_code TEXT NOT NULL DEFAULT '',
      commodity TEXT NOT NULL,
      batch_id TEXT NOT NULL DEFAULT '',
      requested_units INTEGER NOT NULL,
      unit_label TEXT NOT NULL DEFAULT 'packs',
      facility_dsr INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'critical',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS supplier_contracts (
      id SERIAL PRIMARY KEY,
      clinic_org_code TEXT NOT NULL,
      clinic_name TEXT NOT NULL,
      supplier_org_code TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      signed_by TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending Supplier Signature',
      signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      clinic_signed_by TEXT NOT NULL DEFAULT '',
      clinic_signed_at TIMESTAMPTZ,
      supplier_signed_by TEXT NOT NULL DEFAULT '',
      supplier_signed_at TIMESTAMPTZ,
      terminated_by_org_code TEXT NOT NULL DEFAULT '',
      terminated_by_role TEXT NOT NULL DEFAULT '',
      terminated_by_name TEXT NOT NULL DEFAULT '',
      termination_reason TEXT NOT NULL DEFAULT '',
      terminated_at TIMESTAMPTZ,
      UNIQUE (clinic_org_code, supplier_org_code)
    )
  `;

  await sql`
    ALTER TABLE supplier_contracts
      ADD COLUMN IF NOT EXISTS clinic_signed_by TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS clinic_signed_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS supplier_signed_by TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS supplier_signed_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS terminated_by_org_code TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS terminated_by_role TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS terminated_by_name TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS termination_reason TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS terminated_at TIMESTAMPTZ
  `;

  await sql`
    UPDATE supplier_contracts
    SET clinic_signed_by = CASE WHEN clinic_signed_by = '' THEN signed_by ELSE clinic_signed_by END,
        clinic_signed_at = COALESCE(clinic_signed_at, signed_at),
        status = 'Pending Supplier Signature'
    WHERE status = 'Active' AND supplier_signed_by = ''
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS anomaly_flags (
      id SERIAL PRIMARY KEY,
      facility_org_code TEXT NOT NULL,
      facility_name TEXT NOT NULL,
      type TEXT NOT NULL,
      detail TEXT NOT NULL,
      commodity TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS peer_transfers (
      id SERIAL PRIMARY KEY,
      cluster TEXT NOT NULL DEFAULT 'Kenya — Regional Cluster',
      receiving_clinic_code TEXT NOT NULL DEFAULT '',
      receiving_clinic TEXT NOT NULL,
      donor_clinic TEXT NOT NULL,
      commodity TEXT NOT NULL,
      transfer_units TEXT NOT NULL DEFAULT '40 packs',
      dsr_days INTEGER NOT NULL DEFAULT 5,
      travel_label TEXT NOT NULL DEFAULT '20 min transfer ready',
      donor_post_buffer TEXT NOT NULL DEFAULT '20 days remaining after transfer',
      expiry_check TEXT NOT NULL DEFAULT 'Verified',
      status TEXT NOT NULL DEFAULT 'critical',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS clinic_stock_counts (
      id SERIAL PRIMARY KEY,
      facility_org_code TEXT NOT NULL,
      facility_name TEXT NOT NULL,
      drug_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Antimal.',
      current_packs INTEGER NOT NULL DEFAULT 0,
      daily_burn INTEGER NOT NULL DEFAULT 5,
      days_remaining INTEGER NOT NULL DEFAULT 0,
      lead_time_days INTEGER NOT NULL DEFAULT 10,
      status TEXT NOT NULL DEFAULT 'healthy',
      peer_match TEXT NOT NULL DEFAULT '',
      supplier_org_code TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (facility_org_code, drug_name)
    )
  `;
  
  await sql`
    ALTER TABLE clinic_stock_counts ADD COLUMN IF NOT EXISTS expiry_date DATE
  `;
  await sql`
    ALTER TABLE clinic_stock_counts ADD COLUMN IF NOT EXISTS expired_packs INTEGER NOT NULL DEFAULT 0
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS facility_capacity_reports (
      facility_org_code TEXT PRIMARY KEY,
      facility_name TEXT NOT NULL,
      total_beds INTEGER NOT NULL DEFAULT 0 CHECK (total_beds >= 0),
      occupied_beds INTEGER NOT NULL DEFAULT 0 CHECK (occupied_beds >= 0 AND occupied_beds <= total_beds),
      total_icu_beds INTEGER NOT NULL DEFAULT 0 CHECK (total_icu_beds >= 0),
      occupied_icu_beds INTEGER NOT NULL DEFAULT 0 CHECK (occupied_icu_beds >= 0 AND occupied_icu_beds <= total_icu_beds),
      doctors_on_duty INTEGER NOT NULL DEFAULT 0 CHECK (doctors_on_duty >= 0),
      nurses_on_duty INTEGER NOT NULL DEFAULT 0 CHECK (nurses_on_duty >= 0),
      other_staff_on_duty INTEGER NOT NULL DEFAULT 0 CHECK (other_staff_on_duty >= 0),
      patients_waiting INTEGER NOT NULL DEFAULT 0 CHECK (patients_waiting >= 0),
      average_wait_minutes INTEGER NOT NULL DEFAULT 0 CHECK (average_wait_minutes >= 0),
      patient_visits_today INTEGER NOT NULL DEFAULT 0 CHECK (patient_visits_today >= 0),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS facility_capacity_reports_updated_idx
    ON facility_capacity_reports (updated_at DESC)
  `;

  // Keep immutable capacity snapshots so forecasting can use real facility trends.
  await sql`
    CREATE TABLE IF NOT EXISTS facility_capacity_history (
      id BIGSERIAL PRIMARY KEY,
      facility_org_code TEXT NOT NULL,
      facility_name TEXT NOT NULL,
      total_beds INTEGER NOT NULL DEFAULT 0,
      occupied_beds INTEGER NOT NULL DEFAULT 0,
      total_icu_beds INTEGER NOT NULL DEFAULT 0,
      occupied_icu_beds INTEGER NOT NULL DEFAULT 0,
      doctors_on_duty INTEGER NOT NULL DEFAULT 0,
      nurses_on_duty INTEGER NOT NULL DEFAULT 0,
      other_staff_on_duty INTEGER NOT NULL DEFAULT 0,
      patients_waiting INTEGER NOT NULL DEFAULT 0,
      average_wait_minutes INTEGER NOT NULL DEFAULT 0,
      patient_visits_today INTEGER NOT NULL DEFAULT 0,
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS facility_capacity_history_org_time_idx
    ON facility_capacity_history (facility_org_code, recorded_at DESC)
  `;

  // Seed one baseline point for facilities that already have a current report.
  await sql`
    INSERT INTO facility_capacity_history (
      facility_org_code, facility_name, total_beds, occupied_beds, total_icu_beds, occupied_icu_beds,
      doctors_on_duty, nurses_on_duty, other_staff_on_duty, patients_waiting,
      average_wait_minutes, patient_visits_today, recorded_at
    )
    SELECT c.facility_org_code, c.facility_name, c.total_beds, c.occupied_beds, c.total_icu_beds, c.occupied_icu_beds,
      c.doctors_on_duty, c.nurses_on_duty, c.other_staff_on_duty, c.patients_waiting,
      c.average_wait_minutes, c.patient_visits_today, c.updated_at
    FROM facility_capacity_reports c
    WHERE NOT EXISTS (
      SELECT 1 FROM facility_capacity_history h
      WHERE h.facility_org_code = c.facility_org_code
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS facility_resource_reports (
      id BIGSERIAL PRIMARY KEY,
      facility_org_code TEXT NOT NULL REFERENCES organizations(org_code),
      period_start DATE NOT NULL,
      period_end DATE NOT NULL,
      medicine_name TEXT NOT NULL DEFAULT '',
      waste_quantity NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (waste_quantity >= 0),
      waste_reason TEXT NOT NULL DEFAULT '',
      electricity_kwh NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (electricity_kwh >= 0),
      water_litres NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (water_litres >= 0),
      clinical_waste_kg NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (clinical_waste_kg >= 0),
      patient_visits INTEGER NOT NULL DEFAULT 0 CHECK (patient_visits >= 0),
      report_source TEXT NOT NULL DEFAULT 'manual',
      source_stock_count_id BIGINT,
      source_expiry_date DATE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (period_end >= period_start)
    )
  `;
  await sql`
    ALTER TABLE facility_resource_reports ADD COLUMN IF NOT EXISTS patient_visits INTEGER NOT NULL DEFAULT 0
  `;
  await sql`
    ALTER TABLE facility_resource_reports ADD COLUMN IF NOT EXISTS report_source TEXT NOT NULL DEFAULT 'manual'
  `;
  await sql`
    ALTER TABLE facility_resource_reports ADD COLUMN IF NOT EXISTS source_stock_count_id BIGINT
  `;
  await sql`
    ALTER TABLE facility_resource_reports ADD COLUMN IF NOT EXISTS source_expiry_date DATE
  `;
  // Apply this index migration once across all serverless instances.
  await sql`
    CREATE TABLE IF NOT EXISTS magani_schema_migrations (
      migration_key TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  const expiryIndexMigration = await sql`
    INSERT INTO magani_schema_migrations (migration_key)
    VALUES ('resource_expiry_composite_source_date_index_v1')
    ON CONFLICT (migration_key) DO NOTHING
    RETURNING migration_key
  `;
  if (expiryIndexMigration.length > 0) {
    await sql`DROP INDEX IF EXISTS facility_resource_reports_expiry_source_uidx`;
  }
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS facility_resource_reports_expiry_source_date_uidx
    ON facility_resource_reports (source_stock_count_id, source_expiry_date)
    WHERE source_stock_count_id IS NOT NULL AND source_expiry_date IS NOT NULL
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS facility_resource_reports_org_period_idx
    ON facility_resource_reports (facility_org_code, period_end DESC)
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS patient_service_continuity (
      id BIGSERIAL PRIMARY KEY,
      clinic_org_code TEXT NOT NULL,
      medicine_name TEXT NOT NULL,
      service_outcome TEXT NOT NULL CHECK (service_outcome IN ('served', 'referred', 'delayed')),
      destination_org_code TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS patient_service_continuity_clinic_created_idx
    ON patient_service_continuity (clinic_org_code, created_at DESC)
  `;


  await sql`
    CREATE TABLE IF NOT EXISTS supplier_reviews (
      id BIGSERIAL PRIMARY KEY,
      supplier_org_code TEXT NOT NULL REFERENCES organizations(org_code),
      clinic_org_code TEXT NOT NULL REFERENCES organizations(org_code),
      clinic_name TEXT NOT NULL,
      delivery_rating INTEGER NOT NULL CHECK (delivery_rating BETWEEN 1 AND 5),
      quality_rating INTEGER NOT NULL CHECK (quality_rating BETWEEN 1 AND 5),
      communication_rating INTEGER NOT NULL CHECK (communication_rating BETWEEN 1 AND 5),
      overall_rating INTEGER NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (supplier_org_code, clinic_org_code)
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS supplier_reviews_supplier_created_idx
    ON supplier_reviews (supplier_org_code, created_at DESC)
  `;

  // --- Seed real supplier accounts (non-demo) ---
  const supplierInfos = [
    { name: 'Asha Pharma', org_code: 'KE-ASHAP-001', country: 'kenya', pin: '1234' },
    { name: 'MediPlus Nigeria', org_code: 'NG-MEDI-002', country: 'nigeria', pin: '1234' },
    { name: 'HealthLink Kenya', org_code: 'KE-HLNK-003', country: 'kenya', pin: '1234' },
    { name: 'PharmaTrust', org_code: 'NG-PTST-004', country: 'nigeria', pin: '1234' },
    { name: 'CureWell', org_code: 'KE-CWEL-005', country: 'kenya', pin: '1234' },
    { name: 'VitalMeds', org_code: 'NG-VTL-006', country: 'nigeria', pin: '1234' },
  ];

  // Insert suppliers and their catalog items
  for (const sup of supplierInfos) {
    await sql`
      INSERT INTO organizations (org_code, org_type, name, country, pin_hash, is_demo)
      VALUES (${sup.org_code}, 'supplier', ${sup.name}, ${sup.country}, ${hashPin(sup.pin)}, FALSE)
      ON CONFLICT (org_code) DO NOTHING;
    `;
    const catalogItems = [
      { sku: `${sup.org_code}-001`, name: 'Amoxicillin DT', category: 'Antibiotic' },
      { sku: `${sup.org_code}-002`, name: 'Artemether‑Lumen', category: 'Antimalarial' },
      { sku: `${sup.org_code}-003`, name: 'Oxytocin', category: 'Obstetric' },
    ];
    for (const item of catalogItems) {
      await sql`
        INSERT INTO supplier_catalog (sku, name, category, supplier_org_code, supplier_name)
        VALUES (${item.sku}, ${item.name}, ${item.category}, ${sup.org_code}, ${sup.name})
        ON CONFLICT (sku) DO NOTHING;
      `;
    }
  }

}


/**
 * Moves expired usable stock into a durable resource-wastage event.
 * The unique source-stock index makes repeated page loads idempotent.
 */
export async function recordExpiredStockAsWastage(): Promise<void> {
  await sql`
    WITH expired_candidates AS (
      SELECT id, facility_org_code, drug_name, current_packs AS moved_quantity, expiry_date
      FROM clinic_stock_counts
      WHERE expiry_date IS NOT NULL
        AND expiry_date <= CURRENT_DATE
        AND current_packs > 0
      FOR UPDATE
    ),
    expired AS (
      UPDATE clinic_stock_counts AS stock
      SET expired_packs = stock.expired_packs + candidates.moved_quantity,
          current_packs = 0,
          days_remaining = 0,
          status = 'expired',
          updated_at = NOW()
      FROM expired_candidates AS candidates
      WHERE stock.id = candidates.id
      RETURNING stock.id, candidates.facility_org_code, candidates.drug_name,
        candidates.moved_quantity, candidates.expiry_date
    )
    INSERT INTO facility_resource_reports (
      facility_org_code, period_start, period_end, medicine_name,
      waste_quantity, waste_reason, report_source, source_stock_count_id, source_expiry_date
    )
    SELECT facility_org_code, expiry_date, expiry_date, drug_name,
      moved_quantity, 'Expired medicine', 'automatic_expiry', id, expiry_date
    FROM expired
    ON CONFLICT (source_stock_count_id, source_expiry_date)
      WHERE source_stock_count_id IS NOT NULL AND source_expiry_date IS NOT NULL
    DO UPDATE SET waste_quantity = facility_resource_reports.waste_quantity + EXCLUDED.waste_quantity
  `;
}
