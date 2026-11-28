import React from "react";
import type { PageTranslation } from "../data/translations";

interface EarthyBannerProps {
  t: PageTranslation;
}

export const EarthyBanner: React.FC<EarthyBannerProps> = ({ t }) => {
  return (
    <section className="earthy-banner">
      <div className="banner-watermark" aria-hidden="true">
        <svg viewBox="0 0 200 220" fill="none">
          <path
            d="M100 10C48 10 15 52 15 106C15 162 66 198 100 210C134 198 185 162 185 106C185 52 152 10 100 10Z"
            fill="currentColor"
          />
        </svg>
      </div>
      <div className="container banner-inner reveal">
        <p className="banner-statement">{t.banner.statement}</p>
      </div>
    </section>
  );
};
