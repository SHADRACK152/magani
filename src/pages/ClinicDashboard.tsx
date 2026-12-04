import React, { useEffect, useMemo, useState } from "react";
import { MaganiCopilotDrawer } from "../components/MaganiCopilotDrawer";
import { GlobalSearch } from "../components/GlobalSearch";
import { PatientContinuityModule } from "../components/PatientContinuityModule";
import { CapacityMonitoringModule } from "../components/CapacityMonitoringModule";
import { ResourceEfficiencyModule } from "../components/ResourceEfficiencyModule";
import { SupplierDirectory } from "../components/SupplierDirectory";
import { useMaganiStore, type SupplierDirectoryEntry } from "../data/sharedStore";
import type { MaganiSession } from "../data/sessionStore";
import "./ClinicDashboard.css";

type DashTab = "dashboard" | "inventory" | "patient-continuity" | "capacity" | "efficiency" | "transfers" | "suppliers";
type RangeKey = "This week" | "Last 30 days" | "This quarter";

const CATEGORIES = ["Antimal.", "Antibio.", "Maternal", "IV Fluids", "Supplies", "Diabetes"] as const;

interface SupplierCatalogOption {
  id: number;
  sku: string;
  name: string;
  category: string;
  depot_stock: number;
  unit: string;
  nearest_expiry: string;
  supplier_org_code: string;
  supplier_name: string;
}

interface ClinicDashboardProps {
  session: MaganiSession | null;
  onSignOut: () => void;
}

export const ClinicDashboard: React.FC<ClinicDashboardProps> = ({
  session,
  onSignOut,
}) => {
  const orgId = session?.orgId ?? "CLN-KE-73442";
  const facilityName = session?.organizationName ?? "My Facility";
  const jurisdiction = session?.jurisdiction ?? "";

  const store = useMaganiStore();

  const [activeTab, setActiveTab] = useState<DashTab>(() => {
    const requested = new URLSearchParams(window.location.hash.split("?")[1] || "").get("tab");
    const allowed = ["dashboard", "inventory", "patient-continuity", "capacity", "transfers", "suppliers", "efficiency"] as DashTab[];
    return allowed.includes(requested as DashTab) ? requested as DashTab : "dashboard";
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [isOffline, setIsOffline] = useState(false);
  const [range, setRange] = useState<RangeKey>("This week");
  const [hoveredBar, setHoveredBar] = useState<string | null>(null);

  const alerts = useMemo(
    () => store.commodities.filter((c) => c.facilityOrgCode === orgId),
    [store.commodities, orgId]
  );

  const transfers = useMemo(
    () =>
      store.transfers.filter(
        (t) =>
          t.receivingClinicCode === orgId ||
          t.receivingClinic === facilityName
      ),
    [store.transfers, orgId, facilityName]
  );

  const clinicOrders = useMemo(
    () => store.supplierOrders.filter((o) => o.facilityOrgCode === orgId),
    [store.supplierOrders, orgId]
  );

  const clinicContracts = useMemo(
    () => store.contracts.filter((c) => c.clinicOrgCode === orgId),
    [store.contracts, orgId]
  );
  const activeClinicContracts = useMemo(
    () => clinicContracts.filter((contract) => contract.status === "Active"),
    [clinicContracts]
  );

  const activities = useMemo(
    () =>
      store.activities
        .filter((a) => a.role === "clinic")
        .slice(0, 6),
    [store.activities]
  );

  const offlineQueuedCount = useMemo(
    () =>
      store.stockEvents.filter(
        (e) => e.facilityOrgCode === orgId && e.offlineQueued && !e.synced
      ).length,
    [store.stockEvents, orgId]
  );

  const [selectedAlert, setSelectedAlert] = useState<(typeof alerts)[number] | null>(null);
  const [showAllAlerts, setShowAllAlerts] = useState(false);

  // Contract signing modal
  const [contractTarget, setContractTarget] = useState<SupplierDirectoryEntry | null>(null);
  const [contractSigner, setContractSigner] = useState(
    session?.organizationName ? `${session.organizationName} Officer` : ""
  );

  // Log Weekly Count Modal
  const [showCountModal, setShowCountModal] = useState(false);
  const [supplierCatalog, setSupplierCatalog] = useState<SupplierCatalogOption[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>("");
  const [countDrug, setCountDrug] = useState("");
  const [countCategory, setCountCategory] = useState<string>("Antimal.");
  const [countInput, setCountInput] = useState("");
  const [dailyBurnInput, setDailyBurnInput] = useState("5");
  const [leadTimeInput, setLeadTimeInput] = useState(String(store.supplierLeadTimeDays || 10));
  const [countChannel, setCountChannel] = useState<"pwa" | "sms">(
    session?.roleConfig?.offlinePref === "sms" ? "sms" : "pwa"
  );
  const [typoSuggestion, setTypoSuggestion] = useState<number | null>(null);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  // Free-text SMS / Field Note staged draft parser (Groq + deterministic fallback)
  const [smsNote, setSmsNote] = useState("");
  const [smsParsing, setSmsParsing] = useState(false);
  const [smsSource, setSmsSource] = useState<string>("");
  const [smsParseError, setSmsParseError] = useState("");
  const [smsDrafts, setSmsDrafts] = useState<
    { commodityName: string; suggestedQty: number; confidence: string; notes: string }[]
  >([]);

  const handleParseSmsNote = async () => {
    const clean = smsNote.trim();
    if (!clean) return;
    setSmsParsing(true);
    setSmsDrafts([]);
    setSmsSource("");
    setSmsParseError("");

    // PWA is a reporting preference, not proof that the device is offline.
    // AI parsing must use the server; never guess a medicine from the first catalogue item.
    if (isOffline || !navigator.onLine) {
      setSmsParseError("AI medicine recognition needs an internet connection. Switch the dashboard to Synced, then parse again. You can still select the medicine and enter the count manually while offline.");
      setSmsParsing(false);
      return;
    }

    try {
      const res = await fetch("/api/magani/groq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "parse_sms",
          text: clean,
          catalogNames: supplierCatalog.map((c) => c.name),
        }),
      });
      const responseText = await res.text();
      let data: {
        ok?: boolean;
        source?: string;
        error?: string;
        drafts?: { commodityName: string; suggestedQty: number; confidence: string; notes: string }[];
      };
      try {
        data = JSON.parse(responseText) as typeof data;
      } catch {
        const isHtml = /<!doctype html|<html|<head|<body/i.test(responseText);
        throw new Error(
          isHtml
            ? `The stock-count AI endpoint returned a web page instead of JSON (HTTP ${res.status}). The API route may still be deploying; refresh and try again.`
            : `The stock-count AI service returned an invalid response (HTTP ${res.status}). Please try again.`
        );
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `The medicine note could not be parsed (HTTP ${res.status}).`);
      }
      const drafts = Array.isArray(data.drafts) ? data.drafts : [];
      setSmsDrafts(drafts);
      setSmsSource(data.source ?? "unknown");
      if (drafts.length === 0) {
        setSmsParseError(
          data.source === "fallback"
            ? "AI parsing is unavailable right now. Check the Groq API configuration and try again. No medicine was guessed."
            : "I could not confidently match a medicine and quantity from that note to this supplier catalogue. Please rewrite the note or select the medicine manually."
        );
      }
    } catch (err) {
      setSmsParseError(err instanceof Error ? err.message : "Could not reach the medicine AI service.");
    } finally {
      setSmsParsing(false);
    }
  };

  // Request Medicine from Supplier Modal
  const [showReorderModal, setShowReorderModal] = useState(false);
  const [reorderCatalogId, setReorderCatalogId] = useState<string>("");
  const [reorderQty, setReorderQty] = useState("50");

  const fetchSupplierCatalog = async () => {
    setCatalogLoading(true);
    try {
      // Only fetch medicines from suppliers this clinic has an active signed contract with
      const res = await fetch(`/api/catalog?clinicOrgCode=${encodeURIComponent(orgId)}`);
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; items?: SupplierCatalogOption[] };
        if (data.ok && data.items) {
          setSupplierCatalog(data.items);
          if (data.items.length > 0) {
            setSelectedCatalogId((prev) => prev || String(data.items![0].id));
            setCountDrug((prev) => prev || data.items![0].name);
            setCountCategory((prev) => prev || data.items![0].category);
            setReorderCatalogId((prev) => prev || String(data.items![0].id));
          } else {
            setSelectedCatalogId("");
            setReorderCatalogId("");
          }
        }
      }
    } catch {
      // ignore fetch error
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    void store.refreshFromApi(orgId, undefined);
    void fetchSupplierCatalog();
    const timer = window.setInterval(() => {
      void store.refreshFromApi(orgId, undefined);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [orgId, store.refreshFromApi]);

  useEffect(() => {
    setLeadTimeInput(String(store.supplierLeadTimeDays));
  }, [store.supplierLeadTimeDays]);

  // Surplus / Incoming Note Modal
  const [quickModal, setQuickModal] = useState<"incoming" | "surplus" | null>(null);
  const [quickNote, setQuickNote] = useState("");

  const filteredAlerts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? alerts
      : alerts.filter(
          (a) =>
            a.drugName.toLowerCase().includes(q) ||
            a.category.toLowerCase().includes(q) ||
            a.status.toLowerCase().includes(q)
        );
    return showAllAlerts ? list : list.slice(0, 4);
  }, [alerts, searchQuery, showAllAlerts]);

  const criticalCount = alerts.filter((a) => a.status === "critical").length;
  const watchCount = alerts.filter((a) => a.status === "watch").length;
  const healthyCount = alerts.filter((a) => a.status === "healthy").length;
  const unknownCount = alerts.filter((a) => a.status === "unknown").length;
  const pendingTransfersCount = transfers.filter((t) => t.approvalStatus === "Pending").length;
  const avgDays =
    alerts.length > 0
      ? Math.round(alerts.reduce((acc, a) => acc + a.daysRemaining, 0) / alerts.length)
      : 0;

  const healthyPct =
    alerts.length > 0 ? Math.round((healthyCount / alerts.length) * 100) : 0;

  // Dynamic category bars from real logged items
  const bars = useMemo(() => {
    return CATEGORIES.map((cat, idx) => {
      const items = alerts.filter((a) => a.category === cat);
      const avgCatDays =
        items.length > 0
          ? Math.min(40, Math.round(items.reduce((s, i) => s + i.daysRemaining, 0) / items.length))
          : 0;
      const catHealthy =
        items.length > 0
          ? Math.round((items.filter((i) => i.status === "healthy").length / items.length) * 100)
          : 0;
      return {
        label: cat,
        packs: avgCatDays,
        tone: (idx % 2 === 0 ? "sage" : "olive") as "sage" | "olive",
        healthyPct: catHealthy,
      };
    });
  }, [alerts]);

  // Dynamic donut arcs (circumference = 2 * pi * 52 ≈ 326.7)
  const C = 327;
  const totalItems = alerts.length;
  const healthyArc = totalItems > 0 ? (healthyCount / totalItems) * C : 0;
  const watchArc = totalItems > 0 ? (watchCount / totalItems) * C : 0;
  const criticalArc = totalItems > 0 ? (criticalCount / totalItems) * C : 0;

  const handleApproveTransfer = async (id: string) => {
    await store.approvePeerTransfer(id);
  };

  const handleRequestAlertTransfer = async (alert: (typeof alerts)[number]) => {
    const matched = supplierCatalog.find(
      (c) => c.name.toLowerCase() === alert.drugName.toLowerCase()
    );
    const reqUnits = Math.max(20, alert.dailyBurn * alert.leadTimeDays);
    if (matched) {
      await store.createSupplierReorder({
        facilityOrgCode: orgId,
        facilityName,
        supplierOrgCode: matched.supplier_org_code,
        supplierName: matched.supplier_name,
        commodity: alert.drugName,
        batchId: matched.sku,
        requestedUnits: reqUnits,
        depotAvailable: matched.depot_stock,
        unitLabel: matched.unit,
        facilityDsr: alert.daysRemaining,
        status: alert.status === "healthy" || alert.status === "unknown" ? "watch" : alert.status,
        category: alert.category,
      });
    }
    await store.requestPeerTransfer({
      cluster: session?.country === "nigeria" ? "Nigeria — Rural LGA Cluster" : "Kenya — Tana River Cluster",
      receivingClinicCode: orgId,
      receivingClinic: facilityName,
      donorClinic: session?.roleConfig?.nearestHub || "Nearest Sub-County Hub",
      commodity: alert.drugName,
      packsCount: reqUnits,
      dsrDays: alert.daysRemaining,
      travelLabel: session?.roleConfig?.hubTravelMins
        ? `${session.roleConfig.hubTravelMins} min from ${session.roleConfig.nearestHub || "Hub"}`
        : "20 min transfer ready",
      status: alert.status === "healthy" || alert.status === "unknown" ? "watch" : alert.status,
    });
    setSelectedAlert(null);
  };

  const handleReorderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosen = supplierCatalog.find((c) => String(c.id) === reorderCatalogId);
    const qty = Math.max(1, Number(reorderQty) || 1);
    if (!chosen) return;
    const existing = alerts.find(
      (a) => a.drugName.toLowerCase() === chosen.name.toLowerCase()
    );
    await store.createSupplierReorder({
      facilityOrgCode: orgId,
      facilityName,
      supplierOrgCode: chosen.supplier_org_code,
      supplierName: chosen.supplier_name,
      commodity: chosen.name,
      batchId: chosen.sku,
      requestedUnits: qty,
      depotAvailable: chosen.depot_stock,
      unitLabel: chosen.unit,
      facilityDsr: existing?.daysRemaining ?? 0,
      status: existing?.status === "healthy" || existing?.status === "unknown" ? "watch" : existing?.status ?? "critical",
      category: chosen.category,
    });
    setShowReorderModal(false);
  };

  const handleCountSubmit = async (
    e: React.FormEvent,
    overrideValue?: number,
    flagForReview = false
  ) => {
    e.preventDefault();
    const drugName = countDrug.trim();
    const numeric = overrideValue ?? Number(countInput);
    const burn = Math.max(1, Number(dailyBurnInput) || 1);
    const lead = Math.max(1, Number(leadTimeInput) || 10);
    if (!drugName || !Number.isFinite(numeric) || numeric < 0) return;

    const existing = alerts.find(
      (a) => a.drugName.toLowerCase() === drugName.toLowerCase()
    );
    const isTypoTriggered =
      Boolean(existing) &&
      existing!.currentPacks > 0 &&
      ((numeric > 0 && numeric <= existing!.currentPacks / 8) ||
        numeric >= existing!.currentPacks * 5);

    if (existing && overrideValue === undefined && !flagForReview && isTypoTriggered) {
      const suggested =
        numeric <= existing.currentPacks / 8
          ? numeric * 10
          : Math.round(numeric / 10);
      setTypoSuggestion(suggested);
      return;
    }

    const chosenCatalog = supplierCatalog.find((c) => String(c.id) === selectedCatalogId);

    await store.logClinicStockCount({
      facilityOrgCode: orgId,
      facilityName,
      drugName,
      category: countCategory,
      packs: numeric,
      dailyBurn: burn,
      leadTimeDays: lead,
      peerMatch: session?.roleConfig?.nearestHub
        ? `${session.roleConfig.nearestHub} (${session.roleConfig.hubTravelMins ?? 20} min)`
        : "No peer hub linked",
      channel: countChannel,
      offlineQueued: isOffline,
      typoFlagged: flagForReview || isTypoTriggered,
      flagAsUnknown: flagForReview,
      reportedPacks: numeric,
      suggestedPacks: typoSuggestion ?? existing?.currentPacks,
      typoDetail:
        flagForReview || isTypoTriggered
          ? `Entered ${numeric} packs of ${drugName} (usual baseline ~${existing?.currentPacks ?? 0} packs).`
          : undefined,
      supplierOrgCode: chosenCatalog?.supplier_org_code,
    });

    setTypoSuggestion(null);
    setCountDrug("");
    setCountInput("");
    setShowCountModal(false);
  };

  const handleToggleOffline = async () => {
    const nextOffline = !isOffline;
    setIsOffline(nextOffline);
    if (!nextOffline) {
      await store.syncOfflineQueue(orgId);
      await store.refreshFromApi(orgId, undefined);
    }
  };

  const handleSignContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractTarget) return;
    await store.signSupplierContract({
      clinicOrgCode: orgId,
      clinicName: facilityName,
      supplierOrgCode: contractTarget.org_code,
      supplierName: contractTarget.name,
      signedBy: contractSigner.trim() || facilityName,
    });
    setContractTarget(null);
    await fetchSupplierCatalog();
  };

  const handleTerminateContract = async (contractId: string) => {
    const reason = window.prompt("Why is the clinic terminating this supplier relationship? (At least 8 characters)");
    if (reason === null) return;
    if (reason.trim().length < 8) { window.alert("Please provide a clear termination reason (at least 8 characters)."); return; }
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/terminate`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || `Termination failed (HTTP ${response.status}).`);
      await store.refreshFromApi(orgId, undefined);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Could not terminate this contract.");
    }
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
              onClick={() => setActiveTab("dashboard")}
              title="Return to dashboard overview"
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

            <nav className="dash-nav-links" aria-label="Dashboard navigation">
              {(
                [
                  { id: "dashboard", label: "Dashboard" },
                  { id: "inventory", label: "Inventory Logs" },
                  { id: "patient-continuity", label: "Patient Continuity" },
                  { id: "capacity", label: "Capacity Monitoring" },
                  { id: "efficiency", label: "Resource Efficiency" },
                  { id: "transfers", label: "Transfer Request" },
                  { id: "suppliers", label: "Suppliers" },
                ] as { id: DashTab; label: string }[]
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
            <GlobalSearch role="clinic" orgCode={orgId} />
            <div className="dash-notification-wrap">
              <button
                type="button"
                className="dash-icon-btn"
                aria-label="Open notifications"
                aria-expanded={notificationsOpen}
                onClick={() => setNotificationsOpen((open) => !open)}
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
              {(criticalCount + watchCount + pendingTransfersCount) > 0 && (
                <span className="dash-bell-count" aria-label={`${criticalCount + watchCount + pendingTransfersCount} notifications`}>
                  {criticalCount + watchCount + pendingTransfersCount > 9 ? "9+" : criticalCount + watchCount + pendingTransfersCount}
                </span>
              )}
              </button>
              {notificationsOpen && (
                <section className="dash-notification-panel" aria-label="Notifications">
                  <div className="dash-notification-head">
                    <div>
                      <strong>Notifications</strong>
                      <span>{criticalCount + watchCount + pendingTransfersCount} items need attention</span>
                    </div>
                    <button type="button" onClick={() => setNotificationsOpen(false)} aria-label="Close notifications">×</button>
                  </div>
                  <div className="dash-notification-list">
                    {alerts.filter((item) => item.status === "critical" || item.status === "watch" || item.status === "unknown").slice(0, 8).map((item) => (
                      <button key={item.id} type="button" className="dash-notification-item" onClick={() => { setSelectedAlert(item); setNotificationsOpen(false); }}>
                        <span className={`dash-notification-mark ${item.status}`}>{item.status === "critical" ? "!" : item.status === "watch" ? "•" : "?"}</span>
                        <span className="dash-notification-copy">
                          <strong>{item.drugName}</strong>
                          <span>{item.status === "critical" ? "Critical stock level" : item.status === "watch" ? "Stock running low" : "Stock status needs review"} · {item.daysRemaining} days remaining</span>
                        </span>
                        <span className="dash-notification-chevron">›</span>
                      </button>
                    ))}
                    {transfers.filter((item) => item.approvalStatus === "Pending").slice(0, 4).map((item) => (
                      <button key={item.id} type="button" className="dash-notification-item" onClick={() => { setActiveTab("transfers"); setNotificationsOpen(false); }}>
                        <span className="dash-notification-mark transfer">↗</span>
                        <span className="dash-notification-copy">
                          <strong>Transfer request pending</strong>
                          <span>{item.commodity} · {item.packsCount} packs requested</span>
                        </span>
                        <span className="dash-notification-chevron">›</span>
                      </button>
                    ))}
                    {criticalCount + watchCount + pendingTransfersCount === 0 && (
                      <div className="dash-notification-empty">
                        <span>✓</span>
                        <strong>You're all caught up</strong>
                        <small>No new stock alerts or pending transfers.</small>
                      </div>
                    )}
                  </div>
                  <div className="dash-notification-foot">Live facility alerts · Updated with dashboard data</div>
                </section>
              )}
            </div>

            <button
              type="button"
              className="dash-avatar-btn"
              onClick={onSignOut}
              title="Sign out to Auth"
            >
              <span className="dash-avatar-circle">{facilityName.slice(0, 2).toUpperCase()}</span>
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="dash-container dash-main">
        {/* 2. GREETING & STATUS HEADER */}
        <section className="dash-greeting-row">
          <div>
            <h1 className="dash-greeting-title">Good morning, {facilityName}!</h1>
            {jurisdiction && <p className="dash-greeting-jurisdiction">{jurisdiction}</p>}
            <div className="dash-greeting-sub-row">
              <p className="dash-greeting-sub">
                Here is your facility stock and early-warning overview for today.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className={`dash-offline-btn ${isOffline ? "" : "is-synced"}`}
              onClick={() => {
                void handleToggleOffline();
              }}
              aria-pressed={isOffline}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                {isOffline ? (
                  <>
                    <path d="M2 5.5a9 9 0 0112 0M4.5 8.5a5.5 5.5 0 017 0M8 12.5h.01" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                    <path d="M2 2l12 12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </>
                ) : (
                  <path d="M3 8.5l3.2 3.2L13 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                )}
              </svg>
              <span>
                {isOffline
                  ? `Offline • ${offlineQueuedCount} waiting to sync`
                  : "Synced"}
              </span>
            </button>
            {offlineQueuedCount > 0 && (
              <button
                type="button"
                className="btn-dark-pill"
                onClick={() => {
                  setIsOffline(false);
                  void store.syncOfflineQueue(orgId).then(() => store.refreshFromApi(orgId, undefined));
                }}
              >
                Sync Now ({offlineQueuedCount})
              </button>
            )}
          </div>
        </section>

        {activeTab === "dashboard" && (
          <>
            {/* 3. TOP KPI STRIP (5 CARDS ACROSS) */}
            <section className="dash-kpi-grid" aria-label="Facility KPIs">
              {/* Featured Olive Card */}
              <div className="dash-kpi-featured">
                <div className="dash-kpi-featured-left">
                  <span className="dash-kpi-eyebrow">TODAY</span>
                  <div className="dash-kpi-hero-num">{totalItems}</div>
                  <div className="dash-kpi-hero-label">Tracer Items</div>
                  <button
                    type="button"
                    className="dash-kpi-cta"
                    onClick={() => setActiveTab("inventory")}
                  >
                    View Inventory &rarr;
                  </button>
                </div>

                <svg width="108" height="86" viewBox="0 0 110 90" fill="none" aria-hidden="true">
                  <rect x="14" y="10" width="46" height="64" rx="8" fill="#5A6C56" stroke="rgba(255,255,255,0.22)" />
                  <circle cx="28" cy="24" r="5" fill="#DCE4D8" />
                  <circle cx="46" cy="24" r="5" fill="#DCE4D8" />
                  <circle cx="28" cy="40" r="5" fill="#DCE4D8" />
                  <circle cx="46" cy="40" r="5" fill="#DCE4D8" />
                  <circle cx="28" cy="56" r="5" fill="#DCE4D8" />
                  <circle cx="46" cy="56" r="5" fill="#DCE4D8" />
                  <rect x="48" y="34" width="50" height="44" rx="7" fill="#F5F4EF" />
                  <rect x="55" y="42" width="24" height="6" rx="2" fill="#2C3A2B" />
                  <rect x="55" y="53" width="34" height="4" rx="2" fill="#BCCCB6" />
                  <rect x="55" y="61" width="26" height="4" rx="2" fill="#BCCCB6" />
                </svg>
              </div>

              {/* Card 2: Critical Risk */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-red" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <path d="M8 2.2L14 13H2L8 2.2z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
                      <path d="M8 6v3.2M8 11.2v.4" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Critical Risk (&lt;14d)</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">{criticalCount}</div>
                    <span className="dash-kpi-trend is-red">&#8599; Meds</span>
                  </div>
                </div>
              </div>

              {/* Card 3: Days of Stock */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-amber" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <rect x="2.5" y="3.5" width="11" height="10" rx="2" stroke="currentColor" strokeWidth="1.3" />
                      <path d="M5.5 2v2.5M10.5 2v2.5M2.5 6.5h11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Days of Stock</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">
                      {avgDays}<span className="dash-kpi-unit">Days avg</span>
                    </div>
                    <span className="dash-kpi-trend is-amber">
                      {totalItems === 0 ? "No logs yet" : criticalCount > 0 ? "⚠ Action needed" : "✓ On track"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 4: Pending Transfers */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-sage" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <rect x="2" y="3.5" width="12" height="9" rx="2" stroke="currentColor" strokeWidth="1.3" />
                      <path d="M2.5 4.5L8 9l5.5-4.5" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Pending Transfers</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">{pendingTransfersCount}</div>
                    <span className="dash-kpi-trend is-sage">&#8599; Inbox</span>
                  </div>
                </div>
              </div>

              {/* Card 5: Estimated Waste */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-sage" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <path d="M13 4.5C9.5 4.5 6 6.5 4.5 11.5c3.5 0 7-2 8.5-7z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                      <path d="M4.5 11.5L3 13.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Estimated Waste</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">
                      0.0<span className="dash-kpi-unit">kg</span>
                    </div>
                    <span className="dash-kpi-trend is-sage">Logged</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 4. MAIN ANALYTICAL & ALERT GRID (3-COLUMN ROW) */}
            <section className="dash-mid-grid">
              {/* Left: Critical & Watch Alert List */}
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Critical &amp; Watch Alert List</h2>
                  {alerts.length > 0 && (
                    <button
                      type="button"
                      className="dash-pill-btn"
                      onClick={() => setShowAllAlerts((v) => !v)}
                    >
                      {showAllAlerts ? "Show top" : "View all"}
                    </button>
                  )}
                </div>

                {filteredAlerts.length === 0 ? (
                  <div style={{ padding: "24px 8px", textAlign: "center", color: "#6b7268", fontSize: "0.84rem" }}>
                    <p style={{ margin: "0 0 12px" }}>No tracer medicines logged yet for {facilityName}.</p>
                    <button
                      type="button"
                      className="btn-dark-pill"
                      onClick={() => setShowCountModal(true)}
                    >
                      + Log Weekly Count
                    </button>
                  </div>
                ) : (
                  <div className="dash-alert-list">
                    {filteredAlerts.map((alert) => (
                      <button
                        key={alert.id}
                        type="button"
                        className="dash-alert-row"
                        onClick={() => setSelectedAlert(alert)}
                      >
                        <span className="dash-alert-time">{alert.time}</span>
                        <span className={`dash-alert-dot ${alert.status}`} aria-hidden="true" />
                        <span className="dash-alert-med-icon" aria-hidden="true">
                          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                            <rect x="4" y="2" width="8" height="12" rx="4" stroke="currentColor" strokeWidth="1.3" />
                            <path d="M4 8h8" stroke="currentColor" strokeWidth="1.3" />
                          </svg>
                        </span>
                        <span className="dash-alert-info">
                          <span className="dash-alert-name">{alert.drugName}</span>
                          <span className="dash-alert-qty">Quantity: {alert.currentPacks} packs</span>
                        </span>
                        <span className="dash-alert-status-col">
                          <span className={`dash-status-pill ${alert.status}`}>
                            <span aria-hidden="true">
                              {alert.status === "critical"
                                ? "!"
                                : alert.status === "watch"
                                  ? "•"
                                  : alert.status === "unknown"
                                    ? "?"
                                    : "✓"}
                            </span>
                            {alert.status === "critical"
                              ? "Critical"
                              : alert.status === "watch"
                                ? "Watch"
                                : alert.status === "unknown"
                                  ? "Unknown"
                                  : "Healthy"}
                          </span>
                          <span className="dash-alert-context">
                            {alert.daysRemaining}d left · Lead {alert.leadTimeDays}d
                          </span>
                        </span>
                        <span className="dash-more-dots" aria-hidden="true">&#8942;</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Center: Inventory Health Bar Chart */}
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Inventory Health</h2>
                  <select
                    className="dash-select-pill"
                    aria-label="Select time range"
                    value={range}
                    onChange={(e) => setRange(e.target.value as RangeKey)}
                  >
                    <option value="This week">This week</option>
                    <option value="Last 30 days">Last 30 days</option>
                    <option value="This quarter">This quarter</option>
                  </select>
                </div>

                <div className="dash-chart-wrap">
                  <div className="dash-bars-area">
                    <div className="dash-y-axis" aria-hidden="true">
                      <span>40</span>
                      <span>30</span>
                      <span>20</span>
                      <span>10</span>
                      <span>0</span>
                    </div>
                    {bars.map((bar) => {
                      const heightPct = Math.round((bar.packs / 42) * 100);
                      return (
                        <div
                          key={bar.label}
                          className="dash-bar-col"
                          onMouseEnter={() => setHoveredBar(bar.label)}
                          onMouseLeave={() => setHoveredBar(null)}
                        >
                          {hoveredBar === bar.label && (
                            <span className="dash-bar-tooltip">
                              {bar.packs}d avg · {bar.healthyPct}% OK
                            </span>
                          )}
                          <div
                            className={`dash-bar ${bar.tone}`}
                            style={{ height: `${heightPct}%` }}
                            role="img"
                            aria-label={`${bar.label}: ${bar.packs} days stock`}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="dash-x-labels">
                    <span />
                    {bars.map((b) => (
                      <span key={b.label}>{b.label}</span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: Stock Status Tracker Donut */}
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Stock Status Tracker</h2>
                </div>

                <div className="dash-donut-wrap">
                  <div className="dash-donut-svg-box">
                    <svg width="136" height="136" viewBox="0 0 136 136" aria-label="Stock Availability">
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
                    </svg>
                    <div className="dash-donut-center">
                      <span className="dash-donut-pct">{healthyPct}%</span>
                      <span className="dash-donut-sub">Healthy</span>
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

            {/* 5. BOTTOM ROW: RECENT ACTIVITY & QUICK ACTIONS */}
            <section className="dash-bottom-grid">
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Recent activity</h2>
                </div>
                {activities.length === 0 ? (
                  <p style={{ margin: "12px 0", fontSize: "0.82rem", color: "#6b7268" }}>
                    No activity recorded yet.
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
                    onClick={() => setShowCountModal(true)}
                  >
                    <span className="dash-action-icon" aria-hidden="true">+</span>
                    <span>Log Weekly Count</span>
                  </button>
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={() => setQuickModal("incoming")}
                  >
                    <span className="dash-action-icon" aria-hidden="true">&#8627;</span>
                    <span>Incoming Transfer Note</span>
                  </button>
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={() => setQuickModal("surplus")}
                  >
                    <span className="dash-action-icon" aria-hidden="true">&#8644;</span>
                    <span>Redistribute Surplus</span>
                  </button>
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={() => setActiveTab("suppliers")}
                  >
                    <span className="dash-action-icon" aria-hidden="true">&#8599;</span>
                    <span>Contact Supplier</span>
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === "patient-continuity" && <PatientContinuityModule facilityName={facilityName} />}
        {activeTab === "capacity" && <CapacityMonitoringModule session={session} />}
        {activeTab === "efficiency" && <ResourceEfficiencyModule session={session} />}

        {activeTab === "inventory" && (
          <section className="dash-table-card">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Facility Inventory Logs</h2>
              <button
                type="button"
                className="btn-dark-pill"
                onClick={() => setShowCountModal(true)}
              >
                + Log Weekly Count
              </button>
            </div>
            {alerts.length === 0 ? (
              <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>
                No inventory counts logged yet. Click <strong>+ Log Weekly Count</strong> to record your first medicine stock.
              </p>
            ) : (
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Category</th>
                    <th>Stock On Hand</th>
                    <th>Days Remaining</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAlerts.map((item) => (
                    <tr key={item.id}>
                      <td><strong>{item.drugName}</strong></td>
                      <td>{item.category}</td>
                      <td>{item.currentPacks} packs</td>
                      <td>{item.daysRemaining} days</td>
                      <td>
                        <span className={`dash-status-pill ${item.status}`}>
                          {item.status === "critical" ? "Critical" : item.status === "watch" ? "Watch" : "Healthy"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {activeTab === "transfers" && (
          <>
            <section className="dash-table-card" style={{ marginBottom: "18px" }}>
              <div className="dash-panel-head">
                <h2 className="dash-panel-title">Peer-Clinic Transfers</h2>
                <button
                  type="button"
                  className="btn-dark-pill"
                  onClick={() => {
                    void fetchSupplierCatalog();
                    setShowReorderModal(true);
                  }}
                >
                  + Request Medicine
                </button>
              </div>
              {transfers.length === 0 ? (
                <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>
                  No peer-clinic transfer requests in your inbox.
                </p>
              ) : (
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th>Donor Facility</th>
                      <th>Route / ETA</th>
                      <th>Quantity</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transfers.map((tr) => (
                      <tr key={tr.id}>
                        <td><strong>{tr.commodity}</strong></td>
                        <td>{tr.donorClinic}</td>
                        <td>{tr.travelLabel}</td>
                        <td>{tr.transferUnits}</td>
                        <td>
                          {tr.approvalStatus === "Pending" ? (
                            <button
                              type="button"
                              className="dash-pill-btn"
                              onClick={() => {
                                void handleApproveTransfer(tr.id);
                              }}
                            >
                              Approve Transfer
                            </button>
                          ) : (
                            <span className="dash-status-pill healthy">✓ Approved</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="dash-table-card">
              <div className="dash-panel-head">
                <h2 className="dash-panel-title">Supplier Reorder Status</h2>
              </div>
              {clinicOrders.length === 0 ? (
                <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>
                  No supplier reorders submitted yet. Sign a contract under Suppliers, then click + Request Medicine.
                </p>
              ) : (
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th>Supplier</th>
                      <th>Requested</th>
                      <th>Dispatch Window</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clinicOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td><strong>{ord.commodity}</strong></td>
                        <td>{ord.supplierName || ord.supplierOrgCode}</td>
                        <td>{ord.requestedUnits} {ord.unitLabel}</td>
                        <td>{ord.dispatchWindow}</td>
                        <td>
                          <span className={`dash-status-pill ${ord.dispatched ? "healthy" : ord.status}`}>
                            {ord.dispatched ? "✓ Dispatched" : ord.status === "critical" ? "! Critical" : "• Queued"}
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

        {activeTab === "suppliers" && (
          <>
          <SupplierDirectory
            suppliers={store.suppliersDirectory}
            directoryError={store.suppliersDirectoryError}
            contractedSupplierCodes={activeClinicContracts.map((contract) => contract.supplierOrgCode)}
            reviewEligibleSupplierCodes={Array.from(new Set([...activeClinicContracts.map((contract) => contract.supplierOrgCode), ...clinicOrders.map((order) => order.supplierOrgCode)]))}
            onSignContract={(supplier) => setContractTarget(supplier)}
            onRefresh={() => { void store.refreshFromApi(orgId, undefined); }}
          />
          <section className="dash-table-card" style={{ marginTop: 18 }}>
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Supplier Contract Status</h2>
              <button type="button" className="dash-pill-btn" onClick={() => void store.refreshFromApi(orgId, undefined)}>Refresh</button>
            </div>
            {clinicContracts.length === 0 ? (
              <p style={{ padding: "16px 0", fontSize: "0.84rem", color: "#6b7268" }}>No supplier agreements have been created yet.</p>
            ) : (
              <table className="dash-table">
                <thead><tr><th>Supplier</th><th>Clinic Signatory</th><th>Supplier Signatory</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  {clinicContracts.map((contract) => (
                    <tr key={contract.id}>
                      <td><strong>{contract.supplierName}</strong><div style={{ color: "#6b7268", fontSize: "0.76rem" }}>{contract.supplierOrgCode}</div></td>
                      <td>{contract.clinicSignedBy || contract.signedBy || "—"}</td>
                      <td>{contract.supplierSignedBy || "Awaiting supplier"}</td>
                      <td>
                        <span className={`dash-status-pill ${contract.status === "Active" ? "healthy" : "watch"}`}>{contract.status === "Active" ? "✓ Fully signed" : contract.status === "Terminated" ? "Terminated" : "Awaiting supplier signature"}</span>
                        {contract.status === "Terminated" && <div style={{ color: "#70483b", fontSize: "0.78rem", marginTop: 4 }}>By {contract.terminatedByName || contract.terminatedByRole}: {contract.terminationReason}</div>}
                      </td>
                      <td>{contract.status === "Active" || contract.status === "Pending Supplier Signature" ? <button type="button" className="dash-pill-btn" style={{ color: "#9b3d2f" }} onClick={() => void handleTerminateContract(contract.id)}>Terminate</button> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          </>
        )}
      </main>

      {/* FOOTER */}
      <footer className="dash-footer-note">
        In partnership with sub-county &amp; LGA health authorities.
      </footer>

      {/* ALERT DETAIL DRAWER */}
      {selectedAlert && (
        <div
          className="dash-drawer-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedAlert(null);
          }}
        >
          <aside className="dash-drawer" role="dialog" aria-modal="true" aria-label="Alert details">
            <div className="dash-panel-head">
              <span className={`dash-status-pill ${selectedAlert.status}`}>
                {selectedAlert.status === "critical" ? "! Critical" : selectedAlert.status === "watch" ? "• Watch" : "✓ Healthy"}
              </span>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setSelectedAlert(null)}
              >
                Close
              </button>
            </div>
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>{selectedAlert.drugName}</h2>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "#5a6156", lineHeight: 1.5 }}>
              {selectedAlert.status === "critical"
                ? `${selectedAlert.daysRemaining} days of stock remaining is below the ${selectedAlert.leadTimeDays}-day resupply lead time.`
                : selectedAlert.status === "watch"
                  ? `${selectedAlert.daysRemaining} days remaining is approaching the 14-day early-warning threshold.`
                  : `${selectedAlert.daysRemaining} days of stock remaining is above the 14-day threshold.`}
            </p>
            <div className="dash-table-card" style={{ padding: "14px 16px" }}>
              <div className="dash-legend-row">
                <span>Current Stock</span>
                <strong className="dash-legend-count">{selectedAlert.currentPacks} packs</strong>
              </div>
              <div className="dash-legend-row">
                <span>Daily Consumption</span>
                <strong className="dash-legend-count">{selectedAlert.dailyBurn} / day</strong>
              </div>
              <div className="dash-legend-row">
                <span>Days Remaining</span>
                <strong className="dash-legend-count">{selectedAlert.daysRemaining} days</strong>
              </div>
              <div className="dash-legend-row">
                <span>Nearest Supply Hub</span>
                <strong className="dash-legend-count">{selectedAlert.peerMatch}</strong>
              </div>
            </div>
            <button
              type="button"
              className="btn-dark-pill"
              onClick={() => handleRequestAlertTransfer(selectedAlert)}
            >
              Request Peer-Clinic Transfer
            </button>
          </aside>
        </div>
      )}

      {/* LOG WEEKLY COUNT MODAL */}
      {showCountModal && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowCountModal(false);
              setTypoSuggestion(null);
            }
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Log Weekly Count">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Log Weekly Stock Count</h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => {
                  setShowCountModal(false);
                  setTypoSuggestion(null);
                }}
              >
                Close
              </button>
            </div>

            <form
              onSubmit={(e) => handleCountSubmit(e)}
              style={{ display: "flex", flexDirection: "column", gap: "12px" }}
            >
              {/* Free-Text SMS / Field Note Staged Draft Parser */}
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "10px",
                  background: "#F7F6F2",
                  border: "1px solid #E5E4DF",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                <span style={{ fontSize: "0.74rem", fontWeight: 700, color: "#2C3A2B" }}>
                  Free-Text SMS / Field Note (EN / SW / HA or STK Code)
                </span>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input
                    type="text"
                    className="auth-input"
                    placeholder="e.g. STK AL6 12 or 'Baki pakiti 25 za ALu leo'"
                    value={smsNote}
                    onChange={(e) => setSmsNote(e.target.value)}
                  />
                  <button
                    type="button"
                    className="dash-pill-btn"
                    onClick={() => {
                      void handleParseSmsNote();
                    }}
                    disabled={smsParsing || !smsNote.trim()}
                  >
                    {smsParsing ? "Parsing..." : "Parse Draft"}
                  </button>
                </div>
                {smsParseError && (
                  <div role="alert" style={{ fontSize: "0.72rem", color: "#9A3D32" }}>{smsParseError}</div>
                )}
                {smsDrafts.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <span style={{ fontSize: "0.7rem", color: "#5a6156", fontWeight: 600 }}>
                      Staged Draft ({smsSource}) — confirm before saving:
                    </span>
                    {smsDrafts.map((d, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px",
                          padding: "8px 10px",
                          background: "#FFFFFF",
                          borderRadius: "8px",
                          border: "1px solid #E5E4DF",
                          fontSize: "0.75rem",
                        }}
                      >
                        <div>
                          <strong>{d.commodityName}</strong>: {d.suggestedQty} packs ({d.confidence})
                          <div style={{ fontSize: "0.68rem", color: "#6b7268" }}>{d.notes}</div>
                        </div>
                        <button
                          type="button"
                          className="btn-dark-pill"
                          onClick={() => {
                            const normalize = (value: string) =>
                              value.toLowerCase().replace(/[^a-z0-9]/g, "");
                            const match = supplierCatalog.find(
                              (c) => normalize(c.name) === normalize(d.commodityName)
                            );
                            if (!match) {
                              setSmsParseError("This medicine is not an exact match in your supplier catalogue. Select it manually instead.");
                              return;
                            }
                            setSelectedCatalogId(String(match.id));
                            setCountDrug(match.name);
                            setCountCategory(match.category);
                            setCountInput(String(d.suggestedQty));
                            setCountChannel("sms");
                            setTypoSuggestion(null);
                          }}
                        >
                          Apply Draft
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Select Medicine (from Supplier Catalog)
                </span>
                <button
                  type="button"
                  className="dash-pill-btn"
                  onClick={() => {
                    void fetchSupplierCatalog();
                  }}
                >
                  {catalogLoading ? "Refreshing..." : "Refresh List"}
                </button>
              </div>

              {supplierCatalog.length === 0 ? (
                <div
                  style={{
                    padding: "12px",
                    borderRadius: "10px",
                    background: "#F7F6F2",
                    border: "1px solid #E5E4DF",
                    fontSize: "0.78rem",
                    color: "#5a6156",
                  }}
                >
                  No contracted supplier medicines available yet. Go to the <strong>Suppliers</strong> tab to sign a contract with a verified supplier, then click <strong>Refresh List</strong>.
                </div>
              ) : (
                <select
                  className="auth-input auth-select"
                  required
                  value={selectedCatalogId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedCatalogId(id);
                    const found = supplierCatalog.find((c) => String(c.id) === id);
                    if (found) {
                      setCountDrug(found.name);
                      setCountCategory(found.category);
                    }
                    setTypoSuggestion(null);
                  }}
                >
                  {supplierCatalog.map((item) => (
                    <option key={item.id} value={String(item.id)}>
                      {item.name} ({item.category}) — {item.supplier_name}
                    </option>
                  ))}
                </select>
              )}

              <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                Packs Counted Today
                <input
                  type="number"
                  min={0}
                  required
                  className="auth-input"
                  style={{ marginTop: "6px" }}
                  placeholder="e.g. 120"
                  value={countInput}
                  onChange={(e) => {
                    setCountInput(e.target.value);
                    setTypoSuggestion(null);
                  }}
                />
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Daily Usage (packs/day)
                  <input
                    type="number"
                    min={1}
                    required
                    className="auth-input"
                    style={{ marginTop: "6px" }}
                    value={dailyBurnInput}
                    onChange={(e) => setDailyBurnInput(e.target.value)}
                  />
                </label>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Resupply Lead Time (days)
                  <input
                    type="number"
                    min={1}
                    required
                    className="auth-input"
                    style={{ marginTop: "6px" }}
                    value={leadTimeInput}
                    onChange={(e) => setLeadTimeInput(e.target.value)}
                  />
                </label>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Reporting Channel
                  <select
                    className="auth-input auth-select"
                    style={{ marginTop: "6px" }}
                    value={countChannel}
                    onChange={(e) => setCountChannel(e.target.value as "pwa" | "sms")}
                  >
                    <option value="pwa">Offline PWA</option>
                    <option value="sms">SMS Fallback</option>
                  </select>
                </label>
              </div>

              {typoSuggestion !== null && (
                <div className="dash-typo-box" role="alert">
                  <span>
                    <strong>10x Typo Check:</strong> You entered <strong>{countInput}</strong> — usual baseline is ~<strong>{typoSuggestion}</strong> packs. Did you mean <strong>{typoSuggestion}</strong>?
                  </span>
                  <div className="dash-typo-actions">
                    <button
                      type="button"
                      className="btn-dark-pill"
                      onClick={(e) => handleCountSubmit(e, typoSuggestion, false)}
                    >
                      Correct ({typoSuggestion})
                    </button>
                    <button
                      type="button"
                      className="dash-pill-btn"
                      onClick={(e) => handleCountSubmit(e, Number(countInput), false)}
                    >
                      Confirm as True
                    </button>
                    <button
                      type="button"
                      className="dash-pill-btn"
                      onClick={(e) => handleCountSubmit(e, Number(countInput), true)}
                    >
                      Flag for Review
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="btn-dark-pill"
                disabled={supplierCatalog.length === 0}
              >
                Save Count
              </button>
            </form>
          </div>
        </div>
      )}

      {/* REQUEST MEDICINE FROM SUPPLIER MODAL */}
      {showReorderModal && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowReorderModal(false);
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Request Medicine">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Request Medicine from Supplier</h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setShowReorderModal(false)}
              >
                Close
              </button>
            </div>
            {supplierCatalog.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.82rem", color: "#5a6156" }}>
                No contracted supplier medicines available yet. Go to the <strong>Suppliers</strong> tab to add and sign a contract with a supplier first.
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  void handleReorderSubmit(e);
                }}
                style={{ display: "flex", flexDirection: "column", gap: "12px" }}
              >
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Choose Medicine Wanted
                  <select
                    className="auth-input auth-select"
                    style={{ marginTop: "6px" }}
                    value={reorderCatalogId || String(supplierCatalog[0].id)}
                    onChange={(e) => setReorderCatalogId(e.target.value)}
                  >
                    {supplierCatalog.map((item) => (
                      <option key={item.id} value={String(item.id)}>
                        {item.name} — {item.depot_stock} {item.unit} avail ({item.supplier_name})
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                  Quantity Requested
                  <input
                    type="number"
                    min={1}
                    required
                    className="auth-input"
                    style={{ marginTop: "6px" }}
                    value={reorderQty}
                    onChange={(e) => setReorderQty(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn-dark-pill">
                  Submit Reorder Request
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* INCOMING / SURPLUS QUICK MODAL */}
      {quickModal && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuickModal(null);
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">
                {quickModal === "incoming"
                  ? "Incoming Transfer Note"
                  : "Redistribute Surplus Stock"}
              </h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setQuickModal(null)}
              >
                Close
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickNote.trim()) return;
                store.pushSharedActivity(
                  "clinic",
                  quickModal === "incoming"
                    ? `Incoming transfer logged (${quickNote.trim().slice(0, 24)})`
                    : `Surplus shared (${quickNote.trim().slice(0, 24)})`,
                  "transfer"
                );
                setQuickNote("");
                setQuickModal(null);
              }}
              style={{ display: "flex", flexDirection: "column", gap: "12px" }}
            >
              <input
                type="text"
                required
                className="auth-input"
                placeholder={
                  quickModal === "incoming"
                    ? "Enter incoming transfer details..."
                    : "Enter surplus stock details..."
                }
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
              />
              <button type="submit" className="btn-dark-pill">
                Confirm &amp; Log
              </button>
            </form>
          </div>
        </div>
      )}

      {/* SIGN SUPPLIER CONTRACT MODAL */}
      {contractTarget && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setContractTarget(null);
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Sign Supplier Contract">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Sign Supply Contract</h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setContractTarget(null)}
              >
                Close
              </button>
            </div>
            <p style={{ margin: "0 0 12px", fontSize: "0.82rem", color: "#5a6156", lineHeight: 1.5 }}>
              Signing an active supply agreement with <strong>{contractTarget.name}</strong> ({contractTarget.org_code}) unlocks their {contractTarget.catalog_count} catalog medicines for your facility&apos;s stock logs and reorder requests.
            </p>
            <div className="dash-table-card" style={{ padding: "12px 14px", marginBottom: "12px" }}>
              <div className="dash-legend-row">
                <span>Registry / License</span>
                <strong className="dash-legend-count">{contractTarget.registry_code || "Verified"}</strong>
              </div>
              <div className="dash-legend-row">
                <span>Location</span>
                <strong className="dash-legend-count">
                  {[contractTarget.county_state, contractTarget.sub_county_lga].filter(Boolean).join(" — ") || contractTarget.country}
                </strong>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                void handleSignContract(e);
              }}
              style={{ display: "flex", flexDirection: "column", gap: "12px" }}
            >
              <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                Authorized Facility Signatory
                <input
                  type="text"
                  required
                  className="auth-input"
                  style={{ marginTop: "6px" }}
                  placeholder="e.g. Nurse Mary O. (In-Charge)"
                  value={contractSigner}
                  onChange={(e) => setContractSigner(e.target.value)}
                />
              </label>
              <button type="submit" className="btn-dark-pill">
                Sign &amp; Activate Contract
              </button>
            </form>
          </div>
        </div>
      )}
      <button type="button" className="magani-copilot-fab" onClick={() => setCopilotOpen(true)} aria-label="Chat with Magani Copilot" title="Chat with Magani Copilot">
        <span className="magani-copilot-fab-icon" aria-hidden="true">✦</span>
        <span className="magani-copilot-fab-label">Magani</span>
        <span className="magani-copilot-fab-pulse" aria-hidden="true" />
      </button>
      <MaganiCopilotDrawer
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        onNavigate={(section) => { const allowed: DashTab[] = ["dashboard","inventory","patient-continuity","capacity","efficiency","transfers","suppliers"]; if (allowed.includes(section as DashTab)) setActiveTab(section as DashTab); setCopilotOpen(false); }}
        roleLabel={`Hospital / Clinic (${facilityName})`}
        session={session}
        dashboardContext={{
          currentSection: activeTab,
          facilityOverview: { name: facilityName, code: orgId, jurisdiction, country: session?.country },
          inventoryAlerts: alerts.slice(0, 60),
          transfers: transfers.slice(0, 40),
          supplierOrders: clinicOrders.slice(0, 40),
          activeContracts: clinicContracts,
          availableSupplierCatalogue: supplierCatalog.slice(0, 80),
          suppliersInDirectory: store.suppliersDirectory.map((supplier) => ({
            code: supplier.org_code, name: supplier.name, country: supplier.country,
            countyOrState: supplier.county_state, subCountyOrLga: supplier.sub_county_lga,
            catalogueCount: supplier.catalog_count, reviewCount: supplier.review_count ?? 0,
            averageRating: supplier.average_rating ?? null,
            alreadyContracted: clinicContracts.some((contract) => contract.supplierOrgCode === supplier.org_code),
          })),
          stockCounts: { critical: criticalCount, watch: watchCount, healthy: healthyCount, unknown: unknownCount, total: alerts.length },
          pendingTransfers: pendingTransfersCount,
          pendingAnomalies: store.anomalies.filter((item) => item.facilityOrgCode === orgId && item.status === "Pending"),
          recentFacilityActivity: activities,
        }}
      />
    </div>
  );
};
