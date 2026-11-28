import React, { useState } from "react";
import { useMaganiStore } from "../data/sharedStore";
import { loadCachedScorecard } from "../data/syntheticDataset";

interface MaganiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  roleLabel: string;
}

export const MaganiCopilotDrawer: React.FC<MaganiCopilotDrawerProps> = ({
  open,
  onClose,
  roleLabel,
}) => {
  const store = useMaganiStore();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string>("");
  const [source, setSource] = useState<string>("");
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setLoading(true);
    setAnswer("");

    const macro = loadCachedScorecard();
    const snapshot = {
      roleView: roleLabel,
      simulatedFacilityData: {
        commoditiesCount: store.commodities.length,
        criticalItems: store.commodities
          .filter((c) => c.status === "critical")
          .slice(0, 10)
          .map((c) => ({
            facility: c.facilityName,
            drug: c.drugName,
            packs: c.currentPacks,
            dsr: c.daysRemaining,
          })),
        anomaliesPending: store.anomalies.filter((a) => a.status === "Pending").length,
        transfersPending: store.transfers.filter((t) => t.approvalStatus === "Pending").length,
        supplierOrdersCount: store.supplierOrders.length,
        dispatchedOrdersCount: store.supplierOrders.filter((o) => o.dispatched).length,
        supplierLeadTimeDays: store.supplierLeadTimeDays,
      },
      syntheticCaseStudyScorecard: macro
        ? {
            countries: macro.counts.countries,
            regions: macro.counts.systems,
            ukVsEuWaits: macro.ukVsEuWaits,
            workforcePeakBurnout: macro.workforcePeakBurnout,
            kenyaNigeriaRegions: macro.kenyaNigeriaRegions.slice(0, 8),
          }
        : null,
    };

    try {
      const res = await fetch("/api/magani/groq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "state_qa",
          question: question.trim(),
          snapshot,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; answer?: string; source?: string };
        setAnswer(data.answer ?? "No answer returned.");
        setSource(data.source ?? "groq");
      } else {
        setAnswer("Unable to reach Magani Copilot right now. Check the live dashboard KPIs.");
        setSource("fallback");
      }
    } catch {
      setAnswer("Offline or server unreachable — read-only Copilot requires API connection.");
      setSource("fallback");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="dash-drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="dash-drawer" role="dialog" aria-modal="true" aria-label="Ask Magani Copilot">
        <div className="dash-panel-head">
          <span className="dash-status-pill healthy">Ask Magani Copilot (Read-Only)</span>
          <button type="button" className="dash-pill-btn" onClick={onClose}>
            Close
          </button>
        </div>

        <p style={{ margin: 0, fontSize: "0.78rem", color: "#5a6156", lineHeight: 1.45 }}>
          Powered by Groq (<code>openai/gpt-oss-120b</code>). Answers read-only questions from your current{" "}
          <strong>Simulated Facility / Supply Data</strong> and{" "}
          <strong>Synthetic Case Study Data</strong> without mutating state.
        </p>

        <form onSubmit={(e) => void handleAsk(e)} style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <textarea
            rows={3}
            required
            className="auth-input"
            placeholder="e.g. Which items are currently critical, or what is the Kenya/Nigeria bed headroom?"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <button type="submit" className="btn-dark-pill" disabled={loading}>
            {loading ? "Asking Copilot..." : "Ask Copilot"}
          </button>
        </form>

        {answer && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: "12px",
              background: "#F7F6F2",
              border: "1px solid #E5E4DF",
              fontSize: "0.82rem",
              color: "#2C3A2B",
              lineHeight: 1.5,
            }}
          >
            <div style={{ fontSize: "0.68rem", fontWeight: 700, color: "#5a6156", marginBottom: "6px" }}>
              SOURCE: {source.toUpperCase()} • READ-ONLY
            </div>
            {answer}
          </div>
        )}
      </aside>
    </div>
  );
};
