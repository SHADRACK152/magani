import React, { useEffect, useMemo, useState } from "react";
import type { MaganiSession } from "../data/sessionStore";
import { useMaganiStore } from "../data/sharedStore";
import { fetchBundledSyntheticDataset, loadCachedScorecard, SYNTHETIC_FOOTER_LABEL, type MacroScorecardAnalytics } from "../data/syntheticDataset";

type CapacityReport = {
  facility_org_code: string; facility_name: string; county_state: string;
  total_icu_beds: number; occupied_icu_beds: number; total_beds: number; occupied_beds: number;
  doctors_on_duty: number; nurses_on_duty: number; other_staff_on_duty: number;
  patients_waiting: number; average_wait_minutes: number; updated_at: string;
};
type Props = { session: MaganiSession | null };
const panel: React.CSSProperties = { background: "#fff", border: "1px solid #e6e7df", borderRadius: 14, padding: 16 };
const pct = (n: number, d: number) => d > 0 ? Math.round(n / d * 100) : 0;
const fmt = (n: number) => Number.isFinite(n) ? n.toFixed(1) : "—";

export const HealthcareForecastingModule: React.FC<Props> = ({ session }) => {
  const store = useMaganiStore();
  const [macro, setMacro] = useState<MacroScorecardAnalytics | null>(() => loadCachedScorecard());
  const [reports, setReports] = useState<CapacityReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [horizon, setHorizon] = useState<"30" | "90">("90");

  useEffect(() => {
    let active = true;
    fetchBundledSyntheticDataset().then(v => { if (active) setMacro(v); })
      .catch(() => { if (active) setMacro(v => v ?? loadCachedScorecard()); });
    fetch("/api/capacity").then(r => r.json()).then(data => {
      if (!active) return;
      if (!data.ok) throw new Error(data.error || "Capacity reports could not be loaded.");
      setReports(data.reports || []);
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : "Capacity reports unavailable."); })
      .finally(() => { if (active) setLoading(false); });
    void store.refreshFromApi();
    return () => { active = false; };
  }, []);

  const scopedReports = useMemo(() => reports.filter(r => {
    if (session?.country && session.country !== "kenya" && session.country !== "nigeria") return true;
    return true; // API already scopes supervisor reports to the authenticated jurisdiction.
  }), [reports, session?.country]);

  const live = useMemo(() => scopedReports.reduce((a, r) => ({
    icuBeds: a.icuBeds + Number(r.total_icu_beds || 0),
    icuOccupied: a.icuOccupied + Number(r.occupied_icu_beds || 0),
    wardBeds: a.wardBeds + Number(r.total_beds || 0),
    wardOccupied: a.wardOccupied + Number(r.occupied_beds || 0),
    waiting: a.waiting + Number(r.patients_waiting || 0),
    staff: a.staff + Number(r.doctors_on_duty || 0) + Number(r.nurses_on_duty || 0) + Number(r.other_staff_on_duty || 0)
  }), { icuBeds: 0, icuOccupied: 0, wardBeds: 0, wardOccupied: 0, waiting: 0, staff: 0 }), [scopedReports]);

  const stockRisk = useMemo(() => {
    const items = store.commodities;
    return {
      critical: items.filter(x => x.status === "critical").length,
      watch: items.filter(x => x.status === "watch").length,
      unknown: items.filter(x => x.status === "unknown").length,
      top: [...items].sort((a,b) => a.daysRemaining - b.daysRemaining).slice(0, 8)
    };
  }, [store.commodities]);

  const phaseDelta = useMemo(() => {
    if (!macro) return 0;
    const pre = macro.phaseComparisons.find(x => /pre/i.test(x.phase));
    const acute = macro.phaseComparisons.find(x => /acute/i.test(x.phase));
    return pre && acute ? acute.avgIcuPct - pre.avgIcuPct : 0;
  }, [macro]);
  const currentIcuPct = pct(live.icuOccupied, live.icuBeds);
  // A bounded scenario signal, not a trained or validated predictive model.
  const scenarioUplift = Math.max(0, phaseDelta) * (horizon === "30" ? 0.1 : 0.25);
  const scenarioIcuPct = Math.min(100, currentIcuPct + scenarioUplift);
  const pressureBand = live.icuBeds === 0 ? "Insufficient live data" : scenarioIcuPct >= 90 ? "High pressure" : scenarioIcuPct >= 75 ? "Watch" : "Lower pressure";

  const countryCode = session?.country === "kenya" ? "KEN" : session?.country === "nigeria" ? "NGA" : null;
  const workforce = (macro?.kenyaNigeriaRegions || []).filter(r => !countryCode || r.iso3 === countryCode)
    .sort((a,b) => b.latestVacancyPct - a.latestVacancyPct);

  return <section style={{ display: "grid", gap: 16, paddingBottom: 28 }}>
    <div style={{ ...panel, background: "linear-gradient(120deg,#f0f4eb,#fbfaf5)" }}>
      <div style={{ color: "#66745e", fontSize: 11, letterSpacing: 1.2, fontWeight: 750 }}>PLANNING & EARLY WARNING</div>
      <h2 style={{ margin: "8px 0", color: "#273326", fontSize: 25 }}>Healthcare Resource Forecasting</h2>
      <p style={{ margin: 0, color: "#647061", lineHeight: 1.6 }}>Bring historical healthcare-system patterns together with facility-reported capacity and Magani stock risk to help supervisors anticipate pressure and prioritise verification.</p>
    </div>

    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(155px,1fr))", gap: 12 }}>
      {[
        ["Facilities reporting", String(scopedReports.length)],
        ["Live ICU occupancy", live.icuBeds ? `${live.icuOccupied}/${live.icuBeds} (${currentIcuPct}%)` : "No reports"],
        ["Patients waiting", String(live.waiting)],
        ["Stock critical / watch", `${stockRisk.critical} / ${stockRisk.watch}`]
      ].map(([label,value]) => <div key={label} style={panel}><div style={{ color:"#687364",fontSize:12 }}>{label}</div><div style={{ color:"#263326",fontSize:23,fontWeight:750,marginTop:7 }}>{value}</div></div>)}
    </div>

    <div style={{ ...panel, display:"grid", gap:12 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:12, flexWrap:"wrap" }}>
        <div><h3 style={{ margin:0 }}>Capacity pressure scenario</h3><p style={{ margin:"4px 0 0", color:"#687364", fontSize:12 }}>Uses current reported ICU occupancy plus a bounded historical stress scenario.</p></div>
        <select aria-label="Forecast scenario horizon" value={horizon} onChange={e => setHorizon(e.target.value as "30"|"90")} style={{ padding:"8px 10px", border:"1px solid #d9ded4",borderRadius:8 }}><option value="30">30-day scenario</option><option value="90">90-day scenario</option></select>
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))", gap:12 }}>
        <div style={{ padding:14, background:"#f7f6f2", borderRadius:10 }}><div style={{ fontSize:12,color:"#687364" }}>Current reported ICU occupancy</div><strong style={{ fontSize:26 }}>{live.icuBeds ? `${currentIcuPct}%` : "—"}</strong></div>
        <div style={{ padding:14, background:"#f7f6f2", borderRadius:10 }}><div style={{ fontSize:12,color:"#687364" }}>Scenario occupancy signal</div><strong style={{ fontSize:26 }}>{live.icuBeds ? `${fmt(scenarioIcuPct)}%` : "—"}</strong></div>
        <div style={{ padding:14, background:"#f7f6f2", borderRadius:10 }}><div style={{ fontSize:12,color:"#687364" }}>Planning band</div><strong style={{ fontSize:18 }}>{pressureBand}</strong></div>
      </div>
      <p style={{ margin:0, fontSize:12, color:"#687364" }}>Historical acute-pandemic vs pre-pandemic ICU difference: {macro ? `${phaseDelta >= 0 ? "+" : ""}${fmt(phaseDelta)} percentage points` : "benchmark unavailable"}. The scenario applies only 10% or 25% of that difference as a stress-test uplift. It is not a validated forecast or a prediction of actual admissions.</p>
      {loading && <p style={{ margin:0,color:"#687364" }}>Loading facility reports…</p>}
      {error && <p role="alert" style={{ margin:0,color:"#a42e2e" }}>{error}</p>}
      {scopedReports.length > 0 && <div style={{ overflowX:"auto" }}><table className="dash-table"><thead><tr><th>Facility</th><th>ICU occupancy</th><th>Ward occupancy</th><th>Waiting</th><th>Staff on duty</th><th>Updated</th></tr></thead><tbody>{scopedReports.map(r => <tr key={r.facility_org_code}><td><strong>{r.facility_name}</strong><div style={{fontSize:11,color:"#687364"}}>{r.county_state}</div></td><td>{r.occupied_icu_beds}/{r.total_icu_beds} ({pct(Number(r.occupied_icu_beds),Number(r.total_icu_beds))}%)</td><td>{r.occupied_beds}/{r.total_beds} ({pct(Number(r.occupied_beds),Number(r.total_beds))}%)</td><td>{r.patients_waiting}</td><td>{Number(r.doctors_on_duty)+Number(r.nurses_on_duty)+Number(r.other_staff_on_duty)}</td><td>{new Date(r.updated_at).toLocaleString()}</td></tr>)}</tbody></table></div>}
    </div>

    <div style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><h3 style={{margin:0}}>Historical ICU occupancy & demand patterns</h3><span className="dash-status-pill unknown">Synthetic benchmark</span></div>
      {macro ? <div style={{overflowX:"auto",marginTop:10}}><table className="dash-table"><thead><tr><th>Historical period</th><th>Avg ICU occupancy</th><th>ED 4-hour performance</th><th>Respiratory illness</th><th>Elective waiting</th></tr></thead><tbody>{macro.phaseComparisons.map(p=><tr key={p.phase}><td><strong>{p.phase}</strong></td><td>{p.avgIcuPct}%</td><td>{p.avgEd4hrPct}%</td><td>{p.avgRespiratoryPct}%</td><td>{p.avgElectiveWaitWeeks} weeks</td></tr>)}</tbody></table></div> : <p>Historical benchmark is not available.</p>}
      <p style={{fontSize:11,color:"#7b8475",marginBottom:0}}>{SYNTHETIC_FOOTER_LABEL}</p>
    </div>

    <div style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><h3 style={{margin:0}}>Regional workforce shortage signals</h3><span className="dash-status-pill unknown">Synthetic benchmark</span></div>
      {workforce.length ? <div style={{overflowX:"auto",marginTop:10}}><table className="dash-table"><thead><tr><th>Region</th><th>Staff vacancy</th><th>Burnout index</th><th>ICU occupancy reference</th><th>Average stay</th></tr></thead><tbody>{workforce.map(r=><tr key={r.systemId}><td><strong>{r.systemName}</strong> ({r.iso3})</td><td>{r.latestVacancyPct}%</td><td>{r.latestBurnout}</td><td>{r.latestIcuPct}%</td><td>{r.latestAlosDays} days</td></tr>)}</tbody></table></div> : <p style={{color:"#687364"}}>No Kenya/Nigeria regional workforce benchmark available.</p>}
      <p style={{fontSize:11,color:"#7b8475",marginBottom:0}}>{SYNTHETIC_FOOTER_LABEL} Vacancy and burnout figures are simulated research indicators, not verified staffing returns.</p>
    </div>

    <div style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><h3 style={{margin:0}}>Magani medicine stock early warnings</h3><span className="dash-status-pill watch">Facility-reported operational data</span></div>
      {stockRisk.top.length ? <div style={{overflowX:"auto",marginTop:10}}><table className="dash-table"><thead><tr><th>Facility</th><th>Medicine</th><th>Packs</th><th>Daily usage</th><th>Days remaining</th><th>Risk</th></tr></thead><tbody>{stockRisk.top.map(x=><tr key={x.id}><td>{x.facilityName}</td><td><strong>{x.drugName}</strong></td><td>{x.currentPacks}</td><td>{x.dailyBurn}</td><td>{fmt(x.daysRemaining)}</td><td><span className={`dash-status-pill ${x.status}`}>{x.status}</span></td></tr>)}</tbody></table></div> : <p style={{color:"#687364"}}>No live stock records are currently available in the supervisor view.</p>}
      <p style={{fontSize:11,color:"#7b8475",marginBottom:0}}>Stock risk comes from Magani's reported commodity balances and existing days-of-stock calculations. Missing or stale reports must be verified before action.</p>
    </div>
    <p style={{margin:0,color:"#7b8475",fontSize:11}}>Decision support only. Synthetic benchmarks are not real-world evidence; capacity snapshots are not live bed feeds. Verify current staffing, beds, stock and demand with each facility before reallocating resources or making clinical decisions.</p>
  </section>;
};
