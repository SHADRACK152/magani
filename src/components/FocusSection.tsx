import React from "react";
import type { AppPage } from "../App";
import type { PageTranslation } from "../data/translations";

interface FocusSectionProps {
  onNavigate: (page: AppPage) => void;
  t: PageTranslation;
}

export const FocusSection: React.FC<FocusSectionProps> = ({ onNavigate, t }) => {
  return (
    <section className="focus-section" id="focus">
      <div className="container focus-inner reveal">
        <h2 className="focus-headline">
          {t.focus.headlineLine1}
          <br />
          {t.focus.headlineLine2}
        </h2>
        <p className="focus-paragraph">{t.focus.paragraph}</p>
        <button
          type="button"
          className="btn-dark-pill"
          onClick={() => onNavigate("pwa-radar")}
        >
          {t.focus.cta}
        </button>
      </div>
    </section>
  );
};
