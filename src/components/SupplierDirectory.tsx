import React, { useEffect, useMemo, useState } from "react";
import type { SupplierDirectoryEntry } from "../data/sharedStore";

interface SupplierProfileData {
  supplier: {
    org_code: string; name: string; registry_code: string; country: string;
    county_state: string; sub_county_lga: string; contact_person: string;
    contact_role: string; created_at: string;
  };
  catalog: { id: number; sku: string; name: string; category: string; unit: string; depot_stock: number; expiry_date: string | null }[];
  orders: { order_count: number; units_requested: number; facilities_ordering: number };
  stock: { tracked_stock_lines: number; expired_packs_reported: number; current_packs_reported: number };
  contracts: { active_contracts: number };
  ratings: { review_count: number; average_rating: number; delivery_rating: number; quality_rating: number; communication_rating: number };
  reviews: { clinic_name: string; delivery_rating: number; quality_rating: number; communication_rating: number; overall_rating: number; comment: string; created_at: string }[];
  metricsNote: string;
}

interface Props {
  suppliers: SupplierDirectoryEntry[];
  contractedSupplierCodes: string[];
  reviewEligibleSupplierCodes: string[];
  onSignContract: (supplier: SupplierDirectoryEntry) => void;
  onRefresh: () => void;
}

const cardStyle: React.CSSProperties = { background: "#fff", border: "1px solid #e7e9e3", borderRadius: 14, padding: 16 };
const muted: React.CSSProperties = { color: "#697168", fontSize: 13 };

export const SupplierDirectory: React.FC<Props> = ({ suppliers, contractedSupplierCodes, reviewEligibleSupplierCodes, onSignContract, onRefresh }) => {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<SupplierDirectoryEntry | null>(null);
  const [profile, setProfile] = useState<SupplierProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMessage, setReviewMessage] = useState("");
  const [delivery, setDelivery] = useState("5");
  const [quality, setQuality] = useState("5");
  const [communication, setCommunication] = useState("5");
  const [overall, setOverall] = useState("5");
  const [comment, setComment] = useState("");

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return suppliers;
    return suppliers.filter((s) => [s.name, s.org_code, s.country, s.county_state, s.sub_county_lga].join(" ").toLowerCase().includes(term));
  }, [suppliers, query]);

  const loadProfile = async (supplier: SupplierDirectoryEntry) => {
    setSelected(supplier);
    setProfile(null);
    setError("");
    setReviewMessage("");
    setLoading(true);
    try {
      const response = await fetch(`/api/supplier-profile?supplierOrgCode=${encodeURIComponent(supplier.org_code)}`);
      const data = await response.json() as { ok?: boolean; error?: string } & Partial<SupplierProfileData>;
      if (!response.ok || !data.ok) throw new Error(data.error || "Could not load this supplier profile.");
      setProfile(data as SupplierProfileData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load supplier profile.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const syncProfileFromHash = () => {
      const code = new URLSearchParams(window.location.hash.split("?")[1] || "").get("supplier");
      if (!code) {
        setSelected(null);
        setProfile(null);
        setError("");
        return;
      }
      const match = suppliers.find((supplier) => supplier.org_code === code);
      if (match) void loadProfile(match);
    };
    syncProfileFromHash();
    window.addEventListener("hashchange", syncProfileFromHash);
    return () => window.removeEventListener("hashchange", syncProfileFromHash);
  }, [suppliers]);

  const submitReview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setReviewBusy(true);
    setReviewMessage("");
    try {
      const response = await fetch("/api/supplier-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierOrgCode: selected.org_code,
          deliveryRating: Number(delivery),
          qualityRating: Number(quality),
          communicationRating: Number(communication),
          overallRating: Number(overall),
          comment
        })
      });
      const data = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || "Your review could not be saved.");
      setComment("");
      await loadProfile(selected);
      setReviewMessage("Your facility review has been saved.");
    } catch (err) {
      setReviewMessage(err instanceof Error ? err.message : "Your review could not be saved.");
    } finally {
      setReviewBusy(false);
    }
  };

  if (selected) {
    const contracted = contractedSupplierCodes.includes(selected.org_code);
    const reviewEligible = reviewEligibleSupplierCodes.includes(selected.org_code);
    return (
      <div style={{ display: "grid", gap: 16 }}>
        <button type="button" className="dash-pill-btn" style={{ justifySelf: "start" }} onClick={() => { window.location.hash = "#/dashboard?tab=suppliers"; setSelected(null); setProfile(null); setError(""); }}>
          ← Back to suppliers
        </button>
        {loading && <section style={cardStyle}>Loading supplier profile…</section>}
        {error && <section style={{ ...cardStyle, color: "#a33" }}>{error}</section>}
        {profile && (
          <>
            <section style={{ ...cardStyle, display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
              <div>
                <div style={{ ...muted, textTransform: "uppercase", letterSpacing: ".08em" }}>Supplier profile</div>
                <h2 style={{ margin: "6px 0", fontSize: 25 }}>{profile.supplier.name}</h2>
                <div style={muted}>{profile.supplier.org_code} · {profile.supplier.registry_code || "Registration details not supplied"}</div>
                <div style={muted}>{[profile.supplier.sub_county_lga, profile.supplier.county_state, profile.supplier.country].filter(Boolean).join(" · ")}</div>{profile.supplier.contact_person && <div style={muted}>Contact: {profile.supplier.contact_person}{profile.supplier.contact_role ? ` · ${profile.supplier.contact_role}` : ""}</div>}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <span className="dash-status-pill healthy">Registered on Magani</span>
                {!contracted && <button type="button" className="btn-dark-pill" onClick={() => onSignContract(selected)}>Add &amp; Sign Contract</button>}
              </div>
            </section>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 12 }}>
              {[
                ["Orders recorded", Number(profile.orders.order_count || 0).toLocaleString()],
                ["Units requested", Number(profile.orders.units_requested || 0).toLocaleString()],
                ["Facilities ordering", Number(profile.orders.facilities_ordering || 0).toLocaleString()],
                ["Active contracts", Number(profile.contracts.active_contracts || 0).toLocaleString()],
                ["Expiry packs reported", Number(profile.stock.expired_packs_reported || 0).toLocaleString()],
                ["Facility reviews", Number(profile.ratings.review_count || 0).toLocaleString()]
              ].map(([label, value]) => <section key={label} style={cardStyle}><div style={{ fontSize: 25, fontWeight: 750 }}>{value}</div><div style={muted}>{label}</div></section>)}
            </div>
            <section style={cardStyle}>
              <h3 style={{ margin: "0 0 12px" }}>Facility ratings</h3>
              <div style={{ display: "flex", alignItems: "baseline", gap: 9, marginBottom: 12 }}>
                <strong style={{ fontSize: 32 }}>{Number(profile.ratings.average_rating || 0).toFixed(1)}</strong>
                <span style={{ color: "#c28a20" }}>★ ★ ★ ★ ★</span>
                <span style={muted}>({profile.ratings.review_count} reviews)</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
                {[
                  ["Delivery", profile.ratings.delivery_rating],
                  ["Product quality", profile.ratings.quality_rating],
                  ["Communication", profile.ratings.communication_rating]
                ].map(([label, value]) => <div key={String(label)}><div style={muted}>{label}</div><strong>{Number(value || 0) ? Number(value).toFixed(1) + " / 5" : "Not rated yet"}</strong></div>)}
              </div>
            </section>
            <section style={cardStyle}>
              <h3 style={{ margin: "0 0 12px" }}>Medicine catalogue ({profile.catalog.length})</h3>
              {profile.catalog.length ? <div style={{ overflowX: "auto" }}><table className="dash-table"><thead><tr><th>Medicine</th><th>Category</th><th>SKU</th><th>Listed depot stock</th><th>Expiry date</th></tr></thead><tbody>{profile.catalog.map(item => <tr key={item.id}><td><strong>{item.name}</strong></td><td>{item.category}</td><td>{item.sku}</td><td>{item.depot_stock} {item.unit}</td><td>{item.expiry_date || "Not provided"}</td></tr>)}</tbody></table></div> : <p style={muted}>This supplier has not published catalogue items yet.</p>}
            </section>
            <section style={cardStyle}>
              <h3 style={{ margin: "0 0 12px" }}>Reviews from healthcare facilities</h3>
              {profile.reviews.length ? profile.reviews.map((review, index) => <article key={index} style={{ padding: "12px 0", borderTop: "1px solid #eceee8" }}><div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><strong>{review.clinic_name}</strong><strong style={{ color: "#b7811d" }}>★ {review.overall_rating}/5</strong></div><div style={muted}>Delivery {review.delivery_rating}/5 · Quality {review.quality_rating}/5 · Communication {review.communication_rating}/5 · {new Date(review.created_at).toLocaleDateString()}</div>{review.comment && <p style={{ marginBottom: 0, lineHeight: 1.5 }}>{review.comment}</p>}</article>) : <p style={muted}>No facility reviews have been submitted yet. Ratings will appear here when eligible facilities share feedback.</p>}
            </section>
            {reviewEligible && <section style={cardStyle}>
              <h3 style={{ margin: "0 0 6px" }}>Share your facility experience</h3>
              <p style={muted}>Your facility can update its review. Reviews are limited to authenticated facilities with a recorded supplier relationship.</p>
              <form onSubmit={submitReview} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
                {[[ "Delivery", delivery, setDelivery ],[ "Product quality", quality, setQuality ],[ "Communication", communication, setCommunication ],[ "Overall", overall, setOverall ]].map(([label, value, setter]) => <label key={String(label)} style={{ display: "grid", gap: 5, fontSize: 13 }}>{String(label)}<select value={String(value)} onChange={e => (setter as (v:string)=>void)(e.target.value)} style={{ padding: 9, border: "1px solid #d9ddd4", borderRadius: 8 }}>{[5,4,3,2,1].map(n => <option key={n} value={n}>{n} / 5</option>)}</select></label>)}
                <label style={{ gridColumn: "1 / -1", display: "grid", gap: 5, fontSize: 13 }}>Written feedback<textarea value={comment} onChange={e => setComment(e.target.value)} maxLength={1200} rows={3} placeholder="Describe your experience with this supplier…" style={{ padding: 10, border: "1px solid #d9ddd4", borderRadius: 8, font: "inherit" }} /></label>
                <button className="btn-dark-pill" type="submit" disabled={reviewBusy}>{reviewBusy ? "Saving review…" : "Submit / Update review"}</button>
                {reviewMessage && <span role="status" style={muted}>{reviewMessage}</span>}
              </form>
            </section>}
            <p style={muted}>{profile.metricsNote}</p>
          </>
        )}
      </div>
    );
  }

  const contractedSuppliers = filtered
    .filter((supplier) => contractedSupplierCodes.includes(supplier.org_code))
    .sort((a, b) => Number(b.average_rating || 0) - Number(a.average_rating || 0) || a.name.localeCompare(b.name));
  const otherSuppliers = filtered
    .filter((supplier) => !contractedSupplierCodes.includes(supplier.org_code))
    .sort((a, b) => Number(b.average_rating || 0) - Number(a.average_rating || 0) || a.name.localeCompare(b.name));

  const renderSupplierTable = (items: SupplierDirectoryEntry[]) => (
    <div style={{ overflowX: "auto" }}>
      <table className="dash-table">
        <thead><tr><th>Supplier</th><th>Location</th><th>Rating</th><th>Reviews</th><th>Catalogue</th><th>Registration</th><th>Profile</th></tr></thead>
        <tbody>{items.map((supplier) => (
          <tr key={supplier.org_code}>
            <td><a href={`#/dashboard?tab=suppliers&supplier=${encodeURIComponent(supplier.org_code)}`} style={{ color: "#285f50", textDecoration: "underline", cursor: "pointer", fontWeight: 700 }}>{supplier.name}</a><div style={muted}>{supplier.org_code}</div></td>
            <td>{[supplier.sub_county_lga, supplier.county_state, supplier.country].filter(Boolean).join(" · ") || "Not provided"}</td>
            <td><strong style={{ color: Number(supplier.review_count || 0) ? "#a36b12" : "#697168" }}>{Number(supplier.review_count || 0) ? `★ ${Number(supplier.average_rating || 0).toFixed(1)} / 5` : "Not rated"}</strong></td>
            <td>{Number(supplier.review_count || 0).toLocaleString()}</td>
            <td>{Number(supplier.catalog_count || 0).toLocaleString()} medicines</td>
            <td>{supplier.registry_code || "Not supplied"}</td>
            <td><button type="button" className="btn-dark-pill" onClick={() => void loadProfile(supplier)}>View profile</button></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );

  return (
    <section style={cardStyle}>
      <div className="dash-panel-head" style={{ gap: 12, flexWrap: "wrap" }}>
        <div><h2 className="dash-panel-title">Supplier Directory</h2><p style={muted}>All registered suppliers are listed, whether or not your facility has a contract. Compare independently submitted facility ratings before making a decision.</p></div>
        <button type="button" className="dash-pill-btn" onClick={onRefresh}>Refresh Directory</button>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "8px 0 12px" }}>
        <span className="dash-status-pill healthy">{contractedSuppliers.length} contracted</span>
        <span className="dash-status-pill">{otherSuppliers.length} not contracted</span>
        <span style={{ ...muted, alignSelf: "center" }}>{filtered.length} suppliers shown</span>
      </div>
      <input aria-label="Search suppliers" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search supplier name, location or registration code…" style={{ width: "100%", boxSizing: "border-box", margin: "8px 0 16px", padding: 12, border: "1px solid #d9ddd4", borderRadius: 9, font: "inherit" }} />
      {filtered.length === 0 ? <p style={muted}>No suppliers are currently returned by the directory service. Refresh the directory; if the list remains empty, check supplier registrations and the /api/suppliers response.</p> : (
        <div style={{ display: "grid", gap: 22 }}>
          <section>
            <h3 style={{ margin: "0 0 10px" }}>Suppliers with an active contract ({contractedSuppliers.length})</h3>
            {contractedSuppliers.length ? renderSupplierTable(contractedSuppliers) : <p style={muted}>Your facility has no active supplier contracts.</p>}
          </section>
          <section>
            <h3 style={{ margin: "0 0 10px" }}>Suppliers without a contract ({otherSuppliers.length})</h3>
            {otherSuppliers.length ? renderSupplierTable(otherSuppliers) : <p style={muted}>All listed suppliers currently have an active contract with your facility.</p>}
          </section>
        </div>
      )}
      <p style={{ ...muted, marginTop: 14 }}>Ratings are based on reviews submitted by facilities with a recorded relationship. “Not rated” means no verified reviews are available yet; it is not a negative rating.</p>
    </section>
  );
};
