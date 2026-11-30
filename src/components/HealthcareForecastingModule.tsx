import React, { useEffect, useMemo, useState } from "react";
import type { MaganiSession } from "../data/sessionStore";
import { useMaganiStore } from "../data/sharedStore";
import { fetchBundledSyntheticDataset, loadCachedScorecard, SYNTHETIC_FOOTER_LABEL, type MacroScorecardAnalytics } from "../data/syntheticDataset";

type CapacityReport = {
  facility_org_code: string;
  facility_name: string;
  county_state: string;
  total_icu_beds: number;
  occupied_icu_beds: number;
  total_beds: number;
  occupied_beds: number;
  doctors_on_duty: number;
  nurses_on_duty: number;
  other_staff_on_duty: number;
  patients_waiting: number;
  average_wait_minutes: number;
  updated_at: string;
};
type CapacityHistory = CapacityReport & { recorded_at: string };
type Props = { session: MaganiSession | null };
type Horizon = "30" | "90";
const panel: React.CSSProperties = { background: "#fff", border: "1px solid #e6e7df", borderRadius: 14, padding: 16 };
const pct = (n: number, d: number) => d > 0 ? Math.round(n / d * 100) : null;
const fmt = (n: number) => Number.isFinite(n) ? n.toFixed(1) : "—";
const number = (n: unknown) => Number.isFinite(Number(n)) ? Number(n) : 0;
const ageHours = (value: string) => {
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? Math.max(0, (Date.now() - time) / 3_600_000) : null;
};

export const HealthcareForecastingModule: React.FC<Props> = ({ session }) => {
  const store = useMaganiStore();
  const [macro, setMacro] = useState<MacroScorecardAnalytics | null>(() => loadCachedScorecard());
  const [reports, setReports] = useState<CapacityReport[]>([]);
  const [capacityHistory, setCapacityHistory] = useState<CapacityHistory[]>([]);
  const [capacityLoading, setCapacityLoading] = useState(true);
  const [macroLoading, setMacroLoading] = useState(true);
  const [capacityError, setCapacityError] = useState("");
  const [macroError, setMacroError] = useState("");
  const [horizon, setHorizon] = useState<Horizon>("30");

  useEffect(() => {
    let active = true;
    fetchBundledSyntheticDataset()
      .then(value => { if (active) { setMacro(value); setMacroError(""); } })
      .catch(() => {
        if (active) {
          setMacro(current => current ?? loadCachedScorecard());
          setMacroError("Bundled historical benchmark could not be refreshed. Showing cached data where available.");
        }
      })
      .finally(() => { if (active) setMacroLoading(false); });

    const loadCapacity = async () => {
      setCapacityLoading(true);
      setCapacityError("");
      try {
        const response = await fetch("/api/capacity");
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.error || "Capacity reports could not be loaded.");
        if (active) {
          setReports(Array.isArray(data.reports) ? data.reports : []);
          setCapacityHistory(Array.isArray(data.history) ? data.history : []);
        }
      } catch (error) {
        if (active) setCapacityError(error instanceof Error ? error.message : "Capacity reports unavailable.");
      } finally {
        if (active) setCapacityLoading(false);
      }
    };
    void loadCapacity();
    void store.refreshFromApi();
    return () => { active = false; };
  }, []);

  // The API scopes clinic reports to its own facility and supervisor reports to its jurisdiction.
  const live = useMemo(() => reports.reduce((a, r) => ({
    icuBeds: a.icuBeds + number(r.total_icu_beds),
    icuOccupied: a.icuOccupied + number(r.occupied_icu_beds),
    wardBeds: a.wardBeds + number(r.total_beds),
    wardOccupied: a.wardOccupied + number(r.occupied_beds),
    waiting: a.waiting + number(r.patients_waiting),
    staff: a.staff + number(r.doctors_on_duty) + number(r.nurses_on_duty) + number(r.other_staff_on_duty),
  }), { icuBeds: 0, icuOccupied: 0, wardBeds: 0, wardOccupied: 0, waiting: 0, staff: 0 }), [reports]);

  const currentIcuPct = pct(live.icuOccupied, live.icuBeds);
  const stockProjection = useMemo(() => store.commodities
    .map(item => {
      const packs = number(item.currentPacks);
      const burn = number(item.dailyBurn);
      const known = item.status !== "unknown" && burn > 0;
      const projectedPacks = known ? packs - burn * Number(horizon) : null;
      const projectedDays = known ? packs / burn : null;
      const risk = !known ? "Needs verification"
        : projectedDays! <= number(item.leadTimeDays) ? "Reorder window breached"
        : projectedDays! <= Number(horizon) ? "Stock-out within horizon"
        : "Covered for horizon";
      return { ...item, projectedPacks, projectedDays, risk, known };
    })
    .sort((a, b) => {
      const rank = (x: typeof a) => !x.known ? 3 : x.projectedDays! <= number(x.leadTimeDays) ? 0 : x.projectedDays! <= Number(horizon) ? 1 : 2;
      return rank(a) - rank(b) || (a.projectedDays ?? Infinity) - (b.projectedDays ?? Infinity);
    }), [store.commodities, horizon]);

  const stockSummary = useMemo(() => ({
    covered: stockProjection.filter(x => x.known && x.projectedPacks! >= 0).length,
    depleted: stockProjection.filter(x => x.known && x.projectedPacks! < 0).length,
    unverified: stockProjection.filter(x => !x.known).length,
  }), [stockProjection]);

  const phaseDelta = useMemo(() => {
    if (!macro) return null;
    const pre = macro.phaseComparisons.find(x => /pre/i.test(x.phase));
    const acute = macro.phaseComparisons.find(x => /acute/i.test(x.phase));
    return pre && acute ? acute.avgIcuPct - pre.avgIcuPct : null;
  }, [macro]);

  const countryCode = session?.country === "kenya" ? "KEN" : session?.country === "nigeria" ? "NGA" : null;
  const workforce = (macro?.kenyaNigeriaRegions || [])
    .filter(r => !countryCode || r.iso3 === countryCode)
    .sort((a, b) => b.latestVacancyPct - a.latestVacancyPct);

  const datasetRegionalSummary = useMemo(() => {
    const rows = (macro?.kenyaNigeriaRegions || []).filter(r => !countryCode || r.iso3 === countryCode);
    if (!rows.length) return null;
    const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
    return {
      regions: rows.length,
      systems: rows.reduce((sum, r) => sum + r.hospitalsCount, 0),
      populationThousands: rows.reduce((sum, r) => sum + r.populationThousands, 0),
      bedsPer1000: mean(rows.map(r => r.latestBedsPer1000)),
      icuPct: mean(rows.map(r => r.latestIcuPct)),
      lengthOfStay: mean(rows.map(r => r.latestAlosDays)),
      vacancyPct: mean(rows.map(r => r.latestVacancyPct)),
      burnout: mean(rows.map(r => r.latestBurnout)),
      iso3: rows[0].iso3,
      countryName: rows[0].countryName,
    };
  }, [macro, countryCode]);

  const historicalStressScenario = currentIcuPct !== null && phaseDelta !== null
    ? Math.max(0, Math.min(100, currentIcuPct + phaseDelta))
    : null;
  const staleReports = reports.filter(r => {
    const age = ageHours(r.updated_at);
    return age === null || age > 24;
  }).length;

  // Linear trend from saved facility snapshots; only calculate when observations span at least one day.
  const capacityOutlook = useMemo(() => {
    const byFacility = new Map<string, CapacityHistory[]>();
    for (const point of capacityHistory) {
      const list = byFacility.get(point.facility_org_code) || [];
      list.push(point);
      byFacility.set(point.facility_org_code, list);
    }
    return reports.map(report => {
      const points = (byFacility.get(report.facility_org_code) || [])
        .filter(point => Number.isFinite(new Date(point.recorded_at).getTime()))
        .sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());
      const first = points[0];
      const last = points[points.length - 1];
      const firstPct = first ? pct(number(first.occupied_icu_beds), number(first.total_icu_beds)) : null;
      const lastPct = last ? pct(number(last.occupied_icu_beds), number(last.total_icu_beds)) : null;
      const spanDays = first && last
        ? (new Date(last.recorded_at).getTime() - new Date(first.recorded_at).getTime()) / 86_400_000
        : 0;
      const usable = points.length >= 2 && spanDays >= 1 && firstPct !== null && lastPct !== null;
      const dailyChange = usable ? (lastPct! - firstPct!) / spanDays : null;
      const current = pct(number(report.occupied_icu_beds), number(report.total_icu_beds));
      const project = (days: number) => usable && current !== null
        ? Math.max(0, Math.min(100, current + dailyChange! * days))
        : null;
      return {
        code: report.facility_org_code,
        name: report.facility_name,
        observations: points.length,
        current,
        in30: project(30),
        in90: project(90),
        direction: dailyChange === null ? "Insufficient history"
          : dailyChange > 0.05 ? "Rising"
          : dailyChange < -0.05 ? "Falling" : "Stable",
      };
    });
  }, [capacityHistory, reports]);

  return <section style={{ display: "grid", gap: 16, paddingBottom: 28 }}>
    <div style={{ ...panel, background: "linear-gradient(120deg,#f0f4eb,#fbfaf5)" }}>
      <div style={{ color: "#66745e", fontSize: 11, letterSpacing: 1.2, fontWeight: 750 }}>PLANNING & EARLY WARNING</div>
      <h2 style={{ margin: "8px 0", color: "#273326", fontSize: 25 }}>Healthcare Resource Forecasting</h2>
      <p style={{ margin: 0, color: "#647061", lineHeight: 1.6 }}>Project medicine depletion from current stock and recorded daily usage. Review facility-reported capacity snapshots alongside historical research benchmarks. These signals support planning; they do not predict admissions or replace verified facility reports.</p>
    </div>

    <div style={{ ...panel, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
      <div><strong>Projection horizon</strong><p style={{ margin: "4px 0 0", color: "#687364", fontSize: 12 }}>Applied to medicine stock balances only.</p></div>
      <select aria-label="Stock projection horizon" value={horizon} onChange={e => setHorizon(e.target.value as Horizon)} style={{ padding: "9px 12px", border: "1px solid #d9ded4", borderRadius: 8 }}>
        <option value="30">Next 30 days</option><option value="90">Next 90 days</option>
      </select>
    </div>

    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(155px,1fr))", gap: 12 }}>
      {[
        ["Facilities reporting", String(reports.length)],
        ["Live ICU occupancy", currentIcuPct === null ? "No reports" : `${live.icuOccupied}/${live.icuBeds} (${currentIcuPct}%)`],
        ["Patients waiting", String(live.waiting)],
        [`Projected stock-outs · ${horizon}d`, String(stockSummary.depleted)],
      ].map(([label, value]) => <div key={label} style={panel}><div style={{ color: "#687364", fontSize: 12 }}>{label}</div><div style={{ color: "#263326", fontSize: 23, fontWeight: 750, marginTop: 7 }}>{value}</div></div>)}
    </div>

    <div style={{ ...panel, display: "grid", gap: 12 }}>
      <div><h3 style={{ margin: 0 }}>Medicine stock outlook</h3><p style={{ margin: "4px 0 0", color: "#687364", fontSize: 12 }}>Calculated as current packs minus average daily usage × {horizon} days. Negative balances indicate the estimated shortfall if usage and supply remain unchanged.</p></div>
      {stockProjection.length ? <div style={{ overflowX: "auto" }}><table className="dash-table"><thead><tr><th>Facility</th><th>Medicine</th><th>Current packs</th><th>Daily use</th><th>Est. days left</th><th>Balance in {horizon}d</th><th>Planning signal</th></tr></thead><tbody>{stockProjection.map(item => <tr key={item.id}>
        <td>{item.facilityName}</td><td><strong>{item.drugName}</strong></td><td>{item.currentPacks}</td><td>{item.dailyBurn}</td>
        <td>{item.known ? fmt(item.projectedDays!) : "—"}</td>
        <td>{item.projectedPacks === null ? "—" : fmt(item.projectedPacks)}</td>
        <td><span className={`dash-status-pill ${item.risk === "Covered for horizon" ? "healthy" : item.risk === "Needs verification" ? "unknown" : "critical"}`}>{item.risk}</span></td>
      </tr>)}</tbody></table></div> : <p style={{ color: "#687364" }}>No facility stock records are available in this view yet.</p>}
      <p style={{ margin: 0, color: "#7b8475", fontSize: 11 }}>{stockSummary.covered} records remain above zero at the selected horizon · {stockSummary.depleted} estimated to deplete before then · {stockSummary.unverified} need a verified count or daily-use value. This is a straight-line projection, not a probabilistic model.</p>
    </div>

    <div style={{ ...panel, display: "grid", gap: 12 }}>
      <div><h3 style={{ margin: 0 }}>Capacity trend outlook</h3><p style={{ margin: "4px 0 0", color: "#687364", fontSize: 12 }}>Straight-line ICU occupancy projection based on saved reports for each facility. At least two observations spanning one day are required; this is a planning signal, not a validated predictive model.</p></div>
      {capacityOutlook.length ? <div style={{ overflowX: "auto" }}><table className="dash-table"><thead><tr><th>Facility</th><th>Observations</th><th>Current ICU</th><th>30-day outlook</th><th>90-day outlook</th><th>Trend</th></tr></thead><tbody>{capacityOutlook.map(item => <tr key={item.code}><td><strong>{item.name}</strong></td><td>{item.observations}</td><td>{item.current === null ? "—" : `${item.current}%`}</td><td>{item.in30 === null ? "Need more history" : `${fmt(item.in30)}%`}</td><td>{item.in90 === null ? "Need more history" : `${fmt(item.in90)}%`}</td><td>{item.direction}</td></tr>)}</tbody></table></div> : <p style={{ margin: 0, color: "#687364" }}>No facility capacity history is available yet. New reports will begin building the trend.</p>}
    </div>

    <div style={{ ...panel, display: "grid", gap: 12 }}>
      <div><h3 style={{ margin: 0 }}>Facility capacity snapshot</h3><p style={{ margin: "4px 0 0", color: "#687364", fontSize: 12 }}>Current submitted reports, not a time-series forecast. Reports older than 24 hours are flagged for refresh.</p></div>
      {capacityLoading && <p style={{ margin: 0, color: "#687364" }}>Loading facility reports…</p>}
      {capacityError && <p role="alert" style={{ margin: 0, color: "#a42e2e" }}>{capacityError}</p>}
      {!capacityLoading && !capacityError && reports.length === 0 && <p style={{ margin: 0, color: "#687364" }}>No capacity reports have been submitted for this facility or jurisdiction.</p>}
      {reports.length > 0 && <p style={{ margin: 0, fontSize: 12, color: staleReports ? "#9a5b16" : "#47724d" }}>{staleReports} of {reports.length} reports are older than 24 hours or have an invalid timestamp.</p>}
      {reports.length > 0 && <div style={{ overflowX: "auto" }}><table className="dash-table"><thead><tr><th>Facility</th><th>ICU occupancy</th><th>Ward occupancy</th><th>Waiting</th><th>Avg. wait</th><th>Staff on duty</th><th>Updated</th></tr></thead><tbody>{reports.map(r => {
        const age = ageHours(r.updated_at);
        return <tr key={r.facility_org_code}><td><strong>{r.facility_name}</strong><div style={{ fontSize: 11, color: "#687364" }}>{r.county_state}</div></td>
          <td>{r.occupied_icu_beds}/{r.total_icu_beds} ({pct(number(r.occupied_icu_beds), number(r.total_icu_beds)) ?? "—"}%)</td>
          <td>{r.occupied_beds}/{r.total_beds} ({pct(number(r.occupied_beds), number(r.total_beds)) ?? "—"}%)</td>
          <td>{r.patients_waiting}</td><td>{r.average_wait_minutes} min</td>
          <td>{number(r.doctors_on_duty) + number(r.nurses_on_duty) + number(r.other_staff_on_duty)}</td>
          <td>{age === null ? "Unknown" : age > 24 ? "Refresh needed" : new Date(r.updated_at).toLocaleString()}</td></tr>;
      })}</tbody></table></div>}
    </div>

    <div style={panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}><h3 style={{ margin: 0 }}>Historical ICU occupancy & demand patterns</h3><span className="dash-status-pill unknown">Synthetic benchmark</span></div>
      {macro ? <div style={{ overflowX: "auto", marginTop: 10 }}><table className="dash-table"><thead><tr><th>Historical period</th><th>Avg ICU occupancy</th><th>ED 4-hour performance</th><th>Respiratory illness</th><th>Elective waiting</th><th>Records</th></tr></thead><tbody>{macro.phaseComparisons.map(p => <tr key={p.phase}><td><strong>{p.phase}</strong></td><td>{p.avgIcuPct}%</td><td>{p.avgEd4hrPct}%</td><td>{p.avgRespiratoryPct}%</td><td>{p.avgElectiveWaitWeeks} weeks</td><td>{p.rowCount.toLocaleString()}</td></tr>)}</tbody></table></div> : <p style={{ color: "#687364" }}>Historical benchmark is not available.</p>}
      <p style={{ margin: "10px 0 0", fontSize: 12, color: "#687364" }}>{phaseDelta === null ? "Historical comparison unavailable." : `The acute-pandemic period differed from the pre-pandemic period by ${phaseDelta >= 0 ? "+" : ""}${fmt(phaseDelta)} percentage points in average ICU occupancy.`} This is historical context only; it is not applied as a forecast uplift.</p>
      {macroLoading && <p style={{ margin: "6px 0 0", fontSize: 12, color: "#687364" }}>Refreshing historical dataset…</p>}
      {macroError && <p role="status" style={{ margin: "6px 0 0", fontSize: 12, color: "#9a5b16" }}>{macroError}</p>}
      <p style={{ fontSize: 11, color: "#7b8475", marginBottom: 0 }}>{SYNTHETIC_FOOTER_LABEL}</p>
    </div>

    <div style={{ ...panel, display: "grid", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>Dataset-informed capacity planning</h3><span className="dash-status-pill unknown">Synthetic research benchmark</span>
      </div>
      <p style={{ margin: 0, color: "#687364", fontSize: 12, lineHeight: 1.5 }}>The bundled country, health-system, performance and workforce datasets now inform regional baselines and historical stress scenarios. They provide context for local reports; they are not live hospital statistics or a trained prediction model.</p>
      {datasetRegionalSummary ? <>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 10 }}>
          {[
            [`${datasetRegionalSummary.countryName} systems`, String(datasetRegionalSummary.regions)],
            ["Hospitals represented", String(datasetRegionalSummary.systems)],
            ["Reference ICU occupancy", `${fmt(datasetRegionalSummary.icuPct)}%`],
            ["Beds per 1,000 people", fmt(datasetRegionalSummary.bedsPer1000)],
            ["Workforce vacancy", `${fmt(datasetRegionalSummary.vacancyPct)}%`],
            ["Burnout index", fmt(datasetRegionalSummary.burnout)],
          ].map(([label, value]) => <div key={label} style={{ background: "#f7f8f4", borderRadius: 10, padding: 12 }}><div style={{ fontSize: 11, color: "#687364" }}>{label}</div><div style={{ fontSize: 20, fontWeight: 750, color: "#263326", marginTop: 5 }}>{value}</div></div>)}
        </div>
        <p style={{ margin: 0, color: "#687364", fontSize: 12 }}>Regional reference represents {datasetRegionalSummary.regions} synthetic health-system records and approximately {fmt(datasetRegionalSummary.populationThousands / 1000)} million people. Average length of stay: {fmt(datasetRegionalSummary.lengthOfStay)} days.</p>
      </> : <p style={{ margin: 0, color: "#687364" }}>No regional benchmark is available for this country selection.</p>}
      <div style={{ borderTop: "1px solid #e8ebe4", paddingTop: 12 }}>
        <strong>Historical ICU stress scenario</strong>
        <p style={{ margin: "4px 0 8px", color: "#687364", fontSize: 12 }}>Applies the dataset's acute-pandemic versus pre-pandemic average ICU occupancy difference to the current facility occupancy. This is a historical stress test, not a forecast of what will happen.</p>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 24, fontWeight: 800, color: "#263326" }}>{historicalStressScenario === null ? "Unavailable" : `${fmt(historicalStressScenario)}%`}</span>
          <span style={{ color: "#687364", fontSize: 12 }}>{currentIcuPct === null ? "Submit a capacity report to calculate a facility scenario." : `Current facility occupancy: ${currentIcuPct}% · historical dataset shift: ${phaseDelta! >= 0 ? "+" : ""}${fmt(phaseDelta!)} percentage points`}</span>
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 11, color: "#7b8475" }}>Dataset coverage: {macro?.counts.countries ?? 0} countries · {macro?.counts.systems ?? 0} health systems · {macro?.counts.factPerf.toLocaleString() ?? 0} performance records · {macro?.counts.workforce.toLocaleString() ?? 0} workforce records. {SYNTHETIC_FOOTER_LABEL}</p>
    </div>

    <div style={panel}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}><h3 style={{ margin: 0 }}>Regional workforce shortage signals</h3><span className="dash-status-pill unknown">Synthetic benchmark</span></div>
      {workforce.length ? <div style={{ overflowX: "auto", marginTop: 10 }}><table className="dash-table"><thead><tr><th>Region</th><th>Staff vacancy</th><th>Burnout index</th><th>ICU occupancy reference</th><th>Average stay</th></tr></thead><tbody>{workforce.map(r => <tr key={r.systemId}><td><strong>{r.systemName}</strong> ({r.iso3})</td><td>{r.latestVacancyPct}%</td><td>{r.latestBurnout}</td><td>{r.latestIcuPct}%</td><td>{r.latestAlosDays} days</td></tr>)}</tbody></table></div> : <p style={{ color: "#687364" }}>No Kenya/Nigeria regional workforce benchmark available for this account.</p>}
      <p style={{ fontSize: 11, color: "#7b8475", marginBottom: 0 }}>{SYNTHETIC_FOOTER_LABEL} Vacancy and burnout figures are simulated research indicators, not verified staffing returns.</p>
    </div>

    <p style={{ margin: 0, color: "#7b8475", fontSize: 11 }}>Decision support only. Stock projections assume constant usage and no incoming deliveries. Capacity reports are snapshots, not live bed feeds. Confirm current stock, staffing and bed availability with each facility before reallocating resources or making clinical decisions.</p>
  </section>;
};
