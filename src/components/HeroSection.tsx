import React from "react";
import type { AppPage } from "../App";
import type { PageTranslation } from "../data/translations";
import { Navbar } from "./Navbar";

interface HeroSectionProps {
  onNavigate: (page: AppPage) => void;
  t: PageTranslation;
  onGoToAuth: () => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({ onNavigate, t, onGoToAuth }) => {
  return (
    <header className="hero-section" id="top">
      <Navbar onNavigate={onNavigate} t={t} onGoToAuth={onGoToAuth} />

      <div className="hero-content container">
        <div className="hero-stage" />

        <div className="hero-copy">
          <h1 className="hero-title">
            {t.hero.titleLine1}
            <br />
            {t.hero.titleLine2}
          </h1>
          <div className="hero-actions">
            <a href="#features" className="btn-white-darkborder">
              {t.hero.cta}
            </a>
          </div>
        </div>
      </div>
    </header>
  );
};
