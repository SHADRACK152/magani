export type ClusterScope =
  | "Kenya — Tana River Cluster"
  | "Nigeria — Rural LGA Cluster";

export interface OversightQueueItem {
  id: string;
  cluster: ClusterScope;
  facility: string;
  commodity: string;
  dsrLabel: string;
  travelLabel: string;
  status: "critical" | "watch" | "unknown" | "healthy";
  donorClinic: string;
  donorPostTransferBuffer: string;
  expiryCheck: string;
  transferUnits: string;
}

export interface StrainBar {
  label: string;
  availabilityPct: number;
  strainKgBed: number;
  tone: "sage" | "olive";
}

export interface AnomalyItem {
  id: string;
  facility: string;
  type: "Stock Identity" | "10x Typo" | "Missing Log";
  detail: string;
  status: "Pending" | "Confirmed" | "Dismissed";
}

export interface ScorecardRow {
  region: string;
  corridors: number;
  availabilityPct: number;
  strainKgBed: string;
  priority: "critical" | "watch" | "healthy";
}

export interface OversightActivity {
  id: string;
  title: string;
  timeAgo: string;
}

export const INITIAL_OVERSIGHT_QUEUE: OversightQueueItem[] = [
  {
    id: "oq-1",
    cluster: "Kenya — Tana River Cluster",
    facility: "Kipini Dispensary",
    commodity: "Artemether-Lumefantrine 20/120mg",
    dsrLabel: "6d DSR",
    travelLabel: "18 min from Garsen",
    status: "critical",
    donorClinic: "Garsen Health Centre",
    donorPostTransferBuffer: "22 days remaining after transfer",
    expiryCheck: "Batch KEM-AL-204 · Exp 2027-04 (Verified)",
    transferUnits: "60 packs",
  },
  {
    id: "oq-2",
    cluster: "Kenya — Tana River Cluster",
    facility: "Garsen Health Centre",
    commodity: "Oxytocin 10IU",
    dsrLabel: "5d DSR",
    travelLabel: "24 min transfer ready",
    status: "critical",
    donorClinic: "Hola Sub-County Hospital",
    donorPostTransferBuffer: "19 days remaining after transfer",
    expiryCheck: "Batch MED-OX-118 · Cold-chain 2–8°C OK",
    transferUnits: "30 vials",
  },
  {
    id: "oq-3",
    cluster: "Kenya — Tana River Cluster",
    facility: "Bura Rural Clinic",
    commodity: "Amoxicillin DT 250mg",
    dsrLabel: "15d DSR",
    travelLabel: "14 min transfer ready",
    status: "watch",
    donorClinic: "Hola Sub-County Hospital",
    donorPostTransferBuffer: "28 days remaining after transfer",
    expiryCheck: "Batch KEM-AM-509 · Exp 2027-08 (Verified)",
    transferUnits: "100 packs",
  },
  {
    id: "oq-4",
    cluster: "Nigeria — Rural LGA Cluster",
    facility: "Kano LGA PHC 04",
    commodity: "Missing Weekly Log",
    dsrLabel: "Unknown DSR",
    travelLabel: "2nd missed week",
    status: "unknown",
    donorClinic: "N/A — Reporting Follow-Up",
    donorPostTransferBuffer: "Not counted as Healthy (OK)",
    expiryCheck: "SMS reminder queued for facility focal person",
    transferUnits: "Report overdue",
  },
];

export const STRAIN_TREND_BY_RANGE: Record<
  "This quarter" | "Phase 1 (Baseline)" | "Phase 2 (Redistribution)",
  StrainBar[]
> = {
  "This quarter": [
    { label: "Wk 1", availabilityPct: 64, strainKgBed: 2.1, tone: "sage" },
    { label: "Wk 2", availabilityPct: 68, strainKgBed: 2.0, tone: "olive" },
    { label: "Wk 3", availabilityPct: 71, strainKgBed: 1.9, tone: "sage" },
    { label: "Wk 4", availabilityPct: 74, strainKgBed: 1.8, tone: "olive" },
    { label: "Wk 5", availabilityPct: 77, strainKgBed: 1.7, tone: "sage" },
    { label: "Wk 6", availabilityPct: 79, strainKgBed: 1.6, tone: "olive" },
  ],
  "Phase 1 (Baseline)": [
    { label: "Wk 1", availabilityPct: 58, strainKgBed: 2.3, tone: "sage" },
    { label: "Wk 2", availabilityPct: 59, strainKgBed: 2.2, tone: "olive" },
    { label: "Wk 3", availabilityPct: 61, strainKgBed: 2.2, tone: "sage" },
    { label: "Wk 4", availabilityPct: 62, strainKgBed: 2.1, tone: "olive" },
    { label: "Wk 5", availabilityPct: 63, strainKgBed: 2.1, tone: "sage" },
    { label: "Wk 6", availabilityPct: 64, strainKgBed: 2.0, tone: "olive" },
  ],
  "Phase 2 (Redistribution)": [
    { label: "Wk 1", availabilityPct: 70, strainKgBed: 1.9, tone: "sage" },
    { label: "Wk 2", availabilityPct: 73, strainKgBed: 1.8, tone: "olive" },
    { label: "Wk 3", availabilityPct: 76, strainKgBed: 1.7, tone: "sage" },
    { label: "Wk 4", availabilityPct: 78, strainKgBed: 1.7, tone: "olive" },
    { label: "Wk 5", availabilityPct: 81, strainKgBed: 1.6, tone: "sage" },
    { label: "Wk 6", availabilityPct: 83, strainKgBed: 1.5, tone: "olive" },
  ],
};

export const INITIAL_ANOMALIES: AnomalyItem[] = [
  {
    id: "an-1",
    facility: "Kipini Dispensary",
    type: "10x Typo",
    detail: "Logged 12 packs of Amoxicillin DT 250mg (weekly baseline ~120 packs).",
    status: "Pending",
  },
  {
    id: "an-2",
    facility: "Kano LGA PHC 04",
    type: "Missing Log",
    detail: "2nd consecutive missed weekly stock report — classified as Unknown.",
    status: "Pending",
  },
  {
    id: "an-3",
    facility: "Garsen Health Centre",
    type: "Stock Identity",
    detail: "Oxytocin 10IU batch code format differs from KEMSA cold-chain registry.",
    status: "Pending",
  },
];

export const SCORECARD_ROWS: ScorecardRow[] = [
  {
    region: "East Africa Rural Corridors",
    corridors: 64,
    availabilityPct: 74,
    strainKgBed: "1.8 kg/bed",
    priority: "watch",
  },
  {
    region: "West Africa Sahel / LGA Corridors",
    corridors: 58,
    availabilityPct: 69,
    strainKgBed: "2.1 kg/bed",
    priority: "critical",
  },
  {
    region: "32-Country / 212-Region Benchmark",
    corridors: 212,
    availabilityPct: 80,
    strainKgBed: "1.5 kg/bed",
    priority: "healthy",
  },
];

export const INITIAL_OVERSIGHT_ACTIVITIES: OversightActivity[] = [
  { id: "oa-1", title: "Transfer approved", timeAgo: "1h ago" },
  { id: "oa-2", title: "10x typo confirmed", timeAgo: "3h ago" },
  { id: "oa-3", title: "Scorecard priority synced", timeAgo: "5h ago" },
  { id: "oa-4", title: "Weekly SMS digest sent", timeAgo: "1d ago" },
];
