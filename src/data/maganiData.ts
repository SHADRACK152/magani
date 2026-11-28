import type { RadarStockItem, TestimonialItem } from "../types";

export const TESTIMONIALS: TestimonialItem[] = [
  {
    id: "mary",
    quote: "The alert gave us 14 days to prepare and request transfers.",
    author: "Nurse Mary O., Kenya",
    image: "/assets/images/provider-mary.jpg",
    initials: "MO",
    role: "Dispensary Nurse-in-Charge",
    region: "Kisumu County, Kenya",
  },
  {
    id: "ibrahim",
    quote: "We redistributed surplus to a nearby clinic in hours.",
    author: "Pharmacist Ibrahim Y., Nigeria",
    image: "/assets/images/provider-ibrahim.jpg",
    initials: "IY",
    role: "County Clinical Pharmacist",
    region: "Kaduna State, Nigeria",
  },
  {
    id: "john",
    quote: "Offline sync means we never lose data when the power is out.",
    author: "Health Worker John M., Kenya",
    initials: "JM",
    role: "Community Health Worker",
    region: "Turkana Ward, Kenya",
  },
];

export const RADAR_ITEMS: RadarStockItem[] = [
  {
    id: "amox",
    drugName: "Amoxicillin 250mg Dispersible",
    clinic: "Kombewa Rural Dispensary",
    daysLeft: 9,
    status: "warning",
    suggestedPeer: "Seme Sub-County (+420 packs)",
  },
  {
    id: "act",
    drugName: "Artemether-Lumefantrine (ACT)",
    clinic: "Giwa Primary Health Centre",
    daysLeft: 12,
    status: "warning",
    suggestedPeer: "Zaria Ward Clinic (+180 packs)",
  },
  {
    id: "ors",
    drugName: "ORS + Zinc Co-Packs",
    clinic: "Nyakach Dispensary",
    daysLeft: 31,
    status: "healthy",
    suggestedPeer: "Surplus available for transfer",
  },
];

export const FOOTER_COLUMNS = [
  {
    heading: "Platforms",
    links: [
      { label: "PWA Web App", modal: "demo" as const },
      { label: "Offline SMS", modal: "workflow" as const },
      { label: "Mobile Native", href: "#features" },
    ],
  },
  {
    heading: "About",
    links: [
      { label: "Our Mission", href: "#focus" },
      { label: "Pilot Studies", href: "#evidence" },
      { label: "Partner Orgs", href: "#impact" },
    ],
  },
  {
    heading: "Resources",
    links: [
      { label: "Technical Documentation", modal: "docs" as const },
      { label: "Metrics Dashboard", modal: "dashboard" as const },
      { label: "Compliance", modal: "docs" as const },
    ],
  },
];
