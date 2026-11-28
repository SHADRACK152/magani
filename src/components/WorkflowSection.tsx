import React from "react";
import type { AppPage } from "../App";
import type { PageTranslation } from "../data/translations";

interface WorkflowSectionProps {
  onNavigate: (page: AppPage) => void;
  t: PageTranslation;
}

export const WorkflowSection: React.FC<WorkflowSectionProps> = ({ onNavigate, t }) => {
  return (
    <section className="workflow-section" id="how-it-works">
      <div className="container">
        <div className="workflow-sand-bar reveal">
          <div className="workflow-olive-oval">
            <div className="oval-capsule-wrap">
              <img
                src="/assets/images/oval-capsule.jpg"
                alt="Magani horizontal medical capsule"
                className="oval-capsule-img"
              />
            </div>
            <div className="oval-content">
              <span className="oval-eyebrow">{t.workflow.eyebrow}</span>
              <p className="oval-copy">{t.workflow.copy}</p>
              <button
                type="button"
                className="btn-white-pill btn-sm"
                onClick={() => onNavigate("offline-sms")}
              >
                {t.workflow.cta}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
