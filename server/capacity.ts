import { Router, type Request } from "express";
import { ensureSchemaAndSeed, sql } from "./db.js";

type AuthOrg = {
  org_code: string;
  org_type: "clinic" | "supplier" | "supervisor";
  name: string;
  country?: string;
  county_state?: string;
};
type AuthRequest = Request & { maganiOrg?: AuthOrg };

export const capacityRouter = Router();

capacityRouter.get("/", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = (req as AuthRequest).maganiOrg;
    if (!org) return res.status(401).json({ ok: false, error: "Sign in to view capacity reports." });
    if (org.org_type === "supplier") return res.status(403).json({ ok: false, error: "Capacity monitoring is available to clinics and supervisors." });
    const rows = org.org_type === "supervisor"
      ? await sql`
          SELECT c.facility_org_code, c.facility_name, o.county_state,
            c.total_beds, c.occupied_beds, c.total_icu_beds, c.occupied_icu_beds,
            c.doctors_on_duty, c.nurses_on_duty, c.other_staff_on_duty,
            c.patients_waiting, c.average_wait_minutes, c.patient_visits_today, c.updated_at
          FROM facility_capacity_reports c
          INNER JOIN organizations o ON o.org_code = c.facility_org_code
          WHERE LOWER(o.country) = LOWER(${org.country || ""})
            AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
          ORDER BY c.updated_at DESC
        `
      : await sql`
          SELECT c.facility_org_code, c.facility_name, o.county_state,
            c.total_beds, c.occupied_beds, c.total_icu_beds, c.occupied_icu_beds,
            c.doctors_on_duty, c.nurses_on_duty, c.other_staff_on_duty,
            c.patients_waiting, c.average_wait_minutes, c.patient_visits_today, c.updated_at
          FROM facility_capacity_reports c
          INNER JOIN organizations o ON o.org_code = c.facility_org_code
          WHERE c.facility_org_code = ${org.org_code}
        `;
    const history = org.org_type === "supervisor"
      ? await sql`
          SELECT h.facility_org_code, h.facility_name, o.county_state,
            h.total_beds, h.occupied_beds, h.total_icu_beds, h.occupied_icu_beds,
            h.doctors_on_duty, h.nurses_on_duty, h.other_staff_on_duty,
            h.patients_waiting, h.average_wait_minutes, h.patient_visits_today, h.recorded_at
          FROM facility_capacity_history h
          INNER JOIN organizations o ON o.org_code = h.facility_org_code
          WHERE LOWER(o.country) = LOWER(${org.country || ""})
            AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
          ORDER BY h.recorded_at DESC
          LIMIT 2000
        `
      : await sql`
          SELECT facility_org_code, facility_name, '' AS county_state,
            total_beds, occupied_beds, total_icu_beds, occupied_icu_beds,
            doctors_on_duty, nurses_on_duty, other_staff_on_duty,
            patients_waiting, average_wait_minutes, patient_visits_today, recorded_at
          FROM facility_capacity_history
          WHERE facility_org_code = ${org.org_code}
          ORDER BY recorded_at DESC
          LIMIT 200
        `;
    return res.json({ ok: true, reports: rows, history, scope: org.org_type === "supervisor" ? "jurisdiction" : "facility" });
  } catch (error) {
    console.error("Capacity report fetch failed:", error);
    return res.status(500).json({ ok: false, error: "Unable to load capacity reports." });
  }
});

capacityRouter.post("/", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = (req as AuthRequest).maganiOrg;
    if (!org || org.org_type !== "clinic") {
      return res.status(403).json({ ok: false, error: "Only clinic accounts can submit facility capacity reports." });
    }
    const fields = [
      "totalBeds", "occupiedBeds", "totalIcuBeds", "occupiedIcuBeds",
      "doctorsOnDuty", "nursesOnDuty", "otherStaffOnDuty",
      "patientsWaiting", "averageWaitMinutes", "patientVisitsToday"
    ] as const;
    const values = fields.map((key) => Number(req.body?.[key] ?? 0));
    if (values.some((value) => !Number.isInteger(value) || value < 0)) {
      return res.status(400).json({ ok: false, error: "Capacity figures must be non-negative whole numbers." });
    }
    const [totalBeds, occupiedBeds, totalIcuBeds, occupiedIcuBeds,
      doctorsOnDuty, nursesOnDuty, otherStaffOnDuty,
      patientsWaiting, averageWaitMinutes, patientVisitsToday] = values;
    if (occupiedBeds > totalBeds || occupiedIcuBeds > totalIcuBeds) {
      return res.status(400).json({ ok: false, error: "Occupied beds cannot exceed the total number of beds." });
    }
    const rows = await sql`
      INSERT INTO facility_capacity_reports (
        facility_org_code, facility_name, total_beds, occupied_beds,
        total_icu_beds, occupied_icu_beds, doctors_on_duty, nurses_on_duty,
        other_staff_on_duty, patients_waiting, average_wait_minutes, patient_visits_today, updated_at
      ) VALUES (
        ${org.org_code}, ${org.name}, ${totalBeds}, ${occupiedBeds},
        ${totalIcuBeds}, ${occupiedIcuBeds}, ${doctorsOnDuty}, ${nursesOnDuty},
        ${otherStaffOnDuty}, ${patientsWaiting}, ${averageWaitMinutes}, ${patientVisitsToday}, NOW()
      )
      ON CONFLICT (facility_org_code) DO UPDATE SET
        facility_name = EXCLUDED.facility_name,
        total_beds = EXCLUDED.total_beds,
        occupied_beds = EXCLUDED.occupied_beds,
        total_icu_beds = EXCLUDED.total_icu_beds,
        occupied_icu_beds = EXCLUDED.occupied_icu_beds,
        doctors_on_duty = EXCLUDED.doctors_on_duty,
        nurses_on_duty = EXCLUDED.nurses_on_duty,
        other_staff_on_duty = EXCLUDED.other_staff_on_duty,
        patients_waiting = EXCLUDED.patients_waiting,
        average_wait_minutes = EXCLUDED.average_wait_minutes,
        patient_visits_today = EXCLUDED.patient_visits_today,
        updated_at = NOW()
      RETURNING *
    `;
    await sql`
      INSERT INTO facility_capacity_history (
        facility_org_code, facility_name, total_beds, occupied_beds, total_icu_beds, occupied_icu_beds,
        doctors_on_duty, nurses_on_duty, other_staff_on_duty, patients_waiting,
        average_wait_minutes, patient_visits_today, recorded_at
      )
      SELECT facility_org_code, facility_name, total_beds, occupied_beds, total_icu_beds, occupied_icu_beds,
        doctors_on_duty, nurses_on_duty, other_staff_on_duty, patients_waiting,
        average_wait_minutes, patient_visits_today, NOW()
      FROM facility_capacity_reports
      WHERE facility_org_code = ${org.org_code}
    `;
    return res.json({ ok: true, report: rows[0] });
  } catch (error) {
    console.error("Capacity report save failed:", error);
    return res.status(500).json({ ok: false, error: "Unable to save capacity report." });
  }
});
