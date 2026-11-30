import React, { useState } from "react";

type SearchRole = "clinic" | "supplier" | "supervisor";
type SearchResult = {
  type: "supplier" | "medicine" | "facility" | "stock" | "feature";
  title: string;
  subtitle: string;
  detail: string;
  status?: string;
  href: string;
};
type SearchResponse = {
  ok: boolean;
  source?: "groq" | "rules";
  interpretation?: string;
  intent?: string;
  results?: SearchResult[];
  error?: string;
  searchedWithin?: string;
};

export const GlobalSearch: React.FC<{ role: SearchRole; orgCode: string }> = ({ role }) => {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [response, setResponse] = useState<SearchResponse | null>(null);

  const runSearch = async () => {
    const clean = query.trim();
    if (!clean || loading) return;
    setLoading(true);
    setOpen(true);
    setResponse(null);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: clean }),
      });
      const raw = await res.text();
      let data: SearchResponse;
      try {
        data = JSON.parse(raw) as SearchResponse;
      } catch {
        throw new Error(/<!doctype html|<html/i.test(raw)
          ? `Search endpoint returned a page instead of JSON (HTTP ${res.status}). Please refresh after the latest deployment.`
          : `Search returned an invalid response (HTTP ${res.status}). Please try again.`);
      }
      if (!res.ok || !data.ok) throw new Error(data.error || `Search failed (HTTP ${res.status}).`);
      setResponse(data);
    } catch (error) {
      setResponse({ ok: false, error: error instanceof Error ? error.message : "Search failed." });
    } finally {
      setLoading(false);
    }
  };

  const placeholder = role === "clinic"
    ? "Ask Magani: find Trovalabs, amoxicillin suppliers..."
    : role === "supplier"
      ? "Search facilities, medicine demand, or orders..."
      : "Search suppliers, facilities, medicines, or features...";
  const labelFor = (type: SearchResult["type"]) => ({
    supplier: "SUPPLIER",
    medicine: "MEDICINE",
    facility: "FACILITY",
    stock: "STOCK / DEMAND",
    feature: "MAGANI FEATURE",
  }[type]);

  return (
    <div className="magani-global-search">
      <div className="magani-global-search-control">
        <span className="dash-search-icon" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
            <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.4" />
            <path d="M11 11l3.2 3.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </span>
        <input
          type="search"
          className="dash-search-input"
          placeholder={placeholder}
          aria-label="AI-powered Magani search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => { if (response) setOpen(true); }}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); void runSearch(); }
            if (event.key === "Escape") setOpen(false);
          }}
        />
        <button type="button" className="magani-search-submit" onClick={() => void runSearch()} disabled={!query.trim() || loading} aria-label="Search">
          {loading ? "…" : "↵"}
        </button>
      </div>
      {open && (
        <div className="magani-search-panel" role="region" aria-label="Search results">
          <div className="magani-search-panel-head">
            <div>
              <strong>Magani AI Search</strong>
              <span>{loading ? "Understanding and searching Magani…" : response?.source === "groq" ? "AI-assisted · System records searched" : "System search · AI fallback"}</span>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close search results">×</button>
          </div>
          {loading && <p className="magani-search-empty">Searching supplier catalogues, facility records, requests and relevant Magani features…</p>}
          {!loading && response?.error && <p className="magani-search-error">{response.error}</p>}
          {!loading && response?.ok && (
            <>
              {response.interpretation && <p className="magani-search-interpretation"><b>Understanding:</b> {response.interpretation}</p>}
              {response.searchedWithin && <p className="magani-search-footnote">Workspace: {response.searchedWithin}</p>}
              {response.results?.length ? (
                <div className="magani-search-results">
                  {response.results.map((item, index) => (
                    <a className="magani-search-result" href={item.href} key={item.type + item.title + index}>
                      <div className="magani-search-result-top">
                        <strong>{item.title}</strong>
                        <span>{labelFor(item.type)}</span>
                      </div>
                      <p>{item.subtitle}</p>
                      <small>{item.detail}{item.status ? ` · ${item.status}` : ""}</small>
                      <small className="magani-search-open-link">Open {item.type === "feature" ? "feature" : "related workspace"} ↗</small>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="magani-search-empty">
                  <p>No matching operational records or feature names were found for this query.</p>
                  <p>Try a supplier's registered name, medicine name, SKU, facility name, or a feature such as “capacity” or “resource efficiency”.</p>
                </div>
              )}
              <p className="magani-search-footnote">AI interprets the request; results come from authorised Magani system records and feature navigation. Reported stock should be confirmed with the supplier or facility.</p>
            </>
          )}
          {!loading && !response && <p className="magani-search-empty">Try “find Trovalabs as a supplier”, “clinics requesting gloves”, or “open resource efficiency”.</p>}
        </div>
      )}
    </div>
  );
};
