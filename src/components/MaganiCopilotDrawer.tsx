import React, { useEffect, useRef, useState } from "react";
import { useMaganiStore } from "../data/sharedStore";
import { loadCachedScorecard } from "../data/syntheticDataset";

interface MaganiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  roleLabel: string;
}

interface CopilotMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  source?: string;
}

const SUGGESTED_PROMPTS = [
  "Which medicines are currently at critical stock levels?",
  "Summarise pending transfers and supply risks.",
  "What does the case study say about Kenya and Nigeria?",
  "Where should this facility focus its attention today?",
];

export const MaganiCopilotDrawer: React.FC<MaganiCopilotDrawerProps> = ({
  open,
  onClose,
  roleLabel,
}) => {
  const store = useMaganiStore();
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const messageEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loading, onClose]);

  if (!open) return null;

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const submittedQuestion = question.trim();
    if (!submittedQuestion || loading) return;

    setMessages((current) => [
      ...current,
      { id: Date.now(), role: "user", content: submittedQuestion },
    ]);
    setQuestion("");
    setLoading(true);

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
          question: submittedQuestion,
          snapshot,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; answer?: string; source?: string };
        setMessages((current) => [
          ...current,
          {
            id: Date.now() + 1,
            role: "assistant",
            content: data.answer ?? "No answer returned.",
            source: data.source ?? "groq",
          },
        ]);
      } else {
        setMessages((current) => [
          ...current,
          {
            id: Date.now() + 1,
            role: "assistant",
            content: "I couldn't reach the Copilot service just now. Please try again in a moment.",
            source: "fallback",
          },
        ]);
      }
    } catch {
      setMessages((current) => [
        ...current,
        {
          id: Date.now() + 1,
          role: "assistant",
          content: "You're offline or the server is unreachable. Read-only Copilot needs an active connection.",
          source: "fallback",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="magani-chat-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <section className="magani-chat-window" role="dialog" aria-modal="true" aria-label="Magani Copilot chat">
        <header className="magani-chat-header">
          <div className="magani-chat-brand">
            <span className="magani-chat-avatar" aria-hidden="true">✦</span>
            <span className="magani-chat-heading">
              <strong>Magani Copilot</strong>
              <small><span className="magani-chat-live-dot" /> Read-only assistant · {roleLabel}</small>
            </span>
          </div>
          <div className="magani-chat-header-actions">
            <span className="magani-chat-model">Groq · GPT-OSS 120B</span>
            <button type="button" className="magani-chat-close" onClick={onClose} aria-label="Close Magani Copilot">×</button>
          </div>
        </header>

        <main className="magani-chat-messages" aria-live="polite">
          {messages.length === 0 ? (
            <div className="magani-chat-welcome">
              <span className="magani-chat-welcome-icon" aria-hidden="true">✦</span>
              <h2>How can I help with your facility today?</h2>
              <p>Ask about stock levels, supply risks, transfers, or the synthetic healthcare case study. I can analyse the available data, but I cannot change it.</p>
              <div className="magani-chat-suggestions">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button key={prompt} type="button" onClick={() => setQuestion(prompt)}>
                    <span>{prompt}</span><span aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="magani-chat-thread">
              {messages.map((message) => (
                <article key={message.id} className={`magani-chat-message ${message.role}`}>
                  {message.role === "assistant" && <span className="magani-chat-message-avatar" aria-hidden="true">✦</span>}
                  <div className="magani-chat-message-body">
                    <div className="magani-chat-message-label">{message.role === "assistant" ? "Magani" : "You"}</div>
                    <p>{message.content}</p>
                    {message.source && <small className="magani-chat-source">Source: {message.source} · Read-only data</small>}
                  </div>
                </article>
              ))}
              {loading && (
                <article className="magani-chat-message assistant">
                  <span className="magani-chat-message-avatar" aria-hidden="true">✦</span>
                  <div className="magani-chat-message-body">
                    <div className="magani-chat-message-label">Magani</div>
                    <div className="magani-chat-typing"><i /><i /><i /><span>Analysing your data…</span></div>
                  </div>
                </article>
              )}
              <div ref={messageEndRef} />
            </div>
          )}
        </main>

        <footer className="magani-chat-composer-area">
          <form className="magani-chat-composer" onSubmit={(e) => void handleAsk(e)}>
            <textarea
              rows={1}
              required
              aria-label="Message Magani Copilot"
              placeholder="Message Magani…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button type="submit" disabled={loading || !question.trim()} aria-label="Send message">
              {loading ? <span className="magani-chat-send-spinner" /> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>}
            </button>
          </form>
          <p>Powered by Groq · Answers use simulated facility and synthetic case-study data. No records are changed.</p>
        </footer>
      </section>
    </div>
  );
};
