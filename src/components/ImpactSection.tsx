import React, { useState } from "react";
import { TESTIMONIALS } from "../data/maganiData";
import type { PageTranslation } from "../data/translations";
import { JohnPortraitSvg } from "./JohnPortraitSvg";

interface ImpactSectionProps {
  t: PageTranslation;
}

export const ImpactSection: React.FC<ImpactSectionProps> = ({ t }) => {
  const [activeIndex, setActiveIndex] = useState(0);

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + TESTIMONIALS.length) % TESTIMONIALS.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % TESTIMONIALS.length);
  };

  return (
    <section className="impact-section" id="impact">
      <div className="container">
        <div className="impact-header reveal">
          <h2 className="impact-headline">{t.impact.headline}</h2>
          <div className="carousel-controls" aria-label="Testimonial controls">
            <button
              type="button"
              className="circle-nav-btn"
              onClick={handlePrev}
              aria-label="Previous testimonial"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M15 6L9 12L15 18"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="circle-nav-btn is-active"
              onClick={handleNext}
              aria-label="Next testimonial"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M9 6L15 12L9 18"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>

        <div className="impact-track">
          {TESTIMONIALS.map((item, idx) => {
            const localizedQuote =
              t.impact.quotes[item.id as keyof typeof t.impact.quotes] ?? item.quote;
            return (
              <article
                key={item.id}
                className={`impact-card reveal ${idx === activeIndex ? "is-highlighted" : ""}`}
                onClick={() => setActiveIndex(idx)}
              >
                {item.image ? (
                  <img
                    src={item.image}
                    alt={item.author}
                    className="impact-portrait"
                  />
                ) : (
                  <JohnPortraitSvg />
                )}
                <div className="impact-overlay">
                  <blockquote className="impact-quote">
                    &ldquo;{localizedQuote}&rdquo;
                  </blockquote>
                  <cite className="impact-author">{item.author}</cite>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
