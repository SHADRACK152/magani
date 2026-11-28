export type ModalKind = "demo" | "workflow" | "access" | "dashboard" | "docs" | null;

export type LanguageCode = "en" | "sw" | "ha";

export interface TestimonialItem {
  id: string;
  quote: string;
  author: string;
  image?: string;
  initials: string;
  role: string;
  region: string;
}

export interface RadarStockItem {
  id: string;
  drugName: string;
  clinic: string;
  daysLeft: number;
  status: "warning" | "healthy";
  suggestedPeer: string;
}
