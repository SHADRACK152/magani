export interface ReorderQueueItem {
  id: string;
  time: string;
  facility: string;
  commodity: string;
  requestedUnits: number;
  depotAvailable: number;
  unitLabel: string;
  facilityDsr: number;
  dispatchWindow: string;
  status: "critical" | "watch" | "healthy";
  category: string;
  batchId: string;
}

export interface FulfillmentBar {
  label: string;
  days: number;
  tone: "sage" | "olive";
  onTimePct: number;
}

export interface SupplierActivity {
  id: string;
  title: string;
  timeAgo: string;
}

export interface DispatchRecord {
  id: string;
  batchId: string;
  destination: string;
  commodity: string;
  units: number;
  eta: string;
  status: "In Transit" | "Scheduled" | "Delivered";
}

export interface CatalogItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  depotStock: number;
  unit: string;
  nearestExpiry: string;
  expiryRisk: "healthy" | "watch" | "critical";
}

export const INITIAL_REORDER_QUEUE: ReorderQueueItem[] = [
  {
    id: "rq-1",
    time: "08:45",
    facility: "Kipini Dispensary",
    commodity: "Artemether-Lumefantrine 20/120mg",
    requestedUnits: 120,
    depotAvailable: 840,
    unitLabel: "packs",
    facilityDsr: 4,
    dispatchWindow: "Tomorrow · 06:30 EAT (14h transit)",
    status: "critical",
    category: "Antimal.",
    batchId: "KEM-AL-204",
  },
  {
    id: "rq-2",
    time: "09:15",
    facility: "Garsen Health Centre",
    commodity: "Oxytocin 10IU",
    requestedUnits: 60,
    depotAvailable: 210,
    unitLabel: "vials",
    facilityDsr: 5,
    dispatchWindow: "Cold-chain van · Today 15:00 EAT",
    status: "critical",
    category: "Maternal",
    batchId: "MED-OX-118",
  },
  {
    id: "rq-3",
    time: "10:40",
    facility: "Bura Rural Clinic",
    commodity: "Amoxicillin DT 250mg",
    requestedUnits: 200,
    depotAvailable: 1450,
    unitLabel: "packs",
    facilityDsr: 11,
    dispatchWindow: "Route B · 48h window",
    status: "watch",
    category: "Antibio.",
    batchId: "KEM-AM-509",
  },
  {
    id: "rq-4",
    time: "11:20",
    facility: "Kano LGA PHC Cluster",
    commodity: "Ceftriaxone 1g Injection",
    requestedUnits: 150,
    depotAvailable: 620,
    unitLabel: "vials",
    facilityDsr: 13,
    dispatchWindow: "North Corridor · 72h window",
    status: "watch",
    category: "Antibio.",
    batchId: "NAF-CF-882",
  },
];

export const FULFILLMENT_BY_RANGE: Record<
  "This week" | "Last 30 days" | "This quarter",
  FulfillmentBar[]
> = {
  "This week": [
    { label: "Antimal.", days: 32, tone: "sage", onTimePct: 86 },
    { label: "Antibio.", days: 38, tone: "olive", onTimePct: 91 },
    { label: "Maternal", days: 25, tone: "sage", onTimePct: 78 },
    { label: "IV Fluids", days: 34, tone: "olive", onTimePct: 88 },
    { label: "Supplies", days: 22, tone: "sage", onTimePct: 81 },
    { label: "Diabetes", days: 18, tone: "olive", onTimePct: 94 },
  ],
  "Last 30 days": [
    { label: "Antimal.", days: 30, tone: "sage", onTimePct: 84 },
    { label: "Antibio.", days: 35, tone: "olive", onTimePct: 89 },
    { label: "Maternal", days: 28, tone: "sage", onTimePct: 80 },
    { label: "IV Fluids", days: 36, tone: "olive", onTimePct: 90 },
    { label: "Supplies", days: 24, tone: "sage", onTimePct: 83 },
    { label: "Diabetes", days: 20, tone: "olive", onTimePct: 92 },
  ],
  "This quarter": [
    { label: "Antimal.", days: 35, tone: "sage", onTimePct: 88 },
    { label: "Antibio.", days: 39, tone: "olive", onTimePct: 92 },
    { label: "Maternal", days: 30, tone: "sage", onTimePct: 82 },
    { label: "IV Fluids", days: 33, tone: "olive", onTimePct: 87 },
    { label: "Supplies", days: 26, tone: "sage", onTimePct: 85 },
    { label: "Diabetes", days: 22, tone: "olive", onTimePct: 95 },
  ],
};

export const INITIAL_SUPPLIER_ACTIVITIES: SupplierActivity[] = [
  { id: "sa-1", title: "Batch dispatched", timeAgo: "1h ago" },
  { id: "sa-2", title: "Lead time updated", timeAgo: "3h ago" },
  { id: "sa-3", title: "Short-dated stock flagged", timeAgo: "5h ago" },
  { id: "sa-4", title: "Reorder request synced", timeAgo: "7h ago" },
];

export const INITIAL_DISPATCHES: DispatchRecord[] = [
  {
    id: "dp-1",
    batchId: "KEM-AL-199",
    destination: "Witu Health Centre",
    commodity: "Artemether-Lumefantrine 20/120mg",
    units: 180,
    eta: "Today · 16:00",
    status: "In Transit",
  },
  {
    id: "dp-2",
    batchId: "NAF-ORS-310",
    destination: "Giwa Primary Health Centre",
    commodity: "ORS + Zinc Co-Packs",
    units: 400,
    eta: "Tomorrow · 09:00",
    status: "Scheduled",
  },
  {
    id: "dp-3",
    batchId: "MED-OX-112",
    destination: "Kombewa Rural Dispensary",
    commodity: "Oxytocin 10IU",
    units: 90,
    eta: "Delivered",
    status: "Delivered",
  },
];

export const INITIAL_CATALOG: CatalogItem[] = [
  {
    id: "cat-1",
    sku: "KEM-AL-204",
    name: "Artemether-Lumefantrine 20/120mg",
    category: "Antimal.",
    depotStock: 840,
    unit: "packs",
    nearestExpiry: "2027-04",
    expiryRisk: "healthy",
  },
  {
    id: "cat-2",
    sku: "MED-OX-118",
    name: "Oxytocin 10IU (Cold-Chain)",
    category: "Maternal",
    depotStock: 210,
    unit: "vials",
    nearestExpiry: "2027-01",
    expiryRisk: "watch",
  },
  {
    id: "cat-3",
    sku: "KEM-AM-509",
    name: "Amoxicillin DT 250mg",
    category: "Antibio.",
    depotStock: 1450,
    unit: "packs",
    nearestExpiry: "2027-08",
    expiryRisk: "healthy",
  },
  {
    id: "cat-4",
    sku: "NAF-CF-882",
    name: "Ceftriaxone 1g Injection",
    category: "Antibio.",
    depotStock: 620,
    unit: "vials",
    nearestExpiry: "2026-12",
    expiryRisk: "critical",
  },
];
