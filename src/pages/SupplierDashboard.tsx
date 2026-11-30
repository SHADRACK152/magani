import React, { useEffect, useMemo, useState } from "react";
import { MaganiCopilotDrawer } from "../components/MaganiCopilotDrawer";
import { GlobalSearch } from "../components/GlobalSearch";
import { useMaganiStore } from "../data/sharedStore";
import type {
  CatalogItem,
  DispatchRecord,
  ReorderQueueItem,
} from "../data/supplierData";
import type { MaganiSession } from "../data/sessionStore";
import "./ClinicDashboard.css";

type SupplierTab = "dashboard" | "queue" | "dispatches" | "catalog" | "contracts";
type RangeKey = "This week" | "Last 30 days" | "This quarter";

const CATEGORIES = ["Antimal.", "Antibio.", "Maternal", "IV Fluids", "Supplies", "Diabetes"] as const;

interface SupplierStorageState {
  dispatches: DispatchRecord[];
  catalog: CatalogItem[];
}

function loadSupplierState(orgId: string): SupplierStorageState {
  try {
    const raw = localStorage.getItem(`magani-supplier-${orgId}`);
    if (raw) return JSON.parse(raw) as SupplierStorageState;
  } catch {
    // ignore storage errors
  }
  return {
    dispatches: [],
    catalog: [],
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
  const orgId = session?.orgId ?? "SUP-KE-81847";
  const supplierName = session?.organizationName ?? "Medical Supplier";
  const jurisdiction = session?.jurisdiction ?? "";

  const store = useMaganiStore();
  const initial = useMemo(() => loadSupplierState(orgId), [orgId]);

  const [activeTab, setActiveTab] = useState<SupplierTab>(() => {
    const requested = new URLSearchParams(window.location.hash.split("?")[1] || "").get("tab");
    const allowed = ["dashboard", "queue", "dispatches", "catalog", "contracts"] as SupplierTab[];
    return allowed.includes(requested as SupplierTab) ? requested as SupplierTab : "dashboard";
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [feedActive, setFeedActive] = useState(true);
  const [range, setRange] = useState<RangeKey>("This week");
  const [hoveredBar, setHoveredBar] = useState<string | null>(null);

  const [dispatches, setDispatches] = useState<DispatchRecord[]>(initial.dispatches);
  const [catalog, setCatalog] = useState<CatalogItem[]>(initial.catalog);

  const queue: ReorderQueueItem[] = useMemo(
    () =>
      store.supplierOrders
        .filter((o) => o.supplierOrgCode === orgId)
        .map((o) => ({
          id: o.id,
          time: o.time,
          facility: o.facility,
          commodity: o.commodity,
          requestedUnits: o.requestedUnits,
          depotAvailable: o.depotAvailable,
          unitLabel: o.unitLabel,
          facilityDsr: o.facilityDsr,
          dispatchWindow: o.dispatchWindow,
          batchId: o.batchId,
          status: o.status,
          category: o.category,
        })),
    [store.supplierOrders, orgId]
  );

  const avgLeadDays = store.supplierLeadTimeDays;
  const updateSupplierLeadTime = store.updateSupplierLeadTime;
  const activities = useMemo(
    () =>
      store.activities
        .filter((a) => a.role === "supplier")
        .slice(0, 6),
    [store.activities]
  );

  const [selectedOrder, setSelectedOrder] = useState<ReorderQueueItem | null>(null);
  const [showAllQueue, setShowAllQueue] = useState(false);

  // Quick action modals
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [dispatchOrderId, setDispatchOrderId] = useState("");
  const [showLeadModal, setShowLeadModal] = useState(false);
  const [leadInput, setLeadInput] = useState(String(avgLeadDays));
  const [savingLeadTime, setSavingLeadTime] = useState(false);
  const [leadTimeError, setLeadTimeError] = useState("");
  const [showExpiryModal, setShowExpiryModal] = useState(false);
  const [expirySku, setExpirySku] = useState("");
  const [flaggingExpiry, setFlaggingExpiry] = useState(false);
  const [expiryError, setExpiryError] = useState("");
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [contractSigner, setContractSigner] = useState(`${supplierName} Authorised Signatory`);
  const [contractConsent, setContractConsent] = useState(false);
  const [signingContractId, setSigningContractId] = useState<string | null>(null);
  const [contractActionError, setContractActionError] = useState("");
  const supplierContracts = useMemo(() => store.contracts.filter((contract) => contract.supplierOrgCode === orgId), [store.contracts, orgId]);
  const pendingContracts = useMemo(() => supplierContracts.filter((contract) => contract.status === "Pending Supplier Signature"), [supplierContracts]);

  // Bulk stock entry: select medicines from Magani's shared medicine list.
  const [showAddCatalogModal, setShowAddCatalogModal] = useState(false);
  const [medicineOptions, setMedicineOptions] = useState<{ name: string; category: string; unit: string }[]>([]);
  const [medicineSearch, setMedicineSearch] = useState("");
  const [selectedMedicineNames, setSelectedMedicineNames] = useState<string[]>([]);
  const [stockDrafts, setStockDrafts] = useState<Record<string, { quantity: string; unit: string; expiryDate: string }>>({});
  const [savingBulkStock, setSavingBulkStock] = useState(false);
  const [catalogEntryError, setCatalogEntryError] = useState("");
  const [medicineOptionsError, setMedicineOptionsError] = useState("");

  useEffect(() => {
    localStorage.setItem(
      `magani-supplier-${orgId}`,
      JSON.stringify({ dispatches, catalog })
    );
  }, [orgId, dispatches, catalog]);

  useEffect(() => {
    setLeadInput(String(avgLeadDays));
  }, [avgLeadDays]);

  // Hydrate this setting from the supplier account, not only local browser state.
  useEffect(() => {
    let active = true;
    fetch("/api/supplier/lead-time")
      .then(async (response) => {
        const data = await response.json().catch(() => ({})) as { ok?: boolean; leadTimeDays?: number; error?: string };
        if (!response.ok || !data.ok || !Number.isInteger(data.leadTimeDays)) {
          throw new Error(data.error || "Could not load the saved lead time.");
        }
        if (active) updateSupplierLeadTime(data.leadTimeDays as number);
      })
      .catch((error) => { if (active) console.error("Supplier lead-time load failed:", error); });
    return () => { active = false; };
  }, [orgId, updateSupplierLeadTime]);

  useEffect(() => {
    let active = true;
    const syncFromApi = async () => {
      await store.refreshFromApi(undefined, orgId);
      try {
        const [catRes, medicineRes] = await Promise.all([
          fetch(`/api/catalog?supplierOrgCode=${encodeURIComponent(orgId)}`),
          fetch("/api/catalog/medicine-options"),
        ]);
        if (medicineRes.ok) {
          const medicineData = await medicineRes.json() as {
            ok?: boolean;
            error?: string;
            items?: { name: string; category: string; unit: string }[];
          };
          if (active && medicineData.ok && medicineData.items) {
            setMedicineOptions(medicineData.items);
            setMedicineOptionsError("");
          } else if (active) {
            setMedicineOptionsError(medicineData.error || "The shared medicine list could not be loaded.");
          }
        } else if (active) {
          const errorData = await medicineRes.json().catch(() => ({})) as { error?: string };
          setMedicineOptionsError(errorData.error || (medicineRes.status === 404 ? "The medicine-list API route was not found. This is a deployment routing issue, not a sign-in problem. Refresh after the latest deployment completes." : `Medicine list request failed (HTTP ${medicineRes.status}). Please try again.`));
        }
        if (catRes.ok) {
          const catData = (await catRes.json()) as {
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
      } catch {
        // Keep local state if API unreachable
      }
    };
    void syncFromApi();
    return () => {
      active = false;
    };
  }, [orgId]);

  // Keep the supplier inbox and contract notifications current while the dashboard stays open.
  useEffect(() => {
    const timer = window.setInterval(() => {
      void store.refreshFromApi(undefined, orgId);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [orgId, store.refreshFromApi]);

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

  const filteredMedicineOptions = useMemo(() => {
    const query = medicineSearch.trim().toLowerCase();
    return medicineOptions.filter((item) =>
      !query || item.name.toLowerCase().includes(query) || item.category.toLowerCase().includes(query)
    );
  }, [medicineOptions, medicineSearch]);

  const criticalCount = queue.filter((q) => q.status === "critical").length;
  const handleSignIncomingContract = async (contractId: string) => {
    const signer = contractSigner.trim();
    if (!signer) { setContractActionError("Enter the authorised signatory name before signing."); return; }
    if (!contractConsent) { setContractActionError("Confirm that you have reviewed and agree to the supplier relationship terms before signing."); return; }
    setContractActionError("");
    setSigningContractId(contractId);
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/sign`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signedBy: signer }),
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || `Contract signing failed (HTTP ${response.status}).`);
      await store.refreshFromApi(undefined, orgId);
      setContractActionError("");
      setContractConsent(false);
      setNotificationsOpen(false);
    } catch (error) {
      setContractActionError(error instanceof Error ? error.message : "Could not sign this contract. Please try again.");
    } finally {
      setSigningContractId(null);
    }
  };
  const handleTerminateContract = async (contractId: string) => {
    const reason = window.prompt("Why are you terminating this supplier relationship? (At least 8 characters)");
    if (reason === null) return;
    if (reason.trim().length < 8) { setContractActionError("Please provide a clear termination reason (at least 8 characters)."); return; }
    setContractActionError("");
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/terminate`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || `Termination failed (HTTP ${response.status}).`);
      await store.refreshFromApi(undefined, orgId);
    } catch (error) {
      setContractActionError(error instanceof Error ? error.message : "Could not terminate this contract.");
    }
  };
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
    store.pushSharedActivity("supplier", title, "dispatch");
  };

  const handleScheduleDispatch = async (order: ReorderQueueItem) => {
    await store.dispatchSupplierOrder(order.id);
    setDispatches((prev) => [
      {
        id: `dp-${Date.now()}`,
        batchId: order.batchId,
        destination: order.facility,
        commodity: order.commodity,
        units: order.requestedUnits,
        eta: "Dispatched · In Transit",
        status: "In Transit",
      },
      ...prev,
    ]);
    setSelectedOrder(null);
    setShowDispatchModal(false);
  };

  const handleExportManifest = () => {
    const csvCell = (value: unknown) => {
      let text = String(value ?? "");
      // Neutralise spreadsheet formulas in facility and commodity labels.
      if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const headers = ["Batch ID", "Facility", "Commodity", "Requested Units", "Depot Available", "Facility Days of Stock", "Lead Time (days)", "Status"];
    const rows = queue.map((order) => [order.batchId, order.facility, order.commodity, order.requestedUnits, order.depotAvailable, order.facilityDsr, order.leadTimeDays, order.status]);
    const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "magani-" + orgId.toLowerCase() + "-dispatch-manifest-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    pushActivity("Dispatch manifest exported (" + queue.length + " reorder(s))");
  };

  const toggleMedicineSelection = (medicine: { name: string; category: string; unit: string }) => {
    setSelectedMedicineNames((current) => {
      if (current.includes(medicine.name)) {
        setStockDrafts((drafts) => {
          const next = { ...drafts };
          delete next[medicine.name];
          return next;
        });
        return current.filter((name) => name !== medicine.name);
      }
      setStockDrafts((drafts) => ({
        ...drafts,
        [medicine.name]: drafts[medicine.name] || { quantity: "", unit: medicine.unit || "packs", expiryDate: "" },
      }));
      return [...current, medicine.name];
    });
  };

  const updateStockDraft = (name: string, field: "quantity" | "unit" | "expiryDate", value: string) => {
    setStockDrafts((current) => ({
      ...current,
      [name]: { ...(current[name] || { quantity: "", unit: "packs", expiryDate: "" }), [field]: value },
    }));
  };

  const handleSaveLeadTime = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeadTimeError("");
    const days = Number(leadInput);
    if (!Number.isInteger(days) || days < 1 || days > 60) {
      setLeadTimeError("Enter a whole number between 1 and 60 days.");
      return;
    }
    setSavingLeadTime(true);
    try {
      const response = await fetch("/api/supplier/lead-time", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days }),
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; leadTimeDays?: number; error?: string };
      if (!response.ok || !data.ok || !Number.isInteger(data.leadTimeDays)) {
        throw new Error(data.error || "Lead-time update failed (HTTP " + response.status + ").");
      }
      updateSupplierLeadTime(data.leadTimeDays as number);
      pushActivity("Supplier lead time saved: " + data.leadTimeDays + " days");
      setShowLeadModal(false);
    } catch (error) {
      setLeadTimeError(error instanceof Error ? error.message : "Could not save the lead time. Please try again.");
    } finally {
      setSavingLeadTime(false);
    }
  };

  const handleFlagNearExpiry = async () => {
    const targetSku = expirySku || catalog[0]?.sku || "";
    const target = catalog.find((item) => item.sku === targetSku);
    if (!target) { setExpiryError("Choose a catalogue item to flag."); return; }
    const catalogId = Number(target.id);
    if (!Number.isInteger(catalogId) || catalogId < 1) {
      setExpiryError("This catalogue item has no valid database ID. Refresh the catalogue and try again.");
      return;
    }
    setExpiryError("");
    setFlaggingExpiry(true);
    try {
      const response = await fetch("/api/catalog/" + catalogId + "/flag-expiry", { method: "PATCH" });
      const data = await response.json().catch(() => ({})) as {
        ok?: boolean; error?: string;
        item?: { id: number; sku: string; name: string; category: string; depot_stock: number; unit: string; nearest_expiry: string; expiry_risk: "critical" | "watch" | "healthy" };
      };
      if (!response.ok || !data.ok || !data.item) {
        throw new Error(data.error || "Could not flag this stock (HTTP " + response.status + ").");
      }
      const updated: CatalogItem = {
        id: String(data.item.id), sku: data.item.sku, name: data.item.name,
        category: data.item.category, depotStock: data.item.depot_stock,
        unit: data.item.unit, nearestExpiry: data.item.nearest_expiry || "—",
        expiryRisk: data.item.expiry_risk,
      };
      setCatalog((current) => current.map((item) => item.id === updated.id ? updated : item));
      pushActivity("Short-dated stock flagged for priority review (" + updated.name + ")");
      setShowExpiryModal(false);
    } catch (error) {
      setExpiryError(error instanceof Error ? error.message : "Could not flag this stock. Please try again.");
    } finally {
      setFlaggingExpiry(false);
    }
  };

    const handleBulkAddCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatalogEntryError("");
    if (selectedMedicineNames.length === 0) {
      setCatalogEntryError("Select at least one medicine.");
      return;
    }
    const items = selectedMedicineNames.map((name) => {
      const medicine = medicineOptions.find((option) => option.name === name);
      const draft = stockDrafts[name];
      return {
        name,
        category: medicine?.category || "Other",
        quantity: Number(draft?.quantity),
        unit: draft?.unit?.trim() || medicine?.unit || "packs",
        expiryDate: draft?.expiryDate || "",
      };
    });
    if (items.some((item) => !Number.isInteger(item.quantity) || item.quantity < 0 || !item.expiryDate)) {
      setCatalogEntryError("Enter a whole-number quantity and expiry date for every selected medicine.");
      return;
    }

    setSavingBulkStock(true);
    try {
      const response = await fetch("/api/catalog/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const data = await response.json() as {
        ok?: boolean; error?: string;
        items?: { id: number; sku: string; name: string; category: string; depot_stock: number; unit: string; nearest_expiry: string; expiry_risk: "critical" | "watch" | "healthy" }[];
      };
      if (!response.ok || !data.ok || !data.items) throw new Error(data.error || "Magani could not save the stock entries.");
      const savedItems: CatalogItem[] = data.items.map((item) => ({
        id: String(item.id), sku: item.sku, name: item.name, category: item.category,
        depotStock: item.depot_stock, unit: item.unit, nearestExpiry: item.nearest_expiry || "—",
        expiryRisk: item.expiry_risk,
      }));
      setCatalog((current) => {
        const updated = [...current];
        savedItems.forEach((item) => {
          const index = updated.findIndex((existing) => existing.id === item.id);
          if (index >= 0) updated[index] = item;
          else updated.unshift(item);
        });
        return updated;
      });
      pushActivity(`Stock updated for ${savedItems.length} medicine(s)`);
      setSelectedMedicineNames([]);
      setStockDrafts({});
      setMedicineSearch("");
      setShowAddCatalogModal(false);
    } catch (error) {
      setCatalogEntryError(error instanceof Error ? error.message : "Unable to save stock. Please try again.");
    } finally {
      setSavingBulkStock(false);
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
                  { id: "contracts", label: pendingContracts.length ? `Contracts (${pendingContracts.length})` : "Contracts" },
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
            <GlobalSearch role="supplier" orgCode={orgId} />
            <div className="dash-notification-wrap">
              <button type="button" className="dash-icon-btn" aria-label="Open supplier notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}>
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4 6.5a4 4 0 118 0c0 2.5 1 3.8 1.5 4.5H2.5C3 10.3 4 9 4 6.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                  <path d="M6.5 13a1.5 1.5 0 003 0" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
                {(pendingContracts.length + criticalCount) > 0 && <span className="dash-bell-count">{pendingContracts.length + criticalCount > 9 ? "9+" : pendingContracts.length + criticalCount}</span>}
              </button>
              {notificationsOpen && (
                <section className="dash-notification-panel" aria-label="Supplier notifications">
                  <div className="dash-notification-head">
                    <div><strong>Notifications</strong><span>{pendingContracts.length + criticalCount} items need attention</span></div>
                    <button type="button" onClick={() => setNotificationsOpen(false)} aria-label="Close notifications">×</button>
                  </div>
                  <div className="dash-notification-list">
                    {pendingContracts.map((contract) => (
                      <button key={contract.id} type="button" className="dash-notification-item" onClick={() => { setActiveTab("contracts"); setNotificationsOpen(false); }}>
                        <span className="dash-notification-mark critical">!</span>
                        <span className="dash-notification-copy"><strong>Contract awaiting your signature</strong><span>{contract.clinicName} sent a supplier agreement for review.</span></span>
                        <span className="dash-notification-chevron">›</span>
                      </button>
                    ))}
                    {criticalCount > 0 && <button type="button" className="dash-notification-item" onClick={() => { setActiveTab("queue"); setNotificationsOpen(false); }}><span className="dash-notification-mark critical">!</span><span className="dash-notification-copy"><strong>Urgent reorders</strong><span>{criticalCount} facility reorder(s) need attention.</span></span><span className="dash-notification-chevron">›</span></button>}
                    {pendingContracts.length === 0 && criticalCount === 0 && <p style={{ margin: 0, padding: 14, color: "#6b7268", fontSize: "0.84rem" }}>You are all caught up.</p>}
                  </div>
                </section>
              )}
            </div>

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

        {activeTab === "contracts" && (
          <section className="dash-table-card">
            <div className="dash-panel-head">
              <h2 className="dash-panel-title">Clinic Contracts</h2>
              <button type="button" className="dash-pill-btn" onClick={() => void store.refreshFromApi(undefined, orgId)}>Refresh</button>
            </div>
            {contractActionError && <p role="alert" style={{ color: "#a33", padding: "8px 14px" }}>{contractActionError}</p>}
            {supplierContracts.length === 0 ? (
              <p style={{ padding: "18px 0", fontSize: "0.84rem", color: "#6b7268" }}>No clinics have sent a contract to this supplier account yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {supplierContracts.map((contract) => (
                  <article key={contract.id} style={{ border: "1px solid #e8e5dc", borderRadius: 12, padding: 16, display: "grid", gap: 10 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                      <div><strong>{contract.clinicName}</strong><div style={{ color: "#6b7268", fontSize: "0.8rem" }}>{contract.clinicOrgCode} · Sent {new Date(contract.signedAt).toLocaleDateString()}</div></div>
                      <span className={`dash-status-pill ${contract.status === "Active" ? "healthy" : "watch"}`}>{contract.status === "Active" ? "✓ Fully signed" : contract.status === "Terminated" ? "Terminated" : "Awaiting supplier signature"}</span>
                    </div>
                    <div style={{ color: "#62695f", fontSize: "0.84rem" }}>Clinic signatory: {contract.clinicSignedBy || contract.signedBy || "Not recorded"}{contract.supplierSignedBy ? ` · Supplier signatory: ${contract.supplierSignedBy}` : ""}</div>
                    {contract.status === "Terminated" && (
                      <div style={{ background: "#fbf4f0", borderRadius: 10, padding: 12, fontSize: "0.82rem", color: "#70483b" }}>
                        <strong>Terminated by {contract.terminatedByName || contract.terminatedByRole || "organisation"}</strong>
                        <div>{contract.terminationReason}</div>
                        <small>{contract.terminatedAt ? new Date(contract.terminatedAt).toLocaleString() : ""}</small>
                      </div>
                    )}
                    {(contract.status === "Active" || contract.status === "Pending Supplier Signature") && (
                      <button type="button" className="dash-pill-btn" style={{ justifySelf: "start", color: "#9b3d2f" }} onClick={() => void handleTerminateContract(contract.id)}>Terminate contract</button>
                    )}
                    {contract.status === "Pending Supplier Signature" && (
                      <div style={{ display: "grid", gap: 10 }}>
                        <div style={{ background: "#f7f6f1", borderRadius: 10, padding: 12, fontSize: "0.82rem", color: "#555d52", lineHeight: 1.55 }}>
                          <strong>Supplier relationship terms</strong>
                          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                            <li>Keep catalogue, stock quantities and expiry information accurate.</li>
                            <li>Communicate availability, lead-time changes and delivery delays promptly.</li>
                            <li>Supply only products that meet applicable quality and regulatory requirements.</li>
                            <li>Clinic orders, prices, payment terms and delivery schedules remain subject to separately agreed purchase-order terms.</li>
                          </ul>
                          <p style={{ margin: "7px 0 0" }}>This records acceptance of the Magani supplier relationship; it does not replace a separately negotiated legal agreement.</p>
                        </div>
                        <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: "0.82rem", color: "#555d52" }}>
                          <input type="checkbox" checked={contractConsent} onChange={(event) => setContractConsent(event.target.checked)} />
                          I have reviewed these terms and am authorised to accept on behalf of this supplier.
                        </label>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "end" }}>
                          <label style={{ flex: "1 1 220px", fontSize: "0.8rem", color: "#62695f" }}>Your authorised signatory<input className="auth-input" value={contractSigner} onChange={(event) => setContractSigner(event.target.value)} placeholder="Full name of authorised signatory" /></label>
                          <button type="button" className="btn-dark-pill" disabled={Boolean(signingContractId) || !contractConsent} onClick={() => void handleSignIncomingContract(contract.id)}>{signingContractId === contract.id ? "Signing…" : "Agree & Sign Contract"}</button>
                        </div>
                      </div>
                    )}
                  </article>
                ))}
              </div>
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

      {/* BULK ADD STOCK MODAL */}
      {showAddCatalogModal && (
        <div className="dash-modal-center" role="presentation" onClick={(e) => {
          if (e.target === e.currentTarget && !savingBulkStock) setShowAddCatalogModal(false);
        }}>
          <div className="dash-modal-card" role="dialog" aria-modal="true" aria-label="Add medicine stock"
            style={{ width: "min(760px, calc(100vw - 28px))", maxHeight: "90vh", overflowY: "auto" }}>
            <div className="dash-panel-head">
              <div>
                <h2 className="dash-panel-title">Add medicine stock</h2>
                <p style={{ margin: "5px 0 0", color: "#687064", fontSize: "0.82rem" }}>
                  Select every medicine you carry, then enter its quantity and expiry date.
                </p>
              </div>
              <button type="button" className="dash-pill-btn" disabled={savingBulkStock} onClick={() => setShowAddCatalogModal(false)}>Close</button>
            </div>
            <form onSubmit={handleBulkAddCatalog} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <input type="search" className="auth-input" placeholder="Search medicines by name or category..."
                aria-label="Search medicine catalogue" value={medicineSearch} onChange={(e) => setMedicineSearch(e.target.value)} />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", fontSize: "0.82rem" }}>
                <strong>Available medicines ({medicineOptions.length})</strong>
                <span style={{ color: "#687064" }}>{selectedMedicineNames.length} selected</span>
              </div>
              <div style={{ maxHeight: "230px", overflowY: "auto", border: "1px solid #e4e5dc", borderRadius: "12px", padding: "6px 12px" }}>
                {medicineOptionsError ? (
                  <p role="alert" style={{ padding: "12px", color: "#b42318", fontSize: "0.84rem" }}>
                    {medicineOptionsError}
                  </p>
                ) : filteredMedicineOptions.length === 0 ? (
                  <p style={{ padding: "12px", color: "#687064", fontSize: "0.84rem" }}>
                    No medicines are available in the shared list yet. Please contact Magani support.
                  </p>
                ) : filteredMedicineOptions.map((medicine) => (
                  <label key={medicine.name} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "9px 2px", borderBottom: "1px solid #f0f0e9", cursor: "pointer" }}>
                    <input type="checkbox" checked={selectedMedicineNames.includes(medicine.name)} onChange={() => toggleMedicineSelection(medicine)} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: "block", fontSize: "0.86rem" }}>{medicine.name}</strong>
                      <span style={{ display: "block", color: "#73796f", fontSize: "0.75rem" }}>{medicine.category}</span>
                    </span>
                    <span style={{ color: "#73796f", fontSize: "0.76rem" }}>{medicine.unit}</span>
                  </label>
                ))}
              </div>
              {selectedMedicineNames.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  <strong style={{ fontSize: "0.9rem" }}>Stock details</strong>
                  {selectedMedicineNames.map((name) => {
                    const draft = stockDrafts[name] || { quantity: "", unit: "packs", expiryDate: "" };
                    return (
                      <div key={name} style={{ border: "1px solid #e4e5dc", borderRadius: "12px", padding: "12px", display: "grid", gridTemplateColumns: "minmax(0, 1.5fr) minmax(90px, 0.7fr) minmax(90px, 0.7fr) minmax(130px, 1fr)", gap: "9px", alignItems: "end" }}>
                        <strong style={{ fontSize: "0.82rem", lineHeight: 1.35 }}>{name}</strong>
                        <label style={{ fontSize: "0.72rem", color: "#687064" }}>Quantity
                          <input type="number" min="0" step="1" required className="auth-input" style={{ marginTop: "4px" }} value={draft.quantity} onChange={(e) => updateStockDraft(name, "quantity", e.target.value)} />
                        </label>
                        <label style={{ fontSize: "0.72rem", color: "#687064" }}>Unit
                          <input type="text" required className="auth-input" style={{ marginTop: "4px" }} value={draft.unit} onChange={(e) => updateStockDraft(name, "unit", e.target.value)} />
                        </label>
                        <label style={{ fontSize: "0.72rem", color: "#687064" }}>Nearest expiry
                          <input type="date" required className="auth-input" style={{ marginTop: "4px" }} value={draft.expiryDate} onChange={(e) => updateStockDraft(name, "expiryDate", e.target.value)} />
                        </label>
                      </div>
                    );
                  })}
                </div>
              )}
              {catalogEntryError && <p role="alert" style={{ margin: 0, color: "#b42318", fontSize: "0.82rem" }}>{catalogEntryError}</p>}
              <button type="submit" className="btn-dark-pill" disabled={savingBulkStock || selectedMedicineNames.length === 0}>
                {savingBulkStock ? "Saving stock..." : `Add stock for ${selectedMedicineNames.length} selected medicine(s)`}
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
            <form onSubmit={handleSaveLeadTime} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <input
                type="number"
                min={1}
                max={60}
                required
                className="auth-input"
                value={leadInput}
                onChange={(e) => setLeadInput(e.target.value)}
              />
              {leadTimeError && <p role="alert" style={{ margin: 0, color: "#a33", fontSize: "0.82rem" }}>{leadTimeError}</p>}
              <button type="submit" className="btn-dark-pill" disabled={savingLeadTime}>
                {savingLeadTime ? "Saving…" : "Save Lead Time"}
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
                <p style={{ margin: "8px 0", fontSize: "0.8rem", color: "#62695f" }}>
                  This marks the selected catalogue item as critical for priority review. It does not automatically dispatch or transfer stock.
                </p>
                {expiryError && <p role="alert" style={{ margin: 0, color: "#a33", fontSize: "0.82rem" }}>{expiryError}</p>}
                <button type="button" className="btn-dark-pill" onClick={handleFlagNearExpiry} disabled={flaggingExpiry}>
                  {flaggingExpiry ? "Flagging…" : "Flag for Priority Review"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
      <MaganiCopilotDrawer
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        onNavigate={(section) => { const allowed: SupplierTab[] = ["dashboard","queue","dispatches","catalog"]; if (allowed.includes(section as SupplierTab)) setActiveTab(section as SupplierTab); setCopilotOpen(false); }}
        roleLabel={`Medical Supplier (${supplierName})`}
        session={session}
        dashboardContext={{
          currentSection: activeTab,
          supplierOverview: { name: supplierName, code: orgId, jurisdiction, country: session?.country, averageLeadTimeDays: avgLeadDays },
          incomingOrderQueue: queue.slice(0, 80),
          supplierCatalogue: catalog.slice(0, 100),
          dispatchRecords: dispatches.slice(0, 80),
          orderMetrics: { total: totalOrders, critical: criticalCount, ready: readyCount, watch: watchCount },
          recentSupplierActivity: activities,
        }}
      />
    </div>
  );
};
