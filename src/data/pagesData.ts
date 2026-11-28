export type SubPageId =
  | "pwa-radar"
  | "offline-sms"
  | "mobile-app"
  | "mission"
  | "pilot-studies"
  | "partners"
  | "docs"
  | "metrics"
  | "compliance";

export interface PageMetric {
  value: string;
  label: string;
}

export interface PageSectionItem {
  tag: string;
  title: string;
  description: string;
}

export interface InfoPageContent {
  id: SubPageId;
  eyebrow: string;
  title: string;
  subtitle: string;
  metrics: PageMetric[];
  sections: PageSectionItem[];
  showLiveRadar?: boolean;
  showOnboardingForm?: boolean;
}

export const INFO_PAGES: Record<SubPageId, InfoPageContent> = {
  "pwa-radar": {
    id: "pwa-radar",
    eyebrow: "Platforms · Web & Radar",
    title: "PWA Web App & 14-Day Stockout Radar",
    subtitle:
      "Browser-based offline-first inventory console built for rural dispensaries, sub-county depots, and regional supervisors.",
    metrics: [
      { value: "14 Days", label: "Advance shortage warning window" },
      { value: "0 KB", label: "Offline dispensing log footprint" },
      { value: "25 km", label: "Default peer-clinic matching radius" },
    ],
    sections: [
      {
        tag: "01 / FORECASTING",
        title: "Exponential Burn-Rate Forecasting",
        description:
          "Tracks daily pack dispensing on-device and adjusts for seasonal malaria and pediatric demand spikes before stock hits zero.",
      },
      {
        tag: "02 / REDISTRIBUTION",
        title: "Peer-Clinic Surplus Matching",
        description:
          "Automatically pairs clinics facing a 14-day shortfall with nearby dispensaries holding excess packs and short-dated stock.",
      },
      {
        tag: "03 / SYNC",
        title: "Conflict-Free Offline Storage",
        description:
          "Works continuously during power or cellular outages using local browser storage, syncing deltas automatically when connectivity returns.",
      },
    ],
    showLiveRadar: true,
  },
  "offline-sms": {
    id: "offline-sms",
    eyebrow: "Platforms · 2G GSM Fallback",
    title: "Offline SMS & 30-Second Daily Sync",
    subtitle:
      "Zero-internet inventory reporting over standard 2G GSM text messages for remote wards in Kenya and Nigeria.",
    metrics: [
      { value: "140 B", label: "Compressed SMS delta payload" },
      { value: "30 sec", label: "Average end-of-day stock count" },
      { value: "2G GSM", label: "Minimum network requirement" },
    ],
    sections: [
      {
        tag: "01 / COUNT",
        title: "Tap-to-Count Essential SKUs",
        description:
          "Nurses and pharmacy officers log remaining packs for essential antibiotics, antimalarials, and ORS co-packs in under 30 seconds.",
      },
      {
        tag: "02 / ENCODE",
        title: "Compact SMS Payload Compression",
        description:
          "When data is unavailable, Magani encodes facility ID, SKU codes, and pack counts into a single 140-byte SMS message.",
      },
      {
        tag: "03 / DISPATCH",
        title: "Automated Peer Transfer Alerts",
        description:
          "Receiving clinics get an instant SMS confirmation with exact pack quantities, batch expiry, and pickup coordinates.",
      },
    ],
  },
  "mobile-app": {
    id: "mobile-app",
    eyebrow: "Platforms · Android & Feature Devices",
    title: "Mobile Native Companion",
    subtitle:
      "Lightweight Android build optimized for entry-level smartphones, shared ward tablets, and low-memory handsets.",
    metrics: [
      { value: "4.8 MB", label: "Total APK install size" },
      { value: "EN / SW / HA", label: "Built-in multilingual interface" },
      { value: "Offline", label: "Full barcode & batch scanning" },
    ],
    sections: [
      {
        tag: "01 / HARDWARE",
        title: "Built for Low-RAM Ward Devices",
        description:
          "Runs smoothly on Android Go and older 1 GB RAM handsets with minimal battery drain during multi-hour power cuts.",
      },
      {
        tag: "02 / SCANNING",
        title: "Batch & Expiry Capture",
        description:
          "Quickly scan KEMSA and NAFDAC pack labels to prioritize soon-to-expire stock for peer redistribution.",
      },
      {
        tag: "03 / SECURITY",
        title: "Facility PIN Access",
        description:
          "Shared clinic tablets stay protected with fast 4-digit facility PINs and zero patient personal data stored on device.",
      },
    ],
  },
  mission: {
    id: "mission",
    eyebrow: "About · Our Mission",
    title: "Zero Preventable Rural Stockouts",
    subtitle:
      "Rural clinics rarely run out of medicine all at once — shortages start quietly weeks before the shelf is empty.",
    metrics: [
      { value: "89%", label: "Stockout reduction in ward pilots" },
      { value: "4.2 hrs", label: "Median peer transfer turnaround" },
      { value: "KE & NG", label: "Active rural health corridors" },
    ],
    sections: [
      {
        tag: "THE GAP",
        title: "Visibility Before Crisis",
        description:
          "Monthly paper tallies report stockouts weeks after patients have already been turned away. Magani shifts reporting to daily 30-second signals.",
      },
      {
        tag: "THE NETWORK",
        title: "Horizontal Peer Resilience",
        description:
          "One dispensary often holds surplus stock while another 15 km away is completely out. Magani connects neighboring clinics directly.",
      },
      {
        tag: "DATA ETHICS",
        title: "Supply Records Only",
        description:
          "Magani tracks medicine packs, batch expiries, and facility capacity — never patient names, diagnoses, or personal health records.",
      },
    ],
  },
  "pilot-studies": {
    id: "pilot-studies",
    eyebrow: "About · Verified Evidence",
    title: "Pilot Studies & Field Results",
    subtitle:
      "Measured impact across 42 rural dispensaries in Kisumu, Turkana, Kaduna, and Kano.",
    metrics: [
      { value: "42", label: "Pilot dispensaries monitored" },
      { value: "89%", label: "Drop in essential medicine stockouts" },
      { value: "4.2 hrs", label: "Median inter-clinic handoff" },
    ],
    sections: [
      {
        tag: "KISUMU & TURKANA, KENYA",
        title: "Maternal & Pediatric Essential Medicines",
        description:
          "Dispensaries reduced Amoxicillin and ORS stockout days by 89% over 6 months using 14-day early warnings and sub-county transfers.",
      },
      {
        tag: "KADUNA & KANO, NIGERIA",
        title: "Antimalarial & Primary Care Continuity",
        description:
          "Primary Health Centres redistributed surplus ACT packs within hours during peak rainy-season demand.",
      },
      {
        tag: "OFFLINE RELIABILITY",
        title: "Zero Lost Logs During Outages",
        description:
          "100% of daily dispensing counts were preserved and synced via SMS fallback across wards with intermittent 2G coverage.",
      },
    ],
  },
  partners: {
    id: "partners",
    eyebrow: "About · Ecosystem",
    title: "Partner Organizations & Networks",
    subtitle:
      "Collaborating with county health offices, state medical depots, and rural dispensary networks across East and West Africa.",
    metrics: [
      { value: "3", label: "Organization roles supported" },
      { value: "DHIS2", label: "Compatible aggregate exports" },
      { value: "24 hrs", label: "Typical facility onboarding" },
    ],
    sections: [
      {
        tag: "HOSPITALS & CLINICS",
        title: "Frontline Rural Dispensaries",
        description:
          "Log daily dispensing, receive 14-day stockout alerts, and request or offer surplus stock with nearby facilities.",
      },
      {
        tag: "MEDICAL SUPPLIERS",
        title: "Regional Depots & Wholesalers",
        description:
          "Monitor real-time ward demand signals to prioritize emergency replenishment routes before shelves empty.",
      },
      {
        tag: "COUNTY / LGA SUPERVISORS",
        title: "Public Health Oversight",
        description:
          "Track ward-level stock health across Kisumu, Turkana, Kaduna, Kano, and partner regions from a single view.",
      },
    ],
    showOnboardingForm: true,
  },
  docs: {
    id: "docs",
    eyebrow: "Resources · Technical Specs",
    title: "Technical Documentation",
    subtitle:
      "Architecture specifications for offline-first storage, 2G SMS gateway encoding, and national health system interoperability.",
    metrics: [
      { value: "HL7 FHIR", label: "Inventory export compatibility" },
      { value: "140 B", label: "Single-SMS delta limit" },
      { value: "PostgreSQL", label: "Central Neon facility ledger" },
    ],
    sections: [
      {
        tag: "SYNC ENGINE",
        title: "Idempotent Delta Ledger",
        description:
          "Each facility syncs signed inventory deltas rather than full snapshots, preventing duplicate deductions when SMS and web sync overlap.",
      },
      {
        tag: "SKU MAPPING",
        title: "KEMSA & NAFDAC Alignment",
        description:
          "Standardized essential medicine codes map cleanly to national procurement catalogs and DHIS2 monthly summary forms.",
      },
      {
        tag: "API & AUTH",
        title: "Facility-Scoped Access",
        description:
          "Organizations authenticate via facility ID and scrypt-hashed PINs, with role separation for clinics, suppliers, and supervisors.",
      },
    ],
  },
  metrics: {
    id: "metrics",
    eyebrow: "Resources · Operations",
    title: "Metrics Dashboard & Onboarding",
    subtitle:
      "Live operational benchmarks across monitored rural dispensaries and direct facility onboarding.",
    metrics: [
      { value: "89%", label: "Essential medicine stockout reduction" },
      { value: "4.2 hrs", label: "Median peer transfer completion" },
      { value: "42", label: "Active rural dispensaries" },
    ],
    sections: [
      {
        tag: "PREDICTION ACCURACY",
        title: "14-Day Lead Time",
        description:
          "Flags low-runway essentials two full weeks ahead of depletion so county depots or peer clinics can respond in time.",
      },
      {
        tag: "WASTE REDUCTION",
        title: "Short-Expiry Redistribution",
        description:
          "Routes slow-moving packs nearing expiry to high-volume neighboring clinics before stock has to be written off.",
      },
      {
        tag: "ONBOARDING",
        title: "Enroll Your Facility",
        description:
          "Submit your clinic or county health office below, or create an account directly from the Sign In & Register portal.",
      },
    ],
    showOnboardingForm: true,
  },
  compliance: {
    id: "compliance",
    eyebrow: "Resources · Governance",
    title: "Compliance & Data Privacy",
    subtitle:
      "Privacy-by-design architecture built specifically around facility supply records — with zero patient personal data.",
    metrics: [
      { value: "0", label: "Patient PII fields collected" },
      { value: "KE DPA", label: "Kenya Data Protection Act aligned" },
      { value: "NDPR", label: "Nigeria Data Protection aligned" },
    ],
    sections: [
      {
        tag: "DATA MINIMIZATION",
        title: "No Patient Records Stored",
        description:
          "Magani records aggregate pack counts, batch numbers, and facility locations only. No patient names, phone numbers, or clinical notes enter the system.",
      },
      {
        tag: "ENCRYPTION",
        title: "TLS & Hashed Credentials",
        description:
          "All API traffic uses HTTPS/TLS and facility PINs are salted and hashed with scrypt in Neon Postgres.",
      },
      {
        tag: "AUDITABILITY",
        title: "Transparent Transfer Trail",
        description:
          "Every peer-clinic transfer request and facility registration is timestamped for county and LGA pharmacy audits.",
      },
    ],
  },
};
