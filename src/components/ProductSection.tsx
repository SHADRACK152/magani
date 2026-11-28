import React from "react";
import type { AppPage } from "../App";
import type { PageTranslation } from "../data/translations";

interface ProductSectionProps {
  onNavigate: (page: AppPage) => void;
  t: PageTranslation;
}

export const ProductSection: React.FC<ProductSectionProps> = ({ onNavigate, t }) => {
  return (
    <section className="product-section" id="features">
      <div className="container product-grid">
        <div className="product-left reveal">
          <h2 className="product-headline">{t.product.headline}</h2>
          <button
            type="button"
            className="btn-white-pill"
            onClick={() => onNavigate("pwa-radar")}
          >
            {t.product.tryWebApp}
          </button>
        </div>

        <div className="product-center reveal">
          <img
            src="/assets/images/magani-hub.jpg"
            alt="Magani Hub 3D medical logistics kit and dashboard device"
            className="magani-hub-img"
          />
        </div>

        <div className="product-right reveal">
          <h3 className="product-right-title">{t.product.viewTitle}</h3>
          <p className="product-right-text">{t.product.viewDesc}</p>
          <button
            type="button"
            className="btn-white-pill btn-sm"
            onClick={() => onNavigate("offline-sms")}
          >
            {t.product.seeHow}
          </button>
        </div>
      </div>
    </section>
  );
};
