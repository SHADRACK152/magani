import express from "express";
import dotenv from "dotenv";
import { ensureSchemaAndSeed, hashPin, sql, verifyPin } from "./db";

dotenv.config();

const app = express();
const PORT = Number(process.env.API_PORT || 3001);

app.use(express.json());

// Ensure Neon schema + demo seed on startup
ensureSchemaAndSeed().catch((err) => {
  console.error("Failed to initialize Neon database:", err);
});

app.get("/api/health", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`SELECT NOW() AS server_time, current_database() AS db_name`;
    res.json({
      ok: true,
      database: rows[0]?.db_name ?? "neondb",
      serverTime: rows[0]?.server_time,
    });
  } catch (err) {
    console.error("Health check error:", err);
    res.status(500).json({ ok: false, error: "Database connection failed" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { identifier, pin, orgType } = req.body as {
      identifier?: string;
      pin?: string;
      orgType?: string;
    };

    if (!identifier?.trim() || !pin?.trim()) {
      res.status(400).json({ ok: false, error: "Organization ID and PIN are required." });
      return;
    }

    const cleanId = identifier.trim();
    const rows = await sql`
      SELECT id, org_code, org_type, name, country, county_state, sub_county_lga,
             contact_person, contact_role, language, pin_hash, is_demo
      FROM organizations
      WHERE LOWER(org_code) = LOWER(${cleanId})
         OR LOWER(name) = LOWER(${cleanId})
      LIMIT 1
    `;

    const org = rows[0];
    if (!org || !verifyPin(pin.trim(), org.pin_hash)) {
      res.status(401).json({ ok: false, error: "Invalid organization ID or PIN." });
      return;
    }

    const { pin_hash: _omitted, ...safeOrg } = org;
    res.json({ ok: true, organization: safeOrg });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ ok: false, error: "Unable to sign in right now." });
  }
});

app.post("/api/auth/reset-pin", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { identifier, registryCode, newPin } = req.body as {
      identifier?: string;
      registryCode?: string;
      newPin?: string;
    };

    if (!identifier?.trim() || !registryCode?.trim() || !newPin?.trim()) {
      res.status(400).json({
        ok: false,
        error: "Organization ID/Name, Registry Code, and New PIN are required.",
      });
      return;
    }

    if (newPin.trim().length < 4) {
      res.status(400).json({
        ok: false,
        error: "New PIN or password must be at least 4 characters.",
      });
      return;
    }

    const cleanId = identifier.trim();
    const cleanReg = registryCode.trim();
    const rows = await sql`
      UPDATE organizations
      SET pin_hash = ${hashPin(newPin.trim())}
      WHERE (LOWER(org_code) = LOWER(${cleanId}) OR LOWER(name) = LOWER(${cleanId}))
        AND LOWER(registry_code) = LOWER(${cleanReg})
      RETURNING org_code, name
    `;

    if (rows.length === 0) {
      res.status(404).json({
        ok: false,
        error: "No matching organization found for that ID and Registry Code.",
      });
      return;
    }

    res.json({
      ok: true,
      orgCode: rows[0].org_code,
      name: rows[0].name,
    });
  } catch (err) {
    console.error("Reset PIN error:", err);
    res.status(500).json({ ok: false, error: "Unable to reset PIN right now." });
  }
});

app.post("/api/auth/register", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const {
      orgType = "clinic",
      name,
      registryCode = "",
      country = "kenya",
      countyState = "",
      subCountyLga = "",
      contactPerson = "",
      contactRole = "",
      language = "en",
      pin,
    } = req.body as {
      orgType?: string;
      name?: string;
      registryCode?: string;
      country?: string;
      countyState?: string;
      subCountyLga?: string;
      contactPerson?: string;
      contactRole?: string;
      language?: string;
      pin?: string;
    };

    if (!name?.trim() || !registryCode?.trim()) {
      res.status(400).json({
        ok: false,
        error: "Organization Name and Registry / License Code are required.",
      });
      return;
    }

    const prefix = country === "nigeria" ? "NG" : "KE";
    const typeCode =
      orgType === "supplier" ? "SUP" : orgType === "supervisor" ? "GOV" : "CLN";
    const randomSuffix = Math.floor(10000 + Math.random() * 90000);
    const orgCode = `${typeCode}-${prefix}-${randomSuffix}`;
    const pinToHash = pin?.trim() || "1234";

    const rows = await sql`
      INSERT INTO organizations (
        org_code, org_type, name, registry_code, country,
        county_state, sub_county_lga, contact_person, contact_role,
        language, pin_hash, is_demo
      )
      VALUES (
        ${orgCode}, ${orgType}, ${name.trim()}, ${registryCode.trim()}, ${country},
        ${countyState}, ${subCountyLga}, ${contactPerson.trim()}, ${contactRole.trim()},
        ${language}, ${hashPin(pinToHash)}, FALSE
      )
      RETURNING id, org_code, org_type, name, registry_code, country,
                county_state, sub_county_lga, contact_person, contact_role, language, created_at
    `;

    res.status(201).json({ ok: true, organization: rows[0] });
  } catch (err) {
    console.error("Register error:", err);
    res.status(500).json({ ok: false, error: "Failed to register organization." });
  }
});

app.get("/api/radar", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`
      SELECT id, drug_name, clinic_name, days_left, status, suggested_peer, transfer_requested
      FROM stock_radar_items
      ORDER BY days_left ASC
    `;
    res.json({ ok: true, items: rows });
  } catch (err) {
    console.error("Radar fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load radar items." });
  }
});

app.post("/api/radar/:id/transfer", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { id } = req.params;
    const rows = await sql`
      UPDATE stock_radar_items
      SET transfer_requested = NOT transfer_requested,
          updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, drug_name, clinic_name, days_left, status, suggested_peer, transfer_requested
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Radar item not found." });
      return;
    }
    res.json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Transfer toggle error:", err);
    res.status(500).json({ ok: false, error: "Failed to update transfer status." });
  }
});

app.post("/api/access-requests", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { facilityName } = req.body as { facilityName?: string };
    if (!facilityName?.trim()) {
      res.status(400).json({ ok: false, error: "Facility name is required." });
      return;
    }
    const rows = await sql`
      INSERT INTO access_requests (facility_name)
      VALUES (${facilityName.trim()})
      RETURNING id, facility_name, created_at
    `;
    res.status(201).json({ ok: true, request: rows[0] });
  } catch (err) {
    console.error("Access request error:", err);
    res.status(500).json({ ok: false, error: "Failed to submit access request." });
  }
});

app.post("/api/newsletter", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { email } = req.body as { email?: string };
    if (!email?.trim()) {
      res.status(400).json({ ok: false, error: "Email is required." });
      return;
    }
    await sql`
      INSERT INTO newsletter_subscribers (email)
      VALUES (${email.trim().toLowerCase()})
      ON CONFLICT (email) DO NOTHING
    `;
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error("Newsletter error:", err);
    res.status(500).json({ ok: false, error: "Failed to subscribe." });
  }
});

// ─── SUPPLIER CATALOG & FACILITY REORDERS ───────────────────
app.get("/api/catalog", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const supplierOrgCode = typeof req.query.supplierOrgCode === "string"
      ? req.query.supplierOrgCode.trim()
      : "";
    const clinicOrgCode = typeof req.query.clinicOrgCode === "string"
      ? req.query.clinicOrgCode.trim()
      : "";
    const rows = supplierOrgCode
      ? await sql`
          SELECT id, sku, name, category, depot_stock, unit, nearest_expiry, expiry_risk, supplier_org_code, supplier_name
          FROM supplier_catalog
          WHERE supplier_org_code = ${supplierOrgCode}
          ORDER BY created_at DESC
        `
      : clinicOrgCode
        ? await sql`
            SELECT c.id, c.sku, c.name, c.category, c.depot_stock, c.unit, c.nearest_expiry, c.expiry_risk, c.supplier_org_code, c.supplier_name
            FROM supplier_catalog c
            INNER JOIN supplier_contracts sc
              ON sc.supplier_org_code = c.supplier_org_code
             AND sc.clinic_org_code = ${clinicOrgCode}
             AND sc.status = 'Active'
            ORDER BY c.name ASC, c.created_at DESC
          `
        : await sql`
            SELECT id, sku, name, category, depot_stock, unit, nearest_expiry, expiry_risk, supplier_org_code, supplier_name
            FROM supplier_catalog
            ORDER BY name ASC, created_at DESC
          `;
    res.json({ ok: true, items: rows });
  } catch (err) {
    console.error("Catalog fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load supplier catalog." });
  }
});

app.post("/api/catalog", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const {
      sku,
      name,
      category = "Antimal.",
      depotStock = 0,
      unit = "packs",
      nearestExpiry = "",
      supplierOrgCode,
      supplierName,
    } = req.body as {
      sku?: string;
      name?: string;
      category?: string;
      depotStock?: number;
      unit?: string;
      nearestExpiry?: string;
      supplierOrgCode?: string;
      supplierName?: string;
    };

    if (!sku?.trim() || !name?.trim() || !supplierOrgCode?.trim()) {
      res.status(400).json({ ok: false, error: "SKU, commodity name, and supplier ID are required." });
      return;
    }

    const rows = await sql`
      INSERT INTO supplier_catalog (
        sku, name, category, depot_stock, unit, nearest_expiry, expiry_risk, supplier_org_code, supplier_name
      )
      VALUES (
        ${sku.trim().toUpperCase()},
        ${name.trim()},
        ${category.trim()},
        ${Math.max(0, Number(depotStock) || 0)},
        ${unit.trim() || "packs"},
        ${nearestExpiry.trim()},
        'healthy',
        ${supplierOrgCode.trim()},
        ${(supplierName || "Medical Supplier").trim()}
      )
      RETURNING id, sku, name, category, depot_stock, unit, nearest_expiry, expiry_risk, supplier_org_code, supplier_name
    `;
    res.status(201).json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Catalog create error:", err);
    res.status(500).json({ ok: false, error: "Failed to add commodity to catalog." });
  }
});

app.patch("/api/catalog/:id/flag-expiry", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ ok: false, error: "Invalid catalog ID." });
      return;
    }
    const rows = await sql`
      UPDATE supplier_catalog
      SET expiry_risk = 'critical'
      WHERE id = ${id}
      RETURNING id, sku, name, category, depot_stock, unit, nearest_expiry, expiry_risk, supplier_org_code, supplier_name
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Catalog item not found." });
      return;
    }
    res.json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Flag expiry error:", err);
    res.status(500).json({ ok: false, error: "Failed to flag expiry risk." });
  }
});

app.get("/api/reorders", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const supplierOrgCode = typeof req.query.supplierOrgCode === "string"
      ? req.query.supplierOrgCode.trim()
      : "";
    const rows = supplierOrgCode
      ? await sql`
          SELECT id, facility_org_code, facility_name, supplier_org_code, commodity, batch_id, requested_units, unit_label, facility_dsr, status, created_at
          FROM facility_reorders
          WHERE supplier_org_code = ${supplierOrgCode} OR supplier_org_code = ''
          ORDER BY created_at DESC
        `
      : await sql`
          SELECT id, facility_org_code, facility_name, supplier_org_code, commodity, batch_id, requested_units, unit_label, facility_dsr, status, created_at
          FROM facility_reorders
          ORDER BY created_at DESC
        `;
    res.json({ ok: true, items: rows });
  } catch (err) {
    console.error("Reorders fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load reorder queue." });
  }
});

app.post("/api/reorders", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const {
      facilityOrgCode,
      facilityName,
      supplierOrgCode = "",
      commodity,
      batchId = "",
      requestedUnits,
      unitLabel = "packs",
      facilityDsr = 0,
      status = "critical",
    } = req.body as {
      facilityOrgCode?: string;
      facilityName?: string;
      supplierOrgCode?: string;
      commodity?: string;
      batchId?: string;
      requestedUnits?: number;
      unitLabel?: string;
      facilityDsr?: number;
      status?: string;
    };

    if (!facilityOrgCode?.trim() || !facilityName?.trim() || !commodity?.trim()) {
      res.status(400).json({ ok: false, error: "Facility and commodity are required." });
      return;
    }

    const rows = await sql`
      INSERT INTO facility_reorders (
        facility_org_code, facility_name, supplier_org_code, commodity, batch_id, requested_units, unit_label, facility_dsr, status
      )
      VALUES (
        ${facilityOrgCode.trim()},
        ${facilityName.trim()},
        ${supplierOrgCode.trim()},
        ${commodity.trim()},
        ${batchId.trim()},
        ${Math.max(1, Number(requestedUnits) || 1)},
        ${unitLabel.trim() || "packs"},
        ${Math.max(0, Number(facilityDsr) || 0)},
        ${status === "watch" || status === "healthy" ? status : "critical"}
      )
      RETURNING id, facility_org_code, facility_name, supplier_org_code, commodity, batch_id, requested_units, unit_label, facility_dsr, status, created_at
    `;
    res.status(201).json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Reorder create error:", err);
    res.status(500).json({ ok: false, error: "Failed to submit reorder request." });
  }
});

app.patch("/api/reorders/:id/dispatch", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ ok: false, error: "Invalid reorder ID." });
      return;
    }
    const rows = await sql`
      UPDATE facility_reorders
      SET status = 'healthy'
      WHERE id = ${id}
      RETURNING id, facility_org_code, facility_name, supplier_org_code, commodity, batch_id, requested_units, unit_label, facility_dsr, status, created_at
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Reorder request not found." });
      return;
    }
    res.json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Dispatch error:", err);
    res.status(500).json({ ok: false, error: "Failed to schedule dispatch." });
  }
});

// ─── SUPPLIER DIRECTORY & CLINIC CONTRACTS ──────────────────
app.get("/api/suppliers", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`
      SELECT o.org_code, o.name, o.registry_code, o.country, o.county_state, o.sub_county_lga,
             o.contact_person, o.created_at,
             COUNT(c.id)::int AS catalog_count
      FROM organizations o
      LEFT JOIN supplier_catalog c ON c.supplier_org_code = o.org_code
      WHERE o.org_type = 'supplier'
      GROUP BY o.id
      ORDER BY o.created_at DESC
    `;
    res.json({ ok: true, suppliers: rows });
  } catch (err) {
    console.error("Suppliers fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load suppliers directory." });
  }
});

app.get("/api/contracts", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const clinicOrgCode = typeof req.query.clinicOrgCode === "string" ? req.query.clinicOrgCode.trim() : "";
    const supplierOrgCode = typeof req.query.supplierOrgCode === "string" ? req.query.supplierOrgCode.trim() : "";
    const rows = clinicOrgCode
      ? await sql`
          SELECT id, clinic_org_code, clinic_name, supplier_org_code, supplier_name, signed_by, status, signed_at
          FROM supplier_contracts
          WHERE clinic_org_code = ${clinicOrgCode}
          ORDER BY signed_at DESC
        `
      : supplierOrgCode
        ? await sql`
            SELECT id, clinic_org_code, clinic_name, supplier_org_code, supplier_name, signed_by, status, signed_at
            FROM supplier_contracts
            WHERE supplier_org_code = ${supplierOrgCode}
            ORDER BY signed_at DESC
          `
        : await sql`
            SELECT id, clinic_org_code, clinic_name, supplier_org_code, supplier_name, signed_by, status, signed_at
            FROM supplier_contracts
            ORDER BY signed_at DESC
          `;
    res.json({ ok: true, contracts: rows });
  } catch (err) {
    console.error("Contracts fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load contracts." });
  }
});

app.post("/api/contracts", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { clinicOrgCode, clinicName, supplierOrgCode, supplierName, signedBy = "" } = req.body as {
      clinicOrgCode?: string;
      clinicName?: string;
      supplierOrgCode?: string;
      supplierName?: string;
      signedBy?: string;
    };
    if (!clinicOrgCode?.trim() || !supplierOrgCode?.trim()) {
      res.status(400).json({ ok: false, error: "Clinic and Supplier codes are required." });
      return;
    }
    const rows = await sql`
      INSERT INTO supplier_contracts (clinic_org_code, clinic_name, supplier_org_code, supplier_name, signed_by, status)
      VALUES (${clinicOrgCode.trim()}, ${(clinicName || clinicOrgCode).trim()}, ${supplierOrgCode.trim()}, ${(supplierName || supplierOrgCode).trim()}, ${signedBy.trim()}, 'Active')
      ON CONFLICT (clinic_org_code, supplier_org_code) DO UPDATE
      SET status = 'Active', signed_by = EXCLUDED.signed_by, signed_at = NOW()
      RETURNING id, clinic_org_code, clinic_name, supplier_org_code, supplier_name, signed_by, status, signed_at
    `;
    res.status(201).json({ ok: true, contract: rows[0] });
  } catch (err) {
    console.error("Contract sign error:", err);
    res.status(500).json({ ok: false, error: "Failed to sign supplier contract." });
  }
});

// ─── ANOMALIES & PEER TRANSFERS (SHARED OVERSIGHT) ───────────
app.get("/api/anomalies", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`
      SELECT id, facility_org_code, facility_name, type, detail, commodity, status, created_at
      FROM anomaly_flags
      ORDER BY created_at DESC
    `;
    res.json({ ok: true, items: rows });
  } catch (err) {
    console.error("Anomalies fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load anomalies." });
  }
});

app.post("/api/anomalies", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { facilityOrgCode = "", facilityName, type, detail, commodity = "" } = req.body as {
      facilityOrgCode?: string;
      facilityName?: string;
      type?: string;
      detail?: string;
      commodity?: string;
    };
    if (!facilityName?.trim() || !type?.trim() || !detail?.trim()) {
      res.status(400).json({ ok: false, error: "Facility name, type, and detail are required." });
      return;
    }
    const rows = await sql`
      INSERT INTO anomaly_flags (facility_org_code, facility_name, type, detail, commodity, status)
      VALUES (${facilityOrgCode.trim()}, ${facilityName.trim()}, ${type.trim()}, ${detail.trim()}, ${commodity.trim()}, 'Pending')
      RETURNING id, facility_org_code, facility_name, type, detail, commodity, status, created_at
    `;
    res.status(201).json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Anomaly create error:", err);
    res.status(500).json({ ok: false, error: "Failed to log anomaly." });
  }
});

app.patch("/api/anomalies/:id", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const id = Number(req.params.id);
    const { status } = req.body as { status?: string };
    if (!Number.isFinite(id) || !status) {
      res.status(400).json({ ok: false, error: "Invalid anomaly update." });
      return;
    }
    const rows = await sql`
      UPDATE anomaly_flags
      SET status = ${status}
      WHERE id = ${id}
      RETURNING id, facility_org_code, facility_name, type, detail, commodity, status, created_at
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Anomaly not found." });
      return;
    }
    res.json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Anomaly update error:", err);
    res.status(500).json({ ok: false, error: "Failed to update anomaly." });
  }
});

app.get("/api/transfers", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`
      SELECT id, cluster, receiving_clinic_code, receiving_clinic, donor_clinic, commodity,
             transfer_units, dsr_days, travel_label, donor_post_buffer, expiry_check, status, created_at
      FROM peer_transfers
      ORDER BY created_at DESC
    `;
    res.json({ ok: true, items: rows });
  } catch (err) {
    console.error("Transfers fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load transfers." });
  }
});

app.post("/api/transfers", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const {
      cluster = "Kenya — Tana River Cluster",
      receivingClinicCode = "",
      receivingClinic,
      donorClinic = "Nearest Hub",
      commodity,
      transferUnits = "40 packs",
      dsrDays = 5,
      travelLabel = "20 min transfer ready",
      donorPostBuffer = "22 days remaining after transfer",
      expiryCheck = "Verified",
      status = "critical",
    } = req.body as {
      cluster?: string;
      receivingClinicCode?: string;
      receivingClinic?: string;
      donorClinic?: string;
      commodity?: string;
      transferUnits?: string;
      dsrDays?: number;
      travelLabel?: string;
      donorPostBuffer?: string;
      expiryCheck?: string;
      status?: string;
    };
    if (!receivingClinic?.trim() || !commodity?.trim()) {
      res.status(400).json({ ok: false, error: "Receiving clinic and commodity are required." });
      return;
    }
    const rows = await sql`
      INSERT INTO peer_transfers (
        cluster, receiving_clinic_code, receiving_clinic, donor_clinic, commodity,
        transfer_units, dsr_days, travel_label, donor_post_buffer, expiry_check, status
      )
      VALUES (
        ${cluster}, ${receivingClinicCode.trim()}, ${receivingClinic.trim()}, ${donorClinic.trim()}, ${commodity.trim()},
        ${transferUnits}, ${Math.max(0, Number(dsrDays) || 0)}, ${travelLabel}, ${donorPostBuffer}, ${expiryCheck}, ${status}
      )
      RETURNING id, cluster, receiving_clinic_code, receiving_clinic, donor_clinic, commodity,
                transfer_units, dsr_days, travel_label, donor_post_buffer, expiry_check, status, created_at
    `;
    res.status(201).json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Transfer create error:", err);
    res.status(500).json({ ok: false, error: "Failed to create peer transfer." });
  }
});

app.patch("/api/transfers/:id/approve", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ ok: false, error: "Invalid transfer ID." });
      return;
    }
    const rows = await sql`
      UPDATE peer_transfers
      SET status = 'healthy', travel_label = 'Approved · Dispatching'
      WHERE id = ${id}
      RETURNING id, cluster, receiving_clinic_code, receiving_clinic, donor_clinic, commodity,
                transfer_units, dsr_days, travel_label, donor_post_buffer, expiry_check, status, created_at
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Transfer not found." });
      return;
    }
    res.json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Transfer approve error:", err);
    res.status(500).json({ ok: false, error: "Failed to approve transfer." });
  }
});

// ─── CLINIC STOCK COUNTS (DB-BACKED) ────────────────────────
app.get("/api/stock-counts", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const facilityOrgCode = typeof req.query.facilityOrgCode === "string"
      ? req.query.facilityOrgCode.trim()
      : "";
    const rows = facilityOrgCode
      ? await sql`
          SELECT id, facility_org_code, facility_name, drug_name, category, current_packs,
                 daily_burn, days_remaining, lead_time_days, status, peer_match, supplier_org_code, updated_at
          FROM clinic_stock_counts
          WHERE facility_org_code = ${facilityOrgCode}
          ORDER BY updated_at DESC
        `
      : await sql`
          SELECT id, facility_org_code, facility_name, drug_name, category, current_packs,
                 daily_burn, days_remaining, lead_time_days, status, peer_match, supplier_org_code, updated_at
          FROM clinic_stock_counts
          ORDER BY updated_at DESC
        `;
    res.json({ ok: true, items: rows });
  } catch (err) {
    console.error("Stock counts fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load clinic stock counts." });
  }
});

app.post("/api/stock-counts", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const {
      facilityOrgCode,
      facilityName,
      drugName,
      category = "Antimal.",
      currentPacks = 0,
      dailyBurn = 5,
      daysRemaining = 0,
      leadTimeDays = 10,
      status = "healthy",
      peerMatch = "",
      supplierOrgCode = "",
    } = req.body as {
      facilityOrgCode?: string;
      facilityName?: string;
      drugName?: string;
      category?: string;
      currentPacks?: number;
      dailyBurn?: number;
      daysRemaining?: number;
      leadTimeDays?: number;
      status?: string;
      peerMatch?: string;
      supplierOrgCode?: string;
    };

    if (!facilityOrgCode?.trim() || !facilityName?.trim() || !drugName?.trim()) {
      res.status(400).json({ ok: false, error: "Facility and drug name are required." });
      return;
    }

    const rows = await sql`
      INSERT INTO clinic_stock_counts (
        facility_org_code, facility_name, drug_name, category, current_packs,
        daily_burn, days_remaining, lead_time_days, status, peer_match, supplier_org_code, updated_at
      )
      VALUES (
        ${facilityOrgCode.trim()}, ${facilityName.trim()}, ${drugName.trim()}, ${category.trim()},
        ${Math.max(0, Number(currentPacks) || 0)}, ${Math.max(1, Number(dailyBurn) || 1)},
        ${Math.max(0, Number(daysRemaining) || 0)}, ${Math.max(1, Number(leadTimeDays) || 10)},
        ${status}, ${peerMatch}, ${supplierOrgCode.trim()}, NOW()
      )
      ON CONFLICT (facility_org_code, drug_name) DO UPDATE
      SET category = EXCLUDED.category,
          current_packs = EXCLUDED.current_packs,
          daily_burn = EXCLUDED.daily_burn,
          days_remaining = EXCLUDED.days_remaining,
          lead_time_days = EXCLUDED.lead_time_days,
          status = EXCLUDED.status,
          peer_match = EXCLUDED.peer_match,
          supplier_org_code = EXCLUDED.supplier_org_code,
          updated_at = NOW()
      RETURNING id, facility_org_code, facility_name, drug_name, category, current_packs,
                daily_burn, days_remaining, lead_time_days, status, peer_match, supplier_org_code, updated_at
    `;
    res.status(201).json({ ok: true, item: rows[0] });
  } catch (err) {
    console.error("Stock count save error:", err);
    res.status(500).json({ ok: false, error: "Failed to save stock count." });
  }
});

app.listen(PORT, () => {
  console.log(`Magani API server running on http://localhost:${PORT}`);
});
