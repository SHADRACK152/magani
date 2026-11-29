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

export const searchRouter = Router();

searchRouter.post("/", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = (req as AuthRequest).maganiOrg;
    if (!org) return res.status(401).json({ ok: false, error: "Sign in to use Magani search." });

    const query = String(req.body?.query || "").trim().slice(0, 240);
    if (query.length < 2) return res.status(400).json({ ok: false, error: "Enter at least two characters to search." });

    const { intent, source } = await interpretSearchIntent(query);
    const primaryTerm = (intent.terms[0] || query).split(/\\s+/)[0];
    const pattern = `%${primaryTerm}%`;
    const results: {
      type: "supplier" | "medicine" | "facility" | "stock";
      title: string;
      subtitle: string;
      detail: string;
      status?: string;
    }[] = [];

    if (org.org_type === "clinic" || org.org_type === "supervisor") {
      const products = org.org_type === "clinic"
        ? await sql`
            SELECT c.id, c.name, c.category, c.sku, c.depot_stock, c.unit,
                   c.nearest_expiry, c.expiry_risk, c.supplier_name, c.supplier_org_code,
                   o.county_state, o.sub_county_lga
            FROM supplier_catalog c
            INNER JOIN organizations o ON o.org_code = c.supplier_org_code
            WHERE o.org_type = 'supplier'
              AND LOWER(o.country) = LOWER(${org.country || ""})
              AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
              AND (c.name ILIKE ${pattern} OR c.category ILIKE ${pattern}
                   OR c.sku ILIKE ${pattern} OR c.supplier_name ILIKE ${pattern})
            ORDER BY (c.depot_stock > 0) DESC, c.depot_stock DESC, c.name ASC
            LIMIT 12
          `
        : await sql`
            SELECT c.id, c.name, c.category, c.sku, c.depot_stock, c.unit,
                   c.nearest_expiry, c.expiry_risk, c.supplier_name, c.supplier_org_code,
                   o.county_state, o.sub_county_lga
            FROM supplier_catalog c
            INNER JOIN organizations o ON o.org_code = c.supplier_org_code
            WHERE o.org_type = 'supplier'
              AND LOWER(o.country) = LOWER(${org.country || ""})
              AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
              AND (c.name ILIKE ${pattern} OR c.category ILIKE ${pattern}
                   OR c.sku ILIKE ${pattern} OR c.supplier_name ILIKE ${pattern})
            ORDER BY (c.depot_stock > 0) DESC, c.depot_stock DESC, c.name ASC
            LIMIT 12
          `;
      for (const row of products) {
        results.push({
          type: "medicine",
          title: row.name,
          subtitle: `${row.category} · ${row.supplier_name}`,
          detail: `${Number(row.depot_stock)} ${row.unit} reported at supplier depot · ${row.county_state || "Location not specified"}`,
          status: Number(row.depot_stock) > 0 ? "Reported available" : "Reported out of stock",
        });
      }

      const suppliers = await sql`
        SELECT o.org_code, o.name, o.county_state, o.sub_county_lga,
               COUNT(c.id)::int AS matching_products
        FROM organizations o
        LEFT JOIN supplier_catalog c ON c.supplier_org_code = o.org_code
          AND (c.name ILIKE ${pattern} OR c.category ILIKE ${pattern} OR c.sku ILIKE ${pattern})
        WHERE o.org_type = 'supplier'
          AND LOWER(o.country) = LOWER(${org.country || ""})
          AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
          AND (o.name ILIKE ${pattern} OR c.id IS NOT NULL)
        GROUP BY o.id
        ORDER BY matching_products DESC, o.name ASC
        LIMIT 8
      `;
      for (const row of suppliers) {
        results.push({
          type: "supplier",
          title: row.name,
          subtitle: [row.sub_county_lga, row.county_state].filter(Boolean).join(", ") || "Location not specified",
          detail: `${Number(row.matching_products)} matching catalogue item(s) · Supplier code ${row.org_code}`,
        });
      }
    }

    if (org.org_type === "supplier" || org.org_type === "supervisor") {
      const facilities = org.org_type === "supplier"
        ? await sql`
            SELECT s.facility_org_code, s.facility_name, s.drug_name, s.category,
                   s.current_packs, s.days_remaining, s.status, o.county_state, o.sub_county_lga
            FROM clinic_stock_counts s
            INNER JOIN organizations o ON o.org_code = s.facility_org_code
            WHERE LOWER(o.country) = LOWER(${org.country || ""})
              AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
              AND (s.drug_name ILIKE ${pattern} OR s.category ILIKE ${pattern}
                   OR s.facility_name ILIKE ${pattern})
            ORDER BY CASE WHEN LOWER(s.status) IN ('critical','warning') THEN 0 ELSE 1 END,
                     s.days_remaining ASC
            LIMIT 12
          `
        : await sql`
            SELECT s.facility_org_code, s.facility_name, s.drug_name, s.category,
                   s.current_packs, s.days_remaining, s.status, o.county_state, o.sub_county_lga
            FROM clinic_stock_counts s
            INNER JOIN organizations o ON o.org_code = s.facility_org_code
            WHERE LOWER(o.country) = LOWER(${org.country || ""})
              AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
              AND (s.drug_name ILIKE ${pattern} OR s.category ILIKE ${pattern}
                   OR s.facility_name ILIKE ${pattern})
            ORDER BY CASE WHEN LOWER(s.status) IN ('critical','warning') THEN 0 ELSE 1 END,
                     s.days_remaining ASC
            LIMIT 12
          `;
      for (const row of facilities) {
        results.push({
          type: "stock",
          title: row.drug_name,
          subtitle: `${row.facility_name} · ${row.sub_county_lga || row.county_state || "Facility"}`,
          detail: `${Number(row.current_packs)} packs reported · ${Number(row.days_remaining)} days remaining · ${row.facility_org_code}`,
          status: String(row.status || "unclassified"),
        });
      }

      const reorderRequests = await sql`
        SELECT r.id, r.facility_name, r.commodity, r.requested_units, r.unit_label,
               r.status, r.facility_org_code, o.county_state, o.sub_county_lga
        FROM facility_reorders r
        INNER JOIN organizations o ON o.org_code = r.facility_org_code
        WHERE LOWER(o.country) = LOWER(${org.country || ""})
          AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
          AND (r.commodity ILIKE ${pattern} OR r.facility_name ILIKE ${pattern})
        ORDER BY r.created_at DESC
        LIMIT 10
      `;
      for (const row of reorderRequests) {
        results.push({
          type: "stock",
          title: row.commodity,
          subtitle: `${row.facility_name} · ${row.sub_county_lga || row.county_state || "Facility"}`,
          detail: `${Number(row.requested_units)} ${row.unit_label} requested · ${row.facility_org_code} · Request #${row.id}`,
          status: String(row.status || "open request"),
        });
      }

      const facilityRows = await sql`
        SELECT o.org_code, o.name, o.county_state, o.sub_county_lga,
               COUNT(s.id)::int AS matching_stock_records
        FROM organizations o
        LEFT JOIN clinic_stock_counts s ON s.facility_org_code = o.org_code
          AND (s.drug_name ILIKE ${pattern} OR s.category ILIKE ${pattern})
        WHERE o.org_type = 'clinic'
          AND LOWER(o.country) = LOWER(${org.country || ""})
          AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
          AND (o.name ILIKE ${pattern} OR s.id IS NOT NULL)
        GROUP BY o.id
        ORDER BY matching_stock_records DESC, o.name ASC
        LIMIT 8
      `;
      for (const row of facilityRows) {
        results.push({
          type: "facility",
          title: row.name,
          subtitle: [row.sub_county_lga, row.county_state].filter(Boolean).join(", ") || "Location not specified",
          detail: `${Number(row.matching_stock_records)} matching stock record(s) · Facility code ${row.org_code}`,
        });
      }
    }

    const unique = results.filter((item, index, list) =>
      list.findIndex((candidate) => candidate.type === item.type && candidate.title === item.title && candidate.subtitle === item.subtitle) === index
    ).slice(0, 16);

    return res.json({
      ok: true,
      source,
      intent: intent.target,
      interpretation: intent.explanation,
      results: unique,
      searchedWithin: org.county_state || org.country || "your authorised Magani workspace",
    });
  } catch (error) {
    console.error("Magani global search failed:", error);
    return res.status(500).json({ ok: false, error: "Magani search is temporarily unavailable. Please try again." });
  }
});
