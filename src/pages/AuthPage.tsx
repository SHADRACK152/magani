import React, { useState } from "react";
import {
  makeSessionFromApi,
  saveSession,
  type MaganiSession,
  type OrgType,
  type RoleConfig,
} from "../data/sessionStore";
import "./AuthPage.css";

type AuthTab = "signin" | "register";
type Country = "kenya" | "nigeria";
type LangChoice = "en" | "sw" | "ha";

const ORG_TYPES: { id: OrgType; label: string; desc: string }[] = [
  { id: "clinic",   label: "Hospital / Clinic",        desc: "Dispensary, health centre, or rural hospital" },
  { id: "supplier", label: "Medical Supplier",          desc: "County store, depot, or partner distributor" },
  { id: "supervisor", label: "County / LGA Supervisor", desc: "Sub-county pharmacist or LGA logistics officer" },
];

const OrgIcon: React.FC<{ type: OrgType }> = ({ type }) => {
  if (type === "clinic") return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" stroke="currentColor" strokeWidth="1.25"/>
      <path d="M8 5.2v5.6M5.2 8h5.6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/>
    </svg>
  );
  if (type === "supplier") return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 1.8L13.5 4.8v6.4L8 14.2 2.5 11.2V4.8L8 1.8z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round"/>
      <path d="M2.5 4.8L8 7.8l5.5-3M8 7.8v6.4" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round"/>
    </svg>
  );
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 2L3 4.2v3.6c0 3 2.1 5.2 5 6.2 2.9-1 5-3.2 5-6.2V4.2L8 2z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round"/>
      <path d="M6 8l1.4 1.4L10.3 6.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
};

const EyeIcon: React.FC<{ hidden?: boolean }> = ({ hidden }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" stroke="currentColor" strokeWidth="1.3"/>
    <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.3"/>
    {hidden && <path d="M2 2l12 12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>}
  </svg>
);

/* ── Location data ────────────────────────────────────────── */
const KENYA_COUNTIES = [
  "Nairobi","Mombasa","Kisumu","Nakuru","Eldoret","Thika","Meru","Nyeri",
  "Kakamega","Garissa","Tana River","Isiolo","Marsabit","Turkana","Wajir",
];
const NIGERIA_STATES = [
  "Lagos","Abuja (FCT)","Kano","Rivers","Oyo","Kaduna","Ogun","Enugu","Anambra","Borno",
  "Niger","Sokoto","Kebbi","Zamfara","Jigawa",
];
const KENYA_SUBCOUNTIES: Record<string, string[]> = {
  Nairobi:     ["Westlands","Dagoretti North","Langata","Kibra","Roysambu"],
  Mombasa:     ["Changamwe","Jomvu","Kisauni","Nyali","Likoni"],
  Kisumu:      ["Kisumu East","Kisumu West","Muhoroni","Nyando","Seme"],
  "Tana River":["Garsen","Bura","Galole"],
};
const NIGERIA_LGAS: Record<string, string[]> = {
  Lagos:  ["Ikeja","Lagos Island","Alimosho","Kosofe","Surulere"],
  Kano:   ["Dala","Gwale","Kano Municipal","Nassarawa","Ungogo"],
  Rivers: ["Port Harcourt","Obio/Akpor","Ikwerre","Oyigbo","Etche"],
};

const SCORECARD_REGIONS = ["KEN-R01","KEN-R02","KEN-R03","KEN-R04","NGA-R01","NGA-R02","NGA-R03","NGA-R04"];

interface AuthPageProps {
  onBack: () => void;
  onLoginSuccess: (session: MaganiSession) => void;
}

/* ─── LEFT PANEL ──────────────────────────────────────────── */
const AuthLeftPanel: React.FC = () => (
  <aside className="auth-left-panel" aria-label="Magani overview">
    <div className="auth-left-inner">
      <div className="auth-left-top">
        <div className="auth-brand">
          <span className="auth-brand-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M12 2.5C7.8 2.5 4.5 6.1 4.5 10.6C4.5 16.4 10.4 20.6 12 21.5C13.6 20.6 19.5 16.4 19.5 10.6C19.5 6.1 16.2 2.5 12 2.5Z"
                stroke="currentColor" strokeWidth="1.5"/>
              <path d="M7.5 11.5H9.8L11.1 8.5L13.1 14.5L14.4 11.5H16.5"
                stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </span>
          <span className="auth-brand-name">Magani</span>
        </div>
        <p className="auth-left-tagline">Predictive stockout radar &amp; peer-clinic supply sharing for rural Kenya &amp; Nigeria.</p>
      </div>

      <div className="auth-left-roles">
        {ORG_TYPES.map(o => (
          <div key={o.id} className="auth-role-row">
            <span className="auth-role-icon"><OrgIcon type={o.id} /></span>
            <span>
              <strong>{o.label}</strong>
              <span className="auth-role-desc"> — {o.desc}</span>
            </span>
          </div>
        ))}
      </div>

      <p className="auth-left-privacy">
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 2L3 4v4c0 3 2.5 5.5 5 6 2.5-.5 5-3 5-6V4L8 2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
        </svg>
        No patient data collected or stored.
      </p>
    </div>
  </aside>
);

/* ─── SIGN IN FORM ────────────────────────────────────────── */
const SignInForm: React.FC<{ onLoginSuccess: (s: MaganiSession) => void }> = ({ onLoginSuccess }) => {
  const [identifier, setIdentifier] = useState("");
  const [pin, setPin]               = useState("");
  const [showPin, setShowPin]       = useState(false);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState("");

  // Forgot PIN
  const [resetMode, setResetMode]           = useState(false);
  const [resetId, setResetId]               = useState("");
  const [resetRegCode, setResetRegCode]     = useState("");
  const [newPin, setNewPin]                 = useState("");
  const [confirmPin, setConfirmPin]         = useState("");
  const [showNewPin, setShowNewPin]         = useState(false);
  const [resetSuccessOrg, setResetSuccessOrg] = useState<string | null>(null);

  const submitLogin = async (loginId: string, loginPin: string) => {
    setError(""); setLoading(true);
    try {
      const res  = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: loginId, pin: loginPin }),
      });
      const data = await res.json() as {
        ok?: boolean; error?: string;
        organization?: {
          org_code: string; org_type: OrgType; name: string;
          country?: string; county_state?: string; sub_county_lga?: string; language?: string;
        }
      };
      if (!res.ok || !data.ok) { setError(data.error ?? "Sign in failed."); return; }
      const session = makeSessionFromApi(data.organization!);
      saveSession(session);
      onLoginSuccess(session);
    } catch {
      setError("Could not reach server. Ensure the API server is running.");
    } finally { setLoading(false); }
  };

  const submitResetPin = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    if (!resetId.trim() || !resetRegCode.trim() || !newPin.trim()) {
      setError("Fill in Organization ID, Registry Code, and new PIN."); return;
    }
    if (newPin.trim().length < 4) { setError("New PIN must be at least 4 characters."); return; }
    if (newPin !== confirmPin) { setError("PIN and confirmation do not match."); return; }
    setLoading(true);
    try {
      const res  = await fetch("/api/auth/reset-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: resetId, registryCode: resetRegCode, newPin }),
      });
      const data = await res.json() as { ok?: boolean; error?: string; orgCode?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "Unable to reset PIN."); return; }
      setResetSuccessOrg(data.orgCode ?? resetId.trim());
    } catch {
      setError("Could not reach server.");
    } finally { setLoading(false); }
  };

  /* ── Forgot PIN / Reset ── */
  if (resetMode) {
    if (resetSuccessOrg) return (
      <div className="auth-success">
        <span className="auth-success-icon" aria-hidden="true">
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
            <circle cx="20" cy="20" r="19" stroke="#7C907A" strokeWidth="2"/>
            <path d="M12 20l5.5 5.5L28 14" stroke="#7C907A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </span>
        <h3>PIN Updated</h3>
        <p>Your PIN for <strong>{resetSuccessOrg}</strong> has been updated. Sign in with your new PIN.</p>
        <button className="auth-submit-btn" type="button" onClick={() => {
          setIdentifier(resetSuccessOrg); setPin(""); setResetMode(false);
          setResetSuccessOrg(null); setResetRegCode(""); setNewPin(""); setConfirmPin(""); setError("");
        }}>Return to Sign In</button>
      </div>
    );
    return (
      <form className="auth-form" onSubmit={(e) => { void submitResetPin(e); }} noValidate>
        <div className="auth-reset-header">
          <button type="button" className="auth-back-inline" onClick={() => { setResetMode(false); setError(""); }}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Back to Sign In
          </button>
          <h2 className="auth-reset-title">Reset PIN / Password</h2>
          <p className="auth-reset-sub">Verify with your Organization ID and Ministry Registry Code.</p>
        </div>
        {error && <div className="auth-error-banner" role="alert">{error}</div>}
        <div className="auth-field">
          <label className="auth-label" htmlFor="reset-identifier">Organization ID or Name</label>
          <input id="reset-identifier" className="auth-input" type="text" placeholder="e.g. CLN-KE-10482"
            value={resetId} onChange={e => setResetId(e.target.value)} aria-required="true"/>
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="reset-regcode">Registry / License Code</label>
          <input id="reset-regcode" className="auth-input" type="text" placeholder="Ministry of Health registry number"
            value={resetRegCode} onChange={e => setResetRegCode(e.target.value)} aria-required="true"/>
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="reset-newpin">New Password / PIN</label>
          <div className="auth-input-wrapper">
            <input id="reset-newpin" className="auth-input" type={showNewPin ? "text" : "password"}
              autoComplete="new-password" placeholder="At least 4 characters"
              value={newPin} onChange={e => setNewPin(e.target.value)} aria-required="true"/>
            <button type="button" className="auth-input-toggle" aria-label={showNewPin ? "Hide" : "Show"}
              onClick={() => setShowNewPin(v => !v)}><EyeIcon hidden={showNewPin}/></button>
          </div>
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="reset-confirmpin">Confirm New PIN</label>
          <input id="reset-confirmpin" className="auth-input" type={showNewPin ? "text" : "password"}
            autoComplete="new-password" placeholder="Re-enter new PIN"
            value={confirmPin} onChange={e => setConfirmPin(e.target.value)} aria-required="true"/>
        </div>
        <button className="auth-submit-btn" type="submit" disabled={loading}>
          {loading ? "Updating PIN…" : "Reset PIN"}
        </button>
      </form>
    );
  }

  /* ── Normal Sign In ── */
  return (
    <form className="auth-form" onSubmit={e => { e.preventDefault(); void submitLogin(identifier, pin); }} noValidate>
      {error && <div className="auth-error-banner" role="alert">{error}</div>}
      <div className="auth-field">
        <label className="auth-label" htmlFor="auth-identifier">Organization ID or Name</label>
        <input id="auth-identifier" className="auth-input" type="text" autoComplete="username"
          placeholder="e.g. CLN-KE-10482 or Facility Name"
          value={identifier} onChange={e => setIdentifier(e.target.value)} aria-required="true"/>
      </div>
      <div className="auth-field">
        <label className="auth-label" htmlFor="auth-pin">Password / PIN</label>
        <div className="auth-input-wrapper">
          <input id="auth-pin" className="auth-input" type={showPin ? "text" : "password"}
            autoComplete="current-password" placeholder="Enter your PIN or password"
            value={pin} onChange={e => setPin(e.target.value)} aria-required="true"/>
          <button type="button" className="auth-input-toggle" aria-label={showPin ? "Hide" : "Show"}
            onClick={() => setShowPin(v => !v)}><EyeIcon hidden={showPin}/></button>
        </div>
        <button type="button" className="auth-link-small" onClick={() => { setResetId(identifier); setResetMode(true); setError(""); }}>
          Forgot PIN?
        </button>
      </div>
      <button className="auth-submit-btn" type="submit" disabled={loading}>
        {loading ? "Signing In…" : "Sign In"}
      </button>
    </form>
  );
};

/* ─── REGISTER FORM ───────────────────────────────────────── */
const RegisterForm: React.FC<{
  orgType: OrgType;
  onChangeOrgType: (t: OrgType) => void;
  onLoginSuccess: (s: MaganiSession) => void;
}> = ({ orgType, onChangeOrgType, onLoginSuccess }) => {
  // Common
  const [name, setName]               = useState("");
  const [registryCode, setRegistryCode] = useState("");
  const [country, setCountry]         = useState<Country>("kenya");
  const [county, setCounty]           = useState("");
  const [subCounty, setSubCounty]     = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [pin, setPin]                 = useState("");
  const [lang, setLang]               = useState<LangChoice>("en");
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState("");
  const [createdSession, setCreatedSession] = useState<MaganiSession | null>(null);

  // Clinic-specific
  const [facilityLevel, setFacilityLevel] = useState("Level 2 Dispensary");
  const [nearestHub, setNearestHub]       = useState("");
  const [hubTravelMins, setHubTravelMins] = useState("");
  const [offlinePref, setOfflinePref]     = useState<"pwa"|"sms">("pwa");

  // Supplier-specific
  const [supplierTier, setSupplierTier]       = useState("County/State Store");
  const [leadTimeDays, setLeadTimeDays]       = useState("14");
  const [coldChain, setColdChain]             = useState(false);
  const [dispatchContact, setDispatchContact] = useState("");

  // Supervisor-specific
  const [supervisorTitle, setSupervisorTitle]       = useState("Sub-County Pharmacist");
  const [scorecardRegion, setScorecardRegion]       = useState("KEN-R01");
  const [supervisedFacilities, setSupervisedFacilities] = useState("12");
  const [approvalMode, setApprovalMode]             = useState<"manual"|"escalation">("manual");
  const [digestChannel, setDigestChannel]           = useState<"sms_email"|"dashboard_sms">("sms_email");

  const locationList = country === "kenya" ? KENYA_COUNTIES : NIGERIA_STATES;
  const subList = country === "kenya" ? (KENYA_SUBCOUNTIES[county] ?? []) : (NIGERIA_LGAS[county] ?? []);

  const buildRoleConfig = (): RoleConfig => {
    if (orgType === "clinic") return {
      facilityLevel,
      nearestHub: nearestHub || undefined,
      hubTravelMins: hubTravelMins ? Number(hubTravelMins) : undefined,
      offlinePref,
    };
    if (orgType === "supplier") return {
      supplierTier,
      leadTimeDays: leadTimeDays ? Number(leadTimeDays) : 14,
      coldChain,
      dispatchContact: dispatchContact || undefined,
    };
    return {
      supervisorTitle,
      scorecardRegion,
      supervisedFacilities: supervisedFacilities ? Number(supervisedFacilities) : undefined,
      transferApprovalMode: approvalMode,
      digestChannel,
    };
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault(); setError(""); setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgType,
          name,
          registryCode,
          country,
          countyState: county,
          subCountyLga: subCounty,
          contactPerson,
          language: lang,
          pin: pin || "1234",
        }),
      });
      const data = await res.json() as {
        ok?: boolean; error?: string;
        organization?: { org_code: string; org_type: OrgType; name: string; country?: string; county_state?: string; sub_county_lga?: string; language?: string }
      };
      if (!res.ok || !data.ok) { setError(data.error ?? "Registration failed."); return; }
      const session = makeSessionFromApi(data.organization!, buildRoleConfig());
      saveSession(session);
      setCreatedSession(session);
    } catch {
      setError("Could not reach server. Ensure the API server is running.");
    } finally { setLoading(false); }
  };

  if (createdSession) return (
    <div className="auth-success">
      <span className="auth-success-icon" aria-hidden="true">
        <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
          <circle cx="20" cy="20" r="19" stroke="#7C907A" strokeWidth="2"/>
          <path d="M12 20l5.5 5.5L28 14" stroke="#7C907A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </span>
      <h3>Organization Registered</h3>
      <p>Welcome, <strong>{createdSession.organizationName}</strong>! Your ID is <strong>{createdSession.orgId}</strong>.</p>
      <button className="auth-submit-btn" type="button" onClick={() => onLoginSuccess(createdSession)}>
        Go to My Dashboard →
      </button>
    </div>
  );

  return (
    <form className="auth-form" onSubmit={e => { void handleRegister(e); }} noValidate>
      {error && <div className="auth-error-banner" role="alert">{error}</div>}

      {/* ── Organization Type (dynamic toggle) ── */}
      <div className="auth-field">
        <span className="auth-label">Organization Type</span>
        <div className="auth-orgtype-row" role="group" aria-label="Organization type">
          {ORG_TYPES.map(o => (
            <button key={o.id} type="button"
              className={`auth-orgtype-pill ${orgType === o.id ? "is-active" : ""}`}
              onClick={() => onChangeOrgType(o.id)} aria-pressed={orgType === o.id}>
              <OrgIcon type={o.id}/>
              <span>{o.label}</span>
            </button>
          ))}
        </div>
        <p className="auth-orgtype-hint">{ORG_TYPES.find(o => o.id === orgType)!.desc}</p>
      </div>

      {/* ── Common: Name ── */}
      <div className="auth-field">
        <label className="auth-label" htmlFor="reg-orgname">
          {orgType === "clinic" ? "Facility Name" : orgType === "supplier" ? "Supplier / Depot Name" : "Jurisdiction Name"}
        </label>
        <input id="reg-orgname" className="auth-input" type="text"
          placeholder={orgType === "clinic" ? "e.g. Kipini Dispensary" : orgType === "supplier" ? "e.g. Tana River County Medical Store" : "e.g. Tana River Sub-County Cluster"}
          value={name} onChange={e => setName(e.target.value)} aria-required="true"/>
      </div>

      {/* ── Common: Registry Code ── */}
      <div className="auth-field">
        <label className="auth-label" htmlFor="reg-code">
          {orgType === "clinic" ? "Registry Code (MFL / HFR ID)" : orgType === "supplier" ? "Supply License / Code" : "Registry Code"}
        </label>
        <input id="reg-code" className="auth-input" type="text"
          placeholder={orgType === "clinic" ? "MFL/HFR facility ID" : orgType === "supplier" ? "KEMSA/NAFDAC license number" : "Ministry registry reference"}
          value={registryCode} onChange={e => setRegistryCode(e.target.value)} aria-required="true"/>
      </div>

      {/* ── Clinic-specific fields ── */}
      {orgType === "clinic" && (
        <>
          <div className="auth-field">
            <label className="auth-label" htmlFor="reg-level">Facility Level</label>
            <select id="reg-level" className="auth-input auth-select"
              value={facilityLevel} onChange={e => setFacilityLevel(e.target.value)}>
              <option>Level 2 Dispensary</option>
              <option>Level 3 Health Centre</option>
              <option>Rural Hospital</option>
            </select>
          </div>
          <div className="auth-field-row">
            <div className="auth-field">
              <label className="auth-label" htmlFor="reg-hub">Nearest Supply Hub</label>
              <input id="reg-hub" className="auth-input" type="text" placeholder="e.g. Hola Sub-County Hospital"
                value={nearestHub} onChange={e => setNearestHub(e.target.value)}/>
            </div>
            <div className="auth-field">
              <label className="auth-label" htmlFor="reg-travel">Road Travel Time (mins)</label>
              <input id="reg-travel" className="auth-input" type="number" min="0" placeholder="e.g. 18"
                value={hubTravelMins} onChange={e => setHubTravelMins(e.target.value)}/>
            </div>
          </div>
          <div className="auth-field">
            <span className="auth-label">Offline / SMS Preference</span>
            <div className="auth-pill-selector" role="group" aria-label="Offline preference">
              {([["pwa","Offline PWA"],["sms","SMS Fallback"]] as const).map(([v,l]) => (
                <button key={v} type="button" className={`auth-pill ${offlinePref===v?"is-active":""}`}
                  onClick={() => setOfflinePref(v)}>{l}</button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ── Supplier-specific fields ── */}
      {orgType === "supplier" && (
        <>
          <div className="auth-field">
            <label className="auth-label" htmlFor="reg-tier">Supplier Tier</label>
            <select id="reg-tier" className="auth-input auth-select"
              value={supplierTier} onChange={e => setSupplierTier(e.target.value)}>
              <option>County/State Store</option>
              <option>Regional Distributor</option>
              <option>Partner Depot</option>
            </select>
          </div>
          <div className="auth-field-row">
            <div className="auth-field">
              <label className="auth-label" htmlFor="reg-lead">Standard Lead Time (days)</label>
              <input id="reg-lead" className="auth-input" type="number" min="1" placeholder="14"
                value={leadTimeDays} onChange={e => setLeadTimeDays(e.target.value)}/>
            </div>
            <div className="auth-field">
              <label className="auth-label" htmlFor="reg-dispatch">Dispatch Contact</label>
              <input id="reg-dispatch" className="auth-input" type="text" placeholder="Email or phone"
                value={dispatchContact} onChange={e => setDispatchContact(e.target.value)}/>
            </div>
          </div>
          <div className="auth-field auth-toggle-row">
            <label className="auth-label" htmlFor="reg-coldchain">Cold-Chain / Expiry Tracking</label>
            <button id="reg-coldchain" type="button" role="switch" aria-checked={coldChain}
              className={`auth-toggle ${coldChain ? "is-on" : ""}`}
              onClick={() => setColdChain(v => !v)}>
              <span className="auth-toggle-knob"/>
            </button>
            <span className="auth-toggle-label">{coldChain ? "Enabled" : "Disabled"}</span>
          </div>
        </>
      )}

      {/* ── Supervisor-specific fields ── */}
      {orgType === "supervisor" && (
        <>
          <div className="auth-field-row">
            <div className="auth-field">
              <label className="auth-label" htmlFor="reg-title">Supervisor Title</label>
              <select id="reg-title" className="auth-input auth-select"
                value={supervisorTitle} onChange={e => setSupervisorTitle(e.target.value)}>
                <option>Sub-County Pharmacist</option>
                <option>LGA Logistics Officer</option>
                <option>County Health Officer</option>
                <option>State Supplies Coordinator</option>
              </select>
            </div>
            <div className="auth-field">
              <label className="auth-label" htmlFor="reg-scorecard">Linked Scorecard Region</label>
              <select id="reg-scorecard" className="auth-input auth-select"
                value={scorecardRegion} onChange={e => setScorecardRegion(e.target.value)}>
                {SCORECARD_REGIONS.map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
          </div>
          <div className="auth-field-row">
            <div className="auth-field">
              <label className="auth-label" htmlFor="reg-faccount">Supervised Facility Count</label>
              <input id="reg-faccount" className="auth-input" type="number" min="1" placeholder="e.g. 12"
                value={supervisedFacilities} onChange={e => setSupervisedFacilities(e.target.value)}/>
            </div>
            <div className="auth-field">
              <label className="auth-label" htmlFor="reg-contact">Contact Person</label>
              <input id="reg-contact" className="auth-input" type="text" placeholder="Full name"
                value={contactPerson} onChange={e => setContactPerson(e.target.value)}/>
            </div>
          </div>
          <div className="auth-field">
            <span className="auth-label">Transfer Approval Mode</span>
            <div className="auth-pill-selector" role="group">
              {([["manual","Manual Supervisor Approval"],["escalation","Priority Escalation"]] as const).map(([v,l]) => (
                <button key={v} type="button" className={`auth-pill ${approvalMode===v?"is-active":""}`}
                  onClick={() => setApprovalMode(v)}>{l}</button>
              ))}
            </div>
          </div>
          <div className="auth-field">
            <span className="auth-label">Digest Channel</span>
            <div className="auth-pill-selector" role="group">
              {([["sms_email","SMS + Email"],["dashboard_sms","Dashboard + SMS"]] as const).map(([v,l]) => (
                <button key={v} type="button" className={`auth-pill ${digestChannel===v?"is-active":""}`}
                  onClick={() => setDigestChannel(v)}>{l}</button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ── Country & Location ── */}
      <div className="auth-field">
        <span className="auth-label">Country</span>
        <div className="auth-pill-selector" role="group" aria-label="Select country">
          {(["kenya","nigeria"] as Country[]).map(c => (
            <button key={c} type="button" className={`auth-pill ${country===c?"is-active":""}`}
              onClick={() => { setCountry(c); setCounty(""); setSubCounty(""); }}>
              {c === "kenya" ? "Kenya" : "Nigeria"}
            </button>
          ))}
        </div>
      </div>
      <div className="auth-field-row">
        <div className="auth-field">
          <label className="auth-label" htmlFor="reg-county">{country === "kenya" ? "County" : "State"}</label>
          <select id="reg-county" className="auth-input auth-select"
            value={county} onChange={e => { setCounty(e.target.value); setSubCounty(""); }} aria-required="true">
            <option value="">Select {country === "kenya" ? "county" : "state"}…</option>
            {locationList.map(l => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="reg-sub">{country === "kenya" ? "Sub-County" : "LGA"}</label>
          {subList.length > 0 ? (
            <select id="reg-sub" className="auth-input auth-select"
              value={subCounty} onChange={e => setSubCounty(e.target.value)} aria-required="true">
              <option value="">Select {country === "kenya" ? "sub-county" : "LGA"}…</option>
              {subList.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          ) : (
            <input id="reg-sub" className="auth-input" type="text"
              placeholder={county ? `Enter ${country === "kenya" ? "sub-county" : "LGA"}` : `Select ${country === "kenya" ? "county" : "state"} first`}
              value={subCounty} onChange={e => setSubCounty(e.target.value)} disabled={!county}/>
          )}
        </div>
      </div>

      {/* ── Language & PIN ── */}
      <div className="auth-field-row">
        <div className="auth-field">
          <span className="auth-label">Preferred Language</span>
          <div className="auth-pill-selector" role="group">
            {([["en","English"],["sw","Kiswahili"],["ha","Hausa"]] as [LangChoice,string][]).map(([id,l]) => (
              <button key={id} type="button" className={`auth-pill ${lang===id?"is-active":""}`}
                onClick={() => setLang(id)}>{l}</button>
            ))}
          </div>
        </div>
        <div className="auth-field">
          <label className="auth-label" htmlFor="reg-pin">Access PIN (4+ chars)</label>
          <input id="reg-pin" className="auth-input" type="password" placeholder="Set a sign-in PIN (default 1234)"
            value={pin} onChange={e => setPin(e.target.value)}/>
        </div>
      </div>

      <div className="auth-privacy-notice" role="note">
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 2L3 4v4c0 3 2.5 5.5 5 6 2.5-.5 5-3 5-6V4L8 2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
          <path d="M5.5 8l2 2 3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
        <p><strong>No patient data.</strong> Only facility and supply records. Compliant with Kenya's Data Protection Act and Nigeria's NDPR.</p>
      </div>

      <button className="auth-submit-btn" type="submit" disabled={loading}>
        {loading ? "Registering…" : "Register Organization"}
      </button>
    </form>
  );
};

/* ─── MAIN AUTH PAGE ──────────────────────────────────────── */
export const AuthPage: React.FC<AuthPageProps> = ({ onBack, onLoginSuccess }) => {
  const [tab, setTab]       = useState<AuthTab>("signin");
  const [orgType, setOrgType] = useState<OrgType>("clinic");

  return (
    <div className="auth-page">
      <AuthLeftPanel />
      <div className="auth-right-panel">
        <button className="auth-back-btn" type="button" onClick={onBack} aria-label="Back to landing page">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          Back
        </button>

        <div className="auth-right-inner">
          <div className="auth-tab-bar" role="tablist">
            <button role="tab" aria-selected={tab === "signin"}
              className={`auth-tab ${tab === "signin" ? "is-active" : ""}`}
              onClick={() => setTab("signin")} id="tab-signin" aria-controls="panel-signin">
              Sign In
            </button>
            <button role="tab" aria-selected={tab === "register"}
              className={`auth-tab ${tab === "register" ? "is-active" : ""}`}
              onClick={() => setTab("register")} id="tab-register" aria-controls="panel-register">
              Register Organization
            </button>
          </div>

          <div id="panel-signin" role="tabpanel" aria-labelledby="tab-signin" hidden={tab !== "signin"}>
            {tab === "signin" && <SignInForm onLoginSuccess={onLoginSuccess}/>}
          </div>
          <div id="panel-register" role="tabpanel" aria-labelledby="tab-register" hidden={tab !== "register"}>
            {tab === "register" && (
              <RegisterForm orgType={orgType} onChangeOrgType={setOrgType} onLoginSuccess={onLoginSuccess}/>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AuthPage;
