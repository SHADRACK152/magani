import { Router, type Request } from "express";
import { ensureSchemaAndSeed, sql, recordExpiredStockAsWastage } from "./db.js";

type Org = { org_code:string; org_type:"clinic"|"supplier"|"supervisor"; name:string; country?:string; county_state?:string };
type AuthRequest = Request & { maganiOrg?: Org };
export const resourceEfficiencyRouter = Router();

resourceEfficiencyRouter.get("/", async (req,res) => {
  try {
    await ensureSchemaAndSeed();
    await recordExpiredStockAsWastage();
    const org=(req as AuthRequest).maganiOrg;
    if(!org) return res.status(401).json({ok:false,error:"Sign in to view resource reports."});
    if(org.org_type==="supplier") return res.status(403).json({ok:false,error:"Resource efficiency reports are for clinics and supervisors."});
    const rows = org.org_type==="supervisor"
      ? await sql`SELECT r.*, o.name AS facility_name, o.county_state FROM facility_resource_reports r INNER JOIN organizations o ON o.org_code=r.facility_org_code WHERE LOWER(o.country)=LOWER(${org.country||""}) AND LOWER(o.county_state)=LOWER(${org.county_state||""}) ORDER BY r.created_at DESC LIMIT 500`
      : await sql`SELECT r.*, o.name AS facility_name, o.county_state FROM facility_resource_reports r INNER JOIN organizations o ON o.org_code=r.facility_org_code WHERE r.facility_org_code=${org.org_code} ORDER BY r.created_at DESC LIMIT 100`;
    return res.json({ok:true,reports:rows});
  } catch(e) { console.error("Resource report fetch failed:",e); return res.status(500).json({ok:false,error:"Unable to load resource reports."}); }
});

resourceEfficiencyRouter.post("/", async (req,res) => {
  try {
    await ensureSchemaAndSeed();
    const org=(req as AuthRequest).maganiOrg;
    if(!org || org.org_type!=="clinic") return res.status(403).json({ok:false,error:"Only clinic accounts can submit resource reports."});
    const b=req.body||{};
    const medicineName=String(b.medicineName||"").trim().slice(0,180);
    const wasteReason=String(b.wasteReason||"").trim().slice(0,500);
    const wasteQty=Number(b.wasteQuantity||0);
    const electricity=Number(b.electricityKwh||0);
    const water=Number(b.waterLitres||0);
    const clinicalWaste=Number(b.clinicalWasteKg||0);
    const patientVisits=Number(b.patientVisits||0);
    const periodStart=String(b.periodStart||"").slice(0,10);
    const periodEnd=String(b.periodEnd||"").slice(0,10);
    if([wasteQty,electricity,water,clinicalWaste,patientVisits].some(v=>!Number.isFinite(v)||v<0) || !Number.isInteger(patientVisits)) return res.status(400).json({ok:false,error:"Quantities must be valid non-negative numbers."});
    if(!periodStart || !periodEnd || periodStart>periodEnd) return res.status(400).json({ok:false,error:"Select a valid reporting period."});
    if(wasteQty>0 && (!medicineName || !wasteReason)) return res.status(400).json({ok:false,error:"Medicine name and wastage reason are required when recording medicine wastage."});
    if(wasteQty===0 && electricity===0 && water===0 && clinicalWaste===0) return res.status(400).json({ok:false,error:"Enter at least one resource or wastage figure."});
    const rows=await sql`INSERT INTO facility_resource_reports (facility_org_code,period_start,period_end,medicine_name,waste_quantity,waste_reason,electricity_kwh,water_litres,clinical_waste_kg,patient_visits) VALUES (${org.org_code},${periodStart},${periodEnd},${medicineName},${wasteQty},${wasteReason},${electricity},${water},${clinicalWaste},${patientVisits}) RETURNING *`;
    return res.status(201).json({ok:true,report:rows[0]});
  } catch(e) { console.error("Resource report save failed:",e); return res.status(500).json({ok:false,error:"Unable to save resource report."}); }
});
