import React, { useEffect, useMemo, useState } from "react";
import type {
  CatalogItem,
  DispatchRecord,
  ReorderQueueItem,
  SupplierActivity,
} from "../data/supplierData";
import type { MaganiSession } from "../data/sessionStore";
import "./ClinicDashboard.css";

type SupplierTab = "dashboard" | "queue" | "dispatches" | "catalog";
type RangeKey = "This week" | "Last 30 days" | "This quarter";

const CATEGORIES = ["Antimal.", "Antibio.", "Maternal", "IV Fluids", "Supplies", "Diabetes"] as const;

interface SupplierStorageState {
  queue: ReorderQueueItem[];
  dispatches: DispatchRecord[];
  catalog: CatalogItem[];
  activities: SupplierActivity[];
  avgLeadDays: number;
}

function loadSupplierState(orgId: string, defaultLeadDays: number): SupplierStorageState {
  try {
    const raw = localStorage.getItem(`magani-supplier-${orgId}`);
    if (raw) return JSON.parse(raw) as SupplierStorageState;
  } catch {
    // ignore storage errors
  }
  return {
    queue: [],
    dispatches: [],
    catalog: [],
    activities: [],
    avgLeadDays: defaultLeadDays,
  };
}

interface SupplierDashboardProps {
  session: MaganiSession | null;
  onBackHome: () => void;
  onSignOut: () => void;
}

export const SupplierDashboard: React.FC<SupplierDashboardProps> = ({
  session,
  onBackHome,
  onSignOut,
}) => {
  const orgId = session?.orgId ?? "default";
  const supplierName = session?.organizationName ?? "Medical Supplier";
  const jurisdiction = session?.jurisdiction ?? "";
  const defaultLeadDays = session?.roleConfig?.leadTimeDays ?? 14;

  const initial = useMemo(() => loadSupplierState(orgId, defaultLeadDays), [orgId, defaultLeadDays]);

  const [activeTab, setActiveTab] = useState<SupplierTab>("dashboard");
  const [searchQuery, setSearchQuery] = useState("");
  const [feedActive, setFeedActive] = useState(true);
  const [range, setRange] = useState<RangeKey>("This week");
  const [hoveredBar, setHoveredBar] = useState<string | null>(null);

  const [queue, setQueue] = useState<ReorderQueueItem[]>(initial.queue);
  const [dispatches, setDispatches] = useState<DispatchRecord[]>(initial.dispatches);
  const [catalog, setCatalog] = useState<CatalogItem[]>(initial.catalog);
  const [activities, setActivities] = useState<SupplierActivity[]>(initial.activities);
  const [avgLeadDays, setAvgLeadDays] = useState<number>(initial.avgLeadDays);

  const [selectedOrder, setSelectedOrder] = useState<ReorderQueueItem | null>(null);
  const [showAllQueue, setShowAllQueue] = useState(false);

  // Quick action modals
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [dispatchOrderId, setDispatchOrderId] = useState("");
  const [showLeadModal, setShowLeadModal] = useState(false);
  const [leadInput, setLeadInput] = useState(String(initial.avgLeadDays));
  const [showExpiryModal, setShowExpiryModal] = useState(false);
  const [expirySku, setExpirySku] = useState("");

  // Add catalog item modal
  const [showAddCatalogModal, setShowAddCatalogModal] = useState(false);
  const [newSku, setNewSku] = useState("");
  const [newCommodityName, setNewCommodityName] = useState("");
  const [newCommodityCat, setNewCommodityCat] = useState<string>("Antimal.");
  const [newDepotStock, setNewDepotStock] = useState("");
  const [newUnit, setNewUnit] = useState("packs");
  const [newExpiry, setNewExpiry] = useState("");

  useEffect(() => {
    localStorage.setItem(
      `magani-supplier-${orgId}`,
      JSON.stringify({ queue, dispatches, catalog, activities, avgLeadDays })
    );
  }, [orgId, queue, dispatches, catalog, activities, avgLeadDays]);

  useEffect(() => {
    let active = true;
    const syncFromApi = async () => {
      try {
        const [catRes, reqRes] = await Promise.all([
          fetch(`/api/catalog?supplierOrgCode=${encodeURIComponent(orgId)}`),
          fetch(`/api/reorders?supplierOrgCode=${encodeURIComponent(orgId)}`),
        ]);
        if (catRes.ok) {
          const catData = await catRes.json() as {
            ok?: boolean;
            items?: {
              id: number;
              sku: string;
              name: string;
              category: string;
              depot_stock: number;
              unit: string;
              nearest_expiry: string;
              expiry_risk: "critical" | "watch" | "healthy";
            }[];
          };
          if (active && catData.ok && catData.items) {
            setCatalog(
              catData.items.map((item) => ({
                id: String(item.id),
                sku: item.sku,
                name: item.name,
                category: item.category,
                depotStock: item.depot_stock,
                unit: item.unit,
                nearestExpiry: item.nearest_expiry || "—",
                expiryRisk: item.expiry_risk,
              }))
            );
          }
        }
        if (reqRes.ok) {
          const reqData = await reqRes.json() as {
            ok?: boolean;
            items?: {
              id: number;
              facility_name: string;
              commodity: string;
              batch_id: string;
              requested_units: number;
              unit_label: string;
              facility_dsr: number;
              status: "critical" | "watch" | "healthy";
              created_at: string;
            }[];
          };
          if (active && reqData.ok && reqData.items) {
            setQueue(
              reqData.items.map((r) => ({
                id: String(r.id),
                time: new Date(r.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                facility: r.facility_name,
                commodity: r.commodity,
                requestedUnits: r.requested_units,
                depotAvailable: 0,
                unitLabel: r.unit_label,
                facilityDsr: r.facility_dsr,
                dispatchWindow: `${avgLeadDays}d standard`,
                batchId: r.batch_id || "PENDING",
                status: r.status,
                category: "General",
              }))
            );
          }
        }
      } catch {
        // Keep local state if API unreachable
      }
    };
    void syncFromApi();
    return () => {
      active = false;
    };
  }, [orgId, avgLeadDays]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? queue
      : queue.filter(
          (item) =>
            item.facility.toLowerCase().includes(q) ||
            item.commodity.toLowerCase().includes(q) ||
            item.batchId.toLowerCase().includes(q)
        );
    return showAllQueue ? list : list.slice(0, 4);
  }, [queue, searchQuery, showAllQueue]);

  const criticalCount = queue.filter((q) => q.status === "critical").length;
  const watchCount = queue.filter((q) => q.status === "watch").length;
  const readyCount = queue.filter((q) => q.status === "healthy").length;
  const totalOrders = queue.length;
  const readyPct = totalOrders > 0 ? Math.round((readyCount / totalOrders) * 100) : 0;

  const expiryRiskPct =
    catalog.length > 0
      ? (
          (catalog.filter((c) => c.expiryRisk === "critical" || c.expiryRisk === "watch").length /
            catalog.length) *
          100
        ).toFixed(1)
      : "0.0";

  const bars = useMemo(() => {
    return CATEGORIES.map((cat, idx) => {
      const catCatalog = catalog.filter((c) => c.category === cat);
      const count = catCatalog.length;
      return {
        label: cat,
        days: Math.min(40, count * 10),
        onTimePct: count > 0 ? 100 : 0,
        tone: (idx % 2 === 0 ? "sage" : "olive") as "sage" | "olive",
      };
    });
  }, [catalog]);

  const C = 327;
  const readyArc = totalOrders > 0 ? (readyCount / totalOrders) * C : 0;
  const watchArc = totalOrders > 0 ? (watchCount / totalOrders) * C : 0;
  const criticalArc = totalOrders > 0 ? (criticalCount / totalOrders) * C : 0;

  const pushActivity = (title: string) => {
    setActivities((prev) => [
      { id: `sa-${Date.now()}`, title, timeAgo: "Just now" },
      ...prev.slice(0, 3),
    ]);
  };

  const handleScheduleDispatch = async (order: ReorderQueueItem) => {
    try {
      await fetch(`/api/reorders/${encodeURIComponent(order.id)}/dispatch`, {
        method: "PATCH",
      });
    } catch {
      // ignore network error
    }
    setQueue((prev) =>
      prev.map((q) =>
        q.id === order.id
          ? {
              ...q,
              status: "healthy",
              depotAvailable: Math.max(0, q.depotAvailable - q.requestedUnits),
            }
          : q
      )
    );
    setDispatches((prev) => [
      {
        id: `dp-${Date.now()}`,
        batchId: order.batchId,
        destination: order.facility,
        commodity: order.commodity,
        units: order.requestedUnits,
        eta: order.dispatchWindow,
        status: "Scheduled",
      },
      ...prev,
    ]);
    pushActivity(`Batch dispatched (${order.facility.split(" ")[0]})`);
    setSelectedOrder(null);
    setShowDispatchModal(false);
  };

  const handleExportManifest = () => {
    const header = "BatchID,Facility,Commodity,RequestedUnits,DepotAvailable,DSR,Status";
    const rows = queue.map(
      (q) =>
        `${q.batchId},"${q.facility}","${q.commodity}",${q.requestedUnits},${q.depotAvailable},${q.facilityDsr},${q.status}`
    );
    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "magani-dispatch-manifest.csv";
    a.click();
    URL.revokeObjectURL(url);
    pushActivity("Manifest exported (CSV)");
  };

  const handleAddCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    const stock = Number(newDepotStock);
    if (!newSku.trim() || !newCommodityName.trim() || !Number.isFinite(stock) || stock < 0) return;

    let createdId = `cat-${Date.now()}`;
    try {
      const res = await fetch("/api/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: newSku.trim().toUpperCase(),
          name: newCommodityName.trim(),
          category: newCommodityCat,
          depotStock: stock,
          unit: newUnit.trim() || "packs",
          nearestExpiry: newExpiry.trim(),
          supplierOrgCode: orgId,
          supplierName,
        }),
      });
      if (res.ok) {
        const data = await res.json() as { ok?: boolean; item?: { id: number } };
        if (data.item?.id) createdId = String(data.item.id);
      }
    } catch {
      // fallback to local id
    }

    const item: CatalogItem = {
      id: createdId,
      sku: newSku.trim().toUpperCase(),
      name: newCommodityName.trim(),
      category: newCommodityCat,
      depotStock: stock,
      unit: newUnit.trim() || "packs",
      nearestExpiry: newExpiry.trim() || "—",
      expiryRisk: "healthy",
    };
    setCatalog((prev) => [item, ...prev]);
    pushActivity(`Catalog item added (${item.sku})`);
    setNewSku("");
    setNewCommodityName("");
    setNewDepotStock("");
    setNewExpiry("");
    setShowAddCatalogModal(false);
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

            <nav className="dash-nav-links" aria-label="Supplier navigation">
              {(
                [
                  { id: "dashboard", label: "Dashboard" },
                  { id: "queue", label: "Reorder Queue" },
                  { id: "dispatches", label: "Dispatches" },
                  { id: "catalog", label: "Catalog" },
                ] as { id: SupplierTab; label: string }[]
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
            <div className="dash-search-wrap">
              <span className="dash-search-icon" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                  <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M11 11l3.2 3.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </span>
              <input
                type="search"
                className="dash-search-input"
                placeholder="Search facilities, commodities, or batch IDs..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search facilities, commodities, or batch IDs"
              />
            </div>

            <button
              type="button"
              className="dash-icon-btn"
              aria-label="View urgent reorders"
              onClick={() => {
                if (queue[0]) setSelectedOrder(queue[0]);
              }}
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
              className="dash-avatar-btn"
              onClick={onSignOut}
              title="Sign out"
            >
              <span className="dash-avatar-circle">{supplierName.slice(0, 2).toUpperCase()}</span>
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
            <h1 className="dash-greeting-title">Good morning, {supplierName}!</h1>
            {jurisdiction && <p className="dash-greeting-jurisdiction">{jurisdiction}</p>}
            <div className="dash-greeting-sub-row">
              <p className="dash-greeting-sub">
                Here is your facility reorder demand, dispatch readiness, and lead-time overview for today.
              </p>
            </div>
          </div>

          <button
            type="button"
            className={`dash-offline-btn ${feedActive ? "is-synced" : ""}`}
            onClick={() => setFeedActive((v) => !v)}
            aria-pressed={feedActive}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="8" r="4.5" stroke="currentColor" strokeWidth="1.4" />
              <circle cx="8" cy="8" r="1.8" fill="currentColor" />
            </svg>
            <span>{feedActive ? "Live Feed • Active" : "Live Feed • Paused"}</span>
          </button>
        </section>

        {activeTab === "dashboard" && (
          <>
            {/* 3. TOP KPI STRIP (5 CARDS ACROSS) */}
            <section className="dash-kpi-grid" aria-label="Supplier KPIs">
              {/* Featured Dark Olive Card */}
              <div className="dash-kpi-featured">
                <div className="dash-kpi-featured-left">
                  <span className="dash-kpi-eyebrow">TODAY</span>
                  <div className="dash-kpi-hero-num">{totalOrders}</div>
                  <div className="dash-kpi-hero-label">Active Reorders</div>
                  <button
                    type="button"
                    className="dash-kpi-cta"
                    onClick={() => setActiveTab("queue")}
                  >
                    View Queue &rarr;
                  </button>
                </div>

                <svg width="108" height="86" viewBox="0 0 110 90" fill="none" aria-hidden="true">
                  <rect x="14" y="22" width="46" height="52" rx="7" fill="#5A6C56" stroke="rgba(255,255,255,0.22)" />
                  <path d="M14 35h46M37 22v13" stroke="rgba(255,255,255,0.35)" strokeWidth="1.4" />
                  <rect x="48" y="34" width="48" height="42" rx="7" fill="#F5F4EF" />
                  <rect x="56" y="42" width="20" height="5" rx="2" fill="#2C3A2B" />
                  <rect x="56" y="51" width="32" height="4" rx="2" fill="#BCCCB6" />
                  <rect x="56" y="59" width="24" height="4" rx="2" fill="#BCCCB6" />
                </svg>
              </div>

              {/* Card 2: Urgent Demand (<7d) */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-red" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <path d="M8 2.2L14 13H2L8 2.2z" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" />
                      <path d="M8 6v3.2M8 11.2v.4" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Urgent Demand (&lt;7d)</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">{criticalCount}</div>
                    <span className="dash-kpi-trend is-red">&#8599; Clinics</span>
                  </div>
                </div>
              </div>

              {/* Card 3: Avg Lead Time */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-amber" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
                      <path d="M8 5v3.2l2 1.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Avg Lead Time</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">
                      {avgLeadDays}<span className="dash-kpi-unit">Days avg</span>
                    </div>
                    <span className="dash-kpi-trend is-amber">Corridor target</span>
                  </div>
                </div>
              </div>

              {/* Card 4: Outbound Dispatches */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-sage" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <path d="M2 4.5h8.5v7H2zM10.5 6.5H13l1.5 2v3h-4" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                      <circle cx="4.5" cy="12" r="1.2" fill="currentColor" />
                      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Outbound Dispatches</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">{dispatches.length}</div>
                    <span className="dash-kpi-trend is-sage">&#8599; Shipments</span>
                  </div>
                </div>
              </div>

              {/* Card 5: Short-Dated / Expiry Watch */}
              <div className="dash-kpi-card">
                <div className="dash-kpi-card-top">
                  <span className="dash-kpi-icon is-sage" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                      <path d="M8 2L3 4.2v3.6c0 3 2.1 5.2 5 6.2 2.9-1 5-3.2 5-6.2V4.2L8 2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="dash-kpi-title">Short-Dated / Expiry</span>
                </div>
                <div className="dash-kpi-bottom">
                  <div>
                    <div className="dash-kpi-val">{expiryRiskPct}%</div>
                    <span className="dash-kpi-trend is-sage">Catalog risk</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 4. MAIN ANALYTICAL & QUEUE GRID (3-COLUMN ROW) */}
            <section className="dash-mid-grid">
              {/* Left: Urgent Facility Reorder Queue */}
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Urgent Facility Reorder Queue</h2>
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

                {filteredQueue.length === 0 ? (
                  <div style={{ padding: "24px 8px", textAlign: "center", color: "#6b7268", fontSize: "0.84rem" }}>
                    <p style={{ margin: "0 0 12px" }}>No facility reorder requests received yet.</p>
                    <button
                      type="button"
                      className="btn-dark-pill"
                      onClick={() => setShowAddCatalogModal(true)}
                    >
                      + Add Depot Stock
                    </button>
                  </div>
                ) : (
                  <div className="dash-alert-list">
                    {filteredQueue.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="dash-alert-row"
                        onClick={() => setSelectedOrder(item)}
                      >
                        <span className="dash-alert-time">{item.time}</span>
                        <span className={`dash-alert-dot ${item.status}`} aria-hidden="true" />
                        <span className="dash-alert-med-icon" aria-hidden="true">
                          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                            <path d="M8 2L13 4.8v6.4L8 14 3 11.2V4.8L8 2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                          </svg>
                        </span>
                        <span className="dash-alert-info">
                          <span className="dash-alert-name">
                            {item.facility} — {item.commodity}
                          </span>
                          <span className="dash-alert-qty">
                            Req: {item.requestedUnits} {item.unitLabel} · Depot: {item.depotAvailable}
                          </span>
                        </span>
                        <span className="dash-alert-status-col">
                          <span className={`dash-status-pill ${item.status}`}>
                            <span aria-hidden="true">
                              {item.status === "critical" ? "!" : item.status === "watch" ? "•" : "✓"}
                            </span>
                            {item.status === "critical" ? "Critical" : item.status === "watch" ? "Watch" : "Ready"}
                          </span>
                          <span className="dash-alert-context">
                            DSR {item.facilityDsr}d · {item.batchId}
                          </span>
                        </span>
                        <span className="dash-more-dots" aria-hidden="true">&#8942;</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Center: Fulfillment & Lead Time Bar Chart */}
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Depot Stock by Category</h2>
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
                      const heightPct = Math.round((bar.days / 42) * 100);
                      return (
                        <div
                          key={bar.label}
                          className="dash-bar-col"
                          onMouseEnter={() => setHoveredBar(bar.label)}
                          onMouseLeave={() => setHoveredBar(null)}
                        >
                          {hoveredBar === bar.label && (
                            <span className="dash-bar-tooltip">
                              {bar.onTimePct}% stocked · {bar.days / 10} SKUs
                            </span>
                          )}
                          <div
                            className={`dash-bar ${bar.tone}`}
                            style={{ height: `${heightPct}%` }}
                            role="img"
                            aria-label={`${bar.label}: ${bar.days / 10} SKUs`}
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

              {/* Right: Dispatch Readiness Donut */}
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Dispatch Readiness</h2>
                </div>

                <div className="dash-donut-wrap">
                  <div className="dash-donut-svg-box">
                    <svg width="136" height="136" viewBox="0 0 136 136" aria-label="Dispatch Readiness">
                      <circle cx="68" cy="68" r="52" fill="none" stroke="#EFECE3" strokeWidth="18" />
                      {readyArc > 0 && (
                        <circle
                          cx="68"
                          cy="68"
                          r="52"
                          fill="none"
                          stroke="#7C907A"
                          strokeWidth="18"
                          strokeDasharray={`${readyArc} ${C}`}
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
                          strokeDashoffset={-readyArc}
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
                          strokeDashoffset={-(readyArc + watchArc)}
                          transform="rotate(-90 68 68)"
                        />
                      )}
                    </svg>
                    <div className="dash-donut-center">
                      <span className="dash-donut-pct">{readyPct}%</span>
                      <span className="dash-donut-sub">Ready</span>
                    </div>
                  </div>

                  <div className="dash-legend">
                    <div className="dash-legend-row">
                      <span className="dash-legend-left">
                        <span className="dash-legend-dot" style={{ background: "#7C907A" }} />
                        Ready (OK)
                      </span>
                      <span className="dash-legend-count">{readyCount}</span>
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
                      <span className="dash-legend-count">0</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 5. BOTTOM ROW: RECENT DISPATCH ACTIVITY & QUICK ACTIONS */}
            <section className="dash-bottom-grid">
              <div className="dash-panel">
                <div className="dash-panel-head">
                  <h2 className="dash-panel-title">Recent dispatch activity</h2>
                </div>
                {activities.length === 0 ? (
                  <p style={{ margin: "12px 0", fontSize: "0.82rem", color: "#6b7268" }}>
                    No dispatch activity recorded yet.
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
                    onClick={() => setShowAddCatalogModal(true)}
                  >
                    <span className="dash-action-icon" aria-hidden="true">+</span>
                    <span>Add Depot Stock</span>
                  </button>
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={() => setShowLeadModal(true)}
                  >
                    <span className="dash-action-icon" aria-hidden="true">&#9201;</span>
                    <span>Update Lead Time</span>
                  </button>
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={() => setShowExpiryModal(true)}
                  >
                    <span className="dash-action-icon" aria-hidden="true">!</span>
                    <span>Flag Near-Expiry</span>
                  </button>
                  <button
                    type="button"
                    className="dash-action-tile"
                    onClick={handleExportManifest}
                  >
                    <span className="dash-action-icon" aria-hidden="true">&#8681;</span>
                    <span>Export Manifest</span>
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === "queue" && (
          <section className="dash-table-card">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Facility Reorder Queue</h2>
              {queue.length > 0 && (
                <button
                  type="button"
                  className="btn-dark-pill"
                  onClick={() => setShowDispatchModal(true)}
                >
                  + Dispatch Order
                </button>
              )}
            </div>
            {queue.length === 0 ? (
              <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>
                No facility reorder requests in the queue yet.
              </p>
            ) : (
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Facility</th>
                    <th>Commodity</th>
                    <th>Requested</th>
                    <th>Depot Stock</th>
                    <th>Facility DSR</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQueue.map((item) => (
                    <tr key={item.id}>
                      <td><strong>{item.facility}</strong></td>
                      <td>{item.commodity}</td>
                      <td>{item.requestedUnits} {item.unitLabel}</td>
                      <td>{item.depotAvailable} {item.unitLabel}</td>
                      <td>{item.facilityDsr} days</td>
                      <td>
                        <button
                          type="button"
                          className="dash-pill-btn"
                          onClick={() => setSelectedOrder(item)}
                        >
                          Inspect &rarr;
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {activeTab === "dispatches" && (
          <section className="dash-table-card">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Outbound Dispatches</h2>
            </div>
            {dispatches.length === 0 ? (
              <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>
                No outbound dispatches scheduled yet.
              </p>
            ) : (
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Batch ID</th>
                    <th>Destination</th>
                    <th>Commodity</th>
                    <th>Units</th>
                    <th>ETA</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {dispatches.map((dp) => (
                    <tr key={dp.id}>
                      <td><strong>{dp.batchId}</strong></td>
                      <td>{dp.destination}</td>
                      <td>{dp.commodity}</td>
                      <td>{dp.units}</td>
                      <td>{dp.eta}</td>
                      <td>
                        <span
                          className={`dash-status-pill ${
                            dp.status === "Delivered" ? "healthy" : "watch"
                          }`}
                        >
                          {dp.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        {activeTab === "catalog" && (
          <section className="dash-table-card">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Depot Commodity Catalog</h2>
              <button
                type="button"
                className="btn-dark-pill"
                onClick={() => setShowAddCatalogModal(true)}
              >
                + Add Depot Stock
              </button>
            </div>
            {catalog.length === 0 ? (
              <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>
                No commodities in your depot catalog yet. Click <strong>+ Add Depot Stock</strong> to add stock.
              </p>
            ) : (
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Commodity</th>
                    <th>Category</th>
                    <th>Depot Stock</th>
                    <th>Nearest Expiry</th>
                    <th>Expiry Risk</th>
                  </tr>
                </thead>
                <tbody>
                  {catalog.map((c) => (
                    <tr key={c.id}>
                      <td><strong>{c.sku}</strong></td>
                      <td>{c.name}</td>
                      <td>{c.category}</td>
                      <td>{c.depotStock} {c.unit}</td>
                      <td>{c.nearestExpiry}</td>
                      <td>
                        <span className={`dash-status-pill ${c.expiryRisk}`}>
                          {c.expiryRisk === "critical"
                            ? "Critical"
                            : c.expiryRisk === "watch"
                              ? "Watch"
                              : "Healthy"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </main>

      {/* FOOTER */}
      <footer className="dash-footer-note">
        Magani Health Supply Network &bull; Kenya &amp; Nigeria
      </footer>

      {/* REORDER DETAIL DRAWER */}
      {selectedOrder && (
        <div
          className="dash-drawer-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedOrder(null);
          }}
        >
          <aside className="dash-drawer" role="dialog" aria-modal="true" aria-label="Reorder details">
            <div className="dash-panel-head">
              <span className={`dash-status-pill ${selectedOrder.status}`}>
                {selectedOrder.status === "critical"
                  ? "! Critical"
                  : selectedOrder.status === "watch"
                    ? "• Watch"
                    : "✓ Ready"}
              </span>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setSelectedOrder(null)}
              >
                Close
              </button>
            </div>

            <h2 style={{ margin: 0, fontSize: "1.12rem" }}>{selectedOrder.facility}</h2>
            <p style={{ margin: 0, fontSize: "0.84rem", color: "#5a6156" }}>
              {selectedOrder.commodity} &middot; Batch {selectedOrder.batchId}
            </p>

            <div className="dash-table-card" style={{ padding: "14px 16px" }}>
              <div className="dash-legend-row">
                <span>Facility DSR</span>
                <strong className="dash-legend-count">{selectedOrder.facilityDsr} days</strong>
              </div>
              <div className="dash-legend-row">
                <span>Requested Quantity</span>
                <strong className="dash-legend-count">
                  {selectedOrder.requestedUnits} {selectedOrder.unitLabel}
                </strong>
              </div>
              <div className="dash-legend-row">
                <span>Depot Stock Available</span>
                <strong className="dash-legend-count">
                  {selectedOrder.depotAvailable} {selectedOrder.unitLabel}
                </strong>
              </div>
              <div className="dash-legend-row">
                <span>Travel / Dispatch Window</span>
                <strong className="dash-legend-count">{selectedOrder.dispatchWindow}</strong>
              </div>
            </div>

            <button
              type="button"
              className="btn-dark-pill"
              onClick={() => handleScheduleDispatch(selectedOrder)}
            >
              Schedule Dispatch
            </button>
          </aside>
        </div>
      )}

      {/* ADD CATALOG MODAL */}
      {showAddCatalogModal && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddCatalogModal(false);
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Add Depot Stock">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Add Depot Commodity</h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setShowAddCatalogModal(false)}
              >
                Close
              </button>
            </div>
            <form
              onSubmit={handleAddCatalog}
              style={{ display: "flex", flexDirection: "column", gap: "10px" }}
            >
              <input
                type="text"
                required
                className="auth-input"
                placeholder="Batch / SKU (e.g. KEM-AL-204)"
                value={newSku}
                onChange={(e) => setNewSku(e.target.value)}
              />
              <input
                type="text"
                required
                className="auth-input"
                placeholder="Commodity Name"
                value={newCommodityName}
                onChange={(e) => setNewCommodityName(e.target.value)}
              />
              <select
                className="auth-input auth-select"
                value={newCommodityCat}
                onChange={(e) => setNewCommodityCat(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <input
                  type="number"
                  min={0}
                  required
                  className="auth-input"
                  placeholder="Quantity"
                  value={newDepotStock}
                  onChange={(e) => setNewDepotStock(e.target.value)}
                />
                <input
                  type="text"
                  className="auth-input"
                  placeholder="Unit (packs/vials)"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                />
              </div>
              <input
                type="text"
                className="auth-input"
                placeholder="Nearest Expiry (e.g. 2027-06)"
                value={newExpiry}
                onChange={(e) => setNewExpiry(e.target.value)}
              />
              <button type="submit" className="btn-dark-pill">
                Save to Catalog
              </button>
            </form>
          </div>
        </div>
      )}

      {/* DISPATCH ORDER MODAL */}
      {showDispatchModal && queue.length > 0 && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowDispatchModal(false);
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Dispatch Order">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Confirm Dispatch Order</h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setShowDispatchModal(false)}
              >
                Close
              </button>
            </div>
            <label style={{ fontSize: "0.75rem", fontWeight: 600 }}>
              Select Facility Reorder
              <select
                className="auth-input auth-select"
                style={{ marginTop: "6px" }}
                value={dispatchOrderId || queue[0].id}
                onChange={(e) => setDispatchOrderId(e.target.value)}
              >
                {queue.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.facility} — {q.commodity} ({q.requestedUnits} {q.unitLabel})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn-dark-pill"
              onClick={() => {
                const target = queue.find((q) => q.id === (dispatchOrderId || queue[0].id));
                if (target) handleScheduleDispatch(target);
              }}
            >
              Confirm &amp; Schedule Dispatch
            </button>
          </div>
        </div>
      )}

      {/* UPDATE LEAD TIME MODAL */}
      {showLeadModal && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowLeadModal(false);
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Update Lead Time">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Update Corridor Lead Time</h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setShowLeadModal(false)}
              >
                Close
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = Number(leadInput);
                if (!Number.isFinite(val) || val < 1) return;
                setAvgLeadDays(val);
                pushActivity(`Lead time updated (${val}d)`);
                setShowLeadModal(false);
              }}
              style={{ display: "flex", flexDirection: "column", gap: "12px" }}
            >
              <input
                type="number"
                min={1}
                max={60}
                className="auth-input"
                value={leadInput}
                onChange={(e) => setLeadInput(e.target.value)}
              />
              <button type="submit" className="btn-dark-pill">
                Save Lead Time
              </button>
            </form>
          </div>
        </div>
      )}

      {/* FLAG NEAR-EXPIRY MODAL */}
      {showExpiryModal && (
        <div
          className="dash-modal-center"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowExpiryModal(false);
          }}
        >
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Flag Near-Expiry">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Flag Short-Dated Stock</h2>
              <button
                type="button"
                className="dash-pill-btn"
                onClick={() => setShowExpiryModal(false)}
              >
                Close
              </button>
            </div>
            {catalog.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.82rem", color: "#5a6156" }}>
                Add commodities to your depot catalog first before flagging expiry risk.
              </p>
            ) : (
              <>
                <select
                  className="auth-input auth-select"
                  value={expirySku || catalog[0].sku}
                  onChange={(e) => setExpirySku(e.target.value)}
                >
                  {catalog.map((c) => (
                    <option key={c.id} value={c.sku}>
                      {c.sku} — {c.name} (Exp {c.nearestExpiry})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-dark-pill"
                  onClick={() => {
                    const targetSku = expirySku || catalog[0].sku;
                    setCatalog((prev) =>
                      prev.map((c) =>
                        c.sku === targetSku ? { ...c, expiryRisk: "critical" } : c
                      )
                    );
                    pushActivity(`Short-dated stock flagged (${targetSku})`);
                    setShowExpiryModal(false);
                  }}
                >
                  Flag for Priority Redistribution
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
