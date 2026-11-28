import React, { useEffect, useState } from "react";
import { RADAR_ITEMS } from "../data/maganiData";
import type { ModalKind, RadarStockItem } from "../types";

interface MaganiModalProps {
  modal: ModalKind;
  onClose: () => void;
}

export const MaganiModal: React.FC<MaganiModalProps> = ({ modal, onClose }) => {
  const [radarItems, setRadarItems] = useState<RadarStockItem[]>(RADAR_ITEMS);
  const [requestedIds, setRequestedIds] = useState<string[]>([]);
  const [accessClinic, setAccessClinic] = useState("");
  const [accessSubmitted, setAccessSubmitted] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (modal) {
      window.addEventListener("keydown", onKeyDown);
    }
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal, onClose]);

  useEffect(() => {
    if (modal !== "demo") return;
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
        // Keep static fallback if API server is offline
      });
  }, [modal]);

  if (!modal) return null;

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

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close modal">
          &times;
        </button>

        {modal === "demo" && (
          <div>
            <span className="modal-eyebrow">14-Day Predictive Radar</span>
            <h3 className="modal-title" id="modal-title">
              Live Stockout Early-Warning
            </h3>
            <p className="modal-desc">
              Preview how Magani flags low-runway essentials 14 days ahead and matches surplus stock from nearby dispensaries.
            </p>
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
                        onClick={() => toggleTransfer(item.id)}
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
          </div>
        )}

        {modal === "workflow" && (
          <div>
            <span className="modal-eyebrow">Offline-First Protocol</span>
            <h3 className="modal-title" id="modal-title">
              30-Second Daily Sync Workflow
            </h3>
            <p className="modal-desc">
              Designed for zero-connectivity wards in Kenya and Nigeria using IndexedDB + compressed SMS fallback.
            </p>
            <div className="demo-radar-list">
              <div className="demo-radar-item">
                <div>
                  <strong>1. Log Dispensing Offline</strong>
                  <span>Tap-to-count packs in 30 seconds, even during power or network outages.</span>
                </div>
                <span className="badge-ok">0 KB</span>
              </div>
              <div className="demo-radar-item">
                <div>
                  <strong>2. 14-Day Burn-Rate Forecast</strong>
                  <span>On-device model detects seasonal spikes and flags 14-day stockout risks.</span>
                </div>
                <span className="badge-warn">14-Day Alert</span>
              </div>
              <div className="demo-radar-item">
                <div>
                  <strong>3. Peer-Clinic Redistribution</strong>
                  <span>Automated SMS matches your shortage with surplus within a 25 km radius.</span>
                </div>
                <span className="badge-ok">SMS Match</span>
              </div>
            </div>
          </div>
        )}

        {modal === "dashboard" && (
          <div>
            <span className="modal-eyebrow">County &amp; Ward Portal</span>
            <h3 className="modal-title" id="modal-title">
              Magani Operations Dashboard
            </h3>
            <p className="modal-desc">
              Real-time visibility across 42 rural dispensaries in Kisumu, Turkana, Kaduna, and Kano.
            </p>
            <div className="demo-radar-list">
              <div className="demo-radar-item">
                <div>
                  <strong>Stockout Reduction (Ward Pilot)</strong>
                  <span>Verified across essential maternal &amp; pediatric antibiotics</span>
                </div>
                <span className="badge-ok">89%</span>
              </div>
              <div className="demo-radar-item">
                <div>
                  <strong>Median Peer Transfer Time</strong>
                  <span>From alert trigger to dispensary handoff</span>
                </div>
                <span className="badge-ok">4.2 hrs</span>
              </div>
            </div>
          </div>
        )}

        {modal === "access" && (
          <div>
            <span className="modal-eyebrow">Clinic Onboarding</span>
            <h3 className="modal-title" id="modal-title">
              Request Dispensary Access
            </h3>
            <p className="modal-desc">
              Enroll your rural clinic or county health office in the Magani offline-first network.
            </p>
            {accessSubmitted ? (
              <div className="demo-radar-item">
                <div>
                  <strong>Request Received for {accessClinic}</strong>
                  <span>Our Nairobi &amp; Abuja deployment team will reach out within 24 hours.</span>
                </div>
                <span className="badge-ok">Queued</span>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!accessClinic.trim()) return;
                  fetch("/api/access-requests", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ facilityName: accessClinic.trim() }),
                  }).catch(() => {});
                  setAccessSubmitted(true);
                }}
                style={{ display: "flex", flexDirection: "column", gap: "12px" }}
              >
                <input
                  type="text"
                  required
                  placeholder="Facility or County Name (e.g. Kombewa Dispensary)"
                  value={accessClinic}
                  onChange={(e) => setAccessClinic(e.target.value)}
                  style={{
                    padding: "12px 16px",
                    borderRadius: "999px",
                    border: "1px solid rgba(31,37,27,0.18)",
                    fontSize: "0.85rem",
                    outline: "none",
                  }}
                />
                <button type="submit" className="btn-dark-pill">
                  Submit Onboarding Request
                </button>
              </form>
            )}
          </div>
        )}

        {modal === "docs" && (
          <div>
            <span className="modal-eyebrow">Technical Architecture</span>
            <h3 className="modal-title" id="modal-title">
              Offline-First &amp; SMS Gateway Specs
            </h3>
            <p className="modal-desc">
              Built with conflict-free local storage, deterministic 14-day exponential smoothing, and HL7 FHIR-compatible export for national DHIS2 reporting.
            </p>
            <div className="demo-radar-list">
              <div className="demo-radar-item">
                <div>
                  <strong>Zero-Data SMS Encoding</strong>
                  <span>Compact 140-byte payload syncs inventory deltas over 2G GSM</span>
                </div>
                <span className="badge-ok">2G Ready</span>
              </div>
              <div className="demo-radar-item">
                <div>
                  <strong>DHIS2 &amp; KEMSA / NAFDAC Alignment</strong>
                  <span>Standardized essential medicine SKU mapping</span>
                </div>
                <span className="badge-ok">Compliant</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
