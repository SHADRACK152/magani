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
    const rows = supplierOrgCode
      ? await sql`
          SELECT id, sku, name, category, depot_stock, unit, nearest_expiry, expiry_risk, supplier_org_code, supplier_name
          FROM supplier_catalog
          WHERE supplier_org_code = ${supplierOrgCode}
          ORDER BY created_at DESC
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

app.listen(PORT, () => {
  console.log(`Magani API server running on http://localhost:${PORT}`);
});
