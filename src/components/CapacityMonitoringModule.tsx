import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { MaganiSession } from "../data/sessionStore";
import { fetchBundledSyntheticDataset, loadCachedScorecard, SYNTHETIC_FOOTER_LABEL, type MacroScorecardAnalytics } from "../data/syntheticDataset";

type CapacityReport = {
  facility_org_code: string;
  facility_name: string;
  county_state: string;
  total_beds: number;
  occupied_beds: number;
  total_icu_beds: number;
  occupied_icu_beds: number;
  doctors_on_duty: number;
  nurses_on_duty: number;
  other_staff_on_duty: number;
  patients_waiting: number;
  average_wait_minutes: number;
  patient_visits_today: number;
  updated_at: string;
};

type Props = { session: MaganiSession | null };
type FormState = {
  totalBeds: string; occupiedBeds: string; totalIcuBeds: string; occupiedIcuBeds: string;
  doctorsOnDuty: string; nursesOnDuty: string; otherStaffOnDuty: string;
  patientsWaiting: string; averageWaitMinutes: string; patientVisitsToday: string;
};
const emptyForm: FormState = {
  totalBeds: "0", occupiedBeds: "0", totalIcuBeds: "0", occupiedIcuBeds: "0",
  doctorsOnDuty: "0", nursesOnDuty: "0", otherStaffOnDuty: "0",
  patientsWaiting: "0", averageWaitMinutes: "0", patientVisitsToday: "0"
};
const card: React.CSSProperties = { background: "#fff", border: "1px solid #e6e7df", borderRadius: 15, padding: 18 };
const label: React.CSSProperties = { display: "grid", gap: 6, color: "#566252", fontSize: 12, fontWeight: 650 };
const input: React.CSSProperties = { width: "100%", minWidth: 0, boxSizing: "border-box", padding: "10px 11px", border: "1px solid #d9ded4", borderRadius: 9, font: "inherit", color: "#263326" };
const fieldNames: { key: keyof FormState; label: string }[] = [
  { key: "totalBeds", label: "Total ward beds" }, { key: "occupiedBeds", label: "Occupied ward beds" },
  { key: "totalIcuBeds", label: "Total ICU beds" }, { key: "occupiedIcuBeds", label: "Occupied ICU beds" },
  { key: "doctorsOnDuty", label: "Doctors on duty" }, { key: "nursesOnDuty", label: "Nurses on duty" },
  { key: "otherStaffOnDuty", label: "Other clinical staff on duty" }, { key: "patientsWaiting", label: "Patients currently waiting" },
  { key: "averageWaitMinutes", label: "Average waiting time (minutes)" }, { key: "patientVisitsToday", label: "Patient visits today" }
];

export const CapacityMonitoringModule: React.FC<Props> = ({ session }) => {
  const isSupervisor = session?.organizationType === "supervisor";
  const [reports, setReports] = useState<CapacityReport[]>([]);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [benchmark, setBenchmark] = useState<MacroScorecardAnalytics | null>(() => loadCachedScorecard());
  const [benchmarkLoading, setBenchmarkLoading] = useState(!loadCachedScorecard());

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/capacity");
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Could not load capacity data.");
      const next = (data.reports || []) as CapacityReport[];
      setReports(next);
      if (!isSupervisor && next[0]) {
        const r = next[0];
        setForm({
          totalBeds: String(r.total_beds), occupiedBeds: String(r.occupied_beds),
          totalIcuBeds: String(r.total_icu_beds), occupiedIcuBeds: String(r.occupied_icu_beds),
          doctorsOnDuty: String(r.doctors_on_duty), nursesOnDuty: String(r.nurses_on_duty),
          otherStaffOnDuty: String(r.other_staff_on_duty), patientsWaiting: String(r.patients_waiting),
          averageWaitMinutes: String(r.average_wait_minutes), patientVisitsToday: String(r.patient_visits_today)
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load capacity data.");
    } finally { setLoading(false); }
  }, [isSupervisor]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    let active = true;
    fetchBundledSyntheticDataset()
      .then(data => { if (active) setBenchmark(data); })
      .catch(() => { if (active) setBenchmark(current => current ?? loadCachedScorecard()); })
      .finally(() => { if (active) setBenchmarkLoading(false); });
    return () => { active = false; };
  }, []);

  const totals = useMemo(() => reports.reduce((a, r) => ({
    beds: a.beds + Number(r.total_beds), occupied: a.occupied + Number(r.occupied_beds),
    icu: a.icu + Number(r.total_icu_beds), icuOccupied: a.icuOccupied + Number(r.occupied_icu_beds),
    waiting: a.waiting + Number(r.patients_waiting)
  }), { beds: 0, occupied: 0, icu: 0, icuOccupied: 0, waiting: 0 }), [reports]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    const values = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, Number(value)]));
    try {
      const response = await fetch("/api/capacity", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values)
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw new Error(data.error || "Could not save report.");
      setNotice("Facility capacity report saved and shared with your supervisor.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save report."); }
    finally { setSaving(false); }
  };

  const percent = (occupied: number, total: number) => total ? Math.round(occupied / total * 100) : 0;
  const formatDate = (value: string) => new Date(value).toLocaleString();

  return (
    <section style={{ display: "grid", gap: 16, paddingBottom: 28 }}>
      <div style={{ ...card, background: "linear-gradient(120deg,#f0f4eb,#fbfaf5)" }}>
        <div style={{ color: "#66745e", fontSize: 11, letterSpacing: 1.2, fontWeight: 750 }}>FACILITY OPERATIONS</div>
        <h2 style={{ margin: "8px 0", color: "#273326", fontSize: 25 }}>Capacity Monitoring</h2>
        <p style={{ margin: 0, color: "#647061", lineHeight: 1.6, maxWidth: 800 }}>
          {isSupervisor
            ? "Compare reported bed occupancy, ICU capacity, staffing and patient queues across facilities in your jurisdiction."
            : "Submit a current snapshot of beds, staffing and patient demand. Your supervisor can use these reports to identify facilities under pressure and coordinate support."}
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(155px,1fr))", gap: 12 }}>
        {[
          ["Facilities reporting", reports.length.toString()],
          ["Ward beds occupied", `${totals.occupied} / ${totals.beds}`],
          ["ICU beds occupied", `${totals.icuOccupied} / ${totals.icu}`],
          ["Patients waiting", totals.waiting.toString()]
        ].map(([title, value]) => <div key={title} style={card}>
          <div style={{ color: "#687364", fontSize: 12 }}>{title}</div>
          <div style={{ color: "#263326", fontSize: 24, fontWeight: 700, marginTop: 7 }}>{value}</div>
        </div>)}
      </div>

      {error && <p role="alert" style={{ ...card, color: "#a42e2e", margin: 0 }}>{error}</p>}
      {notice && <p role="status" style={{ ...card, color: "#2d6b46", margin: 0 }}>{notice}</p>}
      {loading && <p style={{ color: "#657064" }}>Loading capacity reports…</p>}

      {!isSupervisor && (
        <form onSubmit={save} style={{ ...card, display: "grid", gap: 14 }}>
          <div>
            <h3 style={{ margin: "0 0 4px", color: "#263326" }}>Update {session?.organizationName || "facility"} capacity</h3>
            <p style={{ margin: 0, color: "#687364", fontSize: 12 }}>Use current, verified figures. All fields are non-negative whole numbers.</p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(175px,1fr))", gap: 12 }}>
            {fieldNames.map(({ key, label: fieldLabel }) => <label key={key} style={label}>
              {fieldLabel}
              <input style={input} type="number" min="0" step="1" required value={form[key]}
                onChange={e => setForm(current => ({ ...current, [key]: e.target.value }))} />
            </label>)}
          </div>
          <div><button disabled={saving} type="submit" style={{ border: 0, borderRadius: 999, padding: "11px 18px", background: "#344b36", color: "#fff", fontWeight: 700, cursor: "pointer" }}>{saving ? "Saving…" : "Save capacity report"}</button></div>
        </form>
      )}

      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0, color: "#263326" }}>{isSupervisor ? "Facility capacity overview" : "Your latest capacity report"}</h3>
          <button type="button" onClick={() => void load()} style={{ border: "1px solid #d9ded4", borderRadius: 999, background: "#fff", padding: "8px 13px", cursor: "pointer" }}>Refresh</button>
        </div>
        {!loading && reports.length === 0 ? <p style={{ color: "#687364" }}>No capacity reports have been submitted in this view yet.</p> :
          <div style={{ overflowX: "auto", marginTop: 12 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760, fontSize: 13 }}>
              <thead><tr>{["Facility","Ward beds","ICU beds","Staff on duty","Waiting","Avg. wait","Last updated"].map(h => <th key={h} style={{ textAlign: "left", padding: 10, borderBottom: "1px solid #e8e9e2", color: "#687364" }}>{h}</th>)}</tr></thead>
              <tbody>{reports.map(r => <tr key={r.facility_org_code}>
                <td style={{ padding: 10, borderBottom: "1px solid #eff0ea" }}><strong>{r.facility_name}</strong><div style={{ color: "#7b8475", fontSize: 11 }}>{r.county_state || r.facility_org_code}</div></td>
                <td style={{ padding: 10, borderBottom: "1px solid #eff0ea" }}>{r.occupied_beds}/{r.total_beds} ({percent(Number(r.occupied_beds), Number(r.total_beds))}%)</td>
                <td style={{ padding: 10, borderBottom: "1px solid #eff0ea" }}>{r.occupied_icu_beds}/{r.total_icu_beds} ({percent(Number(r.occupied_icu_beds), Number(r.total_icu_beds))}%)</td>
                <td style={{ padding: 10, borderBottom: "1px solid #eff0ea" }}>{Number(r.doctors_on_duty) + Number(r.nurses_on_duty) + Number(r.other_staff_on_duty)}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #eff0ea" }}>{r.patients_waiting}</td>
                <td style={{ padding: 10, borderBottom: "1px solid #eff0ea" }}>{r.average_wait_minutes} min</td>
                <td style={{ padding: 10, borderBottom: "1px solid #eff0ea", color: "#687364" }}>{formatDate(r.updated_at)}</td>
              </tr>)}</tbody>
            </table>
          </div>}
      </div>
      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h3 style={{ margin: 0, color: "#263326" }}>Regional healthcare planning reference</h3>
            <p style={{ margin: "5px 0 0", color: "#687364", fontSize: 12 }}>
              {benchmarkLoading ? "Loading bundled research dataset…" : benchmark ? `${benchmark.counts.countries} countries · ${benchmark.counts.systems} regions · historical series through 2024 Q4` : "Research reference unavailable offline"}
            </p>
          </div>
          <span style={{ borderRadius: 999, background: "#f4eee0", color: "#795d28", padding: "6px 10px", fontSize: 11, fontWeight: 700 }}>SYNTHETIC BENCHMARK</span>
        </div>
        {benchmark && (() => {
          const countryCode = session?.country === "kenya" ? "KEN" : session?.country === "nigeria" ? "NGA" : null;
          const regions = benchmark.kenyaNigeriaRegions.filter(r => !countryCode || r.iso3 === countryCode);
          return regions.length ? (
            <div style={{ overflowX: "auto", marginTop: 12 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 650, fontSize: 12 }}>
                <thead><tr>{["Country","Region","Beds / 1,000","ICU occupancy","Avg. stay","Staff vacancy","Burnout index"].map(h => <th key={h} style={{ textAlign: "left", padding: 9, borderBottom: "1px solid #e8e9e2", color: "#687364" }}>{h}</th>)}</tr></thead>
                <tbody>{regions.map(r => <tr key={r.systemId}>
                  <td style={{ padding: 9, borderBottom: "1px solid #eff0ea" }}>{r.iso3}</td>
                  <td style={{ padding: 9, borderBottom: "1px solid #eff0ea" }}>{r.systemName} <span style={{ color: "#7b8475" }}>({r.areaType})</span></td>
                  <td style={{ padding: 9, borderBottom: "1px solid #eff0ea" }}>{r.latestBedsPer1000}</td>
                  <td style={{ padding: 9, borderBottom: "1px solid #eff0ea" }}>{r.latestIcuPct}%</td>
                  <td style={{ padding: 9, borderBottom: "1px solid #eff0ea" }}>{r.latestAlosDays} days</td>
                  <td style={{ padding: 9, borderBottom: "1px solid #eff0ea" }}>{r.latestVacancyPct}%</td>
                  <td style={{ padding: 9, borderBottom: "1px solid #eff0ea" }}>{r.latestBurnout}</td>
                </tr>)}</tbody>
              </table>
            </div>
          ) : <p style={{ color: "#687364", fontSize: 12 }}>No synthetic regional comparison is bundled for this country.</p>;
        })()}
        <p style={{ margin: "10px 0 0", color: "#7b8475", fontSize: 11 }}>{SYNTHETIC_FOOTER_LABEL} These indicators provide planning context only; they do not populate live facility capacity or determine patient referrals.</p>
      </div>

      <p style={{ margin: 0, color: "#7b8475", fontSize: 11 }}>Capacity figures are facility-reported snapshots, not live bed-management feeds. Confirm availability with the receiving facility before referring a patient.</p>
    </section>
  );
};
