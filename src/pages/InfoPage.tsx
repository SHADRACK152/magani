import React, { useEffect, useState } from "react";
import { INFO_PAGES, type SubPageId } from "../data/pagesData";
import { RADAR_ITEMS } from "../data/maganiData";
import type { RadarStockItem } from "../types";
import "./InfoPage.css";

interface InfoPageProps {
  pageId: SubPageId;
  onBackHome: () => void;
  onGoToAuth: () => void;
}

export const InfoPage: React.FC<InfoPageProps> = ({
  pageId,
  onBackHome,
  onGoToAuth,
}) => {
  const content = INFO_PAGES[pageId];
  const [radarItems, setRadarItems] = useState<RadarStockItem[]>(RADAR_ITEMS);
  const [requestedIds, setRequestedIds] = useState<string[]>([]);
  const [facilityName, setFacilityName] = useState("");
  const [submittedFacility, setSubmittedFacility] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [pageId]);

  useEffect(() => {
    if (!content.showLiveRadar) return;
    fetch("/api/radar")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.ok || !Array.isArray(data.items)) return;
        const mapped: RadarStockItem[] = data.items.map(
          (row: {
            id: string;
            drug_name: string;
            clinic_name: string;
            days_left: number;
            status: "warning" | "healthy";
            suggested_peer: string;
          }) => ({
            id: row.id,
            drugName: row.drug_name,
            clinic: row.clinic_name,
            daysLeft: row.days_left,
            status: row.status,
            suggestedPeer: row.suggested_peer,
          })
        );
        setRadarItems(mapped);
        setRequestedIds(
          data.items
            .filter((r: { transfer_requested?: boolean }) => r.transfer_requested)
            .map((r: { id: string }) => r.id)
        );
      })
      .catch(() => {
        // Fallback to static radar items when offline
      });
  }, [content.showLiveRadar]);

  const toggleTransfer = async (id: string) => {
    setRequestedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    try {
      await fetch(`/api/radar/${encodeURIComponent(id)}/transfer`, {
        method: "POST",
      });
    } catch {
      // Ignore if offline
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = facilityName.trim();
    if (!clean) return;
    try {
      await fetch("/api/access-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facilityName: clean }),
      });
    } catch {
      // Ignore if offline
    }
    setSubmittedFacility(clean);
    setFacilityName("");
  };

  return (
    <div className="info-page">
      <header className="info-hero">
        <nav className="info-nav container" aria-label="Page navigation">
          <button type="button" className="info-back-btn" onClick={onBackHome}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M10 3L5 8l5 5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Back to Magani
          </button>

          <button type="button" className="btn-outline-pill" onClick={onGoToAuth}>
            Sign In
          </button>
        </nav>

        <div className="info-hero-body container">
          <span className="info-eyebrow">{content.eyebrow}</span>
          <h1 className="info-title">{content.title}</h1>
          <p className="info-subtitle">{content.subtitle}</p>
        </div>
      </header>

      <main className="info-main container">
        <section className="info-metrics-grid" aria-label="Key metrics">
          {content.metrics.map((metric) => (
            <div className="info-metric-card" key={metric.label}>
              <span className="info-metric-value">{metric.value}</span>
              <span className="info-metric-label">{metric.label}</span>
            </div>
          ))}
        </section>

        <section className="info-cards-grid" aria-label="Details">
          {content.sections.map((sec) => (
            <article className="info-detail-card" key={sec.title}>
              <span className="info-card-tag">{sec.tag}</span>
              <h2 className="info-card-title">{sec.title}</h2>
              <p className="info-card-desc">{sec.description}</p>
            </article>
          ))}
        </section>

        {content.showLiveRadar && (
          <section className="info-panel-card" aria-label="Live Stockout Radar">
            <div className="info-panel-header">
              <div>
                <span className="info-card-tag">LIVE NEON RADAR</span>
                <h2 className="info-panel-title">14-Day Stockout Early-Warning</h2>
                <p className="info-panel-sub">
                  Monitored rural dispensaries and active peer-clinic transfer matches.
                </p>
              </div>
              <button type="button" className="btn-dark-pill" onClick={onGoToAuth}>
                Register Facility
              </button>
            </div>

            <div className="demo-radar-list">
              {radarItems.map((item) => {
                const isTransferred = requestedIds.includes(item.id);
                return (
                  <div className="demo-radar-item" key={item.id}>
                    <div>
                      <strong>{item.drugName}</strong>
                      <span>
                        {item.clinic} &middot; {item.suggestedPeer}
                      </span>
                    </div>
                    {item.status === "warning" ? (
                      <button
                        type="button"
                        className={isTransferred ? "badge-ok" : "badge-warn"}
                        style={{ border: 0 }}
                        onClick={() => void toggleTransfer(item.id)}
                      >
                        {isTransferred
                          ? "Transfer SMS Sent"
                          : `${item.daysLeft}d left · Request`}
                      </button>
                    ) : (
                      <span className="badge-ok">{item.daysLeft}d left · Healthy</span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {content.showOnboardingForm && (
          <section className="info-panel-card" aria-label="Facility Onboarding">
            <div className="info-panel-header">
              <div>
                <span className="info-card-tag">CLINIC ONBOARDING</span>
                <h2 className="info-panel-title">Request Dispensary Access</h2>
                <p className="info-panel-sub">
                  Enroll your rural clinic or county health office in the Magani network.
                </p>
              </div>
            </div>

            {submittedFacility ? (
              <div className="demo-radar-item">
                <div>
                  <strong>Request Received for {submittedFacility}</strong>
                  <span>
                    Saved to Neon Postgres. Our Nairobi &amp; Abuja deployment team will reach out within 24 hours.
                  </span>
                </div>
                <span className="badge-ok">Queued</span>
              </div>
            ) : (
              <form
                className="info-onboard-form"
                onSubmit={(e) => void handleOnboardingSubmit(e)}
              >
                <input
                  type="text"
                  required
                  className="info-onboard-input"
                  placeholder="Facility or County Name (e.g. Kombewa Dispensary)"
                  value={facilityName}
                  onChange={(e) => setFacilityName(e.target.value)}
                />
                <button type="submit" className="btn-dark-pill">
                  Submit Onboarding Request
                </button>
              </form>
            )}
          </section>
        )}
      </main>
    </div>
  );
};
