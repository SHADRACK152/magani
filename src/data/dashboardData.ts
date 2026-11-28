export type SeverityStatus = "critical" | "watch" | "healthy" | "unknown";

export interface AlertItem {
  id: string;
  time: string;
  drugName: string;
  quantityLabel: string;
  currentPacks: number;
  dailyBurn: number;
  daysRemaining: number;
  leadTimeDays: number;
  status: "critical" | "watch";
  reason: string;
  peerMatch: string;
  category: string;
}

export interface CategoryBar {
  label: string;
  packs: number;
  tone: "sage" | "olive";
  healthyPct: number;
}

export interface ActivityEvent {
  id: string;
  title: string;
  timeAgo: string;
  kind: "count" | "transfer" | "typo" | "sms";
}

export interface TransferInboxItem {
  id: string;
  drugName: string;
  fromClinic: string;
  distanceKm: number;
  packs: number;
  status: "Pending" | "Approved";
}

export interface SupplierItem {
  id: string;
  name: string;
  region: string;
  leadTime: string;
  phone: string;
  specialty: string;
}

export const INITIAL_ALERTS: AlertItem[] = [
  {
    id: "al-1",
    time: "09:00",
    drugName: "Artemether-Lumefantrine 20/120mg",
    quantityLabel: "Quantity: 23 packs",
    currentPacks: 23,
    dailyBurn: 6,
    daysRemaining: 4,
    leadTimeDays: 10,
    status: "critical",
    reason: "4 days of stock remaining is below the 10-day county depot resupply lead time.",
    peerMatch: "Witu Health Centre (+60 packs, 14 km)",
    category: "Antimal.",
  },
  {
    id: "al-2",
    time: "10:30",
    drugName: "Oxytocin 10IU",
    quantityLabel: "Quantity: 12 vials",
    currentPacks: 12,
    dailyBurn: 2,
    daysRemaining: 6,
    leadTimeDays: 12,
    status: "critical",
    reason: "Cold-chain maternal stock will deplete 6 days before scheduled county delivery.",
    peerMatch: "Mpeketoni Sub-County (+30 vials, 22 km)",
    category: "Maternal",
  },
  {
    id: "al-3",
    time: "12:00",
    drugName: "Amoxicillin DT 250mg",
    quantityLabel: "Quantity: 84 packs",
    currentPacks: 84,
    dailyBurn: 7,
    daysRemaining: 12,
    leadTimeDays: 10,
    status: "watch",
    reason: "12 days remaining leaves only a 2-day buffer above normal delivery lead time.",
    peerMatch: "Hindi Dispensary (+120 packs, 19 km)",
    category: "Antibio.",
  },
  {
    id: "al-4",
    time: "02:30",
    drugName: "Ceftriaxone 1g Injection",
    quantityLabel: "Quantity: 42 vials",
    currentPacks: 42,
    dailyBurn: 3,
    daysRemaining: 14,
    leadTimeDays: 10,
    status: "watch",
    reason: "Pediatric ward usage rose 18% this week; approaching 14-day radar threshold.",
    peerMatch: "Lamu King Fahd (+50 vials, 26 km)",
    category: "Antibio.",
  },
];

export const INVENTORY_HEALTH_BY_RANGE: Record<
  "This week" | "Last 30 days" | "This quarter",
  CategoryBar[]
> = {
  "This week": [
    { label: "Antimal.", packs: 34, tone: "sage", healthyPct: 74 },
    { label: "Antibio.", packs: 39, tone: "olive", healthyPct: 86 },
    { label: "Maternal", packs: 24, tone: "sage", healthyPct: 68 },
    { label: "IV Fluids", packs: 33, tone: "olive", healthyPct: 88 },
    { label: "Supplies", packs: 23, tone: "sage", healthyPct: 79 },
    { label: "Diabetes", packs: 16, tone: "olive", healthyPct: 92 },
  ],
  "Last 30 days": [
    { label: "Antimal.", packs: 31, tone: "sage", healthyPct: 71 },
    { label: "Antibio.", packs: 36, tone: "olive", healthyPct: 82 },
    { label: "Maternal", packs: 27, tone: "sage", healthyPct: 75 },
    { label: "IV Fluids", packs: 35, tone: "olive", healthyPct: 90 },
    { label: "Supplies", packs: 26, tone: "sage", healthyPct: 81 },
    { label: "Diabetes", packs: 19, tone: "olive", healthyPct: 94 },
  ],
  "This quarter": [
    { label: "Antimal.", packs: 37, tone: "sage", healthyPct: 78 },
    { label: "Antibio.", packs: 40, tone: "olive", healthyPct: 89 },
    { label: "Maternal", packs: 29, tone: "sage", healthyPct: 77 },
    { label: "IV Fluids", packs: 32, tone: "olive", healthyPct: 85 },
    { label: "Supplies", packs: 25, tone: "sage", healthyPct: 80 },
    { label: "Diabetes", packs: 21, tone: "olive", healthyPct: 95 },
  ],
};

export const INITIAL_ACTIVITIES: ActivityEvent[] = [
  { id: "act-1", title: "Count logged (PWA)", timeAgo: "2h ago", kind: "count" },
  { id: "act-2", title: "Approved peer-transfer", timeAgo: "4h ago", kind: "transfer" },
  { id: "act-3", title: "10x Typo corrected", timeAgo: "5h ago", kind: "typo" },
  { id: "act-4", title: "SMS report received", timeAgo: "6h ago", kind: "sms" },
];

export const INITIAL_TRANSFERS: TransferInboxItem[] = [
  {
    id: "tr-1",
    drugName: "Artemether-Lumefantrine 20/120mg",
    fromClinic: "Witu Health Centre",
    distanceKm: 14,
    packs: 60,
    status: "Pending",
  },
  {
    id: "tr-2",
    drugName: "Oxytocin 10IU",
    fromClinic: "Mpeketoni Sub-County Hospital",
    distanceKm: 22,
    packs: 30,
    status: "Pending",
  },
];

export const SUPPLIERS_LIST: SupplierItem[] = [
  {
    id: "sup-1",
    name: "KEMSA Coastal Regional Depot",
    region: "Mombasa / Lamu Corridor",
    leadTime: "10 days",
    phone: "+254 700 412 890",
    specialty: "Essential Antibiotics & Antimalarials",
  },
  {
    id: "sup-2",
    name: "MEDS Faith-Based Supply Chain",
    region: "Nairobi / Coast Dispatch",
    leadTime: "7 days",
    phone: "+254 722 819 304",
    specialty: "Maternal Oxytocin & Cold-Chain",
  },
  {
    id: "sup-3",
    name: "Lamu County Emergency Buffer",
    region: "Sub-County Store",
    leadTime: "24 hours",
    phone: "+254 711 503 210",
    specialty: "IV Fluids & Rapid Redistribution",
  },
];
