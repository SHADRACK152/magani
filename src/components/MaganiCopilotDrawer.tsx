import React, { useEffect, useRef, useState } from "react";
import type { MaganiSession } from "../data/sessionStore";
import { useMaganiStore } from "../data/sharedStore";
import { loadCachedScorecard } from "../data/syntheticDataset";

interface MaganiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  roleLabel: string;
  session?: MaganiSession | null;
  dashboardContext?: Record<string, unknown>;
  onNavigate: (section: string) => void;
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

const SECTION_ALIASES: Record<string, string> = { dashboard: 'dashboard', overview: 'dashboard', inventory: 'inventory', 'inventory-logs': 'inventory', stock: 'inventory', 'patient-continuity': 'patient-continuity', continuity: 'patient-continuity', capacity: 'capacity', 'capacity-monitoring': 'capacity', efficiency: 'efficiency', 'resource-efficiency': 'efficiency', waste: 'efficiency', transfers: 'transfers', transfer: 'transfers', 'transfer-request': 'transfers', suppliers: 'suppliers', supplier: 'suppliers', directory: 'suppliers', queue: 'queue', 'reorder-queue': 'queue', dispatches: 'dispatches', dispatch: 'dispatches', catalog: 'catalog', catalogue: 'catalog', forecasting: 'forecasting', quality: 'quality', scorecard: 'scorecard' };
function inlineParts(value: string, onNavigate: (section: string) => void, prefix: string): React.ReactNode[] {
 const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\((magani:\/\/[^)]+|https?:\/\/[^)]+)\)/g; const parts: React.ReactNode[] = []; let last = 0; let m: RegExpExecArray | null;
 while ((m = re.exec(value))) { if (m.index > last) parts.push(value.slice(last,m.index)); if (m[1]) parts.push(<strong key={prefix+m.index}>{m[1]}</strong>); else if (m[2]) parts.push(<em key={prefix+m.index}>{m[2]}</em>); else if (m[3] && m[4]) { const label=m[3], href=m[4]; if (href.startsWith('magani://')) { const target=SECTION_ALIASES[href.slice(9).toLowerCase()]; parts.push(target ? <button key={prefix+m.index} type='button' className='magani-chat-feature-link' onClick={()=>onNavigate(target)}>{label} <span aria-hidden='true'>↗</span></button> : label); } else parts.push(<a key={prefix+m.index} href={href} target='_blank' rel='noopener noreferrer'>{label}</a>); } last=re.lastIndex; }
 if (last<value.length) parts.push(value.slice(last)); return parts;
}
function FormattedCopilotAnswer({content,onNavigate}:{content:string;onNavigate:(section:string)=>void}) {
 const lines=content.replace(/\\\|/g,'|').split('\n'); const blocks:React.ReactNode[]=[]; let i=0;
 while(i<lines.length){const line=lines[i].trim();if(!line){i++;continue;}
 if(line.startsWith('|')&&line.endsWith('|')){const raw:string[]=[];while(i<lines.length&&lines[i].trim().startsWith('|')&&lines[i].trim().endsWith('|'))raw.push(lines[i++].trim());const rows=raw.filter(row=>!/^\|[\s|:-]+\|$/.test(row)).map(row=>row.slice(1,-1).split('|').map(cell=>cell.trim()));if(rows.length)blocks.push(<div className='magani-chat-table-wrap' key={'t'+i}><table className='magani-chat-table'><thead><tr>{rows[0].map((cell,j)=><th key={j}>{inlineParts(cell,onNavigate,'th'+j)}</th>)}</tr></thead><tbody>{rows.slice(1).map((row,j)=><tr key={j}>{rows[0].map((_,k)=><td key={k}>{inlineParts(row[k]||'',onNavigate,'td'+j+k)}</td>)}</tr>)}</tbody></table></div>);continue;}
 const h=line.match(/^#{1,3}\s+(.+)$/);if(h){blocks.push(<h4 className='magani-chat-answer-heading' key={'h'+i}>{inlineParts(h[1],onNavigate,'h'+i)}</h4>);i++;continue;}
 if(/^[-*]\s+/.test(line)){const items:string[]=[];while(i<lines.length&&/^\s*[-*]\s+/.test(lines[i]))items.push(lines[i++].replace(/^\s*[-*]\s+/,''));blocks.push(<ul className='magani-chat-answer-list' key={'u'+i}>{items.map((item,j)=><li key={j}>{inlineParts(item,onNavigate,'u'+j)}</li>)}</ul>);continue;}
 if(/^\d+[.)]\s+/.test(line)){const items:string[]=[];while(i<lines.length&&/^\s*\d+[.)]\s+/.test(lines[i]))items.push(lines[i++].replace(/^\s*\d+[.)]\s+/,''));blocks.push(<ol className='magani-chat-answer-list' key={'o'+i}>{items.map((item,j)=><li key={j}>{inlineParts(item,onNavigate,'o'+j)}</li>)}</ol>);continue;}
 const para=[line];i++;while(i<lines.length&&lines[i].trim()&&!/^#{1,3}\s+/.test(lines[i].trim())&&!/^\s*[-*]\s+/.test(lines[i])&&!/^\s*\d+[.)]\s+/.test(lines[i])&&!(lines[i].trim().startsWith('|')&&lines[i].trim().endsWith('|')))para.push(lines[i++].trim());blocks.push(<p key={'p'+i}>{inlineParts(para.join(' '),onNavigate,'p'+i)}</p>);}
 return <div className='magani-chat-formatted-answer'>{blocks}</div>;
}
export const MaganiCopilotDrawer: React.FC<MaganiCopilotDrawerProps> = ({
  open,
  onClose,
  roleLabel,
  session,
  dashboardContext = {},
  onNavigate,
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
    const role = session?.organizationType ?? "clinic";
    const orgId = session?.orgId;
    const visibleCommodities = store.commodities.filter((item) =>
      role === "clinic" ? item.facilityOrgCode === orgId :
      role === "supplier" ? item.supplierOrgCode === orgId : true
    );
    const visibleOrders = store.supplierOrders.filter((item) =>
      role === "clinic" ? item.facilityOrgCode === orgId :
      role === "supplier" ? item.supplierOrgCode === orgId : true
    );
    const visibleTransfers = store.transfers.filter((item) =>
      role === "clinic" ? item.receivingClinicCode === orgId :
      role === "supplier" ? false : true
    );
    const visibleAnomalies = store.anomalies.filter((item) =>
      role === "clinic" ? item.facilityOrgCode === orgId :
      role === "supplier" ? false : true
    );
    const visibleContracts = store.contracts.filter((item) =>
      role === "clinic" ? item.clinicOrgCode === orgId :
      role === "supplier" ? item.supplierOrgCode === orgId : true
    );
    const visibleSuppliers = store.suppliersDirectory.filter((item) =>
      role === "supplier" ? item.org_code === orgId : true
    );
    const snapshot = {
      application: "Magani healthcare supply, inventory, continuity and resource coordination platform",
      userContext: {
        role,
        roleView: roleLabel,
        organisation: session?.organizationName ?? "",
        organisationCode: orgId ?? "",
        country: session?.country ?? "",
        jurisdiction: session?.jurisdiction ?? "",
        preferredLanguage: session?.language ?? "en",
        roleConfiguration: session?.roleConfig ?? {},
      },
      dashboardContext,
      facilityAndSupplyData: {
        commodities: visibleCommodities.slice(0, 100),
        stockEvents: store.stockEvents.filter((item) =>
          role === "clinic" ? item.facilityOrgCode === orgId :
          role === "supplier" ? false : true
        ).slice(0, 60),
        forecasts: store.forecasts.filter((item) =>
          role === "clinic" ? item.facilityOrgCode === orgId : true
        ).slice(0, 80),
        anomalies: visibleAnomalies.slice(0, 40),
        transfers: visibleTransfers.slice(0, 60),
        supplierOrders: visibleOrders.slice(0, 60),
        contracts: visibleContracts.slice(0, 40),
        supplierDirectory: visibleSuppliers.slice(0, 60).map((supplier) => ({
          code: supplier.org_code,
          name: supplier.name,
          country: supplier.country,
          countyOrState: supplier.county_state,
          subCountyOrLga: supplier.sub_county_lga,
          catalogueItemsListed: supplier.catalog_count,
          facilityReviewCount: supplier.review_count ?? 0,
          averageRating: supplier.average_rating ?? null,
          contractedWithThisOrganisation: store.contracts.some((contract) =>
            role === "clinic"
              ? contract.clinicOrgCode === orgId && contract.supplierOrgCode === supplier.org_code
              : contract.supplierOrgCode === supplier.org_code
          ),
        })),
        facilities: store.facilities.slice(0, 80),
        recentActivities: store.activities.filter((item) => item.role === role).slice(0, 15),
        supplierLeadTimeDays: store.supplierLeadTimeDays,
      },
      syntheticCaseStudyData: macro ?? null,
    };

    try {
      const res = await fetch("/api/magani/groq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "state_qa",
          question: submittedQuestion,
          snapshot,
          conversation: messages.slice(-8).map(({ role, content }) => ({ role, content })),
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
                    {message.role === 'assistant' ? <FormattedCopilotAnswer content={message.content} onNavigate={onNavigate} /> : <p>{message.content}</p>}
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
