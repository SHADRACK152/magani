/**
 * Magani — Session Store
 * Persists the authenticated organisation session to localStorage.
 * No patient data. Only facility/supply/supervisor records.
 */

export type OrgType = "clinic" | "supplier" | "supervisor";

export interface RoleConfig {
  // Clinic
  facilityLevel?: string;         // e.g. "Level 2 Dispensary"
  nearestHub?: string;            // e.g. "Hola Sub-County Hospital"
  hubTravelMins?: number;
  offlinePref?: "pwa" | "sms";
  // Supplier
  supplierTier?: string;          // e.g. "County/State Store"
  leadTimeDays?: number;
  coldChain?: boolean;
  dispatchContact?: string;
  // Supervisor
  supervisorTitle?: string;       // e.g. "Sub-County Pharmacist"
  scorecardRegion?: string;       // e.g. "KEN-R01"
  supervisedFacilities?: number;
  transferApprovalMode?: "manual" | "escalation";
  digestChannel?: "sms_email" | "dashboard_sms";
}

export interface MaganiSession {
  orgId: string;             // auto-generated org_code from backend
  organizationType: OrgType;
  organizationName: string;
  country: "kenya" | "nigeria";
  jurisdiction: string;      // county/state + sub-county/LGA
  language: "en" | "sw" | "ha";
  roleConfig: RoleConfig;
  loginAt: number;           // epoch ms
}

const KEY = "magani-session";

export function saveSession(session: MaganiSession): void {
  localStorage.setItem(KEY, JSON.stringify(session));
}

export function loadSession(): MaganiSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as MaganiSession;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  localStorage.removeItem(KEY);
}

/** Build a real session from successful API register/login response */
export function makeSessionFromApi(
  apiOrg: {
    org_code: string;
    org_type: OrgType;
    name: string;
    country?: string;
    county_state?: string;
    sub_county_lga?: string;
    language?: string;
  },
  extraRoleConfig: RoleConfig = {}
): MaganiSession {
  return {
    orgId: apiOrg.org_code,
    organizationType: apiOrg.org_type,
    organizationName: apiOrg.name,
    country: (apiOrg.country ?? "kenya") as "kenya" | "nigeria",
    jurisdiction: [apiOrg.county_state, apiOrg.sub_county_lga].filter(Boolean).join(" — "),
    language: (apiOrg.language ?? "en") as "en" | "sw" | "ha",
    roleConfig: extraRoleConfig,
    loginAt: Date.now(),
  };
}
