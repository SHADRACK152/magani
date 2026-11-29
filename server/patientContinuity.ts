import { Router, type Request, type Response } from "express";
import { sql, ensureSchemaAndSeed } from "./db.js";

type SessionOrg = {
  org_code: string;
  org_type: "clinic" | "supplier" | "supervisor";
  name: string;
  country?: string;
  county_state?: string;
};

function currentOrg(req: Request): SessionOrg {
  return (req as Request & { maganiOrg: SessionOrg }).maganiOrg;
}

export const patientContinuityRouter = Router();

async function ensureContinuityTable() {
  await ensureSchemaAndSeed();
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
}

// Shows only aggregate medicine availability at other facilities in the
// same country and county. No patient details or other clinic records leave the API.
patientContinuityRouter.get("/availability", async (req: Request, res: Response) => {
  try {
    await ensureContinuityTable();
    const org = currentOrg(req);
    if (org.org_type !== "clinic") {
      return res.status(403).json({ ok: false, error: "Clinic accounts only." });
    }
    const medicine = String(req.query.medicine || "").trim();
    if (!medicine) return res.status(400).json({ ok: false, error: "Enter a medicine name." });
    const rows = await sql`
      SELECT o.org_code, o.name AS facility_name, o.county_state,
             s.drug_name, s.current_packs, s.days_remaining, s.updated_at
      FROM clinic_stock_counts s
      INNER JOIN organizations o ON o.org_code = s.facility_org_code
      WHERE o.org_type = 'clinic'
        AND o.org_code <> ${org.org_code}
        AND LOWER(o.country) = LOWER(${org.country || ""})
        AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
        AND LOWER(s.drug_name) = LOWER(${medicine})
        AND s.current_packs > 0
      ORDER BY s.current_packs DESC, s.updated_at DESC
      LIMIT 20
    `;
    return res.json({ ok: true, medicine, facilities: rows });
  } catch (error) {
    console.error("Patient continuity availability error:", error);
    return res.status(500).json({ ok: false, error: "Unable to check nearby medicine availability." });
  }
});

patientContinuityRouter.get("/events", async (req: Request, res: Response) => {
  try {
    await ensureContinuityTable();
    const org = currentOrg(req);
    if (org.org_type !== "clinic") {
      return res.status(403).json({ ok: false, error: "Clinic accounts only." });
    }
    const rows = await sql`
      SELECT id, medicine_name, service_outcome, destination_org_code, reason, created_at
      FROM patient_service_continuity
      WHERE clinic_org_code = ${org.org_code}
      ORDER BY created_at DESC
      LIMIT 30
    `;
    return res.json({ ok: true, events: rows });
  } catch (error) {
    console.error("Patient continuity events error:", error);
    return res.status(500).json({ ok: false, error: "Unable to load service records." });
  }
});

patientContinuityRouter.post("/events", async (req: Request, res: Response) => {
  try {
    await ensureContinuityTable();
    const org = currentOrg(req);
    if (org.org_type !== "clinic") {
      return res.status(403).json({ ok: false, error: "Clinic accounts only." });
    }
    const medicine = String(req.body?.medicineName || "").trim();
    const outcome = String(req.body?.outcome || "");
    const destination = String(req.body?.destinationOrgCode || "").trim();
    const reason = String(req.body?.reason || "").trim().slice(0, 500);
    if (!medicine || medicine.length > 160 || !["served", "referred", "delayed"].includes(outcome)) {
      return res.status(400).json({ ok: false, error: "Provide a medicine name and a valid service outcome." });
    }
    if (outcome === "referred" && !destination) {
      return res.status(400).json({ ok: false, error: "Choose the receiving facility for a referral." });
    }
    if (destination) {
      const target = await sql`
        SELECT org_code FROM organizations
        WHERE org_code = ${destination}
          AND org_type = 'clinic'
          AND LOWER(country) = LOWER(${org.country || ""})
          AND LOWER(county_state) = LOWER(${org.county_state || ""})
        LIMIT 1
      `;
      if (target.length === 0) {
        return res.status(400).json({ ok: false, error: "The receiving facility is not in your service area." });
      }
    }
    const rows = await sql`
      INSERT INTO patient_service_continuity
        (clinic_org_code, medicine_name, service_outcome, destination_org_code, reason)
      VALUES (${org.org_code}, ${medicine}, ${outcome}, ${destination}, ${reason})
      RETURNING id, medicine_name, service_outcome, destination_org_code, reason, created_at
    `;
    return res.status(201).json({ ok: true, event: rows[0] });
  } catch (error) {
    console.error("Patient continuity save error:", error);
    return res.status(500).json({ ok: false, error: "Unable to save the service outcome." });
  }
});
