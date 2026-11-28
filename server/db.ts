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

let initialized = false;

export async function ensureSchemaAndSeed(): Promise<void> {
  if (initialized) return;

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
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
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

  // Seed demo organizations if missing
  const demoOrgs = [
    {
      org_code: "DEMO-CLINIC-001",
      org_type: "clinic",
      name: "Kombewa Rural Dispensary",
      registry_code: "KE-MOH-10482",
      country: "kenya",
      county_state: "Kisumu",
      sub_county_lga: "Seme",
      contact_person: "Nurse Mary O.",
      contact_role: "Dispensary Nurse-in-Charge",
      language: "en",
      pin: "1234",
    },
    {
      org_code: "DEMO-SUPPLY-001",
      org_type: "supplier",
      name: "Kano Regional Medical Depot",
      registry_code: "NG-NAFDAC-4412",
      country: "nigeria",
      county_state: "Kano",
      sub_county_lga: "Kano Municipal",
      contact_person: "Pharmacist Ibrahim Y.",
      contact_role: "Supply Coordinator",
      language: "ha",
      pin: "5678",
    },
    {
      org_code: "DEMO-SUPER-001",
      org_type: "supervisor",
      name: "Kisumu County Health Office",
      registry_code: "KE-CTY-042",
      country: "kenya",
      county_state: "Kisumu",
      sub_county_lga: "Kisumu East",
      contact_person: "Dr. Achieng O.",
      contact_role: "County Pharmacist",
      language: "sw",
      pin: "9012",
    },
  ];

  for (const org of demoOrgs) {
    await sql`
      INSERT INTO organizations (
        org_code, org_type, name, registry_code, country,
        county_state, sub_county_lga, contact_person, contact_role,
        language, pin_hash, is_demo
      )
      VALUES (
        ${org.org_code}, ${org.org_type}, ${org.name}, ${org.registry_code}, ${org.country},
        ${org.county_state}, ${org.sub_county_lga}, ${org.contact_person}, ${org.contact_role},
        ${org.language}, ${hashPin(org.pin)}, TRUE
      )
      ON CONFLICT (org_code) DO NOTHING
    `;
  }

  // Seed stock radar items if missing
  const seedRadar = [
    {
      id: "amox",
      drug_name: "Amoxicillin 250mg Dispersible",
      clinic_name: "Kombewa Rural Dispensary",
      days_left: 9,
      status: "warning",
      suggested_peer: "Seme Sub-County (+420 packs)",
    },
    {
      id: "act",
      drug_name: "Artemether-Lumefantrine (ACT)",
      clinic_name: "Giwa Primary Health Centre",
      days_left: 12,
      status: "warning",
      suggested_peer: "Zaria Ward Clinic (+180 packs)",
    },
    {
      id: "ors",
      drug_name: "ORS + Zinc Co-Packs",
      clinic_name: "Nyakach Dispensary",
      days_left: 31,
      status: "healthy",
      suggested_peer: "Surplus available for transfer",
    },
  ];

  for (const item of seedRadar) {
    await sql`
      INSERT INTO stock_radar_items (
        id, drug_name, clinic_name, days_left, status, suggested_peer
      )
      VALUES (
        ${item.id}, ${item.drug_name}, ${item.clinic_name}, ${item.days_left}, ${item.status}, ${item.suggested_peer}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  initialized = true;
}
