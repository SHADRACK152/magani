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

  initialized = true;
}
