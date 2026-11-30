import React, { useEffect, useMemo, useState } from "react";
import { MaganiCopilotDrawer } from "../components/MaganiCopilotDrawer";
import { GlobalSearch } from "../components/GlobalSearch";
import { CapacityMonitoringModule } from "../components/CapacityMonitoringModule";
import { HealthcareForecastingModule } from "../components/HealthcareForecastingModule";
import { ResourceEfficiencyModule } from "../components/ResourceEfficiencyModule";
import { useMaganiStore } from "../data/sharedStore";
import {
  computeMacroScorecard,
  fetchBundledSyntheticDataset,
  loadCachedScorecard,
  saveCachedScorecard,
  SYNTHETIC_FOOTER_LABEL,
  type MacroScorecardAnalytics,
} from "../data/syntheticDataset";
import {
  type ClusterScope,
  type OversightQueueItem,
} from "../data/supervisorData";
import type { MaganiSession } from "../data/sessionStore";
import "./ClinicDashboard.css";

type SupervisorTab = "dashboard" | "capacity" | "forecasting" | "efficiency" | "transfers" | "quality" | "scorecard";
type TrendRange = "This quarter" | "Phase 1 (Baseline)" | "Phase 2 (Redistribution)";

interface SupervisorDashboardProps {
  session: MaganiSession | null;
  onBackHome: () => void;
  onSignOut: () => void;
}

const STATUS_PRIORITY: Record<OversightQueueItem["status"], number> = {
  critical: 0,
  unknown: 1,
  watch: 2,
  healthy: 3,
};

export const SupervisorDashboard: React.FC<SupervisorDashboardProps> = ({
  session,
  onBackHome,
  onSignOut,
}) => {
  const supervisorName = session?.organizationName ?? "Sub-County & LGA Supervisor";
  const jurisdiction = session?.jurisdiction ?? "";
  const defaultScope: ClusterScope =
    session?.country === "nigeria"
      ? "Nigeria — Rural LGA Cluster"
      : "Kenya — Tana River Cluster";

  const store = useMaganiStore();
  const [macro, setMacro] = useState<MacroScorecardAnalytics | null>(() => loadCachedScorecard());
  const [csvStatus, setCsvStatus] = useState<string>("Syncing 5-table dataset...");
  const [uploadError, setUploadError] = useState<string>("");

  useEffect(() => {
    void store.refreshFromApi();
    fetchBundledSyntheticDataset()
      .then((res) => {
        setMacro(res);
        setCsvStatus(
          `Drive CSVs Synced (${res.counts.countries} countries · ${res.counts.systems} regions · ${res.counts.factPerf.toLocaleString()} perf rows · ${res.counts.workforce.toLocaleString()} Q4 workforce)`
        );
      })
      .catch(() => {
        if (macro) {
          setCsvStatus("Using cached 5-CSV dataset");
        } else {
          setCsvStatus("Offline — upload 5 CSVs below");
        }
      });
  }, []);

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setUploadError("");
    const required = [
      "country.csv",
      "date.csv",
      "health_system.csv",
      "fact_health_performance.csv",
      "workforce.csv",
    ] as const;
    const map: Record<string, string> = {};
    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (required.includes(lower as (typeof required)[number])) {
        const text = await f.text();
        map[lower] = text.replace(/^\uFEFF/, "");
      }
    }
    const missing = required.filter((r) => !map[r]);
    if (missing.length > 0) {
      setUploadError(`Missing CSV(s): ${missing.join(", ")}. Select all 5 CSV files together.`);
      return;
    }
    const parsed = computeMacroScorecard(
      {
        country: map["country.csv"],
        date: map["date.csv"],
        health_system: map["health_system.csv"],
        fact_health_performance: map["fact_health_performance.csv"],
        workforce: map["workforce.csv"],
      },
      "uploaded"
    );
    saveCachedScorecard(parsed);
    setMacro(parsed);
    setCsvStatus(
      `Imported 5 CSVs (${parsed.counts.countries} countries · ${parsed.counts.systems} regions)`
    );
  };

  const [activeTab, setActiveTab] = useState<SupervisorTab>(() => {
    const requested = new URLSearchParams(window.location.hash.split("?")[1] || "").get("tab");
    const allowed = ["dashboard", "capacity", "forecasting", "efficiency", "transfers", "quality", "scorecard"] as SupervisorTab[];
    return allowed.includes(requested as SupervisorTab) ? requested as SupervisorTab : "dashboard";
  });
  const [scope, setScope] = useState<ClusterScope>(defaultScope);
  const [searchQuery, setSearchQuery] = useState("");
  const [trendRange, setTrendRange] = useState<TrendRange>("This quarter");
  const [hoveredBar, setHoveredBar] = useState<string | null>(null);

  // Build live oversight queue from shared transfers + clinic low-stock alerts
  const queue: (OversightQueueItem & {
    sourceKind: "transfer" | "commodity";
    clinicCode?: string;
    reason: string;
    donorSafetyOk: boolean;
  })[] = useMemo(() => {
    const fromTransfers = store.transfers.map((t) => {
      const donorSafe = !t.donorPostTransferBuffer.toLowerCase().includes("critical");
      return {
        id: t.id,
        sourceKind: "transfer" as const,
        cluster: t.cluster,
        facility: t.receivingClinic,
        clinicCode: t.receivingClinicCode,
        commodity: t.commodity,
        dsrLabel: `${t.dsrDays}d DSR`,
        travelLabel: t.travelLabel,
        status: t.status,
        donorClinic: t.donorClinic,
        donorPostTransferBuffer: t.donorPostTransferBuffer,
        expiryCheck: t.expiryCheck,
        transferUnits: t.transferUnits,
        donorSafetyOk: donorSafe,
        reason:
          t.status === "unknown"
            ? "Unconfirmed count or missed weekly log — classified as Unknown (not Healthy)."
            : t.status === "critical"
              ? `${t.dsrDays}d DSR is below resupply lead time; peer transfer proposed from ${t.donorClinic}.`
              : t.status === "watch"
                ? `${t.dsrDays}d DSR is approaching early-warning threshold.`
                : "Transfer approved and dispatch scheduled.",
      };
    });

    const fromCommodities = store.commodities
      .filter((c) => {
        // Avoid duplicating if already represented in transfers
        return !store.transfers.some(
          (t) =>
            t.receivingClinicCode === c.facilityOrgCode &&
            t.commodity.toLowerCase() === c.drugName.toLowerCase()
        );
      })
      .map((c) => ({
        id: c.id,
        sourceKind: "commodity" as const,
        cluster: defaultScope,
        facility: c.facilityName,
        clinicCode: c.facilityOrgCode,
        commodity: c.drugName,
        dsrLabel: c.status === "unknown" ? "Unknown DSR" : `${c.daysRemaining}d DSR`,
        travelLabel: c.peerMatch || "Transfer ready",
        status: c.status,
        donorClinic: c.peerMatch.split("(")[0].trim() || "Nearest Hub",
        donorPostTransferBuffer: "22 days remaining after transfer (Above 14d safety floor)",
        expiryCheck: "Verified",
        transferUnits: `${Math.max(20, c.dailyBurn * c.leadTimeDays)} packs`,
        donorSafetyOk: true,
        reason:
          c.status === "unknown"
            ? "Flagged for supervisor review (possible 10x typo or mismatch) — never treated as Healthy."
            : c.status === "critical"
              ? `${c.daysRemaining}d DSR is shorter than ${c.leadTimeDays}d delivery lead time (P14=${Math.round((c.pStockout14 ?? 0.7) * 100)}%).`
              : c.status === "watch"
                ? `${c.daysRemaining}d DSR is within 21-day watch window (P21=${Math.round((c.pStockout21 ?? 0.4) * 100)}%).`
                : `${c.daysRemaining}d DSR is above safe buffer.`,
      }));

    return [...fromTransfers, ...fromCommodities];
  }, [store.transfers, store.commodities, defaultScope]);

  const anomalies = store.anomalies;
  const activities = useMemo(
    () =>
      store.activities
        .filter((a) => a.role === "supervisor")
        .slice(0, 6),
    [store.activities]
  );

  const [selectedItem, setSelectedItem] = useState<(typeof queue)[number] | null>(null);
  const [showAllQueue, setShowAllQueue] = useState(false);

  // Quick action modals
  const [showAnomaliesModal, setShowAnomaliesModal] = useState(false);
  const [showDigestModal, setShowDigestModal] = useState(false);
  const [digestSent, setDigestSent] = useState(false);
  const [digestLang, setDigestLang] = useState<"en" | "sw" | "ha">(session?.language ?? "en");
  const [digestText, setDigestText] = useState("");
  const [digestLoading, setDigestLoading] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);

  const handleDraftDigest = async () => {
    setDigestLoading(true);
    try {
      const res = await fetch("/api/magani/groq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "supervisor_digest",
          jurisdiction: jurisdiction || scope,
          language: digestLang,
          criticalCount,
          unknownCount,
          pendingTransfersCount,
          topAlerts: sortedQueue.slice(0, 3).map((q) => ({
            facility: q.facility,
            commodity: q.commodity,
            dsrLabel: q.dsrLabel,
          })),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; digestText?: string };
        if (data.ok && data.digestText) setDigestText(data.digestText);
      }
    } catch {
      // ignore error
    } finally {
      setDigestLoading(false);
    }
  };

  const sortedQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = [...queue]
      .filter((item) => {
        if (!q) return true;
        return (
          item.facility.toLowerCase().includes(q) ||
          item.commodity.toLowerCase().includes(q) ||
          item.cluster.toLowerCase().includes(q) ||
          item.status.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]);
    return showAllQueue ? list : list.slice(0, 4);
  }, [queue, searchQuery, showAllQueue]);

  const criticalCount = queue.filter((i) => i.status === "critical").length;
  const watchCount = queue.filter((i) => i.status === "watch").length;
  const unknownCount = queue.filter((i) => i.status === "unknown").length;
  const healthyCount = queue.filter((i) => i.status === "healthy").length;
  const pendingTransfersCount = queue.filter(
    (i) => i.status === "critical" || i.status === "watch"
  ).length;

  const totalSupervised = session?.roleConfig?.supervisedFacilities ?? 0;
  const totalReporting = queue.length;
  const availabilityPct =
    totalReporting > 0 ? Math.round((healthyCount / totalReporting) * 100) : 0;

  const bars = useMemo(() => {
    return ["Wk 1", "Wk 2", "Wk 3", "Wk 4", "Wk 5", "Wk 6"].map((label, idx) => ({
      label,
      availabilityPct: idx === 5 ? availabilityPct : 0,
      strainKgBed: 0,
      tone: (idx % 2 === 0 ? "sage" : "olive") as "sage" | "olive",
    }));
  }, [availabilityPct]);

  const C = 327;
  const healthyArc = totalReporting > 0 ? (healthyCount / totalReporting) * C : 0;
  const watchArc = totalReporting > 0 ? (watchCount / totalReporting) * C : 0;
  const criticalArc = totalReporting > 0 ? (criticalCount / totalReporting) * C : 0;
  const unknownArc = totalReporting > 0 ? (unknownCount / totalReporting) * C : 0;

  const pushActivity = (title: string) => {
    store.pushSharedActivity("supervisor", title, "transfer");
  };

  const handleApproveTransfer = async (item: (typeof queue)[number]) => {
    if (item.sourceKind === "transfer") {
      await store.approvePeerTransfer(item.id);
    } else {
      const packsCount = parseInt(item.transferUnits, 10) || 40;
      await store.requestPeerTransfer({
        cluster: item.cluster,
        receivingClinicCode: item.clinicCode ?? "",
        receivingClinic: item.facility,
        donorClinic: item.donorClinic,
        commodity: item.commodity,
        packsCount,
        dsrDays: parseInt(item.dsrLabel, 10) || 5,
        travelLabel: "Approved · Dispatching",
        status: item.status === "watch" ? "watch" : "critical",
      });
    }
    setSelectedItem(null);
  };

  const handleAnomalyAction = async (
    id: string,
    nextStatus: "Confirmed" | "Dismissed",
    correctedPacks?: number
  ) => {
    await store.resolveAnomaly(id, nextStatus, correctedPacks);
  };

  return (
    <div className="dash-shell">
      {/* 1. TOP NAVIGATION BAR */}
      <header className="dash-topbar">
        <div className="dash-container dash-topbar-inner">
          <div className="dash-nav-left">
            <button
              type="button"
              className="dash-brand"
              onClick={onBackHome}
              title="Back to Magani Home"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 2.5C7.8 2.5 4.5 6.1 4.5 10.6C4.5 16.4 10.4 20.6 12 21.5C13.6 20.6 19.5 16.4 19.5 10.6C19.5 6.1 16.2 2.5 12 2.5Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
                <path
                  d="M7.5 11.5H9.8L11.1 8.5L13.1 14.5L14.4 11.5H16.5"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Magani</span>
            </button>

            <nav className="dash-nav-links" aria-label="Supervisor navigation">
              {(
                [
                  { id: "dashboard", label: "Dashboard" },
                  { id: "capacity", label: "Capacity Monitoring" },
                  { id: "forecasting", label: "Resource Forecasting" },
                  { id: "efficiency", label: "Resource Efficiency" },
                  { id: "transfers", label: "Transfers" },
                  { id: "quality", label: "Data Quality" },
                  { id: "scorecard", label: "Scorecard" },
                ] as { id: SupervisorTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`dash-nav-tab ${activeTab === tab.id ? "is-active" : ""}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="dash-nav-right">
            <GlobalSearch role="supervisor" orgCode={session?.orgId ?? ""} />
            <button
              type="button"
              className="dash-icon-btn"
              aria-label="Check anomaly alerts"
              onClick={() => setShowAnomaliesModal(true)}
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M4 6.5a4 4 0 118 0c0 2.5 1 3.8 1.5 4.5H2.5C3 10.3 4 9 4 6.5z"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinejoin="round"
                />
                <path d="M6.5 13a1.5 1.5 0 003 0" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
              {criticalCount > 0 && <span className="dash-bell-dot" aria-hidden="true" />}
            </button>

            <button
              type="button"
              className="dash-pill-btn"
              onClick={() => setCopilotOpen(true)}
            >
              Ask Copilot
            </button>

            <button
              type="button"
              className="dash-avatar-btn"
              onClick={onSignOut}
              title="Sign out"
            >
              <span className="dash-avatar-circle">{supervisorName.slice(0, 2).toUpperCase()}</span>
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="dash-container dash-main">
        {/* 2. GREETING & SCOPE HEADER */}
        <section className="dash-greeting-row">
          <div>
            <h1 className="dash-greeting-title">Good morning, {supervisorName}!</h1>
            {jurisdiction && <p className="dash-greeting-jurisdiction">{jurisdiction}</p>}
            <div className="dash-greeting-sub-row">
              <p className="dash-greeting-sub">
                Here is your regional stockout oversight, peer-transfer approvals, and capacity strain overview for today.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <select
              className="dash-select-pill"
              aria-label="Select regional cluster scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as ClusterScope)}
              style={{ padding: "8px 14px", fontSize: "0.78rem" }}
            >
              <option value="Kenya — Tana River Cluster">Kenya — Regional Cluster</option>
              <option value="Nigeria — Rural LGA Cluster">Nigeria — LGA Cluster</option>
            </select>
          </div>
        </section>

        {activeTab === "dashboard" && (
          <>
            {/* 3. TOP KPI STRIP (5 CARDS ACROSS) */}
            <section className="dash-kpi-grid" aria-label="Supervisor KPIs">
              {/* Featured Dark Olive Card */}
              <div className="dash-kpi-featured">
                <div className="dash-kpi-featured-left">
                  <span className="dash-kpi-eyebrow">TODAY</span>
                  <div className="dash-kpi-hero-num">{criticalCount}</div>
                  <div className="dash-kpi-hero-label">Critical Alerts</div>
                  <button
                    type="button"
                    className="dash-kpi-cta"
                    onClick={() => setActiveTab("transfers")}
                  >
                    Review Queue &rarr;
                  </button>
                </div>

                <svg width="108" height="86" viewBox="0 0 110 90" fill="none" aria-hidden="true">
                  <rect x="14" y="18" width="38" height="32" rx="6" fill="#5A6C56" stroke="rgba(255,255,255,0.22)" />
                  <rect x="58" y="42" width="40" height="34" rx="6" fill="#F5F4EF" />
                  <rect x="64" y="49" width="20" height="5" rx="2" fill="#2C3A2B" />
                  <rect x="64" y="58" width="28" height="4" rx="2" fill="#BCCCB6" />
                  <path d="M52 34C64 34 68 24 78 24" stroke="#DCE4D8" strokeWidth="1.6" strokeDasharray="3 3" />
                  <circle cx="80" cy="24" r="5" fill="#DCE4D8" />
                </svg>
              </div>

              {/* Card 2: Missing Reports */}
              <div className="dash-kpi-card" title="Unknown reports are never counted as Healthy (OK)">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-amber" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
                      <path d="M6.5 6.2a1.6 1.6 0 013 .8c0 1-1.5 1.3-1.5 2.2M8 11.5v.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Missing Reports</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">{unknownCount}</div>
                    <span className="dash-kpi-trend is-sage">&#8226; Unknown (Not OK)</span>
                  </div>
                </div>
              </div>

              {/* Card 3: Pending Transfers */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-sage" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <path d="M3 5.5h9.5M9.5 3L12.5 5.5 9.5 8M13 10.5H3.5M6.5 8L3.5 10.5 6.5 13" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Pending Transfers</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">{pendingTransfersCount}</div>
                    <span className="dash-kpi-trend is-sage">&#8599; Approvals</span>
                  </div>
                </div>
              </div>

              {/* Card 4: Tracer Availability */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-amber" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <path d="M8 2.2L14 13H2L8 2.2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                      <path d="M8 6.2v3M8 11.2v.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Tracer Availability</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">
                      {availabilityPct}%<span className="dash-kpi-unit">Avg</span>
                    </div>
                    <span className="dash-kpi-trend is-amber">WHO 80% Target</span>
                  </div>
                </div>
              </div>

              {/* Card 5: Supervised Facilities */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-sage" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <path d="M13 4.5C9.5 4.5 6 6.5 4.5 11.5c3.5 0 7-2 8.5-7z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Supervised Clinics</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">{totalSupervised}</div>
                    <span className="dash-kpi-trend is-sage">Registered</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 4. MAIN OVERSIGHT & ACTION GRID (3-COLUMN ROW) */}
            <section className="dash-mid-grid">
              {/* Left: Priority Stockout & Transfer Queue */}
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Priority Stockout &amp; Transfer Queue</h2>
                  {queue.length > 0 && (
                    <button
                      type="button"
                      className="dash-pill-btn"
                      onClick={() => setShowAllQueue((v) => !v)}
                    >
                      {showAllQueue ? "Compact" : "View all"}
                    </button>
                  )}
                </div>

                {sortedQueue.length === 0 ? (
                  <p style={{ padding: "24px 8px", textAlign: "center", color: "#6b7268", fontSize: "0.84rem" }}>
                    No facility stockout alerts or pending transfers reported yet.
                  </p>
                ) : (
                  <div className="dash-alert-list">
                    {sortedQueue.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="dash-alert-row"
                        onClick={() => setSelectedItem(item)}
                      >
                        <span className="dash-alert-time">{item.dsrLabel}</span>
                        <span className={`dash-alert-dot ${item.status}`} aria-hidden="true" />
                        <span className="dash-alert-med-icon" aria-hidden="true">
                          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                            <rect x="4" y="2" width="8" height="12" rx="4" stroke="currentColor" strokeWidth="1.3" />
                            <path d="M4 8h8" stroke="currentColor" strokeWidth="1.3" />
                          </svg>
                        </span>
                        <span className="dash-alert-info">
                          <span className="dash-alert-name">
                            {item.facility} — {item.commodity}
                          </span>
                          <span className="dash-alert-qty">{item.travelLabel}</span>
                        </span>
                        <span className="dash-alert-status-col">
                          <span className={`dash-status-pill ${item.status}`}>
                            <span aria-hidden="true">
                              {item.status === "critical"
                                ? "!"
                                : item.status === "watch"
                                  ? "•"
                                  : item.status === "unknown"
                                    ? "?"
                                    : "✓"}
                            </span>
                            {item.status === "critical"
                              ? "Critical"
                              : item.status === "watch"
                                ? "Watch"
                                : item.status === "unknown"
                                  ? "Unknown"
                                  : "Healthy"}
                          </span>
                          <span className="dash-alert-context">{item.transferUnits}</span>
                        </span>
                        <span className="dash-more-dots" aria-hidden="true">&#8942;</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Center: Regional Strain & Stockout Trend */}
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Regional Availability Trend</h2>
                  <select
                    className="dash-select-pill"
                    aria-label="Select phase or quarter"
                    value={trendRange}
                    onChange={(e) => setTrendRange(e.target.value as TrendRange)}
                  >
                    <option value="This quarter">This quarter</option>
                    <option value="Phase 1 (Baseline)">Phase 1 (Baseline)</option>
                    <option value="Phase 2 (Redistribution)">Phase 2 (Redistribution)</option>
                  </select>
                </div>

                <div className="dash-chart-wrap">
                  <div className="dash-bars-area">
                    <div className="dash-y-axis" aria-hidden="true">
                      <span>100%</span>
                      <span>75%</span>
                      <span>50%</span>
                      <span>25%</span>
                      <span>0%</span>
                    </div>
                    {bars.map((bar) => (
                      <div
                        key={bar.label}
                        className="dash-bar-col"
                        onMouseEnter={() => setHoveredBar(bar.label)}
                        onMouseLeave={() => setHoveredBar(null)}
                      >
                        {hoveredBar === bar.label && (
                          <span className="dash-bar-tooltip">
                            {bar.availabilityPct}% avail
                          </span>
                        )}
                        <div
                          className={`dash-bar ${bar.tone}`}
                          style={{ height: `${bar.availabilityPct}%` }}
                          role="img"
                          aria-label={`${bar.label}: ${bar.availabilityPct}% tracer availability`}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="dash-x-labels">
                    <span />
                    {bars.map((b) => (
                      <span key={b.label}>{b.label}</span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: Facility Risk & Reporting Mix Donut */}
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Facility Risk &amp; Reporting Mix</h2>
                </div>

                <div className="dash-donut-wrap">
                  <div className="dash-donut-svg-box">
                    <svg width="136" height="136" viewBox="0 0 136 136" aria-label="Availability Mix">
                      <circle cx="68" cy="68" r="52" fill="none" stroke="#EFECE3" strokeWidth="18" />
                      {healthyArc > 0 && (
                        <circle
                          cx="68"
                          cy="68"
                          r="52"
                          fill="none"
                          stroke="#7C907A"
                          strokeWidth="18"
                          strokeDasharray={`${healthyArc} ${C}`}
                          transform="rotate(-90 68 68)"
                        />
                      )}
                      {watchArc > 0 && (
                        <circle
                          cx="68"
                          cy="68"
                          r="52"
                          fill="none"
                          stroke="#D97706"
                          strokeWidth="18"
                          strokeDasharray={`${watchArc} ${C}`}
                          strokeDashoffset={-healthyArc}
                          transform="rotate(-90 68 68)"
                        />
                      )}
                      {criticalArc > 0 && (
                        <circle
                          cx="68"
                          cy="68"
                          r="52"
                          fill="none"
                          stroke="#DC2626"
                          strokeWidth="18"
                          strokeDasharray={`${criticalArc} ${C}`}
                          strokeDashoffset={-(healthyArc + watchArc)}
                          transform="rotate(-90 68 68)"
                        />
                      )}
                      {unknownArc > 0 && (
                        <circle
                          cx="68"
                          cy="68"
                          r="52"
                          fill="none"
                          stroke="#6B7280"
                          strokeWidth="18"
                          strokeDasharray={`${unknownArc} ${C}`}
                          strokeDashoffset={-(healthyArc + watchArc + criticalArc)}
                          transform="rotate(-90 68 68)"
                        />
                      )}
                    </svg>
                    <div className="dash-donut-center">
                      <span className="dash-donut-pct">{availabilityPct}%</span>
                      <span className="dash-donut-sub">Avail.</span>
                    </div>
                  </div>

                  <div className="dash-legend">
                    <div className="dash-legend-row">
                      <span className="dash-legend-left">
                        <span className="dash-legend-dot" style={{ background: "#7C907A" }} />
                        Healthy (OK)
                      </span>
                      <span className="dash-legend-count">{healthyCount}</span>
                    </div>
                    <div className="dash-legend-row">
                      <span className="dash-legend-left">
                        <span className="dash-legend-dot" style={{ background: "#D97706" }} />
                        Watch (Amber)
                      </span>
                      <span className="dash-legend-count">{watchCount}</span>
                    </div>
                    <div className="dash-legend-row">
                      <span className="dash-legend-left">
                        <span className="dash-legend-dot" style={{ background: "#DC2626" }} />
                        Critical
                      </span>
                      <span className="dash-legend-count">{criticalCount}</span>
                    </div>
                    <div className="dash-legend-row">
                      <span className="dash-legend-left">
                        <span className="dash-legend-dot" style={{ background: "#6B7280" }} />
                        Unknown
                      </span>
                      <span className="dash-legend-count">{unknownCount}</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 5. BOTTOM ROW: RECENT OVERSIGHT ACTIVITY & QUICK ACTIONS */}
            <section className="dash-bottom-grid">
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Recent oversight activity</h2>
                </div>
                {activities.length === 0 ? (
                  <p style={{ margin: "12px 0", fontSize: "0.82rem", color: "#6b7268" }}>
                    No oversight activity recorded yet.
                  </p>
                ) : (
                  <div className="dash-activity-timeline">
                    {activities.map((act) => (
                      <div className="dash-activity-item" key={act.id}>
                        <span className="dash-activity-icon" aria-hidden="true">
                          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                            <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
                            <path d="M8 5v3.2l2 1.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                          </svg>
                        </span>
                        <span className="dash-activity-title">{act.title}</span>
                        <span className="dash-activity-time">{act.timeAgo}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Quick actions</h2>
                </div>
                <div className="dash-actions-grid">
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={() => setActiveTab("transfers")}
                  >
                    <span className="dash-action-icon" aria-hidden="true">&#10003;</span>
                    <span>Approve Transfers</span>
                  </button>
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={() => setShowAnomaliesModal(true)}
                  >
                    <span className="dash-action-icon" aria-hidden="true">!</span>
                    <span>Check Anomalies</span>
                  </button>
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={() => {
                      setDigestSent(false);
                      setShowDigestModal(true);
                    }}
                  >
                    <span className="dash-action-icon" aria-hidden="true">&#9993;</span>
                    <span>Send Digest</span>
                  </button>
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={() => setActiveTab("scorecard")}
                  >
                    <span className="dash-action-icon" aria-hidden="true">&#8681;</span>
                    <span>View Scorecard</span>
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === "capacity" && <CapacityMonitoringModule session={session} />}
        {activeTab === "forecasting" && <HealthcareForecastingModule session={session} />}
        {activeTab === "efficiency" && <ResourceEfficiencyModule session={session} />}

        {activeTab === "transfers" && (
          <>
            <section className="dash-table-card" style={{ marginBottom: "18px" }}>
              <div className="dash-panel-head">
                <h2 className="dash-panel-title">Peer-Clinic Transfer Approvals</h2>
              </div>
              {sortedQueue.length === 0 ? (
                <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>
                  No peer-clinic transfers awaiting approval.
                </p>
              ) : (
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Facility</th>
                      <th>Commodity</th>
                      <th>DSR</th>
                      <th>Plain-Language Reason</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedQueue.map((item) => (
                      <tr key={item.id}>
                        <td><strong>{item.facility}</strong></td>
                        <td>{item.commodity}</td>
                        <td>{item.dsrLabel}</td>
                        <td style={{ fontSize: "0.78rem", color: "#5a6156", maxWidth: "260px" }}>
                          {item.reason}
                        </td>
                        <td>
                          <span className={`dash-status-pill ${item.status}`}>
                            {item.status.toUpperCase()}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="dash-pill-btn"
                            onClick={() => setSelectedItem(item)}
                          >
                            Review &rarr;
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="dash-table-card">
              <div className="dash-panel-head">
                <h2 className="dash-panel-title">Supplier Reorder Escalations ({store.supplierOrders.length})</h2>
              </div>
              {store.supplierOrders.length === 0 ? (
                <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>
                  No supplier reorder escalations queued yet.
                </p>
              ) : (
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Facility</th>
                      <th>Commodity</th>
                      <th>Requested</th>
                      <th>Dispatch Window</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {store.supplierOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td><strong>{ord.facility}</strong></td>
                        <td>{ord.commodity}</td>
                        <td>{ord.requestedUnits} {ord.unitLabel}</td>
                        <td>{ord.dispatchWindow}</td>
                        <td>
                          <span className={`dash-status-pill ${ord.dispatched ? "healthy" : ord.status}`}>
                            {ord.dispatched ? "✓ Dispatched" : ord.status === "critical" ? "! Urgent" : "• Queued"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}

        {activeTab === "quality" && (
          <section className="dash-table-card">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Data Quality &amp; Anomaly Queue</h2>
            </div>
            {anomalies.length === 0 ? (
              <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>
                No data-quality anomalies flagged yet.
              </p>
            ) : (
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Facility</th>
                    <th>Anomaly Type</th>
                    <th>Details</th>
                    <th>Status</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {anomalies.map((an) => (
                    <tr key={an.id}>
                      <td><strong>{an.facility}</strong></td>
                      <td>{an.type}</td>
                      <td>{an.detail}</td>
                      <td>{an.status}</td>
                      <td style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="dash-pill-btn"
                          onClick={() => handleAnomalyAction(an.id, "Confirmed")}
                        >
                          Confirm Value
                        </button>
                        {an.suggestedPacks !== undefined && (
                          <button
                            type="button"
                            className="btn-dark-pill"
                            onClick={() =>
                              handleAnomalyAction(an.id, "Confirmed", an.suggestedPacks)
                            }
                          >
                            Apply Correction ({an.suggestedPacks})
                          </button>
                        )}
                        <button
                          type="button"
                          className="dash-pill-btn"
                          onClick={() => handleAnomalyAction(an.id, "Dismissed")}
                        >
                          Dismiss
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {activeTab === "scorecard" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            {/* Live Facility Oversight */}
            <section className="dash-table-card">
              <div className="dash-panel-head">
                <h2 className="dash-panel-title">
                  Facility Oversight Summary {session?.roleConfig?.scorecardRegion ? `(${session.roleConfig.scorecardRegion})` : ""}
                </h2>
                <span className="dash-status-pill watch">Simulated Facility / Supply Data</span>
              </div>
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Jurisdiction</th>
                    <th>Supervised Facilities</th>
                    <th>Tracer Availability</th>
                    <th>Band</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>{jurisdiction || supervisorName}</strong></td>
                    <td>{totalSupervised}</td>
                    <td>{availabilityPct}%</td>
                    <td>
                      <span className={`dash-status-pill ${totalReporting === 0 ? "unknown" : availabilityPct >= 80 ? "healthy" : "watch"}`}>
                        {totalReporting === 0 ? "Unknown" : availabilityPct >= 80 ? "Healthy" : "Watch"}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>

            {/* CSV / Drive Sync Status & Fallback Local Uploader */}
            <section className="dash-table-card">
              <div className="dash-panel-head" style={{ flexWrap: "wrap", gap: "10px" }}>
                <div>
                  <h2 className="dash-panel-title">5-Table Synthetic Healthcare Dataset (Star Schema)</h2>
                  <p style={{ margin: "4px 0 0", fontSize: "0.76rem", color: "#5a6156" }}>
                    Status: <strong>{csvStatus}</strong>
                  </p>
                </div>
                <label className="dash-pill-btn" style={{ cursor: "pointer" }}>
                  Import 5 CSVs (Fallback)
                  <input
                    type="file"
                    multiple
                    accept=".csv"
                    onChange={(e) => {
                      void handleCsvUpload(e);
                    }}
                    style={{ display: "none" }}
                  />
                </label>
              </div>
              {uploadError && (
                <p style={{ margin: "6px 0 0", fontSize: "0.76rem", color: "#DC2626" }}>{uploadError}</p>
              )}
              <p style={{ margin: "10px 0 0", fontSize: "0.72rem", color: "#6b7268" }}>
                {SYNTHETIC_FOOTER_LABEL}
              </p>
            </section>

            {macro && (
              <>
                {/* 1. Operational Bridge: Kenya (KEN, 4 regions) & Nigeria (NGA, 4 regions) */}
                <section className="dash-table-card">
                  <div className="dash-panel-head">
                    <h2 className="dash-panel-title">
                      Kenya (KEN, 4 Regions) &amp; Nigeria (NGA, 4 Regions) Operational Bridge
                    </h2>
                    <span className="dash-status-pill unknown">Synthetic Case Study Data</span>
                  </div>
                  <table className="dash-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Region</th>
                        <th>Hospitals</th>
                        <th>Beds / 1k</th>
                        <th>ICU %</th>
                        <th>ALOS (d)</th>
                        <th>Burnout</th>
                        <th>Vacancy %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {macro.kenyaNigeriaRegions.map((reg) => (
                        <tr key={reg.systemId}>
                          <td><strong>{reg.systemCode}</strong></td>
                          <td>{reg.systemName} ({reg.areaType})</td>
                          <td>{reg.hospitalsCount}</td>
                          <td>{reg.latestBedsPer1000}</td>
                          <td>{reg.latestIcuPct}%</td>
                          <td>{reg.latestAlosDays}</td>
                          <td>{reg.latestBurnout}</td>
                          <td>{reg.latestVacancyPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p style={{ margin: "10px 0 0", fontSize: "0.72rem", color: "#6b7268" }}>
                    {SYNTHETIC_FOOTER_LABEL}
                  </p>
                </section>

                {/* 2. Pandemic Phase Comparisons */}
                <section className="dash-table-card">
                  <div className="dash-panel-head">
                    <h2 className="dash-panel-title">Pandemic Phase Comparisons (2018 Q1–2024 Q4)</h2>
                    {macro.lowestEdQuarter && (
                      <span className="dash-status-pill critical">
                        Lowest ED 4h: {macro.lowestEdQuarter.yearQuarter} ({macro.lowestEdQuarter.ed4hrPct}%)
                      </span>
                    )}
                  </div>
                  <table className="dash-table">
                    <thead>
                      <tr>
                        <th>Phase</th>
                        <th>Avg ICU Occupancy</th>
                        <th>Avg ED 4-Hour %</th>
                        <th>Respiratory Illness %</th>
                        <th>Elective Wait (wks)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {macro.phaseComparisons.map((p) => (
                        <tr key={p.phase}>
                          <td><strong>{p.phase}</strong></td>
                          <td>{p.avgIcuPct}%</td>
                          <td>{p.avgEd4hrPct}%</td>
                          <td>{p.avgRespiratoryPct}%</td>
                          <td>{p.avgElectiveWaitWeeks} wks</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p style={{ margin: "10px 0 0", fontSize: "0.72rem", color: "#6b7268" }}>
                    {SYNTHETIC_FOOTER_LABEL}
                  </p>
                </section>

                {/* 3. Elective Backlog & Health Spending & Workforce KPIs */}
                <section className="dash-table-card">
                  <div className="dash-panel-head">
                    <h2 className="dash-panel-title">Elective Backlog, Spending &amp; Workforce Strain</h2>
                    <span className="dash-status-pill unknown">Synthetic Case Study Data</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginBottom: "16px" }}>
                    <div style={{ padding: "12px", background: "#F7F6F2", borderRadius: "12px", border: "1px solid #E5E4DF" }}>
                      <div style={{ fontSize: "0.72rem", color: "#5a6156", fontWeight: 600 }}>UK vs EU Elective Wait</div>
                      <div style={{ fontSize: "1.05rem", fontWeight: 700, marginTop: "4px" }}>
                        UK {macro.ukVsEuWaits.ukAvgWait} wks vs EU {macro.ukVsEuWaits.euAvgWait} wks
                      </div>
                    </div>
                    <div style={{ padding: "12px", background: "#F7F6F2", borderRadius: "12px", border: "1px solid #E5E4DF" }}>
                      <div style={{ fontSize: "0.72rem", color: "#5a6156", fontWeight: 600 }}>UK vs EU Health Spend / Capita</div>
                      <div style={{ fontSize: "1.05rem", fontWeight: 700, marginTop: "4px" }}>
                        UK ${macro.ukVsEuSpendOverall.ukSpend.toLocaleString()} vs EU ${macro.ukVsEuSpendOverall.euSpend.toLocaleString()}
                      </div>
                    </div>
                    <div style={{ padding: "12px", background: "#F7F6F2", borderRadius: "12px", border: "1px solid #E5E4DF" }}>
                      <div style={{ fontSize: "0.72rem", color: "#5a6156", fontWeight: 600 }}>Workforce Burnout Peak &amp; Corr</div>
                      <div style={{ fontSize: "1.05rem", fontWeight: 700, marginTop: "4px" }}>
                        Peak {macro.workforcePeakBurnout?.year ?? "—"} ({macro.workforcePeakBurnout?.avgBurnout ?? "—"}) · r={macro.vacancyBurnoutCorrelation}
                      </div>
                    </div>
                    <div style={{ padding: "12px", background: "#F7F6F2", borderRadius: "12px", border: "1px solid #E5E4DF" }}>
                      <div style={{ fontSize: "0.72rem", color: "#5a6156", fontWeight: 600 }}>UK vs EU Vacancy &amp; Post-2022 Burnout</div>
                      <div style={{ fontSize: "0.95rem", fontWeight: 700, marginTop: "4px" }}>
                        Vac: UK {macro.ukVsEuVacancy.ukVacancy}% / EU {macro.ukVsEuVacancy.euVacancy}% · ΔUK {macro.post2022BurnoutChange.ukDelta}
                      </div>
                    </div>
                  </div>

                  <h3 style={{ fontSize: "0.84rem", margin: "12px 0 8px" }}>
                    Post-2021 Elective Waits (Nordics &amp; Germany) &amp; Top 2019→2021 Backlog Shifts
                  </h3>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "14px" }}>
                    {macro.nordicGermanyPost2021.map((n) => (
                      <span key={n.iso3} className="dash-status-pill watch">
                        {n.country}: {n.avgWaitPost2021} wks
                      </span>
                    ))}
                  </div>

                  <table className="dash-table">
                    <thead>
                      <tr>
                        <th>Country (Top 8 Backlog Shifts)</th>
                        <th>2019 Wait</th>
                        <th>2021 Wait</th>
                        <th>Delta</th>
                      </tr>
                    </thead>
                    <tbody>
                      {macro.elective2019vs2021.slice(0, 8).map((c) => (
                        <tr key={c.iso3}>
                          <td><strong>{c.country} ({c.iso3})</strong></td>
                          <td>{c.wait2019} wks</td>
                          <td>{c.wait2021} wks</td>
                          <td>{c.delta >= 0 ? `+${c.delta}` : c.delta} wks</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p style={{ margin: "10px 0 0", fontSize: "0.72rem", color: "#6b7268" }}>
                    {SYNTHETIC_FOOTER_LABEL}
                  </p>
                </section>

                {/* 4. WHO Region Disease Trends & Cancer Note */}
                <section className="dash-table-card">
                  <div className="dash-panel-head">
                    <h2 className="dash-panel-title">WHO Region Disease Trends &amp; Cancer Incidence</h2>
                    <span className="dash-status-pill unknown">
                      Cancer: High-Income {macro.cancerHighVsLowIncome.highIncomeRate}/100k vs Low-Income {macro.cancerHighVsLowIncome.lowIncomeRate}/100k
                    </span>
                  </div>
                  <table className="dash-table">
                    <thead>
                      <tr>
                        <th>WHO Region</th>
                        <th>Cardiovascular Prevalence %</th>
                        <th>Diabetes Prevalence %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {macro.whoCardioDiabetes.map((w) => (
                        <tr key={w.whoRegion}>
                          <td><strong>{w.whoRegion}</strong></td>
                          <td>{w.cardioPct}%</td>
                          <td>{w.diabetesPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p style={{ margin: "10px 0 0", fontSize: "0.72rem", color: "#6b7268" }}>
                    Note: Cancer incidence reflects crude vs age-adjusted demographic differences across income groups. {SYNTHETIC_FOOTER_LABEL}
                  </p>
                </section>
              </>
            )}
          </div>
        )}
      </main>

      {/* FOOTER */}
      <footer className="dash-footer-note">
        Synthetic Case Study &amp; Simulated Facility Data &bull; Magani Supervisor Oversight
      </footer>

      {/* TRANSFER & DETAIL DRAWER */}
      {selectedItem && (
        <div
          className="dash-drawer-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedItem(null);
          }}
        >
          <aside className="dash-drawer" role="dialog" aria-modal="true" aria-label="Transfer review">
            <div className="dash-panel-head">
              <span className={`dash-status-pill ${selectedItem.status}`}>
                {selectedItem.status === "critical"
                  ? "Critical"
                  : selectedItem.status === "watch"
                    ? "Watch"
                    : selectedItem.status === "unknown"
                      ? "Unknown"
                      : "Healthy"}
              </span>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setSelectedItem(null)}
              >
                Close
              </button>
            </div>

            <h2 style={{ margin: 0, fontSize: "1.12rem" }}>{selectedItem.facility}</h2>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "#5a6156" }}>
              {selectedItem.commodity} &middot; {selectedItem.dsrLabel}
            </p>
            <p style={{ margin: "4px 0 0", fontSize: "0.8rem", color: "#2C3A2B", background: "#F7F6F2", padding: "8px 10px", borderRadius: "8px", border: "1px solid #E5E4DF" }}>
              {selectedItem.reason}
            </p>

            <div className="dash-table-card" style={{ padding: "14px 16px" }}>
              <div className="dash-legend-row">
                <span>Suggested Donor</span>
                <strong className="dash-legend-count">{selectedItem.donorClinic}</strong>
              </div>
              <div className="dash-legend-row">
                <span>Donor Post-Transfer Buffer</span>
                <strong className="dash-legend-count" style={{ color: selectedItem.donorSafetyOk ? "#16A34A" : "#DC2626" }}>
                  {selectedItem.donorSafetyOk ? "✓ " : "⚠ "}
                  {selectedItem.donorPostTransferBuffer}
                </strong>
              </div>
              <div className="dash-legend-row">
                <span>Expiry &amp; Cold-Chain Check</span>
                <strong className="dash-legend-count">{selectedItem.expiryCheck}</strong>
              </div>
              <div className="dash-legend-row">
                <span>Transfer Allocation</span>
                <strong className="dash-legend-count">{selectedItem.transferUnits}</strong>
              </div>
            </div>

            {selectedItem.status !== "healthy" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <button
                  type="button"
                  className="btn-dark-pill"
                  onClick={() => handleApproveTransfer(selectedItem)}
                >
                  {selectedItem.status === "unknown"
                    ? "Send SMS Reporting Reminder"
                    : "Approve Transfer"}
                </button>
                {selectedItem.status !== "unknown" && (
                  <>
                    <button
                      type="button"
                      className="dash-pill-btn"
                      onClick={() => {
                        void store.escalateToSupplier({
                          facilityOrgCode: selectedItem.clinicCode ?? "",
                          facilityName: selectedItem.facility,
                          commodity: selectedItem.commodity,
                          requestedUnits: parseInt(selectedItem.transferUnits, 10) || 40,
                          facilityDsr: parseInt(selectedItem.dsrLabel, 10) || 5,
                        });
                        setSelectedItem(null);
                      }}
                    >
                      Escalate to Medical Supplier
                    </button>
                    {selectedItem.sourceKind === "transfer" && (
                      <button
                        type="button"
                        className="dash-pill-btn"
                        style={{ color: "#DC2626" }}
                        onClick={() => {
                          void store.declinePeerTransfer(selectedItem.id, "Donor buffer / fairness guard");
                          setSelectedItem(null);
                        }}
                      >
                        Decline Transfer
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ANOMALIES CONFIRMATION MODAL */}
      {showAnomaliesModal && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAnomaliesModal(false);
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Check Anomalies">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Data-Quality Anomaly Queue</h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setShowAnomaliesModal(false)}
              >
                Close
              </button>
            </div>
            {anomalies.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.82rem", color: "#5a6156" }}>
                No anomalies flagged in your cluster.
              </p>
            ) : (
              anomalies.map((an) => (
                <div
                  key={an.id}
                  style={{
                    border: "1px solid #e5e4df",
                    borderRadius: "12px",
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <div className="dash-panel-head">
                    <strong style={{ fontSize: "0.8rem" }}>
                      {an.facility} · {an.type}
                    </strong>
                    <span style={{ fontSize: "0.7rem", color: "#5a6156" }}>{an.status}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: "0.76rem", color: "#5a6156" }}>{an.detail}</p>
                  {an.status === "Pending" && (
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="dash-pill-btn"
                        onClick={() => handleAnomalyAction(an.id, "Confirmed")}
                      >
                        Confirm Value
                      </button>
                      {an.suggestedPacks !== undefined && (
                        <button
                          type="button"
                          className="btn-dark-pill"
                          onClick={() =>
                            handleAnomalyAction(an.id, "Confirmed", an.suggestedPacks)
                          }
                        >
                          Apply Correction ({an.suggestedPacks})
                        </button>
                      )}
                      <button
                        type="button"
                        className="dash-pill-btn"
                        onClick={() => handleAnomalyAction(an.id, "Dismissed")}
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SEND DIGEST MODAL */}
      {showDigestModal && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDigestModal(false);
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Weekly Digest">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Weekly SMS &amp; Email Digest</h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setShowDigestModal(false)}
              >
                Close
              </button>
            </div>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "#5a6156", lineHeight: 1.5 }}>
              Scope: <strong>{jurisdiction || scope}</strong>. Summary includes {criticalCount} critical stockout alerts, {unknownCount} missing facility logs (Unknown), and {pendingTransfersCount} peer transfers ready for dispatch.
            </p>
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <select
                className="auth-input auth-select"
                value={digestLang}
                onChange={(e) => setDigestLang(e.target.value as "en" | "sw" | "ha")}
                aria-label="Digest language"
              >
                <option value="en">English</option>
                <option value="sw">Kiswahili</option>
                <option value="ha">Hausa</option>
              </select>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => {
                  void handleDraftDigest();
                }}
                disabled={digestLoading}
              >
                {digestLoading ? "Drafting..." : "Draft with Groq AI"}
              </button>
            </div>
            {digestText && (
              <textarea
                rows={4}
                className="auth-input"
                value={digestText}
                onChange={(e) => setDigestText(e.target.value)}
              />
            )}
            {digestSent ? (
              <span className="dash-status-pill healthy" style={{ width: "fit-content" }}>
                ✓ Digest queued for sub-county &amp; LGA focal persons
              </span>
            ) : (
              <button
                type="button"
                className="btn-dark-pill"
                onClick={() => {
                  setDigestSent(true);
                  pushActivity(`Weekly ${digestLang.toUpperCase()} digest sent`);
                }}
              >
                Send Weekly Digest
              </button>
            )}
          </div>
        </div>
      )}

      <MaganiCopilotDrawer
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        onNavigate={(section) => { const allowed: SupervisorTab[] = ["dashboard","capacity","forecasting","efficiency","transfers","quality","scorecard"]; if (allowed.includes(section as SupervisorTab)) setActiveTab(section as SupervisorTab); setCopilotOpen(false); }}
        roleLabel={`County / LGA Supervisor (${jurisdiction || supervisorName})`}
        session={session}
        dashboardContext={{
          currentSection: activeTab,
          oversightScope: scope,
          supervisorOverview: { name: supervisorName, jurisdiction, country: session?.country, supervisedFacilities: totalSupervised },
          oversightQueue: queue.slice(0, 100),
          oversightMetrics: { critical: criticalCount, watch: watchCount, unknown: unknownCount, healthy: healthyCount, pendingTransfers: pendingTransfersCount, totalReporting },
          syntheticCaseStudyScorecard: macro ? {
            counts: macro.counts,
            ukVsEuWaits: macro.ukVsEuWaits,
            workforcePeakBurnout: macro.workforcePeakBurnout,
            kenyaNigeriaRegions: macro.kenyaNigeriaRegions.slice(0, 12),
          } : null,
        }}
      />
    </div>
  );
};
