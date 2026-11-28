import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ClusterScope } from "./supervisorData";

const STORAGE_KEY = "magani-shared-state-v1";

export interface FacilityRecord {
  orgCode: string;
  name: string;
  country: "kenya" | "nigeria";
  jurisdiction: string;
  stockBufferDays: number;
}

export interface CommodityStockItem {
  id: string;
  facilityOrgCode: string;
  facilityName: string;
  drugName: string;
  category: string;
  currentPacks: number;
  dailyBurn: number;
  daysRemaining: number;
  leadTimeDays: number;
  status: "critical" | "watch" | "healthy";
  time: string;
  peerMatch: string;
  supplierOrgCode?: string;
}

export interface StockEventRecord {
  id: string;
  facilityOrgCode: string;
  facilityName: string;
  drugName: string;
  category: string;
  packsCounted: number;
  dailyBurn: number;
  leadTimeDays: number;
  offlineQueued: boolean;
  synced: boolean;
  createdAt: string;
}

export interface SharedAnomalyItem {
  id: string;
  facilityOrgCode: string;
  facility: string;
  type: "Stock Identity" | "10x Typo" | "Missing Log";
  commodity: string;
  detail: string;
  status: "Pending" | "Confirmed" | "Dismissed";
  createdAt: string;
}

export interface SharedTransferItem {
  id: string;
  cluster: ClusterScope;
  receivingClinicCode: string;
  receivingClinic: string;
  donorClinic: string;
  commodity: string;
  transferUnits: string;
  packsCount: number;
  dsrDays: number;
  travelLabel: string;
  donorPostTransferBuffer: string;
  expiryCheck: string;
  status: "critical" | "watch" | "unknown" | "healthy";
  approvalStatus: "Pending" | "Approved";
}

export interface SharedSupplierOrder {
  id: string;
  time: string;
  facilityOrgCode: string;
  facility: string;
  supplierOrgCode: string;
  supplierName: string;
  commodity: string;
  batchId: string;
  requestedUnits: number;
  depotAvailable: number;
  unitLabel: string;
  facilityDsr: number;
  dispatchWindow: string;
  leadTimeDays: number;
  status: "critical" | "watch" | "healthy";
  dispatched: boolean;
  category: string;
}

export interface SupplierDirectoryEntry {
  org_code: string;
  name: string;
  registry_code: string;
  country: "kenya" | "nigeria";
  county_state: string;
  sub_county_lga: string;
  contact_person: string;
  catalog_count: number;
}

export interface SupplierContract {
  id: string;
  clinicOrgCode: string;
  clinicName: string;
  supplierOrgCode: string;
  supplierName: string;
  signedBy: string;
  status: "Active";
  signedAt: string;
}

export interface SharedActivity {
  id: string;
  role: "clinic" | "supplier" | "supervisor";
  title: string;
  timeAgo: string;
  kind: "count" | "transfer" | "typo" | "sms" | "dispatch" | "contract";
}

export interface SharedStateSnapshot {
  facilities: FacilityRecord[];
  commodities: CommodityStockItem[];
  stockEvents: StockEventRecord[];
  anomalies: SharedAnomalyItem[];
  transfers: SharedTransferItem[];
  supplierOrders: SharedSupplierOrder[];
  contracts: SupplierContract[];
  activities: SharedActivity[];
  supplierLeadTimeDays: number;
}

function emptySharedState(): SharedStateSnapshot {
  return {
    facilities: [],
    commodities: [],
    stockEvents: [],
    anomalies: [],
    transfers: [],
    supplierOrders: [],
    contracts: [],
    activities: [],
    supplierLeadTimeDays: 10,
  };
}

function loadSharedState(): SharedStateSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SharedStateSnapshot>;
      return { ...emptySharedState(), ...parsed };
    }
  } catch {
    // ignore parse errors
  }
  return emptySharedState();
}

interface MaganiContextValue extends SharedStateSnapshot {
  suppliersDirectory: SupplierDirectoryEntry[];
  syncing: boolean;
  refreshFromApi: (clinicOrgCode?: string, supplierOrgCode?: string) => Promise<void>;
  logClinicStockCount: (input: {
    facilityOrgCode: string;
    facilityName: string;
    drugName: string;
    category: string;
    packs: number;
    dailyBurn: number;
    leadTimeDays: number;
    peerMatch: string;
    offlineQueued: boolean;
    typoFlagged?: boolean;
    typoDetail?: string;
    supplierOrgCode?: string;
  }) => Promise<void>;
  syncOfflineQueue: (facilityOrgCode: string) => Promise<number>;
  reportAnomaly: (input: {
    facilityOrgCode: string;
    facility: string;
    type: SharedAnomalyItem["type"];
    commodity: string;
    detail: string;
  }) => Promise<void>;
  resolveAnomaly: (id: string, status: "Confirmed" | "Dismissed") => Promise<void>;
  requestPeerTransfer: (input: {
    cluster: ClusterScope;
    receivingClinicCode: string;
    receivingClinic: string;
    donorClinic: string;
    commodity: string;
    packsCount: number;
    dsrDays: number;
    travelLabel: string;
    status: "critical" | "watch";
  }) => Promise<void>;
  approvePeerTransfer: (id: string) => Promise<void>;
  createSupplierReorder: (input: {
    facilityOrgCode: string;
    facilityName: string;
    supplierOrgCode: string;
    supplierName: string;
    commodity: string;
    batchId: string;
    requestedUnits: number;
    depotAvailable: number;
    unitLabel: string;
    facilityDsr: number;
    status: "critical" | "watch" | "healthy";
    category: string;
  }) => Promise<void>;
  dispatchSupplierOrder: (orderId: string) => Promise<void>;
  updateSupplierLeadTime: (days: number) => void;
  signSupplierContract: (input: {
    clinicOrgCode: string;
    clinicName: string;
    supplierOrgCode: string;
    supplierName: string;
    signedBy: string;
  }) => Promise<void>;
  pushSharedActivity: (
    role: SharedActivity["role"],
    title: string,
    kind?: SharedActivity["kind"]
  ) => void;
  resetDemoData: () => void;
}

const MaganiContext = createContext<MaganiContextValue | null>(null);

export const MaganiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<SharedStateSnapshot>(() => loadSharedState());
  const [suppliersDirectory, setSuppliersDirectory] = useState<SupplierDirectoryEntry[]>([]);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

  const pushSharedActivity = useCallback(
    (role: SharedActivity["role"], title: string, kind: SharedActivity["kind"] = "count") => {
      setState((prev) => ({
        ...prev,
        activities: [
          {
            id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            role,
            title,
            timeAgo: "Just now",
            kind,
          },
          ...prev.activities.slice(0, 29),
        ],
      }));
    },
    []
  );

  const refreshFromApi = useCallback(async (clinicOrgCode?: string, supplierOrgCode?: string) => {
    setSyncing(true);
    try {
      const [supRes, conRes, reqRes, anomRes, trRes, stockRes] = await Promise.all([
        fetch("/api/suppliers"),
        fetch(
          clinicOrgCode
            ? `/api/contracts?clinicOrgCode=${encodeURIComponent(clinicOrgCode)}`
            : supplierOrgCode
              ? `/api/contracts?supplierOrgCode=${encodeURIComponent(supplierOrgCode)}`
              : "/api/contracts"
        ),
        fetch(
          supplierOrgCode
            ? `/api/reorders?supplierOrgCode=${encodeURIComponent(supplierOrgCode)}`
            : "/api/reorders"
        ),
        fetch("/api/anomalies"),
        fetch("/api/transfers"),
        fetch(
          clinicOrgCode
            ? `/api/stock-counts?facilityOrgCode=${encodeURIComponent(clinicOrgCode)}`
            : "/api/stock-counts"
        ),
      ]);

      if (supRes.ok) {
        const supData = (await supRes.json()) as { ok?: boolean; suppliers?: SupplierDirectoryEntry[] };
        if (supData.ok && supData.suppliers) setSuppliersDirectory(supData.suppliers);
      }

      setState((prev) => {
        const next = { ...prev };
        return next;
      });

      if (conRes.ok) {
        const conData = (await conRes.json()) as {
          ok?: boolean;
          contracts?: {
            id: number;
            clinic_org_code: string;
            clinic_name: string;
            supplier_org_code: string;
            supplier_name: string;
            signed_by: string;
            status: "Active";
            signed_at: string;
          }[];
        };
        if (conData.ok && conData.contracts) {
          setState((prev) => ({
            ...prev,
            contracts: conData.contracts!.map((c) => ({
              id: String(c.id),
              clinicOrgCode: c.clinic_org_code,
              clinicName: c.clinic_name,
              supplierOrgCode: c.supplier_org_code,
              supplierName: c.supplier_name,
              signedBy: c.signed_by,
              status: "Active",
              signedAt: c.signed_at,
            })),
          }));
        }
      }

      if (reqRes.ok) {
        const reqData = (await reqRes.json()) as {
          ok?: boolean;
          items?: {
            id: number;
            facility_org_code: string;
            facility_name: string;
            supplier_org_code: string;
            commodity: string;
            batch_id: string;
            requested_units: number;
            unit_label: string;
            facility_dsr: number;
            status: "critical" | "watch" | "healthy";
            created_at: string;
          }[];
        };
        if (reqData.ok && reqData.items) {
          setState((prev) => ({
            ...prev,
            supplierOrders: reqData.items!.map((r) => ({
              id: String(r.id),
              time: new Date(r.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              facilityOrgCode: r.facility_org_code,
              facility: r.facility_name,
              supplierOrgCode: r.supplier_org_code,
              supplierName: r.supplier_org_code || "Supplier",
              commodity: r.commodity,
              batchId: r.batch_id || "PENDING",
              requestedUnits: r.requested_units,
              depotAvailable: 0,
              unitLabel: r.unit_label,
              facilityDsr: r.facility_dsr,
              dispatchWindow: `${prev.supplierLeadTimeDays}d standard`,
              leadTimeDays: prev.supplierLeadTimeDays,
              status: r.status,
              dispatched: r.status === "healthy",
              category: "General",
            })),
          }));
        }
      }

      if (anomRes.ok) {
        const anomData = (await anomRes.json()) as {
          ok?: boolean;
          items?: {
            id: number;
            facility_org_code: string;
            facility_name: string;
            type: SharedAnomalyItem["type"];
            detail: string;
            commodity: string;
            status: SharedAnomalyItem["status"];
            created_at: string;
          }[];
        };
        if (anomData.ok && anomData.items) {
          setState((prev) => ({
            ...prev,
            anomalies: anomData.items!.map((a) => ({
              id: String(a.id),
              facilityOrgCode: a.facility_org_code,
              facility: a.facility_name,
              type: a.type,
              commodity: a.commodity,
              detail: a.detail,
              status: a.status,
              createdAt: a.created_at,
            })),
          }));
        }
      }

      if (trRes.ok) {
        const trData = (await trRes.json()) as {
          ok?: boolean;
          items?: {
            id: number;
            cluster: ClusterScope;
            receiving_clinic_code: string;
            receiving_clinic: string;
            donor_clinic: string;
            commodity: string;
            transfer_units: string;
            dsr_days: number;
            travel_label: string;
            donor_post_buffer: string;
            expiry_check: string;
            status: SharedTransferItem["status"];
          }[];
        };
        if (trData.ok && trData.items) {
          setState((prev) => ({
            ...prev,
            transfers: trData.items!.map((t) => ({
              id: String(t.id),
              cluster: t.cluster,
              receivingClinicCode: t.receiving_clinic_code,
              receivingClinic: t.receiving_clinic,
              donorClinic: t.donor_clinic,
              commodity: t.commodity,
              transferUnits: t.transfer_units,
              packsCount: parseInt(t.transfer_units, 10) || 40,
              dsrDays: t.dsr_days,
              travelLabel: t.travel_label,
              donorPostTransferBuffer: t.donor_post_buffer,
              expiryCheck: t.expiry_check,
              status: t.status,
              approvalStatus: t.status === "healthy" ? "Approved" : "Pending",
            })),
          }));
        }
      }

      if (stockRes.ok) {
        const stockData = (await stockRes.json()) as {
          ok?: boolean;
          items?: {
            id: number;
            facility_org_code: string;
            facility_name: string;
            drug_name: string;
            category: string;
            current_packs: number;
            daily_burn: number;
            days_remaining: number;
            lead_time_days: number;
            status: "critical" | "watch" | "healthy";
            peer_match: string;
            supplier_org_code: string;
            updated_at: string;
          }[];
        };
        if (stockData.ok && stockData.items) {
          setState((prev) => ({
            ...prev,
            commodities: stockData.items!.map((s) => ({
              id: String(s.id),
              facilityOrgCode: s.facility_org_code,
              facilityName: s.facility_name,
              drugName: s.drug_name,
              category: s.category,
              currentPacks: s.current_packs,
              dailyBurn: s.daily_burn,
              daysRemaining: s.days_remaining,
              leadTimeDays: s.lead_time_days,
              status: s.status,
              time: new Date(s.updated_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              peerMatch: s.peer_match || "Nearest Hub",
              supplierOrgCode: s.supplier_org_code,
            })),
          }));
        }
      }
    } catch {
      // keep existing local state if API unreachable
    } finally {
      setSyncing(false);
    }
  }, []);

  const reportAnomaly = useCallback(
    async (input: {
      facilityOrgCode: string;
      facility: string;
      type: SharedAnomalyItem["type"];
      commodity: string;
      detail: string;
    }) => {
      let id = `an-${Date.now()}`;
      try {
        const res = await fetch("/api/anomalies", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            facilityOrgCode: input.facilityOrgCode,
            facilityName: input.facility,
            type: input.type,
            commodity: input.commodity,
            detail: input.detail,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { item?: { id: number } };
          if (data.item?.id) id = String(data.item.id);
        }
      } catch {
        // fallback local
      }
      setState((prev) => ({
        ...prev,
        anomalies: [
          {
            id,
            facilityOrgCode: input.facilityOrgCode,
            facility: input.facility,
            type: input.type,
            commodity: input.commodity,
            detail: input.detail,
            status: "Pending",
            createdAt: new Date().toISOString(),
          },
          ...prev.anomalies,
        ],
      }));
    },
    []
  );

  const logClinicStockCount = useCallback(
    async (input: {
      facilityOrgCode: string;
      facilityName: string;
      drugName: string;
      category: string;
      packs: number;
      dailyBurn: number;
      leadTimeDays: number;
      peerMatch: string;
      offlineQueued: boolean;
      typoFlagged?: boolean;
      typoDetail?: string;
      supplierOrgCode?: string;
    }) => {
      const daysRemaining = Math.max(0, Math.round(input.packs / Math.max(1, input.dailyBurn)));
      const status: "critical" | "watch" | "healthy" =
        daysRemaining < input.leadTimeDays || daysRemaining < 7
          ? "critical"
          : daysRemaining <= 14
            ? "watch"
            : "healthy";

      const eventId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `ev-${Date.now()}`;

      const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

      setState((prev) => {
        const existingIdx = prev.commodities.findIndex(
          (c) =>
            c.facilityOrgCode === input.facilityOrgCode &&
            c.drugName.toLowerCase() === input.drugName.toLowerCase()
        );
        const updatedItem: CommodityStockItem = {
          id: existingIdx >= 0 ? prev.commodities[existingIdx].id : `al-${Date.now()}`,
          facilityOrgCode: input.facilityOrgCode,
          facilityName: input.facilityName,
          drugName: input.drugName,
          category: input.category,
          currentPacks: input.packs,
          dailyBurn: input.dailyBurn,
          daysRemaining,
          leadTimeDays: input.leadTimeDays,
          status,
          time: nowTime,
          peerMatch: input.peerMatch,
          supplierOrgCode: input.supplierOrgCode,
        };

        const commodities =
          existingIdx >= 0
            ? prev.commodities.map((c, i) => (i === existingIdx ? updatedItem : c))
            : [updatedItem, ...prev.commodities];

        const stockEvent: StockEventRecord = {
          id: eventId,
          facilityOrgCode: input.facilityOrgCode,
          facilityName: input.facilityName,
          drugName: input.drugName,
          category: input.category,
          packsCounted: input.packs,
          dailyBurn: input.dailyBurn,
          leadTimeDays: input.leadTimeDays,
          offlineQueued: input.offlineQueued,
          synced: !input.offlineQueued,
          createdAt: new Date().toISOString(),
        };

        return {
          ...prev,
          commodities,
          stockEvents: [stockEvent, ...prev.stockEvents],
          activities: [
            {
              id: `act-${Date.now()}`,
              role: "clinic",
              title: input.offlineQueued
                ? `Offline count queued (${input.drugName.split(" ")[0]})`
                : `Count logged (${input.drugName.split(" ")[0]} · ${daysRemaining}d DSR)`,
              timeAgo: "Just now",
              kind: input.typoFlagged ? "typo" : "count",
            },
            ...prev.activities.slice(0, 29),
          ],
        };
      });

      if (!input.offlineQueued) {
        try {
          await fetch("/api/stock-counts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              facilityOrgCode: input.facilityOrgCode,
              facilityName: input.facilityName,
              drugName: input.drugName,
              category: input.category,
              currentPacks: input.packs,
              dailyBurn: input.dailyBurn,
              daysRemaining,
              leadTimeDays: input.leadTimeDays,
              status,
              peerMatch: input.peerMatch,
              supplierOrgCode: input.supplierOrgCode ?? "",
            }),
          });
        } catch {
          // fallback local
        }
      }

      if (input.typoFlagged && input.typoDetail) {
        await reportAnomaly({
          facilityOrgCode: input.facilityOrgCode,
          facility: input.facilityName,
          type: "10x Typo",
          commodity: input.drugName,
          detail: input.typoDetail,
        });
      }
    },
    [reportAnomaly]
  );

  const syncOfflineQueue = useCallback(async (facilityOrgCode: string) => {
    let syncedCount = 0;
    setState((prev) => {
      const queued = prev.stockEvents.filter(
        (e) => e.facilityOrgCode === facilityOrgCode && e.offlineQueued && !e.synced
      );
      syncedCount = queued.length;
      if (syncedCount === 0) return prev;
      return {
        ...prev,
        stockEvents: prev.stockEvents.map((e) =>
          e.facilityOrgCode === facilityOrgCode && e.offlineQueued ? { ...e, synced: true } : e
        ),
        activities: [
          {
            id: `act-${Date.now()}`,
            role: "clinic",
            title: `Synced ${syncedCount} offline count(s) to Supervisor`,
            timeAgo: "Just now",
            kind: "count",
          },
          ...prev.activities.slice(0, 29),
        ],
      };
    });
    return syncedCount;
  }, []);

  const resolveAnomaly = useCallback(
    async (id: string, status: "Confirmed" | "Dismissed") => {
      try {
        await fetch(`/api/anomalies/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
      } catch {
        // ignore network
      }
      setState((prev) => ({
        ...prev,
        anomalies: prev.anomalies.map((a) => (a.id === id ? { ...a, status } : a)),
        activities: [
          {
            id: `oa-${Date.now()}`,
            role: "supervisor",
            title: status === "Confirmed" ? "Anomaly confirmed" : "Anomaly dismissed",
            timeAgo: "Just now",
            kind: "typo",
          },
          ...prev.activities.slice(0, 29),
        ],
      }));
    },
    []
  );

  const requestPeerTransfer = useCallback(
    async (input: {
      cluster: ClusterScope;
      receivingClinicCode: string;
      receivingClinic: string;
      donorClinic: string;
      commodity: string;
      packsCount: number;
      dsrDays: number;
      travelLabel: string;
      status: "critical" | "watch";
    }) => {
      let id = `tr-${Date.now()}`;
      const transferUnits = `${input.packsCount} packs`;
      try {
        const res = await fetch("/api/transfers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cluster: input.cluster,
            receivingClinicCode: input.receivingClinicCode,
            receivingClinic: input.receivingClinic,
            donorClinic: input.donorClinic,
            commodity: input.commodity,
            transferUnits,
            dsrDays: input.dsrDays,
            travelLabel: input.travelLabel,
            status: input.status,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { item?: { id: number } };
          if (data.item?.id) id = String(data.item.id);
        }
      } catch {
        // fallback local
      }
      setState((prev) => ({
        ...prev,
        transfers: [
          {
            id,
            cluster: input.cluster,
            receivingClinicCode: input.receivingClinicCode,
            receivingClinic: input.receivingClinic,
            donorClinic: input.donorClinic,
            commodity: input.commodity,
            transferUnits,
            packsCount: input.packsCount,
            dsrDays: input.dsrDays,
            travelLabel: input.travelLabel,
            donorPostTransferBuffer: "22 days remaining after transfer",
            expiryCheck: "Verified",
            status: input.status,
            approvalStatus: "Pending",
          },
          ...prev.transfers,
        ],
        activities: [
          {
            id: `act-${Date.now()}`,
            role: "clinic",
            title: `Peer transfer requested (${input.commodity.split(" ")[0]})`,
            timeAgo: "Just now",
            kind: "transfer",
          },
          ...prev.activities.slice(0, 29),
        ],
      }));
    },
    []
  );

  const approvePeerTransfer = useCallback(async (id: string) => {
    try {
      await fetch(`/api/transfers/${encodeURIComponent(id)}/approve`, { method: "PATCH" });
    } catch {
      // fallback local
    }
    setState((prev) => {
      const target = prev.transfers.find((t) => t.id === id);
      if (!target) return prev;

      const updatedTransfers = prev.transfers.map((t) =>
        t.id === id
          ? {
              ...t,
              status: "healthy" as const,
              approvalStatus: "Approved" as const,
              travelLabel: "Approved · Dispatching",
              donorPostTransferBuffer: "Buffer updated · Post-transfer safe",
            }
          : t
      );

      // Update receiving clinic's commodity stock outlook & DSR
      const updatedCommodities = prev.commodities.map((c) => {
        if (
          c.facilityOrgCode === target.receivingClinicCode &&
          c.drugName.toLowerCase() === target.commodity.toLowerCase()
        ) {
          const newPacks = c.currentPacks + target.packsCount;
          const newDsr = Math.max(0, Math.round(newPacks / Math.max(1, c.dailyBurn)));
          const newStatus: "critical" | "watch" | "healthy" =
            newDsr < c.leadTimeDays || newDsr < 7 ? "critical" : newDsr <= 14 ? "watch" : "healthy";
          return {
            ...c,
            currentPacks: newPacks,
            daysRemaining: newDsr,
            status: newStatus,
          };
        }
        return c;
      });

      return {
        ...prev,
        transfers: updatedTransfers,
        commodities: updatedCommodities,
        activities: [
          {
            id: `oa-${Date.now()}`,
            role: "supervisor",
            title: `Transfer approved (${target.receivingClinic.split(" ")[0]} +${target.packsCount})`,
            timeAgo: "Just now",
            kind: "transfer",
          },
          ...prev.activities.slice(0, 29),
        ],
      };
    });
  }, []);

  const createSupplierReorder = useCallback(
    async (input: {
      facilityOrgCode: string;
      facilityName: string;
      supplierOrgCode: string;
      supplierName: string;
      commodity: string;
      batchId: string;
      requestedUnits: number;
      depotAvailable: number;
      unitLabel: string;
      facilityDsr: number;
      status: "critical" | "watch" | "healthy";
      category: string;
    }) => {
      let id = `rq-${Date.now()}`;
      try {
        const res = await fetch("/api/reorders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            facilityOrgCode: input.facilityOrgCode,
            facilityName: input.facilityName,
            supplierOrgCode: input.supplierOrgCode,
            commodity: input.commodity,
            batchId: input.batchId,
            requestedUnits: input.requestedUnits,
            unitLabel: input.unitLabel,
            facilityDsr: input.facilityDsr,
            status: input.status,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { item?: { id: number } };
          if (data.item?.id) id = String(data.item.id);
        }
      } catch {
        // fallback local
      }

      setState((prev) => ({
        ...prev,
        supplierOrders: [
          {
            id,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            facilityOrgCode: input.facilityOrgCode,
            facility: input.facilityName,
            supplierOrgCode: input.supplierOrgCode,
            supplierName: input.supplierName,
            commodity: input.commodity,
            batchId: input.batchId || "PENDING",
            requestedUnits: input.requestedUnits,
            depotAvailable: input.depotAvailable,
            unitLabel: input.unitLabel,
            facilityDsr: input.facilityDsr,
            dispatchWindow: `${prev.supplierLeadTimeDays}d standard`,
            leadTimeDays: prev.supplierLeadTimeDays,
            status: input.status,
            dispatched: false,
            category: input.category,
          },
          ...prev.supplierOrders,
        ],
        activities: [
          {
            id: `act-${Date.now()}`,
            role: "clinic",
            title: `Reorder sent to ${input.supplierName} (${input.requestedUnits} ${input.unitLabel})`,
            timeAgo: "Just now",
            kind: "transfer",
          },
          ...prev.activities.slice(0, 29),
        ],
      }));
    },
    []
  );

  const dispatchSupplierOrder = useCallback(async (orderId: string) => {
    try {
      await fetch(`/api/reorders/${encodeURIComponent(orderId)}/dispatch`, { method: "PATCH" });
    } catch {
      // fallback local
    }
    setState((prev) => {
      const target = prev.supplierOrders.find((o) => o.id === orderId);
      const updatedOrders = prev.supplierOrders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: "healthy" as const,
              dispatched: true,
              depotAvailable: Math.max(0, o.depotAvailable - o.requestedUnits),
              dispatchWindow: "Dispatched · In Transit",
            }
          : o
      );

      // Update clinic's stock outlook if matching commodity exists
      const updatedCommodities = target
        ? prev.commodities.map((c) => {
            if (
              c.facilityOrgCode === target.facilityOrgCode &&
              c.drugName.toLowerCase() === target.commodity.toLowerCase()
            ) {
              const newPacks = c.currentPacks + target.requestedUnits;
              const newDsr = Math.max(0, Math.round(newPacks / Math.max(1, c.dailyBurn)));
              return {
                ...c,
                currentPacks: newPacks,
                daysRemaining: newDsr,
                status: (newDsr < c.leadTimeDays || newDsr < 7
                  ? "critical"
                  : newDsr <= 14
                    ? "watch"
                    : "healthy") as "critical" | "watch" | "healthy",
              };
            }
            return c;
          })
        : prev.commodities;

      return {
        ...prev,
        supplierOrders: updatedOrders,
        commodities: updatedCommodities,
        activities: [
          {
            id: `sa-${Date.now()}`,
            role: "supplier",
            title: target
              ? `Batch dispatched to ${target.facility.split(" ")[0]}`
              : "Batch dispatched",
            timeAgo: "Just now",
            kind: "dispatch",
          },
          ...prev.activities.slice(0, 29),
        ],
      };
    });
  }, []);

  const updateSupplierLeadTime = useCallback((days: number) => {
    const clean = Math.max(1, Math.round(days));
    setState((prev) => ({
      ...prev,
      supplierLeadTimeDays: clean,
      supplierOrders: prev.supplierOrders.map((o) =>
        o.dispatched ? o : { ...o, leadTimeDays: clean, dispatchWindow: `${clean}d standard` }
      ),
      activities: [
        {
          id: `sa-${Date.now()}`,
          role: "supplier",
          title: `Lead time updated to ${clean} days`,
          timeAgo: "Just now",
          kind: "dispatch",
        },
        ...prev.activities.slice(0, 29),
      ],
    }));
  }, []);

  const signSupplierContract = useCallback(
    async (input: {
      clinicOrgCode: string;
      clinicName: string;
      supplierOrgCode: string;
      supplierName: string;
      signedBy: string;
    }) => {
      let id = `ctr-${Date.now()}`;
      try {
        const res = await fetch("/api/contracts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        if (res.ok) {
          const data = (await res.json()) as { contract?: { id: number } };
          if (data.contract?.id) id = String(data.contract.id);
        }
      } catch {
        // fallback local
      }
      setState((prev) => {
        const filtered = prev.contracts.filter(
          (c) =>
            !(
              c.clinicOrgCode === input.clinicOrgCode &&
              c.supplierOrgCode === input.supplierOrgCode
            )
        );
        return {
          ...prev,
          contracts: [
            {
              id,
              clinicOrgCode: input.clinicOrgCode,
              clinicName: input.clinicName,
              supplierOrgCode: input.supplierOrgCode,
              supplierName: input.supplierName,
              signedBy: input.signedBy,
              status: "Active",
              signedAt: new Date().toISOString(),
            },
            ...filtered,
          ],
          activities: [
            {
              id: `act-${Date.now()}`,
              role: "clinic",
              title: `Contract signed with ${input.supplierName}`,
              timeAgo: "Just now",
              kind: "contract",
            },
            ...prev.activities.slice(0, 29),
          ],
        };
      });
    },
    []
  );

  const resetDemoData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(emptySharedState());
  }, []);

  return (
    <MaganiContext.Provider
      value={{
        ...state,
        suppliersDirectory,
        syncing,
        refreshFromApi,
        logClinicStockCount,
        syncOfflineQueue,
        reportAnomaly,
        resolveAnomaly,
        requestPeerTransfer,
        approvePeerTransfer,
        createSupplierReorder,
        dispatchSupplierOrder,
        updateSupplierLeadTime,
        signSupplierContract,
        pushSharedActivity,
        resetDemoData,
      }}
    >
      {children}
    </MaganiContext.Provider>
  );
};

export function useMaganiStore(): MaganiContextValue {
  const ctx = useContext(MaganiContext);
  if (!ctx) {
    throw new Error("useMaganiStore must be used inside <MaganiProvider>");
  }
  return ctx;
}
