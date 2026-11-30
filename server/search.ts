import { Router, type Request } from "express";
import { ensureSchemaAndSeed, sql } from "./db.js";
import { interpretSearchIntent } from "./groq.js";

type AuthOrg = {
  org_code: string;
  org_type: "clinic" | "supplier" | "supervisor";
  name: string;
  country?: string;
  county_state?: string;
};
type AuthRequest = Request & { maganiOrg?: AuthOrg };
type Result = {
  type: "supplier" | "medicine" | "facility" | "stock" | "feature";
  title: string;
  subtitle: string;
  detail: string;
  status?: string;
  href: string;
};

export const searchRouter = Router();

const featureDirectory = [
  { title: "Medicine Inventory", subtitle: "Clinic workspace", detail: "Record stock counts, review medicine levels and identify stock risks.", tab: "inventory", roles: ["clinic"] },
  { title: "Supplier Directory", subtitle: "Clinic workspace", detail: "Find suppliers, review their catalogue and manage supplier relationships.", tab: "suppliers", roles: ["clinic"] },
  { title: "Patient Continuity", subtitle: "Clinic workspace", detail: "Find facilities reporting a medicine and record patient referrals or delays.", tab: "patient-continuity", roles: ["clinic"] },
  { title: "Capacity Monitoring", subtitle: "Clinic and supervisor workspace", detail: "Review beds, ICU occupancy, staffing and waiting patients.", tab: "capacity", roles: ["clinic", "supervisor"] },
  { title: "Resource Efficiency", subtitle: "Clinic and supervisor workspace", detail: "Track medicine wastage, electricity, water, clinical waste and patient visits.", tab: "efficiency", roles: ["clinic", "supervisor"] },
  { title: "Healthcare Forecasting", subtitle: "Supervisor workspace", detail: "Explore historical demand, ICU occupancy, workforce indicators and capacity scenarios.", tab: "forecasting", roles: ["supervisor"] },
  { title: "Supervisor Scorecard", subtitle: "Supervisor workspace", detail: "Review healthcare-system benchmarks and facility oversight indicators.", tab: "scorecard", roles: ["supervisor"] },
  { title: "Reorder Queue", subtitle: "Supplier workspace", detail: "Review medicine and supply requests from healthcare facilities.", tab: "queue", roles: ["supplier"] },
  { title: "Supplier Catalogue", subtitle: "Supplier workspace", detail: "Manage medicine listings, depot quantities and expiry dates.", tab: "catalog", roles: ["supplier"] },
  { title: "Dispatches", subtitle: "Supplier workspace", detail: "Review and manage supplier dispatch records.", tab: "dispatches", roles: ["supplier"] },
];

function dashboardHref(role: AuthOrg["org_type"], tab: string): string {
  const page = role === "supplier" ? "supplier-dashboard" : role === "supervisor" ? "supervisor-dashboard" : "dashboard";
  return `/#/${page}?tab=${encodeURIComponent(tab)}`;
}

searchRouter.post("/", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = (req as AuthRequest).maganiOrg;
    if (!org) return res.status(401).json({ ok: false, error: "Sign in to use Magani search." });

    const query = String(req.body?.query || "").trim().slice(0, 240);
    if (query.length < 2) return res.status(400).json({ ok: false, error: "Enter at least two characters to search." });

    const { intent, source } = await interpretSearchIntent(query);
    const stopWords = new Set(["find","show","search","for","with","where","can","i","get","me","the","a","an","is","are","available","supplier","suppliers","clinic","clinics","facility","facilities","please","need","looking","as","in","near","from","who","what","which","help"]);
    const terms = [...new Set([...(intent.terms || []), ...query.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/)].map((x) => String(x).trim().toLowerCase()).filter((x) => x.length > 1 && !stopWords.has(x)))].slice(0, 8);
    const searchTerms = terms.length ? terms : [query.toLowerCase()];
    const results: Result[] = [];
    const pattern = `%${query.replace(/[%_]/g, "").trim()}%`;
    const add = (item: Omit<Result, "href"> & { href?: string }) => results.push({ ...item, href: item.href || dashboardHref(org.org_type, item.type === "supplier" || item.type === "medicine" ? (org.org_type === "clinic" ? "suppliers" : "catalog") : item.type === "facility" || item.type === "stock" ? (org.org_type === "supplier" ? "queue" : "inventory") : "dashboard") });

    // Search the feature directory as well as operational records. Feature links open the exact dashboard tab.
    const featureMatches = featureDirectory.filter((feature) => {
      if (!feature.roles.includes(org.org_type)) return false;
      const haystack = `${feature.title} ${feature.subtitle} ${feature.detail}`.toLowerCase();
      return searchTerms.some((term) => haystack.includes(term)) || haystack.includes(query.toLowerCase());
    });
    for (const feature of featureMatches.slice(0, 5)) {
      add({ type: "feature", title: feature.title, subtitle: feature.subtitle, detail: feature.detail, href: dashboardHref(org.org_type, feature.tab) });
    }

    // Clinics and supervisors can search supplier organisations and catalogue entries.
    if (org.org_type === "clinic" || org.org_type === "supervisor") {
      const products = await sql`
        SELECT c.id, c.name, c.category, c.sku, c.depot_stock, c.unit,
               c.nearest_expiry, c.expiry_risk, c.supplier_name, c.supplier_org_code,
               o.name AS registered_supplier_name, o.county_state, o.sub_county_lga
        FROM supplier_catalog c
        INNER JOIN organizations o ON o.org_code = c.supplier_org_code
        WHERE o.org_type = 'supplier'
          AND LOWER(o.country) = LOWER(${org.country || ""})
          AND (
            c.name ILIKE ${pattern} OR c.category ILIKE ${pattern} OR c.sku ILIKE ${pattern}
            OR c.supplier_name ILIKE ${pattern} OR o.name ILIKE ${pattern}
            OR EXISTS (SELECT 1 FROM unnest(${searchTerms}::text[]) AS q(term) WHERE c.name ILIKE '%' || term || '%' OR c.category ILIKE '%' || term || '%' OR c.sku ILIKE '%' || term || '%' OR c.supplier_name ILIKE '%' || term || '%' OR o.name ILIKE '%' || term || '%')
          )
        ORDER BY (c.depot_stock > 0) DESC, c.depot_stock DESC, c.name ASC
        LIMIT 20
      `;
      for (const row of products) {
        add({ type: "medicine", title: row.name, subtitle: `${row.category} · ${row.supplier_name || row.registered_supplier_name}`, detail: `${Number(row.depot_stock)} ${row.unit} reported at supplier depot · ${row.sub_county_lga || row.county_state || "Location not specified"} · SKU ${row.sku}`, status: Number(row.depot_stock) > 0 ? "Reported available" : "Reported out of stock", href: dashboardHref(org.org_type, "suppliers") });
      }

      const suppliers = await sql`
        SELECT o.org_code, o.name, o.county_state, o.sub_county_lga, COUNT(DISTINCT c.id)::int AS matching_products
        FROM organizations o
        LEFT JOIN supplier_catalog c ON c.supplier_org_code = o.org_code
        WHERE o.org_type = 'supplier'
          AND LOWER(o.country) = LOWER(${org.country || ""})
          AND (
            o.name ILIKE ${pattern} OR c.supplier_name ILIKE ${pattern}
            OR EXISTS (SELECT 1 FROM unnest(${searchTerms}::text[]) AS q(term) WHERE o.name ILIKE '%' || term || '%' OR c.supplier_name ILIKE '%' || term || '%' OR c.name ILIKE '%' || term || '%' OR c.category ILIKE '%' || term || '%')
          )
        GROUP BY o.id
        ORDER BY matching_products DESC, o.name ASC
        LIMIT 12
      `;
      for (const row of suppliers) {
        add({ type: "supplier", title: row.name, subtitle: [row.sub_county_lga, row.county_state].filter(Boolean).join(", ") || "Location not specified", detail: `${Number(row.matching_products)} catalogue item(s) · Supplier code ${row.org_code}`, href: dashboardHref(org.org_type, "suppliers") });
      }
    }

    // Suppliers and supervisors can search facility stock and reorder demand.
    if (org.org_type === "supplier" || org.org_type === "supervisor") {
      const stockRows = await sql`
        SELECT s.facility_org_code, s.facility_name, s.drug_name, s.category,
               s.current_packs, s.days_remaining, s.status, o.county_state, o.sub_county_lga
        FROM clinic_stock_counts s
        INNER JOIN organizations o ON o.org_code = s.facility_org_code
        WHERE LOWER(o.country) = LOWER(${org.country || ""})
          AND (
            s.drug_name ILIKE ${pattern} OR s.category ILIKE ${pattern} OR s.facility_name ILIKE ${pattern} OR o.name ILIKE ${pattern}
            OR EXISTS (SELECT 1 FROM unnest(${searchTerms}::text[]) AS q(term) WHERE s.drug_name ILIKE '%' || term || '%' OR s.category ILIKE '%' || term || '%' OR s.facility_name ILIKE '%' || term || '%' OR o.name ILIKE '%' || term || '%')
          )
        ORDER BY CASE WHEN LOWER(s.status) IN ('critical','warning') THEN 0 ELSE 1 END, s.days_remaining ASC
        LIMIT 20
      `;
      for (const row of stockRows) {
        add({ type: "stock", title: row.drug_name, subtitle: `${row.facility_name} · ${row.sub_county_lga || row.county_state || "Facility"}`, detail: `${Number(row.current_packs)} packs reported · ${Number(row.days_remaining)} days remaining · ${row.facility_org_code}`, status: String(row.status || "unclassified"), href: dashboardHref(org.org_type, org.org_type === "supplier" ? "queue" : "inventory") });
      }

      const reorders = await sql`
        SELECT r.id, r.facility_name, r.commodity, r.requested_units, r.unit_label, r.status,
               r.facility_org_code, o.county_state, o.sub_county_lga
        FROM facility_reorders r
        INNER JOIN organizations o ON o.org_code = r.facility_org_code
        WHERE LOWER(o.country) = LOWER(${org.country || ""})
          AND (r.commodity ILIKE ${pattern} OR r.facility_name ILIKE ${pattern}
            OR EXISTS (SELECT 1 FROM unnest(${searchTerms}::text[]) AS q(term) WHERE r.commodity ILIKE '%' || term || '%' OR r.facility_name ILIKE '%' || term || '%'))
        ORDER BY r.created_at DESC
        LIMIT 15
      `;
      for (const row of reorders) {
        add({ type: "stock", title: row.commodity, subtitle: `${row.facility_name} · ${row.sub_county_lga || row.county_state || "Facility"}`, detail: `${Number(row.requested_units)} ${row.unit_label} requested · ${row.facility_org_code} · Request #${row.id}`, status: String(row.status || "open request"), href: dashboardHref(org.org_type, "queue") });
      }

      const facilityRows = await sql`
        SELECT o.org_code, o.name, o.county_state, o.sub_county_lga,
               COUNT(DISTINCT s.id)::int AS matching_stock_records
        FROM organizations o
        LEFT JOIN clinic_stock_counts s ON s.facility_org_code = o.org_code
        WHERE o.org_type = 'clinic'
          AND LOWER(o.country) = LOWER(${org.country || ""})
          AND (
            o.name ILIKE ${pattern} OR EXISTS (SELECT 1 FROM unnest(${searchTerms}::text[]) AS q(term) WHERE o.name ILIKE '%' || term || '%' OR s.drug_name ILIKE '%' || term || '%' OR s.category ILIKE '%' || term || '%')
          )
        GROUP BY o.id
        ORDER BY matching_stock_records DESC, o.name ASC
        LIMIT 12
      `;
      for (const row of facilityRows) {
        add({ type: "facility", title: row.name, subtitle: [row.sub_county_lga, row.county_state].filter(Boolean).join(", ") || "Location not specified", detail: `${Number(row.matching_stock_records)} matching stock record(s) · Facility code ${row.org_code}`, href: dashboardHref(org.org_type, org.org_type === "supplier" ? "queue" : "dashboard") });
      }
    }

    const unique = results.filter((item, index, list) => list.findIndex((candidate) => candidate.type === item.type && candidate.title === item.title && candidate.subtitle === item.subtitle) === index).slice(0, 30);
    return res.json({
      ok: true,
      source,
      intent: intent.target,
      interpretation: intent.explanation,
      results: unique,
      searchedWithin: org.country || "your authorised Magani workspace",
      suggestions: unique.length ? [] : ["Open Supplier Directory", "Open Medicine Inventory", "Open Resource Efficiency"],
    });
  } catch (error) {
    console.error("Magani global search failed:", error);
    return res.status(500).json({ ok: false, error: "Magani search is temporarily unavailable. Please try again." });
  }
});
