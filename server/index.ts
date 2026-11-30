import express from "express";
import { createHmac, timingSafeEqual } from "node:crypto";


// Export the Express app as a serverless function for Vercel
// Export the Express app as a serverless function for Vercel
// (will be added at the end of the file after routes are defined)


import dotenv from "dotenv";
import { patientContinuityRouter } from "./patientContinuity.js";
import { capacityRouter } from "./capacity.js";
import { resourceEfficiencyRouter } from "./resourceEfficiency.js";
import { searchRouter } from "./search.js";
import { ensureSchemaAndSeed, hashPin, sql, verifyPin, recordExpiredStockAsWastage } from "./db.js";
import {
  handleParseSms,
  handleStateQa,
  handleSupervisorDigest,
  type GroqMode,
} from "./groq.js";

dotenv.config();

const app = express();




// No longer need PORT in serverless environment


app.use(express.json());
type MaganiAuthOrg = {
  org_code: string;
  org_type: "clinic" | "supplier" | "supervisor";
  name: string;
  country?: string;
  county_state?: string;
  sub_county_lga?: string;
};

const SESSION_COOKIE = "magani_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET || process.env.DATABASE_URL;
  if (!secret) throw new Error("SESSION_SECRET is required for authenticated API access.");
  return secret;
}

function issueSessionCookie(res: express.Response, org: MaganiAuthOrg): void {
  const payload = Buffer.from(JSON.stringify({
    ...org,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  })).toString("base64url");
  const signature = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  res.cookie(SESSION_COOKIE, `${payload}.${signature}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS * 1000,
  });
}

function readSessionCookie(req: express.Request): MaganiAuthOrg | null {
  try {
    const cookieHeader = req.headers.cookie || "";
    const token = cookieHeader.split(";").map((part) => part.trim())
      .find((part) => part.startsWith(`${SESSION_COOKIE}=`))
      ?.slice(SESSION_COOKIE.length + 1);
    if (!token) return null;
    const [payload, suppliedSignature] = decodeURIComponent(token).split(".");
    if (!payload || !suppliedSignature) return null;
    const expected = createHmac("sha256", sessionSecret()).update(payload).digest();
    const supplied = Buffer.from(suppliedSignature, "base64url");
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as MaganiAuthOrg & { exp?: number };
    if (!decoded.org_code || !["clinic", "supplier", "supervisor"].includes(decoded.org_type) ||
        !decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function authOrg(req: express.Request): MaganiAuthOrg {
  return (req as express.Request & { maganiOrg: MaganiAuthOrg }).maganiOrg;
}

function requireOrgType(
  req: express.Request,
  res: express.Response,
  allowed: MaganiAuthOrg["org_type"][]
): MaganiAuthOrg | null {
  const org = authOrg(req);
  if (!allowed.includes(org.org_type)) {
    res.status(403).json({ ok: false, error: "Your account is not authorised to access this resource." });
    return null;
  }
  return org;
}

const publicApiPaths = new Set([
  "/health",
  "/auth/login",
  "/auth/register",
  "/auth/reset-pin",
  "/access-requests",
  "/newsletter",
]);

app.use("/api", (req, res, next) => {
  if (publicApiPaths.has(req.path)) return next();
  const org = readSessionCookie(req);
  if (!org) {
    res.status(401).json({ ok: false, error: "Your session has expired. Please sign in again." });
    return;
  }
  (req as express.Request & { maganiOrg: MaganiAuthOrg }).maganiOrg = org;
  next();
});

// Supplier directory endpoint is registered early so it is not affected by
// legacy route blocks further down this file.
app.get("/api/suppliers", async (req, res) => {
  let stage = "database schema initialisation";
  try {
    await ensureSchemaAndSeed();
    stage = "supplier records query";
    const org = authOrg(req);
    const suppliers = await sql`
      SELECT
        o.org_code, o.name, o.registry_code, o.country, o.county_state,
        o.sub_county_lga, o.contact_person, o.created_at,
        (SELECT COUNT(*)::int FROM supplier_catalog c WHERE c.supplier_org_code = o.org_code) AS catalog_count,
        (SELECT COUNT(*)::int FROM supplier_reviews r WHERE r.supplier_org_code = o.org_code) AS review_count,
        (SELECT ROUND(AVG(r.overall_rating)::numeric, 1) FROM supplier_reviews r WHERE r.supplier_org_code = o.org_code) AS average_rating
      FROM organizations o
      WHERE LOWER(BTRIM(o.org_type)) = 'supplier'
        AND (${org.org_type} <> 'supplier' OR o.org_code = ${org.org_code})
      ORDER BY o.name ASC
    `;
    return res.json({ ok: true, suppliers });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("Supplier directory API error:", detail);
    return res.status(500).json({
      ok: false,
      error: "Supplier directory database request failed.",
      detail: detail.slice(0, 500),
    });
  }
});

app.use("/api/patient-continuity", patientContinuityRouter);
app.use("/api/capacity", capacityRouter);
app.use("/api/resource-efficiency", resourceEfficiencyRouter);
app.use("/api/search", searchRouter);


// Ensure Neon schema + demo seed on startup
ensureSchemaAndSeed().catch((err) => {
  console.error("Failed to initialize Neon database:", err);
});

app.all("/api/supplier-profile", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = authOrg(req);
    const supplierOrgCode = String(req.method === "POST" ? req.body?.supplierOrgCode || "" : req.query.supplierOrgCode || "").trim();
    if (!supplierOrgCode) return res.status(400).json({ ok: false, error: "Supplier code is required." });

    if (req.method === "GET") {
      const [supplierRows, catalog, orderStats, stockStats, contractStats, reviewStats, reviews] = await Promise.all([
        sql`SELECT org_code, name, registry_code, country, county_state, sub_county_lga, contact_person, contact_role, created_at
            FROM organizations WHERE org_code = ${supplierOrgCode} AND org_type = 'supplier' LIMIT 1`,
        sql`SELECT id, sku, name, category, unit, depot_stock, expiry_date, nearest_expiry
            FROM supplier_catalog WHERE supplier_org_code = ${supplierOrgCode} ORDER BY name ASC`,
        sql`SELECT COUNT(*)::int AS order_count, COALESCE(SUM(requested_units),0)::bigint AS units_requested,
                   COUNT(DISTINCT facility_org_code)::int AS facilities_ordering
            FROM facility_reorders WHERE supplier_org_code = ${supplierOrgCode}`,
        sql`SELECT COUNT(*)::int AS tracked_stock_lines,
                   COALESCE(SUM(expired_packs),0)::bigint AS expired_packs_reported,
                   COALESCE(SUM(current_packs),0)::bigint AS current_packs_reported
            FROM clinic_stock_counts WHERE supplier_org_code = ${supplierOrgCode}`,
        sql`SELECT COUNT(*) FILTER (WHERE status = 'Active')::int AS active_contracts
            FROM supplier_contracts WHERE supplier_org_code = ${supplierOrgCode}`,
        sql`SELECT COUNT(*)::int AS review_count,
                   ROUND(COALESCE(AVG(overall_rating),0)::numeric,1) AS average_rating,
                   ROUND(COALESCE(AVG(delivery_rating),0)::numeric,1) AS delivery_rating,
                   ROUND(COALESCE(AVG(quality_rating),0)::numeric,1) AS quality_rating,
                   ROUND(COALESCE(AVG(communication_rating),0)::numeric,1) AS communication_rating
            FROM supplier_reviews WHERE supplier_org_code = ${supplierOrgCode}`,
        sql`SELECT clinic_name, delivery_rating, quality_rating, communication_rating,
                   overall_rating, comment, created_at
            FROM supplier_reviews WHERE supplier_org_code = ${supplierOrgCode}
            ORDER BY created_at DESC LIMIT 30`
      ]);
      if (!supplierRows.length) return res.status(404).json({ ok: false, error: "Supplier not found." });
      return res.json({
        ok: true, supplier: supplierRows[0], catalog,
        orders: orderStats[0], stock: stockStats[0], contracts: contractStats[0],
        ratings: reviewStats[0], reviews,
        metricsNote: "Order totals are recorded requests, not confirmed sales. Expiry quantities are facility-reported against supplier-linked stock and do not by themselves establish supplier fault."
      });
    }

    if (req.method === "POST") {
      if (org.org_type !== "clinic") return res.status(403).json({ ok: false, error: "Only registered healthcare facilities can submit supplier reviews." });
      const eligible = await sql`SELECT 1 FROM supplier_contracts
        WHERE supplier_org_code = ${supplierOrgCode} AND clinic_org_code = ${org.org_code}
          AND status = 'Active'
        UNION ALL
        SELECT 1 FROM facility_reorders
        WHERE supplier_org_code = ${supplierOrgCode} AND facility_org_code = ${org.org_code}
        LIMIT 1`;
      if (!eligible.length) return res.status(403).json({ ok: false, error: "A recorded supply relationship is required before reviewing this supplier." });
      const rating = (value: unknown) => Math.max(1, Math.min(5, Math.round(Number(value) || 0)));
      const delivery = rating(req.body?.deliveryRating);
      const quality = rating(req.body?.qualityRating);
      const communication = rating(req.body?.communicationRating);
      const overall = rating(req.body?.overallRating);
      const comment = String(req.body?.comment || "").trim().slice(0, 1200);
      const clinicName = String(org.name || "Healthcare facility");
      const saved = await sql`INSERT INTO supplier_reviews
        (supplier_org_code, clinic_org_code, clinic_name, delivery_rating, quality_rating, communication_rating, overall_rating, comment)
        VALUES (${supplierOrgCode}, ${org.org_code}, ${clinicName}, ${delivery}, ${quality}, ${communication}, ${overall}, ${comment})
        ON CONFLICT (supplier_org_code, clinic_org_code) DO UPDATE SET
          clinic_name = EXCLUDED.clinic_name, delivery_rating = EXCLUDED.delivery_rating,
          quality_rating = EXCLUDED.quality_rating, communication_rating = EXCLUDED.communication_rating,
          overall_rating = EXCLUDED.overall_rating, comment = EXCLUDED.comment, created_at = NOW()
        RETURNING id`;
      return res.json({ ok: true, reviewId: saved[0]?.id });
    }

    return res.status(405).json({ ok: false, error: "Method not allowed." });
  } catch (err) {
    console.error("Supplier profile error:", err);
    return res.status(500).json({ ok: false, error: "Unable to load supplier profile." });
  }
});

// Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Suppliers fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load suppliers directory." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});


// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["supervisor"]);
    if (!org) return;
    const rows = await sql`
      SELECT CURRENT_DATE AS summary_date, s.drug_name, SUM(s.current_packs)::int AS total_quantity
      FROM clinic_stock_counts s
      INNER JOIN organizations o ON o.org_code = s.facility_org_code
      WHERE LOWER(o.country) = LOWER(${org.country || ""})
        AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
      GROUP BY s.drug_name
      ORDER BY total_quantity DESC
    `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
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

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Health check error:", err);
    res.status(500).json({ ok: false, error: "Database connection failed" });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { identifier, pin } = req.body as {
      identifier?: string;
      pin?: string;
    };

    if (!identifier?.trim() || !pin?.trim()) {
      res.status(400).json({ ok: false, error: "Organization ID and PIN are required." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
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

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }

    const { pin_hash: _omitted, ...safeOrg } = org;
    issueSessionCookie(res, safeOrg as MaganiAuthOrg);
    res.json({ ok: true, organization: safeOrg });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ ok: false, error: "Unable to sign in right now." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/auth/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" });
  res.json({ ok: true });
});

app.get("/api/auth/me", (req, res) => {
  const org = readSessionCookie(req);
  if (!org) return res.status(401).json({ ok: false, error: "Not signed in." });
  return res.json({ ok: true, organization: org });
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

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }

    if (newPin.trim().length < 4) {
      res.status(400).json({
        ok: false,
        error: "New PIN or password must be at least 4 characters.",
      });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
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

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }

    res.json({
      ok: true,
      orgCode: rows[0].org_code,
      name: rows[0].name,
    });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Reset PIN error:", err);
    res.status(500).json({ ok: false, error: "Unable to reset PIN right now." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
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

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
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

    issueSessionCookie(res, rows[0] as MaganiAuthOrg);
    res.status(201).json({ ok: true, organization: rows[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Register error:", err);
    res.status(500).json({ ok: false, error: "Failed to register organization." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.get("/api/radar", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["supervisor"]);
    if (!org) return;
    const rows = await sql`
      SELECT r.id, r.drug_name, r.clinic_name, r.days_left, r.status, r.suggested_peer, r.transfer_requested
      FROM stock_radar_items r
      INNER JOIN organizations o ON LOWER(o.name) = LOWER(r.clinic_name)
      WHERE o.org_type = 'clinic'
        AND LOWER(o.country) = LOWER(${org.country || ""})
        AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
      ORDER BY r.days_left ASC
    `;
    res.json({ ok: true, items: rows });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Radar fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load radar items." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/radar/:id/transfer", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["supervisor"]);
    if (!org) return;
    const { id } = req.params;
    const rows = await sql`
      UPDATE stock_radar_items
      SET transfer_requested = NOT transfer_requested,
          updated_at = NOW()
      WHERE id = ${id}
        AND clinic_name IN (
          SELECT name FROM organizations
          WHERE org_type = 'clinic'
            AND LOWER(country) = LOWER(${org.country || ""})
            AND LOWER(county_state) = LOWER(${org.county_state || ""})
        )
      RETURNING id, drug_name, clinic_name, days_left, status, suggested_peer, transfer_requested
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Radar item not found." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    res.json({ ok: true, item: rows[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Transfer toggle error:", err);
    res.status(500).json({ ok: false, error: "Failed to update transfer status." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/access-requests", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { facilityName } = req.body as { facilityName?: string };
    if (!facilityName?.trim()) {
      res.status(400).json({ ok: false, error: "Facility name is required." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    const rows = await sql`
      INSERT INTO access_requests (facility_name)
      VALUES (${facilityName.trim()})
      RETURNING id, facility_name, created_at
    `;
    res.status(201).json({ ok: true, request: rows[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Access request error:", err);
    res.status(500).json({ ok: false, error: "Failed to submit access request." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/newsletter", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const { email } = req.body as { email?: string };
    if (!email?.trim()) {
      res.status(400).json({ ok: false, error: "Email is required." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    await sql`
      INSERT INTO newsletter_subscribers (email)
      VALUES (${email.trim().toLowerCase()})
      ON CONFLICT (email) DO NOTHING
    `;
    res.status(201).json({ ok: true });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Newsletter error:", err);
    res.status(500).json({ ok: false, error: "Failed to subscribe." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

// ─── SUPPLIER CATALOG & FACILITY REORDERS ───────────────────
app.get("/api/catalog", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = authOrg(req);
    let rows;
    if (org.org_type === "supplier") {
      rows = await sql`
        SELECT id, sku, name, category, depot_stock, unit, nearest_expiry, expiry_date, expiry_risk, supplier_org_code, supplier_name
        FROM supplier_catalog WHERE supplier_org_code = ${org.org_code}
        ORDER BY created_at DESC
      `;
    } else if (org.org_type === "clinic") {
      rows = await sql`
        SELECT c.id, c.sku, c.name, c.category, c.depot_stock, c.unit, c.nearest_expiry, c.expiry_risk, c.supplier_org_code, c.supplier_name
        FROM supplier_catalog c
        INNER JOIN supplier_contracts sc
          ON sc.supplier_org_code = c.supplier_org_code
         AND sc.clinic_org_code = ${org.org_code}
         AND sc.status = 'Active'
        ORDER BY c.name ASC, c.created_at DESC
      `;
    } else {
      rows = await sql`
        SELECT c.id, c.sku, c.name, c.category, c.depot_stock, c.unit, c.nearest_expiry, c.expiry_risk, c.supplier_org_code, c.supplier_name
        FROM supplier_catalog c
        INNER JOIN organizations o ON o.org_code = c.supplier_org_code
        WHERE LOWER(o.country) = LOWER(${org.country || ""})
          AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
        ORDER BY c.name ASC, c.created_at DESC
      `;
    }
    res.json({ ok: true, items: rows });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Catalog fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load supplier catalog." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/catalog", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["supplier"]);
    if (!org) return;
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

    if (supplierOrgCode?.trim() !== org.org_code) {
      res.status(403).json({ ok: false, error: "You can only manage your own supplier catalogue." });
      return;
    }
    if (!nearestExpiry?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(nearestExpiry.trim()) || Number.isNaN(Date.parse(nearestExpiry.trim())) || new Date(nearestExpiry.trim()+"T00:00:00Z").toISOString().slice(0,10)!==nearestExpiry.trim()) {
      res.status(400).json({ ok: false, error: "A valid medicine expiry date is required (YYYY-MM-DD)." });
      return;
    }
    if (!sku?.trim() || !name?.trim() || !supplierOrgCode?.trim()) {
      res.status(400).json({ ok: false, error: "SKU, commodity name, and supplier ID are required." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }

    const rows = await sql`
      INSERT INTO supplier_catalog (
        sku, name, category, depot_stock, unit, nearest_expiry, expiry_date, expiry_risk, supplier_org_code, supplier_name
      )
      VALUES (
        ${sku.trim().toUpperCase()},
        ${name.trim()},
        ${category.trim()},
        ${Math.max(0, Number(depotStock) || 0)},
        ${unit.trim() || "packs"},
        ${nearestExpiry.trim()},
        ${nearestExpiry.trim()}::date,
        'healthy',
        ${supplierOrgCode.trim()},
        ${(supplierName || "Medical Supplier").trim()}
      )
      RETURNING id, sku, name, category, depot_stock, unit, nearest_expiry, expiry_date, expiry_risk, supplier_org_code, supplier_name
    `;
    await recordExpiredStockAsWastage();
    const refreshed = await sql`
      SELECT id, facility_org_code, facility_name, drug_name, category, current_packs, expired_packs, expiry_date,
        daily_burn, days_remaining, lead_time_days, status, peer_match, supplier_org_code, updated_at
      FROM clinic_stock_counts WHERE id = ${rows[0].id}
    `;
    res.status(201).json({ ok: true, item: refreshed[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Catalog create error:", err);
    res.status(500).json({ ok: false, error: "Failed to add commodity to catalog." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.patch("/api/catalog/:id/flag-expiry", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["supplier"]);
    if (!org) return;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ ok: false, error: "Invalid catalog ID." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    const rows = await sql`
      UPDATE supplier_catalog
      SET expiry_risk = 'critical'
      WHERE id = ${id} AND supplier_org_code = ${org.org_code}
      RETURNING id, sku, name, category, depot_stock, unit, nearest_expiry, expiry_date, expiry_risk, supplier_org_code, supplier_name
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Catalog item not found." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    res.json({ ok: true, item: rows[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Flag expiry error:", err);
    res.status(500).json({ ok: false, error: "Failed to flag expiry risk." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.get("/api/reorders", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = authOrg(req);
    let rows;
    if (org.org_type === "supplier") {
      rows = await sql`
        SELECT id, facility_org_code, facility_name, supplier_org_code, commodity, batch_id, requested_units, unit_label, facility_dsr, status, created_at
        FROM facility_reorders
        WHERE supplier_org_code = ${org.org_code}
        ORDER BY created_at DESC
      `;
    } else if (org.org_type === "clinic") {
      rows = await sql`
        SELECT id, facility_org_code, facility_name, supplier_org_code, commodity, batch_id, requested_units, unit_label, facility_dsr, status, created_at
        FROM facility_reorders
        WHERE facility_org_code = ${org.org_code}
        ORDER BY created_at DESC
      `;
    } else {
      rows = await sql`
        SELECT r.id, r.facility_org_code, r.facility_name, r.supplier_org_code, r.commodity, r.batch_id, r.requested_units, r.unit_label, r.facility_dsr, r.status, r.created_at
        FROM facility_reorders r
        INNER JOIN organizations o ON o.org_code = r.facility_org_code
        WHERE LOWER(o.country) = LOWER(${org.country || ""})
          AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
        ORDER BY r.created_at DESC
      `;
    }
    res.json({ ok: true, items: rows });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Reorders fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load reorder queue." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/reorders", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["clinic"]);
    if (!org) return;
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

    if (facilityOrgCode?.trim() !== org.org_code) {
      res.status(403).json({ ok: false, error: "You can only create requests for your own clinic." });
      return;
    }
    if (supplierOrgCode?.trim()) {
      const activeContract = await sql`SELECT id FROM supplier_contracts WHERE clinic_org_code = ${org.org_code} AND supplier_org_code = ${supplierOrgCode.trim()} AND status = 'Active' LIMIT 1`;
      if (activeContract.length === 0) {
        res.status(403).json({ ok: false, error: "This supplier is not contracted by your clinic." });
        return;
      }
    }
    if (!facilityOrgCode?.trim() || !facilityName?.trim() || !commodity?.trim()) {
      res.status(400).json({ ok: false, error: "Facility and commodity are required." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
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

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Reorder create error:", err);
    res.status(500).json({ ok: false, error: "Failed to submit reorder request." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.patch("/api/reorders/:id/dispatch", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["supplier"]);
    if (!org) return;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ ok: false, error: "Invalid reorder ID." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    const rows = await sql`
      UPDATE facility_reorders
      SET status = 'healthy'
      WHERE id = ${id} AND supplier_org_code = ${org.org_code}
      RETURNING id, facility_org_code, facility_name, supplier_org_code, commodity, batch_id, requested_units, unit_label, facility_dsr, status, created_at
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Reorder request not found." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    res.json({ ok: true, item: rows[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Dispatch error:", err);
    res.status(500).json({ ok: false, error: "Failed to schedule dispatch." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

// ─── SUPPLIER DIRECTORY & CLINIC CONTRACTS ──────────────────
app.get("/api/suppliers", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = authOrg(req);
    let rows;
    if (org.org_type === "supplier") {
      rows = await sql`
        SELECT o.org_code, o.name, o.registry_code, o.country, o.county_state, o.sub_county_lga,
               o.contact_person, o.created_at, COUNT(DISTINCT c.id)::int AS catalog_count,
               COUNT(DISTINCT r.id)::int AS review_count,
               ROUND(COALESCE(AVG(r.overall_rating), 0)::numeric, 1) AS average_rating
        FROM organizations o
        LEFT JOIN supplier_catalog c ON c.supplier_org_code = o.org_code
        LEFT JOIN supplier_reviews r ON r.supplier_org_code = o.org_code
        WHERE o.org_type = 'supplier' AND o.org_code = ${org.org_code}
        GROUP BY o.id
      `;
    } else if (org.org_type === "clinic") {
      rows = await sql`
        SELECT o.org_code, o.name, o.registry_code, o.country, o.county_state, o.sub_county_lga,
               o.contact_person, o.created_at, COUNT(DISTINCT c.id)::int AS catalog_count,
               COUNT(DISTINCT r.id)::int AS review_count,
               ROUND(COALESCE(AVG(r.overall_rating), 0)::numeric, 1) AS average_rating
        FROM organizations o
        LEFT JOIN supplier_catalog c ON c.supplier_org_code = o.org_code
        LEFT JOIN supplier_reviews r ON r.supplier_org_code = o.org_code
        WHERE o.org_type = 'supplier'
        GROUP BY o.id ORDER BY o.name ASC
      `;
    } else {
      rows = await sql`
        SELECT o.org_code, o.name, o.registry_code, o.country, o.county_state, o.sub_county_lga,
               o.contact_person, o.created_at, COUNT(DISTINCT c.id)::int AS catalog_count,
               COUNT(DISTINCT r.id)::int AS review_count,
               ROUND(COALESCE(AVG(r.overall_rating), 0)::numeric, 1) AS average_rating
        FROM organizations o
        LEFT JOIN supplier_catalog c ON c.supplier_org_code = o.org_code
        LEFT JOIN supplier_reviews r ON r.supplier_org_code = o.org_code
        WHERE o.org_type = 'supplier'
        GROUP BY o.id ORDER BY o.created_at DESC
      `;
    }
    res.json({ ok: true, suppliers: rows });

    

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.get("/api/contracts", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = authOrg(req);
    let rows;
    if (org.org_type === "clinic") {
      rows = await sql`
        SELECT id, clinic_org_code, clinic_name, supplier_org_code, supplier_name, signed_by, status, signed_at
        FROM supplier_contracts WHERE clinic_org_code = ${org.org_code}
        ORDER BY signed_at DESC
      `;
    } else if (org.org_type === "supplier") {
      rows = await sql`
        SELECT id, clinic_org_code, clinic_name, supplier_org_code, supplier_name, signed_by, status, signed_at
        FROM supplier_contracts WHERE supplier_org_code = ${org.org_code}
        ORDER BY signed_at DESC
      `;
    } else {
      rows = await sql`
        SELECT sc.id, sc.clinic_org_code, sc.clinic_name, sc.supplier_org_code, sc.supplier_name, sc.signed_by, sc.status, sc.signed_at
        FROM supplier_contracts sc
        INNER JOIN organizations o ON o.org_code = sc.clinic_org_code
        WHERE LOWER(o.country) = LOWER(${org.country || ""})
          AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
        ORDER BY sc.signed_at DESC
      `;
    }
    res.json({ ok: true, contracts: rows });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Contracts fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load contracts." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/contracts", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["clinic"]);
    if (!org) return;
    const { clinicOrgCode, clinicName, supplierOrgCode, supplierName, signedBy = "" } = req.body as {
      clinicOrgCode?: string;
      clinicName?: string;
      supplierOrgCode?: string;
      supplierName?: string;
      signedBy?: string;
    };
    if (clinicOrgCode?.trim() !== org.org_code) {
      res.status(403).json({ ok: false, error: "You can only manage contracts for your own clinic." });
      return;
    }
    if (!clinicOrgCode?.trim() || !supplierOrgCode?.trim()) {
      res.status(400).json({ ok: false, error: "Clinic and Supplier codes are required." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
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

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Contract sign error:", err);
    res.status(500).json({ ok: false, error: "Failed to sign supplier contract." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

// ─── ANOMALIES & PEER TRANSFERS (SHARED OVERSIGHT) ───────────
app.get("/api/anomalies", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = authOrg(req);
    let rows;
    if (org.org_type === "clinic") {
      rows = await sql`
        SELECT id, facility_org_code, facility_name, type, detail, commodity, status, created_at
        FROM anomaly_flags WHERE facility_org_code = ${org.org_code}
        ORDER BY created_at DESC
      `;
    } else if (org.org_type === "supplier") {
      rows = [];
    } else {
      rows = await sql`
        SELECT a.id, a.facility_org_code, a.facility_name, a.type, a.detail, a.commodity, a.status, a.created_at
        FROM anomaly_flags a
        INNER JOIN organizations o ON o.org_code = a.facility_org_code
        WHERE LOWER(o.country) = LOWER(${org.country || ""})
          AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
        ORDER BY a.created_at DESC
      `;
    }
    res.json({ ok: true, items: rows });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Anomalies fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load anomalies." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/anomalies", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["clinic"]);
    if (!org) return;
    const { facilityOrgCode = "", facilityName, type, detail, commodity = "" } = req.body as {
      facilityOrgCode?: string;
      facilityName?: string;
      type?: string;
      detail?: string;
      commodity?: string;
    };
    if (facilityOrgCode.trim() !== org.org_code) {
      res.status(403).json({ ok: false, error: "You can only report anomalies for your own clinic." });
      return;
    }
    if (!facilityName?.trim() || !type?.trim() || !detail?.trim()) {
      res.status(400).json({ ok: false, error: "Facility name, type, and detail are required." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    const rows = await sql`
      INSERT INTO anomaly_flags (facility_org_code, facility_name, type, detail, commodity, status)
      VALUES (${facilityOrgCode.trim()}, ${facilityName.trim()}, ${type.trim()}, ${detail.trim()}, ${commodity.trim()}, 'Pending')
      RETURNING id, facility_org_code, facility_name, type, detail, commodity, status, created_at
    `;
    res.status(201).json({ ok: true, item: rows[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Anomaly create error:", err);
    res.status(500).json({ ok: false, error: "Failed to log anomaly." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.patch("/api/anomalies/:id", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["supervisor"]);
    if (!org) return;
    const id = Number(req.params.id);
    const { status } = req.body as { status?: string };
    if (!Number.isFinite(id) || !status) {
      res.status(400).json({ ok: false, error: "Invalid anomaly update." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    const rows = await sql`
      UPDATE anomaly_flags
      SET status = ${status}
      WHERE id = ${id}
        AND facility_org_code IN (
          SELECT org_code FROM organizations
          WHERE LOWER(country) = LOWER(${org.country || ""})
            AND LOWER(county_state) = LOWER(${org.county_state || ""})
        )
      RETURNING id, facility_org_code, facility_name, type, detail, commodity, status, created_at
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Anomaly not found." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    res.json({ ok: true, item: rows[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Anomaly update error:", err);
    res.status(500).json({ ok: false, error: "Failed to update anomaly." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.get("/api/transfers", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = authOrg(req);
    let rows;
    if (org.org_type === "clinic") {
      rows = await sql`
        SELECT id, cluster, receiving_clinic_code, receiving_clinic, donor_clinic, commodity,
               transfer_units, dsr_days, travel_label, donor_post_buffer, expiry_check, status, created_at
        FROM peer_transfers
        WHERE receiving_clinic_code = ${org.org_code} OR LOWER(donor_clinic) = LOWER(${org.name})
        ORDER BY created_at DESC
      `;
    } else if (org.org_type === "supplier") {
      rows = [];
    } else {
      const countryLabel = org.country === "nigeria" ? "Nigeria" : "Kenya";
      rows = await sql`
        SELECT id, cluster, receiving_clinic_code, receiving_clinic, donor_clinic, commodity,
               transfer_units, dsr_days, travel_label, donor_post_buffer, expiry_check, status, created_at
        FROM peer_transfers t
        WHERE t.receiving_clinic_code IN (
          SELECT org_code FROM organizations
          WHERE LOWER(country) = LOWER(${org.country || ""})
            AND LOWER(county_state) = LOWER(${org.county_state || ""})
        )
        ORDER BY t.created_at DESC
      `;
    }
    res.json({ ok: true, items: rows });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Transfers fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load transfers." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/transfers", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["clinic"]);
    if (!org) return;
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
    if (receivingClinicCode.trim() !== org.org_code) {
      res.status(403).json({ ok: false, error: "You can only request transfers for your own clinic." });
      return;
    }
    if (!receivingClinic?.trim() || !commodity?.trim()) {
      res.status(400).json({ ok: false, error: "Receiving clinic and commodity are required." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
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

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Transfer create error:", err);
    res.status(500).json({ ok: false, error: "Failed to create peer transfer." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.patch("/api/transfers/:id/approve", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["supervisor"]);
    if (!org) return;
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ ok: false, error: "Invalid transfer ID." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    const rows = await sql`
      UPDATE peer_transfers
      SET status = 'healthy', travel_label = 'Approved · Dispatching'
      WHERE id = ${id}
        AND receiving_clinic_code IN (
          SELECT org_code FROM organizations
          WHERE LOWER(country) = LOWER(${org.country || ""})
            AND LOWER(county_state) = LOWER(${org.county_state || ""})
        )
      RETURNING id, cluster, receiving_clinic_code, receiving_clinic, donor_clinic, commodity,
                transfer_units, dsr_days, travel_label, donor_post_buffer, expiry_check, status, created_at
    `;
    if (rows.length === 0) {
      res.status(404).json({ ok: false, error: "Transfer not found." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }
    res.json({ ok: true, item: rows[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Transfer approve error:", err);
    res.status(500).json({ ok: false, error: "Failed to approve transfer." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

// ─── CLINIC STOCK COUNTS (DB-BACKED) ────────────────────────
app.get("/api/stock-counts", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = authOrg(req);
    await recordExpiredStockAsWastage();
    let rows;
    if (org.org_type === "clinic") {
      rows = await sql`
        SELECT id, facility_org_code, facility_name, drug_name, category, current_packs, expired_packs, expiry_date,
               daily_burn, days_remaining, lead_time_days, status, peer_match, supplier_org_code, updated_at
        FROM clinic_stock_counts WHERE facility_org_code = ${org.org_code}
        ORDER BY updated_at DESC
      `;
    } else if (org.org_type === "supplier") {
      rows = [];
    } else {
      rows = await sql`
        SELECT s.id, s.facility_org_code, s.facility_name, s.drug_name, s.category, s.current_packs, s.expired_packs, s.expiry_date,
               s.daily_burn, s.days_remaining, s.lead_time_days, s.status, s.peer_match, s.supplier_org_code, s.updated_at
        FROM clinic_stock_counts s
        INNER JOIN organizations o ON o.org_code = s.facility_org_code
        WHERE LOWER(o.country) = LOWER(${org.country || ""})
          AND LOWER(o.county_state) = LOWER(${org.county_state || ""})
        ORDER BY s.updated_at DESC
      `;
    }
    res.json({ ok: true, items: rows });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Stock counts fetch error:", err);
    res.status(500).json({ ok: false, error: "Failed to load clinic stock counts." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

app.post("/api/stock-counts", async (req, res) => {
  try {
    await ensureSchemaAndSeed();
    const org = requireOrgType(req, res, ["clinic"]);
    if (!org) return;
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

    if (facilityOrgCode?.trim() !== org.org_code) {
      res.status(403).json({ ok: false, error: "You can only record stock counts for your own clinic." });
      return;
    }
    if (!facilityOrgCode?.trim() || !facilityName?.trim() || !drugName?.trim()) {
      res.status(400).json({ ok: false, error: "Facility and drug name are required." });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      return;
    }

    const rows = await sql`
      INSERT INTO clinic_stock_counts (
        facility_org_code, facility_name, drug_name, category, current_packs, expired_packs, expiry_date,
        daily_burn, days_remaining, lead_time_days, status, peer_match, supplier_org_code, updated_at
      )
      VALUES (
        ${facilityOrgCode.trim()}, ${facilityName.trim()}, ${drugName.trim()}, ${category.trim()},
        ${Math.max(0, Number(currentPacks) || 0)}, 0,
        (SELECT expiry_date FROM supplier_catalog WHERE supplier_org_code = ${supplierOrgCode.trim()} AND LOWER(name) = LOWER(${drugName.trim()}) ORDER BY created_at DESC LIMIT 1),
        ${Math.max(1, Number(dailyBurn) || 1)},
        ${Math.max(0, Number(daysRemaining) || 0)}, ${Math.max(1, Number(leadTimeDays) || 10)},
        ${status}, ${peerMatch}, ${supplierOrgCode.trim()}, NOW()
      )
      ON CONFLICT (facility_org_code, drug_name) DO UPDATE
      SET category = EXCLUDED.category,
          current_packs = clinic_stock_counts.current_packs + EXCLUDED.current_packs,
          expiry_date = EXCLUDED.expiry_date,
          daily_burn = EXCLUDED.daily_burn,
          days_remaining = EXCLUDED.days_remaining,
          lead_time_days = EXCLUDED.lead_time_days,
          status = EXCLUDED.status,
          peer_match = EXCLUDED.peer_match,
          supplier_org_code = EXCLUDED.supplier_org_code,
          updated_at = NOW()
      RETURNING id, facility_org_code, facility_name, drug_name, category, current_packs, expired_packs, expiry_date,
                daily_burn, days_remaining, lead_time_days, status, peer_match, supplier_org_code, updated_at
    `;
    res.status(201).json({ ok: true, item: rows[0] });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Stock count save error:", err);
    res.status(500).json({ ok: false, error: "Failed to save stock count." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

// ─── GUARDED GROQ API ROUTE ─────────────────────────────────
app.post("/api/magani/groq", async (req, res) => {
  try {
    const { mode } = req.body as { mode?: GroqMode };
    if (mode === "parse_sms" && requireOrgType(req, res, ["clinic"]) === null) return;
    if (mode === "supervisor_digest" && requireOrgType(req, res, ["supervisor"]) === null) return;
    if (mode === "parse_sms") {
      const { text = "", catalogNames = [] } = req.body as {
        text?: string;
        catalogNames?: string[];
      };
      if (!text.trim()) {
        res.status(400).json({ ok: false, error: "SMS or field note text is required." });

        // Daily medicine summary endpoint
        app.get("/api/medicine-summary", async (_req, res) => {
          try {
            await ensureSchemaAndSeed();
            const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
            res.json({ ok: true, summary: rows });
          } catch (err) {
            console.error("Medicine summary error:", err);
            res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
          }
        });
        return;
      }
      const result = await handleParseSms(text.trim(), catalogNames);
      res.json(result);
      return;
    }

    if (mode === "supervisor_digest") {
      const {
        jurisdiction = "Regional Cluster",
        language = "en",
        criticalCount = 0,
        unknownCount = 0,
        pendingTransfersCount = 0,
        topAlerts = [],
      } = req.body as {
        jurisdiction?: string;
        language?: "en" | "sw" | "ha";
        criticalCount?: number;
        unknownCount?: number;
        pendingTransfersCount?: number;
        topAlerts?: { facility: string; commodity: string; dsrLabel: string }[];
      };
      const result = await handleSupervisorDigest({
        jurisdiction,
        language,
        criticalCount,
        unknownCount,
        pendingTransfersCount,
        topAlerts,
      });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      res.json(result);
      return;
    }

    if (mode === "state_qa") {
      const { question = "", snapshot = {} } = req.body as {
        question?: string;
        snapshot?: Record<string, unknown>;
      };
      if (!question.trim()) {
        res.status(400).json({ ok: false, error: "Question is required." });

        // Daily medicine summary endpoint
        app.get("/api/medicine-summary", async (_req, res) => {
          try {
            await ensureSchemaAndSeed();
            const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
            res.json({ ok: true, summary: rows });
          } catch (err) {
            console.error("Medicine summary error:", err);
            res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
          }
        });
        return;
      }
      const result = await handleStateQa({ question: question.trim(), snapshot });

      // Daily medicine summary endpoint
      app.get("/api/medicine-summary", async (_req, res) => {
        try {
          await ensureSchemaAndSeed();
          const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
          res.json({ ok: true, summary: rows });
        } catch (err) {
          console.error("Medicine summary error:", err);
          res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
        }
      });
      res.json(result);
      return;
    }

    res.status(400).json({ ok: false, error: "Invalid Groq mode." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  } catch (err) {
    console.error("Groq route error:", err);
    res.status(500).json({ ok: false, error: "Failed to process Groq request." });

    // Daily medicine summary endpoint
    app.get("/api/medicine-summary", async (_req, res) => {
      try {
        await ensureSchemaAndSeed();
        const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
        res.json({ ok: true, summary: rows });
      } catch (err) {
        console.error("Medicine summary error:", err);
        res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
      }
    });
  }
});

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});

export default app;

// Daily medicine summary endpoint
app.get("/api/medicine-summary", async (_req, res) => {
  try {
    await ensureSchemaAndSeed();
    const rows = await sql`\
        SELECT summary_date, drug_name, total_quantity
        FROM daily_medicine_summary
        WHERE summary_date = CURRENT_DATE
        ORDER BY total_quantity DESC\
      `;
    res.json({ ok: true, summary: rows });
  } catch (err) {
    console.error("Medicine summary error:", err);
    res.status(500).json({ ok: false, error: "Failed to fetch medicine summary" });
  }
});
