import React, { useCallback, useEffect, useState } from "react";

type FacilityAvailability = {
  org_code: string;
  facility_name: string;
  county_state: string;
  drug_name: string;
  current_packs: number;
  days_remaining: number;
  updated_at: string;
};

type ServiceEvent = {
  id: number;
  medicine_name: string;
  service_outcome: "served" | "referred" | "delayed";
  destination_org_code: string;
  reason: string;
  created_at: string;
};

type Props = { facilityName: string };

const panel: React.CSSProperties = {
  background: "#fff", border: "1px solid #e8e8df", borderRadius: 16,
  padding: 20, boxShadow: "0 4px 18px rgba(34,42,31,.04)"
};
const field: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", padding: "11px 12px",
  border: "1px solid #d9ded4", borderRadius: 10, background: "#fff",
  color: "#263326", font: "inherit"
};
const primary: React.CSSProperties = {
  border: 0, borderRadius: 999, padding: "11px 18px", background: "#344b36",
  color: "#fff", fontWeight: 650, cursor: "pointer"
};

export const PatientContinuityModule: React.FC<Props> = ({ facilityName }) => {
  const [medicine, setMedicine] = useState("");
  const [facilities, setFacilities] = useState<FacilityAvailability[]>([]);
  const [events, setEvents] = useState<ServiceEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState("");
  const [selectedDestination, setSelectedDestination] = useState("");

  const loadEvents = useCallback(async () => {
    try {
      const response = await fetch("/api/patient-continuity/events");
      const data = await response.json();
      if (response.ok && data.ok) setEvents(data.events || []);
    } catch { /* keep the last loaded events visible */ }
  }, []);

  useEffect(() => { void loadEvents(); }, [loadEvents]);

  const checkAvailability = async (event: React.FormEvent) => {
    event.preventDefault();
    const clean = medicine.trim();
    if (!clean) return;
    setLoading(true);
    setError("");
    setNotice("");
    setFacilities([]);
    setSelectedDestination("");
    try {
      const response = await fetch(`/api/patient-continuity/availability?medicine=${encodeURIComponent(clean)}`);
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Could not check availability.");
      setFacilities(data.facilities || []);
      if (!data.facilities?.length) setNotice("No matching stock was found in the facilities currently reporting within your county. Try checking the medicine name or contact your county supply officer.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check medicine availability.");
    } finally { setLoading(false); }
  };

  const saveOutcome = async (outcome: "served" | "referred" | "delayed", destinationOrgCode = "") => {
    if (!medicine.trim()) return;
    if (outcome === "referred" && !destinationOrgCode) {
      setError("Select a receiving facility before recording a referral.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/patient-continuity/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicineName: medicine.trim(),
          outcome,
          destinationOrgCode,
          reason: reason.trim()
        })
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Could not save service outcome.");
      setNotice(outcome === "served" ? "Service recorded as completed." :
        outcome === "referred" ? "Referral recorded. Contact the receiving facility to confirm availability before the patient travels." :
        "Service delay recorded for follow-up.");
      setReason("");
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save service outcome.");
    } finally { setSaving(false); }
  };

  const outcomeLabel = (value: ServiceEvent["service_outcome"]) =>
    value === "served" ? "Served" : value === "referred" ? "Referred" : "Delayed";

  return (
    <section style={{ display: "grid", gap: 18, paddingBottom: 28 }}>
      <div style={{ ...panel, background: "linear-gradient(120deg,#f2f5ed,#fbfaf5)" }}>
        <div style={{ color: "#65745e", fontSize: 11, fontWeight: 750, letterSpacing: 1.2 }}>PATIENT SERVICE CONTINUITY</div>
        <h2 style={{ margin: "8px 0", color: "#263326", fontSize: 25 }}>Help every patient find a path to care.</h2>
        <p style={{ margin: 0, maxWidth: 760, color: "#657064", lineHeight: 1.65 }}>
          Check whether another nearby clinic has the medicine, record what happened to the service request,
          and make shortages visible for follow-up. This module stores service outcomes only — never patient names,
          phone numbers, diagnoses or other identifying details.
        </p>
      </div>

      <div style={panel}>
        <h3 style={{ margin: "0 0 6px", color: "#263326" }}>1. Find available medicine nearby</h3>
        <p style={{ margin: "0 0 14px", color: "#6b7468", fontSize: 13 }}>
          Search stock reported by other clinics in the same county as {facilityName}.
        </p>
        <form onSubmit={checkAvailability} style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <input aria-label="Medicine name" style={{ ...field, flex: "1 1 260px" }} value={medicine}
            onChange={e => setMedicine(e.target.value)} placeholder="Enter exact medicine name (e.g. Amoxicillin DT)" />
          <button style={primary} type="submit" disabled={loading || !medicine.trim()}>
            {loading ? "Checking…" : "Check availability"}
          </button>
        </form>
        {facilities.length > 0 && (
          <div style={{ marginTop: 16, display: "grid", gap: 10 }}>
            {facilities.map(f => (
              <label key={f.org_code} style={{ display: "flex", alignItems: "center", gap: 12, padding: 13,
                border: selectedDestination === f.org_code ? "1px solid #587b55" : "1px solid #e8e8df",
                borderRadius: 12, background: selectedDestination === f.org_code ? "#f2f7ef" : "#fff", cursor: "pointer" }}>
                <input type="radio" name="receiving-facility" checked={selectedDestination === f.org_code}
                  onChange={() => setSelectedDestination(f.org_code)} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <strong style={{ display: "block", color: "#29372a" }}>{f.facility_name}</strong>
                  <small style={{ color: "#70796d" }}>{f.county_state || "Same county"} · {f.drug_name}</small>
                </span>
                <span style={{ textAlign: "right", color: "#344b36", fontWeight: 700 }}>
                  {f.current_packs} packs
                  <small style={{ display: "block", color: "#70796d", fontWeight: 400 }}>{f.days_remaining} days estimated</small>
                </span>
              </label>
            ))}
            <small style={{ color: "#7a7566", lineHeight: 1.5 }}>
              Availability reflects the latest stock count reported by each facility. Call the receiving clinic to confirm
              stock before referring a patient; stock can change between updates.
            </small>
          </div>
        )}
        {notice && <p role="status" style={{ color: "#356b43", margin: "12px 0 0", fontSize: 13 }}>{notice}</p>}
        {error && <p role="alert" style={{ color: "#b42318", margin: "12px 0 0", fontSize: 13 }}>{error}</p>}
      </div>

      <div style={panel}>
        <h3 style={{ margin: "0 0 6px", color: "#263326" }}>2. Record the service outcome</h3>
        <p style={{ margin: "0 0 14px", color: "#6b7468", fontSize: 13 }}>
          Record whether the patient received the requested service, was referred, or experienced a delay. Do not enter patient-identifying information.
        </p>
        <label style={{ display: "block", color: "#485347", fontSize: 13, marginBottom: 6 }}>Reason or follow-up note (optional)</label>
        <textarea style={{ ...field, minHeight: 76, resize: "vertical" }} value={reason}
          onChange={e => setReason(e.target.value)} maxLength={500}
          placeholder="e.g. Stockout at this facility; receiving clinic contacted to confirm stock." />
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 13 }}>
          <button type="button" style={primary} disabled={saving || !medicine.trim()}
            onClick={() => void saveOutcome("served")}>Patient served</button>
          <button type="button" style={{ ...primary, background: "#526d8a" }} disabled={saving || !medicine.trim() || !selectedDestination}
            onClick={() => void saveOutcome("referred", selectedDestination)}>Record referral</button>
          <button type="button" style={{ ...primary, background: "#8a6330" }} disabled={saving || !medicine.trim()}
            onClick={() => void saveOutcome("delayed")}>Record service delay</button>
        </div>
        {saving && <p style={{ color: "#66715f", fontSize: 13 }}>Saving service outcome…</p>}
      </div>

      <div style={panel}>
        <h3 style={{ margin: "0 0 12px", color: "#263326" }}>3. Recent service continuity records</h3>
        {events.length === 0 ? <p style={{ color: "#6b7468", fontSize: 13 }}>No service outcomes recorded by this facility yet.</p> :
          <div style={{ display: "grid", gap: 9 }}>
            {events.map(event => (
              <div key={event.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
                gap: 12, borderBottom: "1px solid #eeeee8", padding: "9px 0" }}>
                <span>
                  <strong style={{ display: "block", color: "#29372a" }}>{event.medicine_name}</strong>
                  <small style={{ color: "#70796d" }}>{new Date(event.created_at).toLocaleString()}</small>
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, color: event.service_outcome === "served" ? "#356b43" : event.service_outcome === "referred" ? "#426b91" : "#8a6330" }}>
                  {outcomeLabel(event.service_outcome)}
                </span>
              </div>
            ))}
          </div>}
      </div>
    </section>
  );
};

export default PatientContinuityModule;
