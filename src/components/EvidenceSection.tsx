import React from "react";
import type { PageTranslation } from "../data/translations";
import { MedicineBottleSvg } from "./MedicineBottleSvg";

interface EvidenceSectionProps {
  t: PageTranslation;
}

export const EvidenceSection: React.FC<EvidenceSectionProps> = ({ t }) => {
  return (
    <section className="evidence-section" id="evidence">
      <div className="container evidence-grid">
        <div className="evidence-card evidence-photo-card reveal">
          <img
            src="/assets/images/pharmacist-inventory.jpg"
            alt="African pharmacist reviewing medical inventories in a rural dispensary"
            className="evidence-photo"
          />
          <div className="frosted-stat-card">
            <span className="stat-eyebrow">{t.evidence.statEyebrow}</span>
            <div className="stat-value">89%</div>
            <p className="stat-caption">{t.evidence.statCaption}</p>
            <p className="stat-disclaimer">Projection only — not a measured pilot result.</p>
          </div>
        </div>

        <div className="evidence-card evidence-sage-card reveal">
          <div className="bottle-stage">
            <MedicineBottleSvg />

            <div className="annotation annotation-top-right">
              <h3 className="annotation-title">
                {t.evidence.matchingTitle1}
                <br />
                {t.evidence.matchingTitle2}
              </h3>
              <svg className="arrow-svg arrow-top-right" viewBox="0 0 80 60" fill="none" aria-hidden="true">
                <path
                  d="M66 6C58 26 42 40 12 42"
                  stroke="#1E241B"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <path
                  d="M20 35L11 42L21 48"
                  stroke="#1E241B"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="annotation annotation-mid-left">
              <p className="annotation-copy">
                {t.evidence.threshold1}
                <br />
                {t.evidence.threshold2}
              </p>
              <svg className="arrow-svg arrow-mid-left" viewBox="0 0 70 40" fill="none" aria-hidden="true">
                <path
                  d="M8 26C26 28 44 22 60 12"
                  stroke="#1E241B"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <path
                  d="M50 11L61 11L56 21"
                  stroke="#1E241B"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="annotation annotation-bot-right">
              <svg className="arrow-svg arrow-bot-right" viewBox="0 0 60 55" fill="none" aria-hidden="true">
                <path
                  d="M46 46C32 34 22 20 14 8"
                  stroke="#1E241B"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
                <path
                  d="M11 18L14 7L24 12"
                  stroke="#1E241B"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <p className="annotation-copy">
                {t.evidence.sync1}
                <br />
                {t.evidence.sync2}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
